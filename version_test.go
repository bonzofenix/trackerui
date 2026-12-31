package ui

import (
	"net/http/httptest"
	"runtime/debug"
	"strings"
	"testing"
	"testing/fstest"
)

func fakeBuild(t *testing.T, settings ...debug.BuildSetting) {
	t.Helper()
	old := readBuildInfo
	readBuildInfo = func() (*debug.BuildInfo, bool) { return &debug.BuildInfo{Settings: settings}, true }
	t.Cleanup(func() { readBuildInfo = old })
}

const sha = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678"

func TestVersionShort(t *testing.T) {
	cases := []struct {
		v    Version
		want string
	}{
		{Version{SHA: sha}, "a1b2c3d"},
		{Version{SHA: sha, Dirty: true}, "a1b2c3d-dirty"},
		{Version{}, "dev"},
		{Version{SHA: "abc"}, "abc"},
	}
	for _, c := range cases {
		if got := c.v.Short(); got != c.want {
			t.Errorf("%+v: %q, want %q", c.v, got, c.want)
		}
	}
}

func TestBuildVersionReadsVCSSettings(t *testing.T) {
	fakeBuild(t, debug.BuildSetting{Key: "vcs.revision", Value: sha},
		debug.BuildSetting{Key: "vcs.time", Value: "2026-12-01T10:00:00Z"},
		debug.BuildSetting{Key: "vcs.modified", Value: "true"})
	v := BuildVersion()
	if v.SHA != sha || v.BuiltAt != "2026-12-01T10:00:00Z" || !v.Dirty {
		t.Errorf("got %+v", v)
	}
}

func TestVersionHandlerJSON(t *testing.T) {
	fakeBuild(t, debug.BuildSetting{Key: "vcs.revision", Value: sha},
		debug.BuildSetting{Key: "vcs.time", Value: "2026-12-01T10:00:00Z"})
	rec := httptest.NewRecorder()
	VersionHandler().ServeHTTP(rec, httptest.NewRequest("GET", VersionPath, nil))
	if ct := rec.Header().Get("Content-Type"); ct != "application/json" {
		t.Errorf("content type %q", ct)
	}
	want := `{"sha":"` + sha + `","built_at":"2026-12-01T10:00:00Z"}`
	if got := strings.TrimSpace(rec.Body.String()); got != want {
		t.Errorf("body %s, want %s", got, want)
	}
}

func TestCommitURL(t *testing.T) {
	fakeBuild(t, debug.BuildSetting{Key: "vcs.revision", Value: sha})
	if got, want := (Layout{Repo: "tangotracker"}).CommitURL(), "https://github.com/bonzofenix/tangotracker/commit/"+sha; got != want {
		t.Errorf("got %q want %q", got, want)
	}
	if got := (Layout{}).CommitURL(); got != "" {
		t.Errorf("no Repo should give no link, got %q", got)
	}
}

type pg struct{ Layout Layout }

func renderPage(t *testing.T, l Layout) string {
	t.Helper()
	fs := fstest.MapFS{"templates/home.html": &fstest.MapFile{Data: []byte(`{{define "content"}}<h1>Home</h1>{{end}}`)}}
	r, err := NewRenderer(fs, "templates", nil)
	if err != nil {
		t.Fatal(err)
	}
	var sb strings.Builder
	if err := r.Render(&sb, "home", pg{l}); err != nil {
		t.Fatal(err)
	}
	return sb.String()
}

func TestFooterLinksCommit(t *testing.T) {
	fakeBuild(t, debug.BuildSetting{Key: "vcs.revision", Value: sha}, debug.BuildSetting{Key: "vcs.modified", Value: "true"})
	out := renderPage(t, Layout{Repo: "phototracker"})
	want := `<footer class="ui-version"><a href="https://github.com/bonzofenix/phototracker/commit/` + sha + `" title="` + sha + `" rel="noopener">a1b2c3d-dirty</a></footer>`
	if !strings.Contains(out, want) {
		t.Errorf("footer missing:\n%s", out)
	}
	if strings.Index(out, "ui-version") < strings.Index(out, "</main>") {
		t.Error("footer is not after main")
	}
}

func TestFooterWithoutVCSInfoIsUnlinkedDev(t *testing.T) {
	out := renderPage(t, Layout{Repo: "phototracker"})
	if !strings.Contains(out, `<footer class="ui-version"><span>dev</span></footer>`) {
		t.Errorf("want unlinked dev footer:\n%s", out)
	}
}
