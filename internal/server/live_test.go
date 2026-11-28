package server

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
)

func TestLiveSourceFor(t *testing.T) {
	for app, want := range map[string]string{
		"money": "firefly", "contacts": "birthdays", "habits": "habits", "health": "health",
		"movement": "dawarich", "music": "maloja", "audiobooks": "audiobookshelf", "requests": "jellyseerr",
		"watch": "jellystat", "weather": "weather",
		"wardrobe": "wardrobe", // brings its own day (discovered.go)
		"photos":   "",         // the Immich library, read as "immich" already
		"day":      "",         // never itself
		"Bad_Slug": "",
	} {
		if got := liveSourceFor(app); got != want {
			t.Errorf("%s: got %q, want %q", app, got, want)
		}
	}
}

func TestEventPerson(t *testing.T) {
	for payload, want := range map[string]string{
		`{"user_email":"Owner@X"}`:                               "owner@x",
		`{"user_email":"owner@x","owner_email":"OWNER@x"}`:       "owner@x",
		`{"user":"member@x"}`:                                    "member@x",
		`{"user_email":"owner@x","owner_email":"member@x"}`:      "", // two people: nobody's
		`{"title":"no one"}`:                                     "",
		`{"user_email":42}`:                                      "",
		`not json`:                                               "",
		`{"user_email":"  ","owner_email":"member@x","user":""}`: "member@x",
	} {
		if got := eventPerson(json.RawMessage(payload)); got != want {
			t.Errorf("%s: got %q, want %q", payload, got, want)
		}
	}
}

func TestEventDate(t *testing.T) {
	loc, _ := time.LoadLocation("Europe/Sarajevo")
	today := "2026-11-28"
	ev := func(payload, created string) core.Event {
		return core.Event{Payload: json.RawMessage(payload), CreatedAt: created}
	}
	for _, c := range []struct {
		e    core.Event
		want string
	}{
		{ev(`{"date":"2026-11-20"}`, "2026-11-28T10:00:00Z"), "2026-11-20"},
		{ev(`{"day":"2026-11-27"}`, ""), "2026-11-27"},
		{ev(`{"date":"2026-10-16T00:00:00+02:00"}`, ""), "2026-10-16"},
		// a moment, read in the box's zone: 23:30 UTC is already the next day in Sarajevo
		{ev(`{"started_at":"2026-11-26T23:30:00Z"}`, ""), "2026-11-27"},
		{ev(`{"recorded_at":"2026-11-27T08:45:16Z"}`, ""), "2026-11-27"},
		// nothing in the payload: the day it was published
		{ev(`{"title":"x"}`, "2026-11-25T12:00:00.123456789Z"), "2026-11-25"},
		// a day that has not come yet refreshes today
		{ev(`{"day":"2026-11-29"}`, "2026-11-28T18:00:00Z"), today},
		// nothing usable at all
		{ev(`{"date":"soon"}`, ""), today},
		{ev(`null`, "garbage"), today},
	} {
		if got := eventDate(c.e, loc, today); got != c.want {
			t.Errorf("%s / %s: got %s, want %s", c.e.Payload, c.e.CreatedAt, got, c.want)
		}
	}
}

// An event queues the source it is about, for the person it names and the
// day it is about; events Day cannot tie to a person or a source queue nothing.
func TestLiveEventQueuesSourceAndDay(t *testing.T) {
	liveDebounce = time.Hour // only look at the queue
	t.Cleanup(func() { liveDebounce = 3 * time.Second })
	e := newLinkEnv(t, true)
	ctx := context.Background()
	send := func(source, topic, payload string) {
		e.s.onCoreEvent(ctx, core.Event{ID: 1, Source: source, Topic: topic, Payload: json.RawMessage(payload), CreatedAt: time.Now().UTC().Format(time.RFC3339)})
	}
	send("money", "money.transaction_created", `{"user_email":"owner@x","date":"2026-11-20"}`)
	send("habits", "habits.marked", `{"user":"MEMBER@x","date":"2026-11-21"}`)
	send("habits", "habits.tracked", `{"user":"member@x","date":"2026-11-21"}`) // same day: one pull
	send("movement", "movement.visit_detected", `{"user_email":"owner@x","owner_email":"owner@x","started_at":"2026-11-19T10:00:00Z"}`)
	// none of these touch anybody's day
	send("habits", "habits.marked", `{"date":"2026-11-21"}`)                             // nobody
	send("habits", "habits.marked", `{"user_email":"owner@x","owner_email":"member@x"}`) // two people
	send("habits", "habits.marked", `{"user_email":"stranger@x"}`)                       // not an account here
	send("ai", "ai.turn_finished", `{"user_email":"owner@x"}`)                           // not a source
	send("owner@x", "habits.marked", `{"user_email":"owner@x"}`)                         // a person posting as an app
	send("habits", "money.transaction_created", `{"user_email":"owner@x"}`)              // not the app's own topic
	send("day", "day.entry_written", `{"user_email":"owner@x","date":"2026-11-21"}`)     // its own

	got := e.s.takeLive()
	want := map[liveKey][]string{
		{e.owner.ID, "2026-11-20"}:  {"firefly"},
		{e.member.ID, "2026-11-21"}: {"habits"},
		{e.owner.ID, "2026-11-19"}:  {"dawarich"},
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("queued\n got %v\nwant %v", got, want)
	}
}

// The pull an event starts is the named person's only: their facts change,
// their tabs hear which day and source, and nobody else's do. A second event
// that changes nothing tells nobody.
func TestLiveEventPullsAndTellsOnlyThatPerson(t *testing.T) {
	liveDebounce = 10 * time.Millisecond
	t.Cleanup(func() { liveDebounce = 3 * time.Second })
	e := newLinkEnv(t, true)
	ctx := context.Background()
	mine, doneMine, _ := e.s.live.hub.subscribe(e.owner.ID)
	defer doneMine()
	theirs, doneTheirs, _ := e.s.live.hub.subscribe(e.member.ID)
	defer doneTheirs()

	health := func() {
		e.s.onCoreEvent(ctx, core.Event{ID: 7, Source: "health", Topic: "health.goal_reached", Payload: json.RawMessage(`{"user_email":"owner@x","date":"` + day0 + `"}`)})
	}
	health()
	select {
	case m := <-mine:
		if m.Date != day0 || strings.Join(m.Sources, ",") != "health" {
			t.Fatalf("message %+v", m)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the owner's tab heard nothing")
	}
	if _, ok := e.facts(e.owner, day0)["health"]; !ok {
		t.Fatal("the owner's health facts were not pulled")
	}
	if f := e.facts(e.member, day0); len(f) != 0 {
		t.Fatalf("the member's day was touched: %v", f)
	}
	select {
	case m := <-theirs:
		t.Fatalf("the member heard about the owner's day: %+v", m)
	default:
	}

	// the same again: pulled, but nothing reads differently, so no message
	calls := e.callCount("health")
	health()
	deadline := time.Now().Add(5 * time.Second)
	for e.callCount("health") == calls && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if e.callCount("health") == calls {
		t.Fatal("the second event did not pull again")
	}
	time.Sleep(100 * time.Millisecond)
	select {
	case m := <-mine:
		t.Fatalf("told about a day that did not change: %+v", m)
	default:
	}
}

// The tabs' stream is per person: a message for one person never reaches
// another's tab, and it gets through the server's middleware at once.
func TestLiveTabsArePerPerson(t *testing.T) {
	e := newLinkEnv(t, true)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	open := func(tok string) *bufio.Reader {
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, e.ts.URL+livePath, nil)
		req.Header.Set("Authorization", "Bearer "+tok)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { res.Body.Close() })
		if res.StatusCode != 200 || !strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
			t.Fatalf("live: %d %s", res.StatusCode, res.Header.Get("Content-Type"))
		}
		return bufio.NewReader(res.Body)
	}
	next := func(rd *bufio.Reader) (string, error) {
		type line struct {
			s   string
			err error
		}
		ch := make(chan line, 1)
		go func() {
			var b strings.Builder
			for {
				l, err := rd.ReadString('\n')
				if err != nil {
					ch <- line{b.String(), err}
					return
				}
				if l == "\n" {
					ch <- line{b.String(), nil}
					return
				}
				b.WriteString(l)
			}
		}()
		select {
		case l := <-ch:
			return l.s, l.err
		case <-time.After(2 * time.Second):
			return "", fmt.Errorf("nothing came")
		}
	}
	owner, member := open(e.ownerTok), open(e.memberTok)
	for _, rd := range []*bufio.Reader{owner, member} {
		if msg, err := next(rd); err != nil || !strings.Contains(msg, "event: hello") {
			t.Fatalf("hello: %q %v", msg, err)
		}
	}
	deadline := time.Now().Add(2 * time.Second)
	for e.s.live.hub.publish(e.owner.ID, liveMsg{Date: day0, Sources: []string{"health"}}) == 0 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	msg, err := next(owner)
	if err != nil || !strings.Contains(msg, "event: day") || !strings.Contains(msg, `{"date":"`+day0+`","sources":["health"]}`) {
		t.Fatalf("owner: %q %v", msg, err)
	}
	if msg, err := next(member); err == nil {
		t.Fatalf("the member's tab got the owner's message: %q", msg)
	}

	// signed out (no valid token): no stream
	req, _ := http.NewRequest(http.MethodGet, e.ts.URL+livePath, nil)
	req.Header.Set("Authorization", "Bearer nope")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("signed out: %d", res.StatusCode)
	}
}

func TestLiveTabsLimit(t *testing.T) {
	var h liveHub
	for i := 0; i < liveTabsMax; i++ {
		if _, _, ok := h.subscribe(1); !ok {
			t.Fatalf("tab %d refused", i)
		}
	}
	if _, _, ok := h.subscribe(1); ok {
		t.Fatal("one tab too many accepted")
	}
	if _, done, ok := h.subscribe(2); !ok {
		t.Fatal("another person's tab refused")
	} else {
		done()
	}
	if len(h.subs[2]) != 0 {
		t.Fatal("a closed tab stayed")
	}
}

// ---- the stream from Pocket Core ----

// fakeStream is a Pocket Core event stream; each connection is one script.
type fakeStream struct {
	mu    sync.Mutex
	reqs  []*http.Request
	conns []func(w http.ResponseWriter, fl http.Flusher, r *http.Request)
}

func (f *fakeStream) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	n := len(f.reqs)
	f.reqs = append(f.reqs, r)
	var script func(http.ResponseWriter, http.Flusher, *http.Request)
	if n < len(f.conns) {
		script = f.conns[n]
	}
	f.mu.Unlock()
	if script == nil {
		<-r.Context().Done() // stays open, says nothing
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	script(w, w.(http.Flusher), r)
}

func (f *fakeStream) requests() []*http.Request {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]*http.Request{}, f.reqs...)
}

func sse(w http.ResponseWriter, fl http.Flusher, lines ...string) {
	for _, l := range lines {
		fmt.Fprint(w, l)
	}
	fl.Flush()
}

func testStream(base string, topics func() string) *coreStream {
	return &coreStream{
		Base: func() string { return base }, Token: func() string { return "pca_day" },
		Topics: func(context.Context) string { return topics() },
		Idle:   time.Second, MinWait: 5 * time.Millisecond, MaxWait: 40 * time.Millisecond,
	}
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

// A dropped stream is opened again and goes on after the last event seen.
func TestCoreStreamResumes(t *testing.T) {
	f := &fakeStream{conns: []func(http.ResponseWriter, http.Flusher, *http.Request){
		func(w http.ResponseWriter, fl http.Flusher, r *http.Request) {
			sse(w, fl, ": connected topics=habits.*\n\n", "id: 41\ndata: {\"id\":41,\"topic\":\"habits.marked\",\"source\":\"habits\"}\n\n",
				"id: 42\ndata: {\"id\":42,\"topic\":\"habits.tracked\",\n", "data: \"source\":\"habits\"}\n\n") // one event over two data lines
		}, // …then Core goes away
		func(w http.ResponseWriter, fl http.Flusher, r *http.Request) {
			sse(w, fl, "id: 43\ndata: {\"id\":43,\"topic\":\"habits.marked\",\"source\":\"habits\"}\n\n", ": connected topics=habits.*\n\n", ": ping\n\n")
			<-r.Context().Done()
		},
	}}
	srv := httptest.NewServer(f)
	defer srv.Close()
	cs := testStream(srv.URL, func() string { return "habits.*" })
	var mu sync.Mutex
	var got []int64
	var states []streamState
	cs.OnEvent = func(e core.Event) { mu.Lock(); got = append(got, e.ID); mu.Unlock() }
	cs.OnState = func(s streamState) { mu.Lock(); states = append(states, s); mu.Unlock() }
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { cs.Run(ctx); close(done) }()
	waitFor(t, "three events", func() bool { mu.Lock(); defer mu.Unlock(); return len(got) == 3 })
	cancel()
	<-done

	reqs := f.requests()
	if len(reqs) < 2 {
		t.Fatalf("connections: %d", len(reqs))
	}
	if h := reqs[0].Header.Get("Last-Event-ID"); h != "" {
		t.Errorf("first connection went on after %q", h)
	}
	if h := reqs[1].Header.Get("Last-Event-ID"); h != "42" {
		t.Errorf("second connection went on after %q, want 42", h)
	}
	if reqs[0].URL.Query().Get("topics") != "habits.*" || reqs[0].Header.Get("Authorization") != "Bearer pca_day" || reqs[0].Header.Get("Accept") != "text/event-stream" {
		t.Errorf("request: %s %v", reqs[0].URL, reqs[0].Header)
	}
	mu.Lock()
	defer mu.Unlock()
	if fmt.Sprint(got) != "[41 42 43]" || cs.Last() != 43 {
		t.Errorf("events %v, last %d", got, cs.Last())
	}
	// connected, dropped (Core closed it), connected again
	if len(states) < 3 || !states[0].Connected || states[1].Connected || states[1].Err != errStreamClosed || !states[2].Connected {
		t.Errorf("states %+v", states)
	}
}

// After a restart the first connection goes on from the id kept before it.
func TestCoreStreamStartsFromKeptID(t *testing.T) {
	f := &fakeStream{}
	srv := httptest.NewServer(f)
	defer srv.Close()
	cs := testStream(srv.URL, func() string { return "habits.*" })
	cs.SetLast(1234)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go cs.Run(ctx)
	waitFor(t, "a connection", func() bool { return len(f.requests()) > 0 })
	if h := f.requests()[0].Header.Get("Last-Event-ID"); h != "1234" {
		t.Fatalf("Last-Event-ID %q", h)
	}
}

// A connection that goes silent (no ping) is taken as dead and opened again.
func TestCoreStreamIdleReconnects(t *testing.T) {
	f := &fakeStream{conns: []func(http.ResponseWriter, http.Flusher, *http.Request){
		func(w http.ResponseWriter, fl http.Flusher, r *http.Request) {
			sse(w, fl, ": connected topics=habits.*\n\n")
			<-r.Context().Done() // then nothing, not even a ping
		},
	}}
	srv := httptest.NewServer(f)
	defer srv.Close()
	cs := testStream(srv.URL, func() string { return "habits.*" })
	cs.Idle = 50 * time.Millisecond
	var mu sync.Mutex
	var errs []error
	cs.OnState = func(s streamState) {
		if !s.Connected {
			mu.Lock()
			errs = append(errs, s.Err)
			mu.Unlock()
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go cs.Run(ctx)
	waitFor(t, "a second connection", func() bool { return len(f.requests()) >= 2 })
	mu.Lock()
	defer mu.Unlock()
	if len(errs) == 0 || errs[0] != errStreamIdle {
		t.Fatalf("errors %v", errs)
	}
}

// When the apps to listen to change, the stream is opened again at once with
// the new topics, going on from where it was.
func TestCoreStreamTopicsChange(t *testing.T) {
	f := &fakeStream{conns: []func(http.ResponseWriter, http.Flusher, *http.Request){
		func(w http.ResponseWriter, fl http.Flusher, r *http.Request) {
			sse(w, fl, ": connected\n\n", "id: 9\ndata: {\"id\":9,\"topic\":\"habits.marked\",\"source\":\"habits\"}\n\n")
			for {
				select {
				case <-r.Context().Done():
					return
				case <-time.After(10 * time.Millisecond):
					sse(w, fl, ": ping\n\n")
				}
			}
		},
	}}
	srv := httptest.NewServer(f)
	defer srv.Close()
	var mu sync.Mutex
	topics := "habits.*"
	cs := testStream(srv.URL, func() string { mu.Lock(); defer mu.Unlock(); return topics })
	cs.Recheck = 20 * time.Millisecond
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go cs.Run(ctx)
	waitFor(t, "the first event", func() bool { return cs.Last() == 9 })
	mu.Lock()
	topics = "habits.*,wardrobe.*"
	mu.Unlock()
	waitFor(t, "a second connection", func() bool { return len(f.requests()) >= 2 })
	r := f.requests()[1]
	if r.URL.Query().Get("topics") != "habits.*,wardrobe.*" || r.Header.Get("Last-Event-ID") != "9" {
		t.Fatalf("second connection: %s, after %q", r.URL.RawQuery, r.Header.Get("Last-Event-ID"))
	}
}

// While Core refuses or is away, tries are spaced out more each time, up to the most.
func TestCoreStreamBacksOff(t *testing.T) {
	var mu sync.Mutex
	var at []time.Time
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		at = append(at, time.Now())
		mu.Unlock()
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer srv.Close()
	cs := testStream(srv.URL, func() string { return "habits.*" })
	cs.MinWait, cs.MaxWait = 10*time.Millisecond, 80*time.Millisecond
	var waits []time.Duration
	var lastErr error
	cs.OnState = func(s streamState) { mu.Lock(); waits = append(waits, s.Wait); lastErr = s.Err; mu.Unlock() }
	ctx, cancel := context.WithCancel(context.Background())
	go cs.Run(ctx)
	waitFor(t, "six tries", func() bool { mu.Lock(); defer mu.Unlock(); return len(at) >= 6 })
	cancel()
	mu.Lock()
	defer mu.Unlock()
	want := []time.Duration{10, 20, 40, 80, 80}
	for i, w := range want {
		if waits[i] != w*time.Millisecond {
			t.Fatalf("waits %v", waits)
		}
	}
	if lastErr == nil || !strings.Contains(lastErr.Error(), "503") {
		t.Fatalf("error %v", lastErr)
	}
}

// Without a token yet (not registered), it waits instead of calling Core.
func TestCoreStreamWaitsForToken(t *testing.T) {
	f := &fakeStream{}
	srv := httptest.NewServer(f)
	defer srv.Close()
	cs := testStream(srv.URL, func() string { return "habits.*" })
	var mu sync.Mutex
	tok := ""
	cs.Token = func() string { mu.Lock(); defer mu.Unlock(); return tok }
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go cs.Run(ctx)
	time.Sleep(50 * time.Millisecond)
	if n := len(f.requests()); n != 0 {
		t.Fatalf("called Core %d times without a token", n)
	}
	mu.Lock()
	tok = "pca_day"
	mu.Unlock()
	waitFor(t, "a connection", func() bool { return len(f.requests()) > 0 })
}
