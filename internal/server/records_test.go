package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
	"github.com/abjelosevic88/pocket-homelab-day/internal/store"
)

// TestRecordsContract: the pocket:records route lists the person's days,
// moments and pins cut down to the allowlist, nobody else's, never the words
// (highlight, text, a moment's line, a pin's title or picture) nor the other
// apps' facts; and the scope reaches that route only. With RECORDS_FIXTURE
// set it writes the answer there (Pocket Insights' fixture; invented data
// only).
func TestRecordsContract(t *testing.T) {
	e := newLinkEnv(t, false)
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/auth/introspect" {
			_ = json.NewEncoder(w).Encode(map[string]any{})
			return
		}
		var in struct{ Token string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		scope := map[string]string{"pcx_records": core.ScopeRecords, "pcx_export": core.ScopeMoveExport}[in.Token]
		if scope == "" {
			_ = json.NewEncoder(w).Encode(map[string]any{"active": false})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"active": true, "kind": "delegated", "scope": scope, "audience": "day", "iss": "https://core.test",
			"exp":  time.Now().Add(time.Hour).Unix(),
			"user": map[string]any{"sub": "sub-owner", "email": "owner@x", "name": "owner"},
		})
	}))
	t.Cleanup(fake.Close)
	e.s.core = core.New(fake.URL, core.Options{DB: e.st.DB})
	ctx := context.Background()

	for _, en := range []*store.Entry{
		{UserID: e.owner.ID, Date: "2026-11-29", Highlight: "SECRET-HIGHLIGHT lake walk", Text: "SECRET-TEXT we walked around the lake", Mood: 5, Tags: "family, outdoors", Pinned: true},
		{UserID: e.owner.ID, Date: "2026-11-30", Highlight: "", Text: "SECRET-TEXT long day", Mood: 2},
		{UserID: e.member.ID, Date: "2026-11-29", Highlight: "member private day", Mood: 1},
	} {
		if err := e.st.UpsertEntry(ctx, en); err != nil {
			t.Fatal(err)
		}
	}
	for _, m := range []*store.Moment{
		{UserID: e.owner.ID, Date: "2026-11-29", Time: "09:15", Text: "SECRET-MOMENT coffee with M.", Kind: "thanks"},
		{UserID: e.owner.ID, Date: "2026-11-29", Time: "17:40", Text: "SECRET-MOMENT finished the deck", Kind: "win"},
		{UserID: e.member.ID, Date: "2026-11-29", Time: "10:00", Text: "member private moment", Kind: "note"},
	} {
		if err := e.st.CreateMoment(ctx, m); err != nil {
			t.Fatal(err)
		}
	}
	if err := e.st.CreatePin(ctx, &store.Pin{UserID: e.owner.ID, Date: "2026-11-29", Source: "photos", Ref: "asset-81", Title: "SECRET-PIN Lake", Subtitle: "SECRET-SUB", Image: "/api/v1/img/SECRET-IMG"}); err != nil {
		t.Fatal(err)
	}
	if err := e.st.CreatePin(ctx, &store.Pin{UserID: e.member.ID, Date: "2026-11-29", Source: "music", Ref: "member-pin", Title: "member private pin"}); err != nil {
		t.Fatal(err)
	}

	code, body := e.do("pcx_records", "GET", "/pocket/records", nil)
	if code != 200 {
		t.Fatalf("records: %d %s", code, body)
	}
	var ans core.RecordList
	if err := json.Unmarshal([]byte(body), &ans); err != nil {
		t.Fatal(err)
	}
	if ans.Format != "pocket-records/1" || !ans.Filtered || !ans.Full || ans.Meta["schema_version"] != "1" || ans.Meta["app"] != "pocket-day" {
		t.Fatalf("header: %s", body)
	}
	seen, count := map[string]map[string]bool{}, map[string]int{}
	var first map[string]any
	for _, c := range ans.Changes {
		if seen[c.Kind] == nil {
			seen[c.Kind] = map[string]bool{}
		}
		count[c.Kind]++
		for _, p := range core.RecordPaths(c.Record) {
			seen[c.Kind][p] = true
		}
		if rec := c.Record.(map[string]any); c.Kind == "day" && rec["date"] == "2026-11-29" {
			first = rec
		}
	}
	if count["day"] != 2 || count["moment"] != 2 || count["pin"] != 1 {
		t.Fatalf("counts %v: %s", count, body)
	}
	for kind, fields := range records.Contract() {
		for _, f := range fields {
			if !seen[kind][f] {
				t.Errorf("listed field %s.%s is in no record", kind, f)
			}
		}
	}
	for _, bad := range []string{"member", "SECRET", "lake", "coffee", `"highlight"`, `"text"`, `"title"`, `"subtitle"`, `"image"`, `"user_id"`, `"facts"`} {
		if strings.Contains(body, bad) {
			t.Errorf("%q crossed: %s", bad, body)
		}
	}
	if first["mood"] != float64(5) || first["words"] != float64(9) || first["moments"] != float64(2) || first["pinned"] != true {
		t.Errorf("day %v", first)
	}

	// pocket:records reaches the records route and nothing else
	for _, p := range []string{"/export.json", "/export.md", "/pocket/portable", "/days/2026-11-29", "/settings"} {
		if code, _ := e.do("pcx_records", "GET", p, nil); code != http.StatusForbidden {
			t.Errorf("pocket:records GET %s: %d", p, code)
		}
	}
	if code, _ := e.do("pcx_records", "PUT", "/days/2026-11-29", map[string]any{"mood": 1}); code != http.StatusForbidden {
		t.Errorf("pocket:records PUT: %d", code)
	}
	// move:export does not reach the records route (but still the export)
	if code, _ := e.do("pcx_export", "GET", "/pocket/records", nil); code != http.StatusForbidden {
		t.Errorf("move:export reached records: %d", code)
	}
	if code, _ := e.do("pcx_export", "GET", "/export.json", nil); code != 200 {
		t.Errorf("move:export export: %d", code)
	}

	if p := os.Getenv("RECORDS_FIXTURE"); p != "" {
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}
