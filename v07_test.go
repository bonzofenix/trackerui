package ui_test

import (
	"os"
	"strings"
	"testing"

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
