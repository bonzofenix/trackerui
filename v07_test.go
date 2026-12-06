package ui_test

import (
	"fmt"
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
	Layout ui.Layout
	Cards  []ui.MediaCard
	Vals   []float64
}

func renderCards(t *testing.T, cards ...ui.MediaCard) string {
	t.Helper()
	fsys := fstest.MapFS{"templates/m.html": &fstest.MapFile{Data: []byte(
		`{{define "content"}}<div class="grid">{{range .Cards}}{{template "ui-media-card" .}}{{end}}</div>{{end}}`)}}
	r, err := ui.NewRenderer(fsys, "templates", nil)
	if err != nil {
		t.Fatal(err)
	}
	var sb strings.Builder
	if err := r.Render(&sb, "m", cardPage{Cards: cards}); err != nil {
		t.Fatal(err)
	}
	return sb.String()
}

func TestMediaCard(t *testing.T) {
	out := renderCards(t, ui.MediaCard{ID: "7", Href: "/v/7", Title: "Vals <b>", Meta: "3:42", Thumb: "/t/7.jpg", Hover: "/s/7.jpg",
		Badges: []ui.Badge{{Text: "Nuevo", Tone: "accent"}, {Text: "3:42", End: true}},
		Overlays: []ui.Overlay{{Icon: "heart", Label: "Favorito", LabelOn: "Quitar", Action: "/v/7/heart", Toggle: true, Pressed: true,
			Field: "on", Key: "hearted", Tone: "pink", CountSel: "#n", Fields: map[string]string{"back": "list"}}, {Icon: "download", Label: "Bajar", Href: "/v/7.mp4", Start: true}}})
	for _, want := range []string{
		`<article class="tile ui-card-media" data-ui-id="7" data-ui-hover="/s/7.jpg">`,
		`<div class="ui-thumb" style="--ratio:16/9">`,
		`<img src="/t/7.jpg" alt="" loading="lazy" decoding="async">`,
		`<span class="ui-badges"><span class="badge accent">Nuevo</span></span>`,
		`<span class="ui-badges ui-badges-end"><span class="badge">3:42</span></span>`,
		`<form method="post" action="/v/7/heart" data-ui-fetch data-ui-pressed-key="hearted" data-ui-count="#n">`,
		`<input type="hidden" name="on" value="0" data-ui-toggle-input="1,0">`,
		`<input type="hidden" name="back" value="list">`,
		`aria-pressed="true" data-ui-label-on="Quitar" data-ui-label-off="Favorito" aria-label="Quitar"`,
		`class="ui-overlay-btn ui-pink"`,
		`<div class="ui-overlay ui-overlay-start"><a class="ui-overlay-btn" href="/v/7.mp4" aria-label="Bajar"`,
		`<a class="ui-card-title ui-clamp-2" href="/v/7">Vals &lt;b&gt;</a>`,
		`<p class="ui-card-meta">3:42</p>`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("media card lacks %s\n%s", want, out)
		}
	}
	// the overlay buttons are never inside the card's links
	if regexp.MustCompile(`(?s)<a [^>]*>[^<]*<(?:form|button)`).MatchString(strings.ReplaceAll(out, `<a class="ui-overlay-btn"`, `<i `)) {
		t.Error("a button or form sits inside a link")
	}
	bad := renderCards(t, ui.MediaCard{Href: "/", Title: "x", Ratio: `1/1);background:url(//evil)`})
	if !strings.Contains(bad, `style="--ratio:16/9"`) || strings.Contains(bad, "evil") {
		t.Errorf("an unsafe Ratio must fall back: %s", bad)
	}
	sq := renderCards(t, ui.MediaCard{Href: "/", Title: "x", Ratio: "1/1"})
	if !strings.Contains(sq, `style="--ratio:1/1"`) || strings.Contains(sq, "<img") || strings.Contains(sq, "ui-overlay") {
		t.Errorf("a square card without an image or buttons: %s", sq)
	}
	c := css(t)
	for _, want := range []string{`.ui-card-media .ui-thumb { position: relative; aspect-ratio: var(--ratio, 16/9)`, `.ui-clamp-2`, `-webkit-line-clamp: 2`,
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

func TestSparklineAndChart(t *testing.T) {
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
	thr, lo, hi := 30.0, 0.0, 100.0
	c := string(ui.Chart{Series: []ui.Series{{Name: "A <i>", Values: []float64{10, math.NaN(), 40, 50}}, {Values: []float64{20, 25, 30, 35}, Tone: 4}},
		Labels: []string{"a", "b", "c", "d"}, Unit: "%", Min: &lo, Max: &hi, Threshold: &thr}.SVG())
	for _, want := range []string{`viewBox="0 0 320 120"`, `role="img" aria-label="A &lt;i&gt;"`, `<g class="ui-c1">`, `<g class="ui-c4">`,
		`<circle class="ui-chart-dot"`, // the lone point before the gap
		`class="ui-chart-threshold"`, `>0%</text>`, `>100%</text>`, `>a</text>`, `>d</text>`} {
		if !strings.Contains(c, want) {
			t.Errorf("chart lacks %s\n%s", want, c)
		}
	}
	if strings.Contains(c, "<i>") {
		t.Error("series names are escaped")
	}
	bars := string(ui.Chart{Series: []ui.Series{{Values: []float64{3, 4}}}, Kind: "bars"}.SVG())
	if strings.Count(bars, "<rect") != 2 || strings.Contains(bars, "polyline") {
		t.Errorf("bars: %s", bars)
	}
	if a := string(ui.Chart{Series: []ui.Series{{Values: []float64{3, 4, 2}}}, Kind: "area"}.SVG()); !strings.Contains(a, "<polygon") {
		t.Error("an area has a polygon")
	}
	// the colours are the tokens, not literals
	css := css(t)
	for i := 1; i <= 6; i++ {
		if !strings.Contains(css, fmt.Sprintf(".ui-chart .ui-c%d { --c: var(--chart-%d); }", i, i)) {
			t.Errorf("series colour %d is not a --chart token", i)
		}
	}
	if strings.Contains(s+c+bars, "#") {
		t.Error("a chart carries no literal colour")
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
