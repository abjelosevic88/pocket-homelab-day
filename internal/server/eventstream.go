package server

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
)

// coreStream follows Pocket Core's event bus on one long-lived connection
// (GET /api/v1/events/stream, Server-Sent Events). Every message carries the
// event's id; after a drop it reconnects, waiting longer each time it fails,
// and asks Core to go on after the last id it saw (Last-Event-ID), so nothing
// is missed while it was away. Core sends a ": ping" every 25 s: a connection
// that stays silent much longer than that is taken as dead and opened again.
//
// It is only a faster path. While it is down, Day refreshes the way it always
// did (every 30 minutes), so failures are logged quietly.
type coreStream struct {
	Base      func() string                    // Core's address
	Token     func() string                    // Day's app token
	Topics    func(ctx context.Context) string // asked before every connection and every Recheck
	UserAgent string
	Client    *http.Client // no timeout: the connection is meant to stay open

	OnEvent func(core.Event)
	OnState func(streamState)

	Idle    time.Duration // nothing at all for this long: reconnect
	Recheck time.Duration // how often the topics are asked again while connected (0 = never)
	MinWait time.Duration // first wait after a failure
	MaxWait time.Duration // the longest wait

	last atomic.Int64 // the newest event id seen: where a new connection goes on from
}

// streamState is what the stream reports when it connects or drops.
type streamState struct {
	Connected bool
	Topics    string
	Err       error
	Wait      time.Duration // before the next try (when not connected)
}

var (
	errTopicsChanged = errors.New("the apps to listen to changed")
	errStreamIdle    = errors.New("Pocket Core went quiet")
	errStreamClosed  = errors.New("Pocket Core closed the stream")
	errNoStreamToken = errors.New("not registered with Pocket Core yet")
)

// Run keeps the stream open until ctx ends.
func (cs *coreStream) Run(ctx context.Context) {
	wait := cs.MinWait
	for ctx.Err() == nil {
		topics := cs.Topics(ctx)
		var connected bool
		var err error
		switch {
		case cs.Token() == "":
			err = errNoStreamToken
		case topics == "":
			err = errors.New("no apps to listen to")
		default:
			connected, err = cs.once(ctx, topics)
		}
		if ctx.Err() != nil {
			return
		}
		if errors.Is(err, errTopicsChanged) {
			cs.state(streamState{Topics: topics, Err: err})
			wait = cs.MinWait
			continue // at once, from where it was
		}
		if connected {
			wait = cs.MinWait // it worked: the next drop starts over
		}
		cs.state(streamState{Topics: topics, Err: err, Wait: wait})
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		if wait *= 2; wait > cs.MaxWait {
			wait = cs.MaxWait
		}
	}
}

func (cs *coreStream) state(s streamState) {
	if cs.OnState != nil {
		cs.OnState(s)
	}
}

// Last is the newest event id seen; SetLast is where the first connection
// goes on from (0 = only what happens from now on).
func (cs *coreStream) Last() int64 { return cs.last.Load() }
func (cs *coreStream) SetLast(id int64) {
	if id > 0 {
		cs.last.Store(id)
	}
}

// once opens one connection and reads it until it ends. connected says
// whether Core answered and finished replaying what was missed.
func (cs *coreStream) once(ctx context.Context, topics string) (connected bool, err error) {
	cctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	u := strings.TrimRight(cs.Base(), "/") + "/api/v1/events/stream?topics=" + url.QueryEscape(topics)
	req, err := http.NewRequestWithContext(cctx, http.MethodGet, u, nil)
	if err != nil {
		return false, err
	}
	req.Header.Set("Authorization", "Bearer "+cs.Token())
	req.Header.Set("Accept", "text/event-stream")
	req.Header.Set("Cache-Control", "no-cache")
	if cs.UserAgent != "" {
		req.Header.Set("User-Agent", cs.UserAgent)
	}
	if last := cs.last.Load(); last > 0 {
		req.Header.Set("Last-Event-ID", strconv.FormatInt(last, 10))
	}
	client := cs.Client
	if client == nil {
		client = &http.Client{}
	}
	res, err := client.Do(req)
	if err != nil {
		return false, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return false, fmt.Errorf("Pocket Core answered HTTP %d", res.StatusCode)
	}

	idle := time.AfterFunc(cs.Idle, func() { cancel(errStreamIdle) })
	defer idle.Stop()
	if cs.Recheck > 0 {
		go func() {
			t := time.NewTicker(cs.Recheck)
			defer t.Stop()
			for {
				select {
				case <-cctx.Done():
					return
				case <-t.C:
					if now := cs.Topics(cctx); now != "" && now != topics {
						cancel(errTopicsChanged)
						return
					}
				}
			}
		}()
	}

	sc := bufio.NewScanner(res.Body)
	sc.Buffer(make([]byte, 64<<10), 4<<20) // a payload may be 256 KiB, escaped
	var data strings.Builder
	var id int64
	for sc.Scan() {
		idle.Reset(cs.Idle)
		line := sc.Text()
		switch {
		case line == "":
			if data.Len() > 0 {
				cs.dispatch(id, data.String())
			}
			data.Reset()
			id = 0
		case strings.HasPrefix(line, ":"):
			// ": connected topics=…" comes once what was missed has been sent
			if !connected && strings.HasPrefix(line, ": connected") {
				connected = true
				cs.state(streamState{Connected: true, Topics: topics})
			}
		case strings.HasPrefix(line, "id:"):
			id, _ = strconv.ParseInt(strings.TrimSpace(line[3:]), 10, 64)
		case strings.HasPrefix(line, "data:"):
			if data.Len() > 0 {
				data.WriteByte('\n')
			}
			data.WriteString(strings.TrimPrefix(line[5:], " "))
		}
	}
	if c := context.Cause(cctx); c != nil && ctx.Err() == nil {
		return connected, c
	}
	if err := sc.Err(); err != nil {
		return connected, err
	}
	return connected, errStreamClosed
}

// dispatch hands one message to OnEvent and moves the resume point past it.
func (cs *coreStream) dispatch(id int64, data string) {
	var e core.Event
	if json.Unmarshal([]byte(data), &e) != nil {
		return
	}
	if e.ID == 0 {
		e.ID = id
	}
	if e.ID > cs.last.Load() {
		cs.last.Store(e.ID)
	}
	if cs.OnEvent != nil {
		cs.OnEvent(e)
	}
}
