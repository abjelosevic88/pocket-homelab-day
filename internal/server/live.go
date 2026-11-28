package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
	"github.com/abjelosevic88/pocket-homelab-day/internal/store"
)

// ---- live: what happens in the other apps reaches the journal at once ----
//
// The other Pocket apps tell Pocket Core when something happens (a meal
// logged, a habit marked, money spent…). Day keeps one connection open to
// Core's event stream (eventstream.go) and listens to the apps it reads as
// sources. When one of them says something changed for a person, Day pulls
// that source again for that person and that day, a few seconds later so a
// burst of changes is one pull, instead of waiting for the 30-minute refresh.
// When what it stored for the day changed, the person's open tabs hear about
// it (GET /api/v1/live) and the day on screen reloads in place.
//
// Per person, strictly: Core only sends Day the events of people whose link
// lets Day read them, each names its person (user_email, owner_email or
// user), and an event that names nobody or two different people is dropped.
// The pull uses that person's own sources, and the tab message, sent only to
// that person's tabs, says just which day and which of their sources changed:
// never anything from the event itself.
//
// Without Pocket Core, without the link, or while the stream is down,
// nothing changes: the 30-minute refresh carries on as before.

// liveReason is why Day asks for the events of every app, shown in Pocket Core.
const liveReason = "Refresh your journal as soon as something happens in your apps, instead of every 30 minutes"

// livePath is the tabs' own stream; it is left out of the request timeout and compression.
const livePath = "/api/v1/live"

var (
	liveDebounce = 3 * time.Second  // a burst of changes becomes one pull
	liveRetry    = 5 * time.Second  // a pull of that day already running: try again after
	livePing     = 25 * time.Second // keeps the tabs' connections open through proxies
	livePerson   = 5 * time.Minute  // how often a tab's sign-in is checked again
	liveTabsMax  = 20               // open tabs per person
	liveSaveGap  = 10 * time.Second // how often the resume point is written down
)

const liveLastKey = "live:last_event_id"

// liveKey is one person's day to pull again.
type liveKey struct {
	user int64
	date string
}

// liveState is the live part of the server.
type liveState struct {
	mu        sync.Mutex
	queue     map[liveKey]map[string]bool // sources to pull again, per person and day
	apps      map[string]bool             // apps listened to: grows, so a Core hiccup does not reconnect twice
	connected bool
	warned    bool // the stream's trouble was logged once since it last worked
	saved     time.Time
	stream    *coreStream
	done      <-chan struct{} // closed when the server stops (the tabs' streams end then)

	hub liveHub
}

// ---- which source an event is about ----

// liveSources maps an app's slug in Pocket Core to the Day source it feeds:
// the Pocket app sources (Pocket Money is "firefly", Pocket Contacts
// "birthdays"), and the six apps that feed a source of another name.
var liveSources = sync.OnceValue(func() map[string]string {
	out := map[string]string{}
	for name, ps := range pocketSources {
		out[ps.slug] = name
	}
	out[movementApp.slug] = "dawarich"
	out[musicApp.slug] = "maloja"
	out[audiobooksApp.slug] = "audiobookshelf"
	out[requestsApp.slug] = "jellyseerr"
	out[watchApp.slug] = "jellystat"
	out[weatherApp.slug] = "weather"
	return out
})

// liveSourceFor is the source an app's events refresh ("" = none): one of
// the above, or the app itself when it brings its own day (discovered.go).
func liveSourceFor(app string) string {
	if n, ok := liveSources()[app]; ok {
		return n
	}
	if discoverable(app) {
		return app
	}
	return ""
}

// liveTopics is what Day listens to: "<app>.*" for every app it reads, the
// ones written out here and the ones anybody on the box has discovered.
func (s *Server) liveTopics(ctx context.Context) string {
	s.live.mu.Lock()
	if s.live.apps == nil {
		s.live.apps = map[string]bool{}
		for slug := range liveSources() {
			s.live.apps[slug] = true
		}
	}
	s.live.mu.Unlock()
	users, _ := s.store.ListUsers(ctx)
	found := []string{}
	for i := range users {
		for _, d := range s.discovered(ctx, &users[i]) {
			found = append(found, d.name)
		}
	}
	s.live.mu.Lock()
	defer s.live.mu.Unlock()
	for _, n := range found {
		s.live.apps[n] = true
	}
	topics := make([]string, 0, len(s.live.apps))
	for slug := range s.live.apps {
		topics = append(topics, slug+".*")
	}
	sort.Strings(topics)
	return strings.Join(topics, ",")
}

// listensTo reports whether an app is one Day reads: written out here, or
// found as an app that brings its own day.
func (s *Server) listensTo(app string) bool {
	if _, ok := liveSources()[app]; ok {
		return true
	}
	s.live.mu.Lock()
	defer s.live.mu.Unlock()
	return s.live.apps[app]
}

// eventPerson is the email an event names, lower-cased: "" when it names
// nobody, or two different people (Core reads the same three fields).
func eventPerson(payload json.RawMessage) string {
	var p map[string]json.RawMessage
	if json.Unmarshal(payload, &p) != nil {
		return ""
	}
	email := ""
	for _, k := range []string{"user_email", "owner_email", "user"} {
		var v string
		if json.Unmarshal(p[k], &v) != nil {
			continue
		}
		if v = strings.ToLower(strings.TrimSpace(v)); v == "" {
			continue
		}
		if email != "" && email != v {
			return ""
		}
		email = v
	}
	return email
}

// eventDayKeys and eventTimeKeys are where apps put the day a thing happened
// on: a date ("2026-11-28") or a moment (RFC 3339), read in this order.
var (
	eventDayKeys  = []string{"date", "day"}
	eventTimeKeys = []string{"occurred_at", "recorded_at", "started_at", "completed_at", "finished_at", "taken_at", "logged_at"}
)

// eventDate is the day an event is about, in the box's time zone: from the
// payload when it says, else the day it was published. A day that has not
// come yet (a payment planned, a warning for tomorrow) refreshes today: what
// today's page shows about what is coming.
func eventDate(e core.Event, loc *time.Location, today string) string {
	var p map[string]json.RawMessage
	_ = json.Unmarshal(e.Payload, &p)
	d := ""
	for _, k := range append(append([]string{}, eventDayKeys...), eventTimeKeys...) {
		var v string
		if json.Unmarshal(p[k], &v) != nil {
			continue
		}
		if d = localDate(v, loc); d != "" {
			break
		}
	}
	if d == "" {
		d = localDate(e.CreatedAt, loc)
	}
	if d == "" || d > today {
		d = today
	}
	return d
}

// localDate reads a date or a moment as a day in loc ("" when it is neither).
func localDate(v string, loc *time.Location) string {
	v = strings.TrimSpace(v)
	if t, err := time.Parse(time.RFC3339Nano, v); err == nil {
		return t.In(loc).Format("2006-01-02")
	}
	if len(v) >= 10 {
		if _, err := time.Parse("2006-01-02", v[:10]); err == nil {
			return v[:10]
		}
	}
	return ""
}

// userByEmail finds the account an event names, whatever the case.
func (s *Server) userByEmail(ctx context.Context, email string) *store.User {
	if u, err := s.store.GetUserByEmail(ctx, email); err == nil {
		return u
	}
	users, _ := s.store.ListUsers(ctx)
	for i := range users {
		if strings.EqualFold(users[i].Email, email) {
			return &users[i]
		}
	}
	return nil
}

// onCoreEvent queues the pull an event asks for, if it is about a source and a person here.
func (s *Server) onCoreEvent(ctx context.Context, e core.Event) {
	defer s.saveLiveLast(ctx, false)
	name := liveSourceFor(e.Source)
	if name == "" || !strings.HasPrefix(e.Topic, e.Source+".") || !s.listensTo(e.Source) {
		return // not an app Day reads, or not the app's own event
	}
	email := eventPerson(e.Payload)
	if email == "" {
		return // whose day it is cannot be told: nobody's is touched
	}
	u := s.userByEmail(ctx, email)
	if u == nil {
		return
	}
	date := eventDate(e, time.Now().Location(), store.Today())
	s.log.Debug("pocket core event", "id", e.ID, "topic", e.Topic, "user", u.ID, "date", date, "source", name)
	s.queueLive(u.ID, date, name)
}

// queueLive schedules one source of one person's day; the first of a burst starts the timer.
func (s *Server) queueLive(user int64, date, source string) {
	s.live.mu.Lock()
	defer s.live.mu.Unlock()
	if s.live.queue == nil {
		s.live.queue = map[liveKey]map[string]bool{}
	}
	first := len(s.live.queue) == 0
	k := liveKey{user, date}
	if s.live.queue[k] == nil {
		s.live.queue[k] = map[string]bool{}
	}
	s.live.queue[k][source] = true
	if first {
		time.AfterFunc(liveDebounce, s.flushLive)
	}
}

// takeLive empties the queue.
func (s *Server) takeLive() map[liveKey][]string {
	s.live.mu.Lock()
	defer s.live.mu.Unlock()
	out := make(map[liveKey][]string, len(s.live.queue))
	for k, srcs := range s.live.queue {
		names := make([]string, 0, len(srcs))
		for n := range srcs {
			names = append(names, n)
		}
		sort.Strings(names)
		out[k] = names
	}
	s.live.queue = map[liveKey]map[string]bool{}
	return out
}

func (s *Server) flushLive() {
	ctx := context.Background()
	for k, names := range s.takeLive() {
		changed := s.refreshSources(ctx, k.user, k.date, names)
		if len(changed) > 0 {
			s.live.hub.publish(k.user, liveMsg{Date: k.date, Sources: changed})
		}
		s.log.Info("pocket core event: day pulled again", "user", k.user, "date", k.date, "sources", strings.Join(names, ","), "changed", strings.Join(changed, ","))
	}
}

// refreshSources pulls some sources of one person's day again and says which
// of them now read differently. Only sources the person has on are pulled
// (pullDayOnly asks their own settings), with their own accounts.
func (s *Server) refreshSources(ctx context.Context, user int64, date string, names []string) []string {
	before, _ := s.store.FactsForDay(ctx, user, date)
	for try := 0; try < 5; try++ {
		// a pull of the day already running may have read the old state: try again shortly
		if _, ran := s.pullDayOnly(ctx, user, date, true, names); ran {
			break
		}
		time.Sleep(liveRetry)
	}
	after, _ := s.store.FactsForDay(ctx, user, date)
	changed := []string{}
	for _, n := range names {
		a, ok := after[n]
		if !ok {
			continue
		}
		b, had := before[n]
		if !had || string(a.Payload) != string(b.Payload) || a.Headline != b.Headline || a.Summary != b.Summary || a.Error != b.Error {
			changed = append(changed, n)
		}
	}
	return changed
}

// ---- the stream from Pocket Core ----

// liveLoop keeps Day listening to Pocket Core until the server stops.
func (s *Server) liveLoop(ctx context.Context) {
	cs := &coreStream{
		Base: s.core.BaseURL, Token: s.core.Token, Topics: s.liveTopics, UserAgent: s.cfg.UserAgent,
		Client:  &http.Client{},
		OnEvent: func(e core.Event) { s.onCoreEvent(ctx, e) },
		OnState: s.liveStateChanged,
		Idle:    70 * time.Second, Recheck: 10 * time.Minute, MinWait: 2 * time.Second, MaxWait: 5 * time.Minute,
	}
	// go on after what was seen before a restart; the first time, from now on
	if v, _, ok := s.store.CacheGet(ctx, liveLastKey); ok {
		id, _ := strconv.ParseInt(v, 10, 64)
		cs.SetLast(id)
	}
	s.live.mu.Lock()
	s.live.stream = cs
	s.live.mu.Unlock()
	select { // registration first
	case <-ctx.Done():
		return
	case <-time.After(3 * time.Second):
	}
	cs.Run(ctx)
	s.saveLiveLast(context.Background(), true)
}

// liveStateChanged logs the stream coming and going: trouble once at Warn
// (the 30-minute refresh carries on), then quietly until it works again.
func (s *Server) liveStateChanged(st streamState) {
	s.live.mu.Lock()
	s.live.connected = st.Connected
	warned := s.live.warned
	if st.Connected {
		s.live.warned = false
	} else if !errors.Is(st.Err, errTopicsChanged) && !errors.Is(st.Err, errNoStreamToken) {
		s.live.warned = true
	}
	apps, last := len(s.live.apps), int64(0)
	if s.live.stream != nil {
		last = s.live.stream.Last()
	}
	s.live.mu.Unlock()
	switch {
	case st.Connected:
		s.log.Info("pocket core: event stream connected", "apps", apps, "after", last)
	case errors.Is(st.Err, errTopicsChanged):
		s.log.Info("pocket core: the apps to listen to changed, connecting again")
	case warned || errors.Is(st.Err, errNoStreamToken):
		s.log.Debug("pocket core: event stream still away", "err", st.Err, "retry_in", st.Wait.String())
	default:
		s.log.Warn("pocket core: event stream away, the 30-minute refresh carries on", "err", st.Err, "retry_in", st.Wait.String())
	}
	s.saveLiveLast(context.Background(), true)
}

// saveLiveLast writes down where the stream is, at most every few seconds unless forced.
func (s *Server) saveLiveLast(ctx context.Context, force bool) {
	s.live.mu.Lock()
	cs := s.live.stream
	if cs == nil || cs.Last() == 0 || (!force && time.Since(s.live.saved) < liveSaveGap) {
		s.live.mu.Unlock()
		return
	}
	s.live.saved = time.Now()
	s.live.mu.Unlock()
	_ = s.store.CachePut(ctx, liveLastKey, strconv.FormatInt(cs.Last(), 10))
}

// liveStatus is how the stream stands, for /healthz and Settings → About.
func (s *Server) liveStatus() string {
	if !s.core.Configured() {
		return "off"
	}
	s.live.mu.Lock()
	defer s.live.mu.Unlock()
	if s.live.connected {
		return "connected"
	}
	return "waiting"
}

// ---- the tabs ----

// liveMsg tells a person's tabs that some of their sources read differently
// on a day now. Nothing else: the tab asks for the day again itself.
type liveMsg struct {
	Date    string   `json:"date"`
	Sources []string `json:"sources"`
}

// liveHub is every open tab, by person.
type liveHub struct {
	mu   sync.Mutex
	subs map[int64]map[chan liveMsg]struct{}
}

// subscribe adds a tab of one person; false when they have too many open.
func (h *liveHub) subscribe(user int64) (chan liveMsg, func(), bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.subs == nil {
		h.subs = map[int64]map[chan liveMsg]struct{}{}
	}
	if len(h.subs[user]) >= liveTabsMax {
		return nil, nil, false
	}
	ch := make(chan liveMsg, 16)
	if h.subs[user] == nil {
		h.subs[user] = map[chan liveMsg]struct{}{}
	}
	h.subs[user][ch] = struct{}{}
	return ch, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		delete(h.subs[user], ch)
		if len(h.subs[user]) == 0 {
			delete(h.subs, user)
		}
	}, true
}

// publish tells one person's tabs (and nobody else's); a tab that is behind skips it.
func (h *liveHub) publish(user int64, m liveMsg) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	n := 0
	for ch := range h.subs[user] {
		select {
		case ch <- m:
			n++
		default:
		}
	}
	return n
}

// handleLive is a tab's stream: "day" messages for the signed-in person's
// own days, a ping now and then, and the sign-in checked again every few
// minutes (signed out or another person: the stream ends).
func (s *Server) handleLive(w http.ResponseWriter, r *http.Request) {
	u := userFrom(r.Context())
	fl, ok := w.(http.Flusher)
	if !ok {
		writeErr(w, http.StatusInternalServerError, "streaming unsupported")
		return
	}
	ch, done, ok := s.live.hub.subscribe(u.ID)
	if !ok {
		writeErr(w, http.StatusTooManyRequests, "too many open tabs")
		return
	}
	defer done()
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	fmt.Fprintf(w, "retry: 5000\nevent: hello\ndata: {\"live\":%t}\n\n", s.liveStatus() == "connected")
	fl.Flush()
	ping := time.NewTicker(livePing)
	defer ping.Stop()
	check := time.NewTicker(livePerson)
	defer check.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-s.live.done:
			return
		case m := <-ch:
			b, _ := json.Marshal(m)
			if _, err := fmt.Fprintf(w, "event: day\ndata: %s\n\n", b); err != nil {
				return
			}
			fl.Flush()
		case <-ping.C:
			if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
				return
			}
			fl.Flush()
		case <-check.C:
			if again, err := s.resolveUser(r); err != nil || again == nil || again.ID != u.ID {
				return
			}
		}
	}
}

// exceptLive leaves the tabs' stream out of a middleware (the request
// timeout would cut it, compression would hold it back).
func exceptLive(mw func(http.Handler) http.Handler) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		wrapped := mw(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == livePath {
				next.ServeHTTP(w, r)
				return
			}
			wrapped.ServeHTTP(w, r)
		})
	}
}
