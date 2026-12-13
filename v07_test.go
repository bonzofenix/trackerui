package ui_test

import (
	"math"
	"os"
	"regexp"
	"strings"
	"testing"
	"testing/fstest"

	ui "github.com/bonzofenix/trackerui"
)

func css(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("static/ui.css")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func js(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile("static/ui.js")
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestNavModes(t *testing.T) {
	brand := ui.Brand{Prefix: "FOOD", Suffix: "TRACKER", Href: "/"}
	nav := []ui.NavItem{{Label: "Hoy", Href: "/", Icon: "list", Current: true}, {Label: "Gente", Href: "/people", Icon: "people"}, {Label: "Texto", Href: "/t"}}

	scroll := render(t, "home", pageData{Layout: ui.Layout{Brand: brand, Nav: nav, NavMode: "scroll"}})
	if strings.Contains(scroll, "ui-nav-") || strings.Contains(scroll, "ui-brand") || !strings.Contains(scroll, `<a href="/people">Gente</a>`) {
		t.Error(`NavMode "scroll" is the plain text nav, icons ignored`)
	}

	wrap := render(t, "home", pageData{Layout: ui.Layout{Brand: brand, Nav: nav, NavMode: "wrap"}})
	if !strings.Contains(wrap, `<header class="topbar ui-nav-wrap">`) || strings.Contains(wrap, "ui-brand-short") {
		t.Errorf(`NavMode "wrap": %s`, wrap)
	}

	icons := render(t, "home", pageData{Layout: ui.Layout{Brand: brand, Nav: nav, NavMode: "icons"}})
	for _, want := range []string{
		`<header class="topbar ui-nav-phone-icons ui-has-short">`,
		`<a class="ui-nav-icon ui-nav-both" href="/" title="Hoy" aria-current="page"><svg class="ui-icon"`,
		`<span class="ui-nav-label">Gente</span></a>`,
		`<a href="/t">Texto</a>`,
		`<span class="ui-brand-short" aria-hidden="true">F<span class="accent">T</span></span>`,
	} {
		if !strings.Contains(icons, want) {
			t.Errorf(`NavMode "icons" lacks %s`, want)
		}
	}
	if strings.Contains(icons, `aria-label="Hoy"`) {
		t.Error("an icon-and-label link is named by its text, not an aria-label")
	}

	// A short brand in any mode; split in two, the second half in the accent.
	short := render(t, "home", pageData{Layout: ui.Layout{Brand: ui.Brand{Prefix: "FOOD", Suffix: "TRACKER", Short: "FTR"}, NavMode: "wrap"}})
	if !strings.Contains(short, `<span class="ui-brand-short" aria-hidden="true">FT<span class="accent">R</span></span>`) ||
		!strings.Contains(short, "ui-nav-wrap ui-has-short") {
		t.Errorf("Brand.Short: %s", short)
	}

	// v0.6 apps: icons and no NavMode is the icon nav it was, class for class.
	legacy := render(t, "home", pageData{Layout: ui.Layout{Brand: brand, Nav: nav}})
	if !strings.Contains(legacy, `<header class="topbar ui-nav-icons">`) ||
		!strings.Contains(legacy, `<a class="ui-nav-icon" href="/" aria-label="Hoy" title="Hoy" aria-current="page">`) {
		t.Error("the v0.6 icon nav changed")
	}
}

func TestNavModeStyles(t *testing.T) {
	c := css(t)
	for _, want := range []string{
		`.topbar nav a[aria-current="true"]`, // food's scroll-spy
		`.ui-nav-wrap nav`, `.topbar.ui-nav-wrap { flex-wrap: wrap`,
		`.ui-nav-phone-icons .ui-nav-label`, `.ui-has-short .ui-brand-short`,
	} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
	for _, n := range []string{"upload", "tag", "list", "person", "people", "history", "user", "signout"} {
		if ui.Icon(n) == "" {
			t.Errorf("no %q icon", n)
		}
	}
}

func TestExpandInPlace(t *testing.T) {
	c, j := css(t), js(t)
	for _, want := range []string{`[data-ui-expand] > .ui-item.ui-open`, `.ui-item-panel`, `.ui-chevron`, `.ui-skeleton`, `@keyframes ui-shimmer`} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
	for _, want := range []string{`data-ui-expand`, `ui:expanded`, `ui:collapsed`, `api.expand = Expand`, `data-ui-sort-ignore`, `'open'`} {
		if !strings.Contains(j, want) {
			t.Errorf("ui.js lacks %s", want)
		}
	}
}

func TestFetchForms(t *testing.T) {
	j := js(t)
	for _, want := range []string{
		`form[data-ui-fetch]`, `data-ui-refresh`, `data-ui-toggle-input`, `data-ui-pressed-key`, `data-ui-count`,
		`data-ui-remove`, `ui:posted`, `ui:postfailed`, `ui:refreshed`, `api.refresh = refresh`,
		`'application/json, text/html;q=0.8'`,
	} {
		if !strings.Contains(j, want) {
			t.Errorf("ui.js lacks %s", want)
		}
	}
	if !strings.Contains(css(t), `.btn-icon.ui-fill[aria-pressed="true"] > svg { fill: currentColor; }`) {
		t.Error("a pressed .btn-icon.ui-fill is not drawn solid")
	}
}

type cardPage struct {
	Layout   ui.Layout
	Overlays []ui.Overlay
	Vals     []float64
}

func TestOverlayButtons(t *testing.T) {
	fsys := fstest.MapFS{"templates/m.html": &fstest.MapFile{Data: []byte(
		`{{define "content"}}<div class="ui-overlay">{{template "ui-overlay-btns" .Overlays}}</div>{{end}}`)}}
	r, err := ui.NewRenderer(fsys, "templates", nil)
	if err != nil {
		t.Fatal(err)
	}
	var sb strings.Builder
	err = r.Render(&sb, "m", cardPage{Overlays: []ui.Overlay{
		{Icon: "heart", Label: "Favorito", LabelOn: "Quitar", Action: "/v/7/heart", Toggle: true, Pressed: true,
			Field: "on", Key: "hearted", Tone: "pink", CountSel: "#n", Fields: map[string]string{"back": "list"}},
		{Icon: "download", Label: "Bajar", Href: "/v/7.mp4", Start: true}}})
	if err != nil {
		t.Fatal(err)
	}
	out := sb.String()
	for _, want := range []string{
		`<form method="post" action="/v/7/heart" data-ui-fetch data-ui-pressed-key="hearted" data-ui-count="#n">`,
		`<input type="hidden" name="on" value="0" data-ui-toggle-input="1,0">`,
		`<input type="hidden" name="back" value="list">`,
		`aria-pressed="true" data-ui-label-on="Quitar" data-ui-label-off="Favorito" aria-label="Quitar"`,
		`class="ui-overlay-btn ui-pink"`,
		`<a class="ui-overlay-btn" href="/v/7.mp4" aria-label="Bajar"`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("overlay buttons lack %s\n%s", want, out)
		}
	}
	c := css(t)
	for _, want := range []string{`.ui-clamp-2`, `-webkit-line-clamp: 2`,
		`.ui-overlay-btn[aria-pressed="true"] > svg { fill: currentColor; }`, `.ui-badges-end`} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
	if !strings.Contains(js(t), "ui:previewstart") || !strings.Contains(js(t), "ui:previewend") {
		t.Error("ui.js does not fire the hover events")
	}
}

func TestBar(t *testing.T) {
	got := string(ui.Bar(40, 100, "ok"))
	want := `<div class="ui-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="40"><i class="ok" style="width:40.0%"></i></div>`
	if got != want {
		t.Errorf("Bar = %s", got)
	}
	if g := string(ui.Bar(150, 100, `x" onclick="y`)); !strings.Contains(g, `<i style="width:100.0%">`) || strings.Contains(g, "onclick") {
		t.Errorf("an over-full bar is capped and an unknown tone is not echoed: %s", g)
	}
	if g := string(ui.Bar(5, 0, "")); !strings.Contains(g, `width:100.0%`) && !strings.Contains(g, `width:0.0%`) {
		t.Errorf("zero max: %s", g)
	}
	if g := string(ui.Bar(-3, 10, "")); !strings.Contains(g, "width:0.0%") {
		t.Errorf("a negative value is empty: %s", g)
	}
	seg := string(ui.BarSegments(100, ui.Segment{Value: 30}, ui.Segment{Value: 20, Tone: "ok", Title: `a "b"`}))
	if strings.Count(seg, "<i") != 2 || !strings.Contains(seg, `title="a &#34;b&#34;"`) || !strings.Contains(seg, `width:20.0%`) {
		t.Errorf("segments: %s", seg)
	}
	// reachable from a template
	if out := renderCards2(t, `{{bar 1 4 "warn"}}`); !strings.Contains(out, `<i class="warn" style="width:25.0%">`) {
		t.Errorf("bar is not a template func: %s", out)
	}
}

func renderCards2(t *testing.T, body string) string {
	t.Helper()
	fsys := fstest.MapFS{"templates/m.html": &fstest.MapFile{Data: []byte(`{{define "content"}}` + body + `{{end}}`)}}
	r, err := ui.NewRenderer(fsys, "templates", nil)
	if err != nil {
		t.Fatal(err)
	}
	var sb strings.Builder
	if err := r.Render(&sb, "m", cardPage{Vals: []float64{1, 2}}); err != nil {
		t.Fatal(err)
	}
	return sb.String()
}

func TestSparkline(t *testing.T) {
	s := string(ui.Sparkline([]float64{1, 2, 3}))
	for _, want := range []string{`<svg class="ui-chart ui-spark" viewBox="0 0 120 32" aria-hidden="true"`, `<g class="ui-c1">`,
		`<polyline class="ui-chart-line" points="3.0,29.0 60.0,16.0 117.0,3.0"/>`, `<circle class="ui-chart-dot" cx="117.0" cy="3.0"`} {
		if !strings.Contains(s, want) {
			t.Errorf("sparkline lacks %s\n%s", want, s)
		}
	}
	if strings.Contains(s, "ui-chart-grid") || strings.Contains(s, "<text") {
		t.Error("a sparkline has no axes")
	}
	if ui.Sparkline(nil) != "" || ui.Sparkline([]float64{math.NaN()}) != "" {
		t.Error("nothing to draw is nothing")
	}
	flat := string(ui.Sparkline([]float64{5, 5, 5}))
	if strings.Contains(flat, "NaN") || strings.Contains(flat, "Inf") || !strings.Contains(flat, "polyline") {
		t.Errorf("a flat series: %s", flat)
	}
	// the colour is the token, not a literal
	if !strings.Contains(css(t), ".ui-chart .ui-c1 { --c: var(--chart-1); }") {
		t.Error("the sparkline colour is not a --chart token")
	}
	if strings.Contains(s, "#") {
		t.Error("a sparkline carries no literal colour")
	}
	if out := renderCards2(t, `{{sparkline .Vals}}`); out == "" {
		t.Error("sparkline is a template func")
	}
}

func TestStatGridStyles(t *testing.T) {
	c := css(t)
	for _, want := range []string{`.ui-stats { display: grid;`, `.stat .v small`, `.stat em`, `.ui-bar-lg`, `.ui-bar > i.warn`} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
}

func TestDisclosure(t *testing.T) {
	c := css(t)
	for _, want := range []string{`.ui-disclosure > summary`, `.ui-disclosure[open] > summary::after`} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
}

// A function declared twice in one scope is hoisted: the later one silently
// replaces the earlier (v0.7's postForm was first called post, which broke the
// deck's undo). Names at the script's own level must be unique.
func TestScriptHasNoDuplicateFunctions(t *testing.T) {
	seen := map[string]int{}
	for _, m := range regexp.MustCompile(`(?m)^  function ([A-Za-z0-9_]+)\(`).FindAllStringSubmatch(js(t), -1) {
		seen[m[1]]++
	}
	for name, n := range seen {
		if n > 1 {
			t.Errorf("ui.js declares function %s %d times at its top level", name, n)
		}
	}
}

func TestAccountMenuHonoursBaseAndHidesAnEmptyHead(t *testing.T) {
	acct := &ui.Account{Logout: "/logout", Links: []ui.NavItem{{Label: "Tokens", Href: "/tokens"}, {Label: "Docs", Href: "https://example.com/d"}, {Label: "Done", Href: "/3d/x"}}}
	out := renderAuth(t, "tokens", authPage{Layout: ui.Layout{Base: "/3d", Account: acct}})
	for _, want := range []string{`<a href="/3d/tokens">Tokens</a>`, `<a href="https://example.com/d">Docs</a>`, `<a href="/3d/x">Done</a>`, `<form method="post" action="/3d/logout">`} {
		if !strings.Contains(out, want) {
			t.Errorf("account menu lacks %s", want)
		}
	}
	if strings.Contains(out, "ui-menu-head") {
		t.Error("no Email: no empty header")
	}
	root := renderAuth(t, "tokens", authPage{Layout: ui.Layout{Account: acct}})
	if !strings.Contains(root, `action="/logout"`) {
		t.Error("without Base the URLs are as written")
	}
}

func TestSlotBlockReplacesTheMenuUnlessItIncludesIt(t *testing.T) {
	// The documented trap: "own" defines a slot without the menu.
	out := renderAuth(t, "own", authPage{Layout: ui.Layout{Account: &ui.Account{Logout: "/logout"}}})
	if !strings.Contains(out, "counter") || !strings.Contains(out, `class="ui-menu ui-account"`) {
		t.Errorf("a slot that includes ui-account keeps the menu: %s", out)
	}
}

func TestSignOutPartial(t *testing.T) {
	fsys := fstest.MapFS{"templates/p.html": &fstest.MapFile{Data: []byte(`{{define "content"}}{{template "ui-signout" .SO}}{{end}}`)}}
	r, err := ui.NewRenderer(fsys, "templates", nil)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		so   ui.SignOut
		want string
	}{
		{ui.SignOut{Action: "/logout"}, `<form class="ui-signout" method="post" action="/logout"><button type="submit" class="btn btn-ghost btn-sm"><svg class="ui-icon"`},
		{ui.SignOut{Action: "/logout", Base: "/3d", Lang: "es"}, `action="/3d/logout">`},
		{ui.SignOut{Action: "/out", Label: "Bye"}, `</svg>Bye</button>`},
	} {
		var sb strings.Builder
		if err := r.Render(&sb, "p", struct {
			Layout ui.Layout
			SO     ui.SignOut
		}{SO: c.so}); err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(sb.String(), c.want) {
			t.Errorf("sign-out lacks %s: %s", c.want, sb.String())
		}
	}
	es, en := ui.SignOut{Lang: "es"}, ui.SignOut{}
	if es.Text() != "Salir" || en.Text() != "Sign out" {
		t.Error("sign-out words")
	}
}

func TestScriptSaysItsOwnWordsInEnglishByDefault(t *testing.T) {
	j := js(t)
	for _, want := range []string{`undo: ['Undo', 'Deshacer']`, `close: ['Close', 'Cerrar']`, `function W(key, el) { return WORDS[key][es(el) ? 1 : 0]; }`} {
		if !strings.Contains(j, want) {
			t.Errorf("ui.js lacks %s", want)
		}
	}
	// No Spanish outside the WORDS table and comments.
	table := j[strings.Index(j, "var WORDS = {"):]
	table = table[:strings.Index(table, "};")]
	rest := strings.Replace(j, table, "", 1)
	for _, line := range strings.Split(rest, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "//") {
			continue
		}
		if regexp.MustCompile(`'[^']*(Deshacer|Cerrar|No se pudo|Probá|¿|Copiado)[^']*'`).MatchString(line) {
			t.Errorf("a Spanish default in ui.js: %s", strings.TrimSpace(line))
		}
	}
}

// uiJS is the shared script, read from the file the package embeds.
func uiJS() ([]byte, error) { return os.ReadFile("static/ui.js") }

// TestSparklineOutputIsPinned holds the exact markup of the sparkline for the
// shapes that matter (a line, a flat line, a gap, a lone point, NaN and Inf).
// The strings are what the former Chart{Bare: true}.SVG() drew, so a change
// here is a change every app that draws a sparkline would see.
func TestSparklineOutputIsPinned(t *testing.T) {
	nan, inf := math.NaN(), math.Inf(1)
	for _, c := range []struct {
		vals []float64
		want string
	}{
		{[]float64{1, 2, 3}, "<svg class=\"ui-chart ui-spark\" viewBox=\"0 0 120 32\" aria-hidden=\"true\" focusable=\"false\"><g class=\"ui-c1\"><polyline class=\"ui-chart-line\" points=\"3.0,29.0 60.0,16.0 117.0,3.0\"/><circle class=\"ui-chart-dot\" cx=\"117.0\" cy=\"3.0\" r=\"2.2\"/></g></svg>"},
		{[]float64{5, 5, 5}, "<svg class=\"ui-chart ui-spark\" viewBox=\"0 0 120 32\" aria-hidden=\"true\" focusable=\"false\"><g class=\"ui-c1\"><polyline class=\"ui-chart-line\" points=\"3.0,29.0 60.0,29.0 117.0,29.0\"/><circle class=\"ui-chart-dot\" cx=\"117.0\" cy=\"29.0\" r=\"2.2\"/></g></svg>"},
		{[]float64{1, nan, 3, 4}, "<svg class=\"ui-chart ui-spark\" viewBox=\"0 0 120 32\" aria-hidden=\"true\" focusable=\"false\"><g class=\"ui-c1\"><circle class=\"ui-chart-dot\" cx=\"3.0\" cy=\"29.0\" r=\"2\"/><polyline class=\"ui-chart-line\" points=\"79.0,11.7 117.0,3.0\"/><circle class=\"ui-chart-dot\" cx=\"117.0\" cy=\"3.0\" r=\"2.2\"/></g></svg>"},
		{[]float64{7}, "<svg class=\"ui-chart ui-spark\" viewBox=\"0 0 120 32\" aria-hidden=\"true\" focusable=\"false\"><g class=\"ui-c1\"><circle class=\"ui-chart-dot\" cx=\"60.0\" cy=\"29.0\" r=\"2\"/><circle class=\"ui-chart-dot\" cx=\"60.0\" cy=\"29.0\" r=\"2.2\"/></g></svg>"},
		{[]float64{nan, 2, inf, 3, 9}, "<svg class=\"ui-chart ui-spark\" viewBox=\"0 0 120 32\" aria-hidden=\"true\" focusable=\"false\"><g class=\"ui-c1\"><circle class=\"ui-chart-dot\" cx=\"31.5\" cy=\"29.0\" r=\"2\"/><polyline class=\"ui-chart-line\" points=\"88.5,25.3 117.0,3.0\"/><circle class=\"ui-chart-dot\" cx=\"117.0\" cy=\"3.0\" r=\"2.2\"/></g></svg>"},
	} {
		if got := string(ui.Sparkline(c.vals)); got != c.want {
			t.Errorf("Sparkline(%v)\n got %s\nwant %s", c.vals, got, c.want)
		}
	}
	if got := ui.Sparkline([]float64{nan, inf, -inf}); got != "" {
		t.Errorf("no finite value is nothing, got %s", got)
	}
}
