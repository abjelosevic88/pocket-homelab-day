package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
	"github.com/abjelosevic88/pocket-homelab-day/internal/ai"
)

func (s *Server) inferenceFor(ctx context.Context, uid int64, provider string, directReady bool) (*core.InferenceClient, core.AIStatus) {
	email := ""
	if u, err := s.store.GetUser(ctx, uid); err == nil {
		email = u.Email
	}
	return s.core.SelectAI(ctx, email, provider, directReady)
}

func validAIProvider(v string) bool { return core.ValidAIProvider(v) }

func validPocketModel(v string) bool { return core.ValidInferenceModel(v) }

func (s *Server) handleInferenceModels(w http.ResponseWriter, r *http.Request) {
	// Use the caller's link even while the provider form has unsaved changes.
	c, status := s.inferenceFor(r.Context(), userFrom(r.Context()).ID, "pocket", false)
	if !status.Ready {
		writeErr(w, 503, status.Detail)
		return
	}
	models, err := c.Models(r.Context())
	if err != nil {
		writeErr(w, 502, err.Error())
		return
	}
	writeJSON(w, 200, models)
}

// ---- automatic work and the Anthropic API key ----
//
// The evening push's question and the Sunday story are made by the app by
// itself, so they go to Pocket AI as background requests, which it runs only
// on the person's Anthropic API key. When it refuses, the person gets a
// notice next to those switches (kept in the cache under aikey:<uid>:).

type keyNotice struct {
	Message  string `json:"message"`
	SetupURL string `json:"setup_url"`
	At       string `json:"at"`
}

func keyNoticeKey(uid int64) string { return fmt.Sprintf("aikey:%d:notice", uid) }

func (s *Server) keyNotice(ctx context.Context, uid int64) (keyNotice, bool) {
	var n keyNotice
	v, _, ok := s.store.CacheGet(ctx, keyNoticeKey(uid))
	if !ok || json.Unmarshal([]byte(v), &n) != nil {
		return n, false
	}
	return n, true
}

// keyNeeded records the notice when err is Pocket AI asking for an API key.
func (s *Server) keyNeeded(ctx context.Context, uid int64, err error) bool {
	e, ok := core.IsAPIKeyRequired(err)
	if !ok {
		return false
	}
	b, _ := json.Marshal(keyNotice{Message: e.Message, SetupURL: e.SetupURL, At: time.Now().UTC().Format(time.RFC3339)})
	_ = s.store.CachePut(ctx, keyNoticeKey(uid), string(b))
	return true
}

// keyWorked clears the notice once background work went through Pocket AI.
func (s *Server) keyWorked(ctx context.Context, uid int64, c *ai.Client) {
	if c != nil && c.Pocket != nil {
		if _, had := s.keyNotice(ctx, uid); had {
			_ = s.store.CacheDelete(ctx, keyNoticeKey(uid))
		}
	}
}

// handleAIKey says whether the automatic AI work can run: with Pocket AI,
// whether the person has the API key there (api_key, setup_url), and the last
// refusal (notice).
func (s *Server) handleAIKey(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	u := userFrom(ctx)
	st, _ := s.store.GetSettings(ctx, u.ID)
	out := map[string]any{"pocket": false}
	c := s.aiClient(ctx, u, st)
	notice, has := s.keyNotice(ctx, u.ID)
	if c != nil && c.Pocket != nil {
		out["pocket"] = true
		mctx, cancel := context.WithTimeout(ctx, 10*time.Second)
		models, err := c.Pocket.Models(mctx)
		cancel()
		if err == nil {
			out["api_key"] = models.APIKey
			out["setup_url"] = models.SetupURL
			if models.APIKey && has {
				_ = s.store.CacheDelete(ctx, keyNoticeKey(u.ID))
				has = false
			}
		}
	}
	if has {
		out["notice"] = notice
		if v, _ := out["setup_url"].(string); v == "" {
			out["setup_url"] = notice.SetupURL
		}
	}
	writeJSON(w, http.StatusOK, out)
}
