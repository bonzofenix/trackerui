package ui_test

import (
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"

	ui "github.com/bonzofenix/trackerui"
)

func TestSharedScriptLoadsBeforeAppScripts(t *testing.T) {
	// An app script may call window.trackerui.toast, so the shared one has to
	// run first; both are deferred, which keeps document order.
	out := render(t, "home", pageData{Layout: ui.Layout{Scripts: []string{"/static/app.js"}}})
	shared := strings.Index(out, `<script src="/static/ui.js?v=`)
	app := strings.Index(out, `<script src="/static/app.js" defer>`)
	if shared < 0 {
		t.Fatal("shared script not linked")
	}
	if app < shared {
		t.Error("app script loads before the shared one")
	}
	if !regexp.MustCompile(`<script src="/static/ui\.js\?v=\d+" defer></script>`).MatchString(out) {
		t.Error("shared script is not versioned and deferred")
	}
}

func TestStaticHandlerServesTheScript(t *testing.T) {
	srv := httptest.NewServer(ui.StaticHandler())
	defer srv.Close()
	res, err := http.Get(srv.URL + "/static/ui.js")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatalf("GET /static/ui.js = %d", res.StatusCode)
	}
	js, _ := ui.JS()
	if !strings.Contains(string(js), "window.trackerui") {
		t.Error("JS() does not return the shared script")
	}
}

func TestBackLinkOnlyWhenSet(t *testing.T) {
	if strings.Contains(render(t, "home", pageData{}), `class="back"`) {
		t.Error("back link rendered without Layout.Back")
	}
	out := render(t, "home", pageData{Layout: ui.Layout{Back: "/items"}})
	back := strings.Index(out, `<a class="back" href="/items" aria-label="Back">`)
	if back < 0 {
		t.Fatal("back link missing")
	}
	if brand := strings.Index(out, `class="brand"`); brand < back {
		t.Error("back link must come before the wordmark")
	}
}

func TestEveryIconRendersAsDecorativeSVG(t *testing.T) {
	for _, name := range ui.IconNames() {
		svg := string(ui.Icon(name))
		if !strings.HasPrefix(svg, `<svg class="icon"`) || !strings.Contains(svg, `aria-hidden="true"`) ||
			!strings.Contains(svg, `stroke="currentColor"`) {
			t.Errorf("icon %q: %s", name, svg)
		}
	}
	if ui.Icon("no-such-icon") != "" {
		t.Error("unknown icon should render nothing")
	}
}

func TestReadmeDocumentsOnlyRealIcons(t *testing.T) {
	// The README is what an app author (or the review bot) reads; a name it
	// lists that Icon does not know renders as nothing, silently.
	b, err := os.ReadFile("README.md")
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile("(?m)^Icons: (.+)$").FindSubmatch(b)
	if m == nil {
		t.Fatal(`README has no "Icons: ..." line`)
	}
	known := map[string]bool{}
	for _, n := range ui.IconNames() {
		known[n] = true
	}
	listed := regexp.MustCompile("`([a-z-]+)`").FindAllSubmatch(m[1], -1)
	if len(listed) != len(known) {
		t.Errorf("README lists %d icons, Icon knows %d", len(listed), len(known))
	}
	for _, l := range listed {
		if !known[string(l[1])] {
			t.Errorf("README lists unknown icon %q", l[1])
		}
	}
}

func TestStylesheetShipsThePatterns(t *testing.T) {
	css := cssText(t)
	for _, want := range []string{
		".btn-icon {", ".topbar .back", ".menu-items", // actions
		".list {", ".item {", ".item-end", ".head {", ".filters {", // CRUD list
		".form {", ".field {", ".form-actions", ".form-error", "input.inline-edit", // CRUD form
		".load-more {", ".gallery {", // lists that grow
		".deck-card {", ".deck-card[hidden]", `.deck-card[data-lean="right"]`, ".deck-btn {", // triage
		".sheet {", ".sheet::backdrop", ".toast {", // overlays
	} {
		if !strings.Contains(css, want) {
			t.Errorf("stylesheet is missing %q", want)
		}
	}
}

func TestDeckCardHiddenBeatsItsDisplay(t *testing.T) {
	// Regression: .deck-card sets display:flex, which outranks the browser's
	// [hidden] rule, so every queued card painted and the LAST one sat on top.
	css := cssText(t)
	i := strings.Index(css, ".deck-card[hidden] { display: none; }")
	if i < 0 || i < strings.Index(css, ".deck-card {") {
		t.Error(".deck-card[hidden] must set display:none after .deck-card")
	}
}
