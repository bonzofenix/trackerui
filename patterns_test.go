package ui_test

import (
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strconv"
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
	if strings.Contains(render(t, "home", pageData{}), `class="topbar-back"`) {
		t.Error("back link rendered without Layout.Back")
	}
	out := render(t, "home", pageData{Layout: ui.Layout{Back: "/items"}})
	back := strings.Index(out, `<a class="topbar-back" href="/items" aria-label="Back">`)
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
		if !strings.HasPrefix(svg, `<svg class="ui-icon"`) || !strings.Contains(svg, `aria-hidden="true"`) ||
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
		".btn-icon {", ".topbar-back", ".ui-menu-items", // actions
		".ui-list {", ".ui-item {", ".ui-item-end", ".ui-head {", ".ui-filters {", // CRUD list
		".ui-form {", ".ui-field {", ".ui-form-actions", ".ui-form-error", "input.ui-inline-edit", // CRUD form
		".ui-more {", ".ui-gallery {", // lists that grow
		".ui-deck-card {", ".ui-deck-card[hidden]", `.ui-deck-card[data-ui-lean="right"]`, ".ui-deck-btn {", // triage
		".ui-sheet {", ".ui-sheet::backdrop", ".ui-toast {", // overlays
	} {
		if !strings.Contains(css, want) {
			t.Errorf("stylesheet is missing %q", want)
		}
	}
}

func TestPatternNamesAreNamespaced(t *testing.T) {
	// Regression: v0.2 first shipped .list, .item, .form, .sheet, .deck-card,
	// data-deck... -- names the apps already use (phototracker's own swipe deck
	// is .deck-card + data-deck-*). Loading the shared sheet and script would
	// have restyled their markup and disabled their buttons. Everything added
	// after the base components is ui-, btn- or topbar- prefixed.
	css := cssText(t)
	a := strings.Index(css, "/* ---- Icons and icon buttons")
	b := strings.Index(css, "/* ---- Motion")
	if a < 0 || b < a {
		t.Fatal("pattern section markers moved")
	}
	section := regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(css[a:b], "")
	for _, m := range regexp.MustCompile(`\.([a-z][a-z0-9-]*)`).FindAllStringSubmatch(section, -1) {
		n := m[1]
		if !strings.HasPrefix(n, "ui-") && !strings.HasPrefix(n, "btn-") && !strings.HasPrefix(n, "topbar") &&
			n != "behind" && n != "leaving" && n != "yes" && n != "no" && n != "minor" && n != "done" &&
			n != "ok" && n != "danger" && n != "invalid" && n != "accent" && n != "slot" &&
			// The base components, named as context (.ui-reveal-row .btn), not defined here.
			n != "warn" && n != "btn" && n != "chip" && n != "badge" && n != "idle" && n != "stat" && n != "v" &&
			n != "container" { // the layout's <main>: a chat page (v0.10) lays it out
			t.Errorf("pattern class .%s is not namespaced", n)
		}
	}
	js, _ := ui.JS()
	for _, m := range regexp.MustCompile(`data-([a-z-]+)`).FindAllStringSubmatch(string(js), -1) {
		if !strings.HasPrefix(m[1], "ui-") {
			t.Errorf("ui.js uses data-%s; hooks must be data-ui-*", m[1])
		}
	}
}

func TestDeckCardHiddenBeatsItsDisplay(t *testing.T) {
	// Regression: .deck-card sets display:flex, which outranks the browser's
	// [hidden] rule, so every queued card painted and the LAST one sat on top.
	css := cssText(t)
	i := strings.Index(css, ".ui-deck-card[hidden] { display: none; }")
	if i < 0 || i < strings.Index(css, ".ui-deck-card {") {
		t.Error(".ui-deck-card[hidden] must set display:none after .ui-deck-card")
	}
}

func TestBasePrefixesTheSharedAssets(t *testing.T) {
	// Behind tailscale serve at /3d the proxy strips the prefix, so the app
	// sees "/" but the browser must ask for "/3d/static/ui.css".
	out := render(t, "home", pageData{Layout: ui.Layout{Base: "/3d", Icon: "/3d/icon.png"}})
	for _, want := range []string{`href="/3d/static/ui.css?v=`, `src="/3d/static/ui.js?v=`, `href="/3d/manifest.webmanifest"`} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %s", want)
		}
	}
	if strings.Contains(render(t, "home", pageData{}), `"//static`) {
		t.Error("empty Base must not produce a protocol-relative URL")
	}
}

func TestDisabledButtonLooksDisabled(t *testing.T) {
	// Regression: a disabled .btn kept the violet fill at full strength, so
	// "Imprimir" looked pressable while the printer was busy. Since v0.4 it
	// keeps its colour (phototracker's Like stays violet with nothing
	// selected) but is dimmed, and gets no hover lift.
	css := cssText(t)
	m := regexp.MustCompile(`(?s)\.btn:disabled, \.btn\[aria-disabled="true"\] \{(.*?)\}`).FindStringSubmatch(css)
	if m == nil {
		t.Fatal("no .btn:disabled rule")
	}
	for _, want := range []string{"opacity: 0.5", "cursor: not-allowed", "box-shadow: none"} {
		if !strings.Contains(m[1], want) {
			t.Errorf(".btn:disabled lacks %q", want)
		}
	}
	if !strings.Contains(css, `.btn:where(:not(:disabled, [aria-disabled="true"])):hover {`) {
		t.Error(".btn:hover must skip a disabled button (and stay at .btn:hover's specificity)")
	}
	if regexp.MustCompile(`(?m)^\.btn:hover`).MatchString(css) {
		t.Error("an unguarded .btn:hover lifts a disabled button")
	}
}

func TestButtonsHavePhototrackersLook(t *testing.T) {
	// Alan chose phototracker's buttons for the family (v0.4): .btn condensed
	// uppercase like the headings, .btn-sm compact in the body face.
	css := cssText(t)
	btn := regexp.MustCompile(`(?s)\n\.btn \{(.*?)\n\}`).FindStringSubmatch(css)
	if btn == nil {
		t.Fatal("no .btn rule")
	}
	for _, want := range []string{"font-family: var(--font-head)", "text-transform: uppercase", "min-height: 44px"} {
		if !strings.Contains(btn[1], want) {
			t.Errorf(".btn lacks %q", want)
		}
	}
	sm := regexp.MustCompile(`\.btn-sm \{ min-height: 32px;[^}]*\}`).FindString(css)
	for _, want := range []string{"font-family: var(--font-body)", "text-transform: none", "font-size: 0.8rem", "letter-spacing: 0.02em"} {
		if !strings.Contains(sm, want) {
			t.Errorf(".btn-sm lacks %q", want)
		}
	}
}

func TestLoadMoreTellsThePage(t *testing.T) {
	// tangotracker wires thumbnail hover on tiles that load-more appends, so
	// the page has to hear about them, with the new nodes, like ui:sorted.
	js, _ := ui.JS()
	for _, want := range []string{"new CustomEvent('ui:loaded'", "detail: {nodes: added"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("ui.js lacks %q", want)
		}
	}
}

func TestIconsTheAppsDrewThemselves(t *testing.T) {
	// videotracker drew these locally and tangotracker lacked download.
	for _, name := range []string{"download", "shuffle", "refresh", "eye-off", "star", "play", "alert", "select"} {
		if ui.Icon(name) == "" {
			t.Errorf("no %q icon", name)
		}
	}
}

func TestFilterChipsDoNotShrink(t *testing.T) {
	// Regression: in a row wider than the phone, flex shrank each chip and cut its label ("150 '").
	css := cssText(t)
	if !strings.Contains(css, ".ui-filters > * { flex: none;") {
		t.Error(".ui-filters children must not shrink")
	}
	if !strings.Contains(css, `.chip[aria-current]:not([aria-current="false"])`) {
		t.Error(`a chip with aria-current="true" (not only "page") must look current`)
	}
}

func TestTagsKeepTheirSizeOnTouch(t *testing.T) {
	// Regression: on a phone a.tag grew into a 44px grey box, so a row of tag
	// links read as big buttons and their counts ran into the label.
	css := cssText(t)
	if strings.Contains(css, "a.tag { display: inline-flex; align-items: center; min-height: 44px;") {
		t.Error("a.tag must not become a 44px box on touch; grow its tap area instead")
	}
	for _, want := range []string{"a.tag::after", ".tag .tag-x {", `input[type="search"] { -webkit-appearance: none;`, ".ui-search {", `.btn-icon[aria-pressed="true"]`} {
		if !strings.Contains(css, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
}

func TestBusySubmit(t *testing.T) {
	js, _ := ui.JS()
	if !strings.Contains(string(js), "button[data-ui-busy]") {
		t.Error("ui.js lacks the data-ui-busy double-submit guard")
	}
}

func TestSortTellsThePageAndRebinds(t *testing.T) {
	// A page that swaps its list in after a change (booktracker's ⇧) must be
	// able to make the new list sortable, and to refresh what depends on the
	// order once a drag is saved.
	js, _ := ui.JS()
	for _, want := range []string{"new CustomEvent('ui:sorted'", "api.sort = Sort", "list.uiSort = true"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("ui.js lacks %q", want)
		}
	}
}

func TestSectionHeadingsAreNotFlush(t *testing.T) {
	// Regression: a <h2> right after a form's Save button sat flush against it.
	if !strings.Contains(cssText(t), "* + h2, * + h3 { margin-top: var(--s6); }") {
		t.Error("a heading after content needs margin-top")
	}
}

func TestSearchBoxInTheTopBar(t *testing.T) {
	out := render(t, "other", pageData{Layout: ui.Layout{Search: &ui.Search{
		Action: "/search", Value: "boleo", Placeholder: "Buscar clips…"}}})
	for _, want := range []string{
		`<form class="ui-search ui-search-top" action="/search" method="get" role="search" data-ui-search>`,
		`name="q" value="boleo" placeholder="Buscar clips…"`,
		`aria-label="Buscar clips…"`, // the placeholder names it when Label is empty
		`aria-keyshortcuts="/"`,
		`<svg class="ui-icon"`, // inline, so a CSP needs no img-src data:
	} {
		if !strings.Contains(out, want) {
			t.Errorf("search box lacks %s", want)
		}
	}
	// After the nav, before the slot (the account menu).
	nav, form, slot := strings.Index(out, "</nav>"), strings.Index(out, `data-ui-search`), strings.Index(out, `class="slot"`)
	if !(nav < form && form < slot) {
		t.Errorf("search box must sit between the nav and the slot (nav %d, search %d, slot %d)", nav, form, slot)
	}

	out = render(t, "home", pageData{Layout: ui.Layout{Search: &ui.Search{Action: "/", Param: "buscar", Label: "Buscar"}}})
	if !strings.Contains(out, `name="buscar" value="" placeholder=" "`) || !strings.Contains(out, `aria-label="Buscar"`) {
		t.Error("Param and Label must override q and the placeholder")
	}
}

func TestSearchBoxIsLeftOutWithoutSearch(t *testing.T) {
	// A player page sets no Search; the bar must not carry an empty form.
	if strings.Contains(render(t, "home", pageData{}), "ui-search") {
		t.Error("search box rendered without Layout.Search")
	}
}

func TestSearchBoxFollowsWithBase(t *testing.T) {
	r, err := ui.NewRenderer(testFS(), "templates", nil)
	if err != nil {
		t.Fatal(err)
	}
	h := ui.WithBase("/tango", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		r.Render(w, "home", pageData{Layout: ui.Layout{Search: &ui.Search{Action: "/search"}}})
	}))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/", nil))
	if !strings.Contains(rec.Body.String(), `action="/tango/search"`) {
		t.Error("WithBase did not prefix the search action")
	}
}

func TestDeckV05IsAdditive(t *testing.T) {
	// Apps on v0.4 bump without touching their deck markup: the new hooks are
	// all optional, and the v0.4 ones are still the ones read.
	js, _ := ui.JS()
	for _, want := range []string{
		"[data-ui-deck-stage]", "[data-ui-deck-card]", "data-ui-deck-action", "data-ui-undo", "data-ui-dir",
		"[data-ui-deck-undo]", "data-ui-deck-skip", "a[data-ui-deck-more]", "data-ui-key", // v0.4
		"data-ui-stamp", `data-ui-swipe="' + side`, "data-ui-deck-zoom", "button[data-ui-deck-info]", // v0.5
		"template[data-ui-deck-info]", "form[data-ui-search]",
	} {
		if !strings.Contains(string(js), want) {
			t.Errorf("ui.js lacks %s", want)
		}
	}
	css := cssText(t)
	for _, want := range []string{".ui-deck-stamp {", ".ui-deck-btn:has(> .ui-deck-label)", ".ui-deck-info {",
		".ui-deck-info[hidden] { display: none; }", ".ui-deck-card.ui-zoomed", ".ui-search-top"} {
		if !strings.Contains(css, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
}

func TestDeckMotionIsShortAndOptional(t *testing.T) {
	// Every deck transition is at most 250ms, and reduced motion turns them off.
	js, _ := ui.JS()
	for _, m := range regexp.MustCompile(`\.(\d+)s ease`).FindAllStringSubmatch(string(js), -1) {
		if ms, _ := strconv.Atoi(m[1] + strings.Repeat("0", 3-len(m[1]))); ms > 250 {
			t.Errorf("ui.js animates for %sms", m[1])
		}
	}
	if !strings.Contains(string(js), "reduceMotion ? 'none'") {
		t.Error("zoom ignores prefers-reduced-motion")
	}
	if !strings.Contains(cssText(t), "@media (prefers-reduced-motion: reduce) {\n  * { animation: none !important; transition: none !important; }") {
		t.Error("the reduced-motion rule is gone")
	}
}

func TestLoadMoreSaysWhenItFails(t *testing.T) {
	// Regression (tangotracker): a failed page (network, an expired session's
	// 401 or sign-in redirect) stopped the list with nothing on screen.
	js, _ := ui.JS()
	for _, want := range []string{"new CustomEvent('ui:loaderror'", "reintentar", "link.setAttribute('data-ui-error', '')", "doc.uiRedirected ? 401"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("ui.js lacks %q", want)
		}
	}
	if !strings.Contains(cssText(t), ".ui-more[data-ui-error] {") {
		t.Error("ui.css does not style the failed load-more link")
	}
}

func TestIconsAreOneLineStyle(t *testing.T) {
	// tangotracker's Edit/Download/Delete row mixed solid and line glyphs: every
	// icon here is stroked in currentColor and fills nothing.
	for _, name := range ui.IconNames() {
		svg := string(ui.Icon(name))
		if !strings.Contains(svg, `fill="none" stroke="currentColor" stroke-width="2"`) ||
			strings.Count(svg, "fill=") != 1 {
			t.Errorf("icon %q is not a line icon", name)
		}
	}
	for _, name := range []string{"edit", "trash", "download"} {
		if ui.Icon(name) == "" {
			t.Errorf("no %q icon", name)
		}
	}
}
