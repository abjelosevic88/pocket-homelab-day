package server

import (
	"net/http"
	"strconv"
	"strings"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
)

// Listed fields only (pocket:records, docs/records.md in pocket-homelab-core):
// what a reader that only analyses (Pocket Insights) may read of a person's
// journal. Only what Day keeps of its own is listed: each day's mood, tags,
// pin, word and moment counts; each moment's time and kind; each pin's
// source and the id it has there. The words themselves (the highlight, the
// day's text, a moment's line, a pin's title and picture) never leave the
// app, nor what the other apps knew about a day (the facts: Insights reads
// those apps themselves).

var (
	dayRecordFields    = []string{"id", "date", "mood", "tags[]", "pinned", "origin", "words", "moments", "created_at", "updated_at"}
	momentRecordFields = []string{"id", "date", "time", "kind", "created_at"}
	pinRecordFields    = []string{"id", "date", "source", "ref", "created_at"}
)

// records is the route's declaration; its Kinds are filled per server
// (s.recordsRoute), the package value serves linkAllows and the manifest.
var records = &core.Records{
	Schema: "1",
	Meta: func(*http.Request) (map[string]any, error) {
		return map[string]any{"app": "pocket-day", "version": Version}, nil
	},
	Kinds: []core.RecordKind{{Kind: "day", Fields: dayRecordFields}, {Kind: "moment", Fields: momentRecordFields}, {Kind: "pin", Fields: pinRecordFields}},
}

type dayRecord struct {
	ID        int64    `json:"id"`
	Date      string   `json:"date"`
	Mood      int      `json:"mood"` // 0 unset, 1 rough … 5 great
	Tags      []string `json:"tags"`
	Pinned    bool     `json:"pinned"`
	Origin    string   `json:"origin"` // user | habits
	Words     int      `json:"words"`
	Moments   int      `json:"moments"`
	CreatedAt string   `json:"created_at"`
	UpdatedAt string   `json:"updated_at"`
}

type momentRecord struct {
	ID        int64  `json:"id"`
	Date      string `json:"date"`
	Time      string `json:"time"`
	Kind      string `json:"kind"` // note | win | thanks | idea | event
	CreatedAt string `json:"created_at"`
}

type pinRecord struct {
	ID        int64  `json:"id"`
	Date      string `json:"date"`
	Source    string `json:"source"`
	Ref       string `json:"ref"` // its id in the source
	CreatedAt string `json:"created_at"`
}

// recordsRoute is records with this server's listings.
func (s *Server) recordsRoute() *core.Records {
	rs := *records
	rs.Kinds = []core.RecordKind{
		{Kind: "day", Fields: dayRecordFields, List: s.listDayRecords},
		{Kind: "moment", Fields: momentRecordFields, List: s.listMomentRecords},
		{Kind: "pin", Fields: pinRecordFields, List: s.listPinRecords},
	}
	return &rs
}

// listDayRecords lists the person's written days (the export's entries).
func (s *Server) listDayRecords(r *http.Request) (map[string]any, error) {
	ctx, u := r.Context(), userFrom(r.Context())
	entries, err := s.store.AllEntries(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	moments, err := s.store.ListMoments(ctx, u.ID, "0000-01-01", "9999-12-31", 10000000)
	if err != nil {
		return nil, err
	}
	perDay := map[string]int{}
	for _, m := range moments {
		perDay[m.Date]++
	}
	out := make(map[string]any, len(entries))
	for _, e := range entries {
		tags := []string{}
		for _, t := range strings.Split(e.Tags, ",") {
			if t = strings.TrimSpace(t); t != "" {
				tags = append(tags, t)
			}
		}
		out[strconv.FormatInt(e.ID, 10)] = dayRecord{ID: e.ID, Date: e.Date, Mood: e.Mood, Tags: tags, Pinned: e.Pinned, Origin: e.Origin,
			Words: len(strings.Fields(e.Highlight)) + len(strings.Fields(e.Text)), Moments: perDay[e.Date], CreatedAt: e.CreatedAt, UpdatedAt: e.UpdatedAt}
	}
	return out, nil
}

// listMomentRecords lists the person's moments.
func (s *Server) listMomentRecords(r *http.Request) (map[string]any, error) {
	ctx, u := r.Context(), userFrom(r.Context())
	moments, err := s.store.ListMoments(ctx, u.ID, "0000-01-01", "9999-12-31", 10000000)
	if err != nil {
		return nil, err
	}
	out := make(map[string]any, len(moments))
	for _, m := range moments {
		out[strconv.FormatInt(m.ID, 10)] = momentRecord{ID: m.ID, Date: m.Date, Time: m.Time, Kind: m.Kind, CreatedAt: m.CreatedAt}
	}
	return out, nil
}

// listPinRecords lists what the person pinned to their days.
func (s *Server) listPinRecords(r *http.Request) (map[string]any, error) {
	ctx, u := r.Context(), userFrom(r.Context())
	pins, err := s.store.ListPins(ctx, u.ID, "0000-01-01", "9999-12-31")
	if err != nil {
		return nil, err
	}
	out := make(map[string]any, len(pins))
	for _, p := range pins {
		out[strconv.FormatInt(p.ID, 10)] = pinRecord{ID: p.ID, Date: p.Date, Source: p.Source, Ref: p.Ref, CreatedAt: p.CreatedAt}
	}
	return out, nil
}
