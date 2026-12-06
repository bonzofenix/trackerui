package ui_test

import (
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
