package server

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
	"github.com/abjelosevic88/pocket-homelab-day/internal/store"
)

const fakeSetup = "https://ai.test/settings/app-defaults#api-key"

// keyEnv: Pocket Core (links on) and Pocket AI in one fake, which refuses
// background requests until hasKey, plus a notification route that keeps
// what it was sent.
type keyEnv struct {
	t      *testing.T
	s      *Server
	ts     *httptest.Server
	st     *store.Store
	u      *store.User
	tok    string
	mu     sync.Mutex
	hasKey bool
	bg     []bool
	pushes []string
}

func (e *keyEnv) calls() []bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return append([]bool(nil), e.bg...)
}

func (e *keyEnv) sent() []string {
	e.mu.Lock()
	defer e.mu.Unlock()
	return append([]string(nil), e.pushes...)
}

func newKeyEnv(t *testing.T) *keyEnv {
	t.Helper()
	e := &keyEnv{t: t}
	var pocket *httptest.Server
	pocket = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		e.mu.Lock()
		hasKey := e.hasKey
		e.mu.Unlock()
		switch r.URL.Path {
		case "/api/v1/links/status":
			_ = json.NewEncoder(w).Encode([]core.LinkState{{App: "ai", Scope: core.InferenceScope, State: "on", On: true}})
		case "/api/v1/links/token":
			_ = json.NewEncoder(w).Encode(core.LinkToken{AccessToken: "tok", ExpiresIn: 60, App: "ai", URL: pocket.URL})
		case "/api/v1/inference/models":
			_ = json.NewEncoder(w).Encode(map[string]any{"models": []any{}, "api_key": hasKey, "setup_url": fakeSetup})
		case "/api/v1/inference":
			var in core.InferenceRequest
			_ = json.NewDecoder(r.Body).Decode(&in)
			e.mu.Lock()
			e.bg = append(e.bg, in.Background)
			e.mu.Unlock()
			if in.Background && !hasKey {
				w.WriteHeader(http.StatusForbidden)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": "Add an API key in Pocket AI.", "code": "api_key_required", "setup_url": fakeSetup})
				return
			}
			text := "What did the lake look like this morning?"
			if in.JSON {
				text = `{"title":"A week by the lake","text":"You went to the lake."}`
			}
			_ = json.NewEncoder(w).Encode(core.InferenceReply{Text: text, Model: "sonnet"})
		default:
			io.WriteString(w, `{}`)
		}
	}))
	t.Cleanup(pocket.Close)
	push := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		e.mu.Lock()
		e.pushes = append(e.pushes, string(b))
		e.mu.Unlock()
	}))
	t.Cleanup(push.Close)

	dir := t.TempDir()
	cfg := testConfig(dir)
	cfg.CoreURL = pocket.URL
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	st, err := store.Open(cfg.DBPath, log)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	e.st = st
	e.s = New(cfg, st, log, nil)
	e.ts = httptest.NewServer(e.s.Router())
	t.Cleanup(e.ts.Close)

	ctx := context.Background()
	e.u = &store.User{Email: "owner@x", Name: "Owner", Role: "admin"}
	if err := st.CreateUser(ctx, e.u); err != nil {
		t.Fatal(err)
	}
	e.tok, _, _ = st.CreateAPIToken(ctx, e.u.ID, "owner")
	today := store.Today()
	_ = st.PutFact(ctx, e.u.ID, &store.Fact{Date: today, Source: "immich", Payload: json.RawMessage(`{"count":7}`), Headline: 7, Summary: "7 photos at the lake"})
	_ = st.PutFact(ctx, e.u.ID, &store.Fact{Date: today, Source: "dawarich", Payload: json.RawMessage(`{"count":3}`), Headline: 3, Summary: "3 stops, 12 km"})
	s, _ := st.GetSettings(ctx, e.u.ID)
	s.NotifyURL, s.NotifyFormat = push.URL, "json"
	s.AIQuestion, s.AIWeeklyStory, s.AIProvider, s.AIKey = true, true, "auto", ""
	s.Prompt = "How was today?"
	if err := st.SaveSettings(ctx, e.u.ID, s); err != nil {
		t.Fatal(err)
	}
	return e
}

func (e *keyEnv) get(path string) map[string]any {
	e.t.Helper()
	req, _ := http.NewRequest("GET", e.ts.URL+"/api/v1"+path, nil)
	req.Header.Set("Authorization", "Bearer "+e.tok)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	var out map[string]any
	b, _ := io.ReadAll(res.Body)
	if err := json.Unmarshal(b, &out); err != nil || res.StatusCode != 200 {
		e.t.Fatalf("GET %s: %d %s", path, res.StatusCode, b)
	}
	return out
}

// The evening push's question is the app's own work: marked background, and
// without an API key in Pocket AI the push still goes out, with the plain
// prompt, and a notice is kept. "Send now" and the day page ask as the person.
func TestEveningQuestionNeedsAPIKey(t *testing.T) {
	e := newKeyEnv(t)
	ctx := context.Background()

	n, err := e.s.sendEvening(ctx, e.u, false)
	if err != nil || n != 1 {
		t.Fatalf("evening push: %d %v", n, err)
	}
	if c := e.calls(); len(c) != 1 || !c[0] {
		t.Fatalf("the evening's question must be background: %v", c)
	}
	p := e.sent()
	if len(p) != 1 || !strings.Contains(p[0], "How was today?") || strings.Contains(p[0], "lake look like") {
		t.Fatalf("push without the AI question: %v", p)
	}
	k := e.get("/ai/key")
	if k["pocket"] != true || k["api_key"] != false || k["setup_url"] != fakeSetup || k["notice"] == nil {
		t.Fatalf("ai key: %v", k)
	}

	// the person presses "send now": their own request, not marked
	if _, err := e.s.sendEvening(ctx, e.u, true); err != nil {
		t.Fatal(err)
	}
	if c := e.calls(); len(c) != 2 || c[1] {
		t.Fatalf("send now must not be background: %v", c)
	}
	if p := e.sent(); len(p) != 2 || !strings.Contains(p[1], "lake look like") {
		t.Fatalf("send now carries the AI question: %v", p)
	}
	// the day page asks as the person too
	q := e.get("/ai/days/" + store.Today() + "/question?refresh=1")
	if c := e.calls(); len(c) != 3 || c[2] || q["question"] == nil {
		t.Fatalf("day page question: %v %v", c, q)
	}
	// that did not clear the notice: automatic work still needs the key
	if _, has := e.s.keyNotice(ctx, e.u.ID); !has {
		t.Fatal("notice cleared by a person's own request")
	}
}

// The Sunday story is skipped without a key (nothing pushed, nothing stored);
// with a key it is written and the notice goes.
func TestWeeklyStoryNeedsAPIKey(t *testing.T) {
	e := newKeyEnv(t)
	ctx := context.Background()

	_, err := e.s.sendWeeklyStory(ctx, e.u, true)
	if _, ok := core.IsAPIKeyRequired(err); !ok {
		t.Fatalf("weekly story without a key: %v calls %v sent %v", err, e.calls(), e.sent())
	}
	if c := e.calls(); len(c) != 1 || !c[0] {
		t.Fatalf("the Sunday story must be background: %v", c)
	}
	if len(e.sent()) != 0 {
		t.Fatalf("pushed without a story: %v", e.sent())
	}
	if _, has := e.s.keyNotice(ctx, e.u.ID); !has {
		t.Fatal("no notice after the refusal")
	}

	e.mu.Lock()
	e.hasKey = true
	e.mu.Unlock()
	if n, err := e.s.sendWeeklyStory(ctx, e.u, true); err != nil || n != 1 {
		t.Fatalf("weekly story with a key: %d %v", n, err)
	}
	if _, has := e.s.keyNotice(ctx, e.u.ID); has {
		t.Fatal("notice kept after the story went through")
	}
	if k := e.get("/ai/key"); k["api_key"] != true || k["notice"] != nil {
		t.Fatalf("ai key with a key: %v", k)
	}
}
