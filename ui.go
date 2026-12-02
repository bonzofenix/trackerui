// Package ui is the shared look and feel for the *tracker apps
// (gymtracker, foodtracker, tangotracker).
//
// It exists because the design was previously shared by copy-paste:
// foodtracker's stylesheet carried a comment saying its palette "follow[s]
// gymtracker's app.css", which is exactly the arrangement that drifts. The
// stylesheet here is the single copy.
//
// The theme is fixed on purpose: one violet-on-cool-black dark theme, no
// light mode, no toggle, no per-app accent. Apps differ in their content and
// their container width, not their palette -- that is what makes them read as
// one family. Only --container is meant to be overridden, via Layout.Width.
//
// Usage:
//
//	//go:embed templates/*.html
//	var tmplFS embed.FS
//
//	r, err := ui.NewRenderer(tmplFS, "templates", nil)
//	mux.Handle("GET /static/", ui.StaticHandler())
//	r.Render(w, "library", data)
//
// Page templates define a "content" block and receive whatever data the app
// passes; the layout is supplied by this package.
package ui

import (
	"embed"
	"encoding/json"
	"net/http"
	"time"
)

//go:embed static/ui.css static/ui.js
var staticFS embed.FS

// FontLink is the Google Fonts stylesheet the design depends on. Both existing
// apps load this exact triplet; it is here so a new app cannot forget it and
// silently fall back to a system stack.
const FontLink = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Barlow:wght@400;500;600;700&display=swap">`

// NavItem is one link in the top bar.
type NavItem struct {
	Label string
	Href  string
	// Current marks the active page so the bar can highlight it.
	Current bool
}

// Brand is the split-accent wordmark: Prefix in plain text, Suffix in the
// accent colour. Every app in the family is "<something>" + "TRACKER".
type Brand struct {
	Prefix string // "TANGO"
	Suffix string // "TRACKER"
	Href   string // where the wordmark links, usually "/"
}

// Layout is the per-page shell data. Apps embed this in their own page struct
// so templates can reach both at once.
type Layout struct {
	Title string
	Brand Brand
	Nav   []NavItem
	// Width overrides --container (e.g. "1400px" for a media grid). Empty
	// keeps the 960px default.
	Width string
	// Styles are extra stylesheet URLs, loaded after the shared one so an app
	// can add what only it needs (a video player, a chart theme) without
	// forking the shared CSS.
	Styles []string
	// Scripts are extra <script src> URLs. Each app embeds and serves its own
	// JS: the shared package deliberately does not vendor htmx or Chart.js,
	// so an app that needs neither does not ship them.
	Scripts []string
	// Icon is the root-relative URL of a square 512x512 PNG the app serves
	// itself. The layout links it as the favicon and the Apple touch icon,
	// and links the manifest at ManifestPath, which the app serves with
	// ManifestHandler. Empty renders none of the three.
	Icon string
	// Back, when set, puts a back arrow before the wordmark linking here. Set
	// it on every page below the top level (a detail or edit page): the way
	// back must always be on screen, not only in the browser's chrome, which
	// a home-screen app does not have.
	Back string
	// Base is the path prefix the app is served under when a proxy mounts it
	// below the root (tailscale serve: https://host:10000/3d -> the app's /),
	// e.g. "/3d". The layout puts it before the shared stylesheet, script and
	// manifest URLs; without it those absolute URLs reach the proxy's root
	// app, not this one, and the page renders unstyled. Links the app writes
	// itself (Nav, Back, Brand.Href, Icon, Styles, Scripts) must include it
	// already. Empty when the app owns the root.
	Base string
}

// ThemeColor is the colour browser chrome and a launched home-screen app are
// painted with. The layout's theme-color meta and the manifest both read it,
// so those two cannot drift apart; it is a copy of --bg in static/ui.css, and
// the tests pin the two together.
const ThemeColor = "#0b0b12"

// ManifestPath is where the layout links the web app manifest. Mount
// ManifestHandler here.
const ManifestPath = "/manifest.webmanifest"

type manifestIcon struct {
	Src   string `json:"src"`
	Sizes string `json:"sizes"`
	Type  string `json:"type"`
}

type manifest struct {
	Name            string         `json:"name"`
	ShortName       string         `json:"short_name"`
	StartURL        string         `json:"start_url"`
	Display         string         `json:"display"`
	BackgroundColor string         `json:"background_color"`
	ThemeColor      string         `json:"theme_color"`
	Icons           []manifestIcon `json:"icons"`
}

// Manifest returns the web app manifest for an app: its wordmark as the
// name, the dark theme as its colours, and icon as its only icon. Pass the
// same root-relative URL as Layout.Icon: a relative one would resolve against
// the manifest's URL here but against the page's in the layout.
//
// The manifest is per app, not per page, so it is served from one URL rather
// than embedded in the layout.
func Manifest(brand Brand, icon string) []byte {
	name := brand.Prefix + brand.Suffix
	start := brand.Href
	if start == "" {
		start = "/"
	}
	b, err := json.Marshal(manifest{
		Name:            name,
		ShortName:       name,
		StartURL:        start,
		Display:         "standalone",
		BackgroundColor: ThemeColor,
		ThemeColor:      ThemeColor,
		Icons:           []manifestIcon{{Src: icon, Sizes: "512x512", Type: "image/png"}},
	})
	if err != nil {
		// Every field is a string, so Marshal cannot fail.
		panic(err)
	}
	return b
}

// ManifestHandler serves Manifest(brand, icon). Mount it at ManifestPath on
// the public mux, outside any sign-in gate: browsers fetch the manifest
// without cookies, so behind a login it fails and install breaks silently.
func ManifestHandler(brand Brand, icon string) http.Handler {
	body := Manifest(brand, icon)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/manifest+json")
		w.Write(body)
	})
}

// StaticHandler serves the shared stylesheet at /static/ui.css and the shared
// script at /static/ui.js.
//
// The CSS is embedded rather than read from disk so a binary is
// self-contained; gymtracker learned this the hard way when a missing asset
// silently broke the page.
func StaticHandler() http.Handler {
	return http.StripPrefix("/", http.FileServer(http.FS(staticFS)))
}

// CSS returns the raw stylesheet, for apps that would rather inline it into
// their layout than serve a second request.
func CSS() ([]byte, error) { return staticFS.ReadFile("static/ui.css") }

// buildTime stamps the asset URL so a deploy busts the browser cache without
// anyone having to remember to bump a version.
var buildTime = time.Now().Unix()

// StylesheetHref is the URL to link in <head>.
func StylesheetHref() string {
	return "/static/ui.css?v=" + itoa(buildTime)
}

// ScriptHref is the URL of the shared script. The layout loads it on every
// page, deferred and before Layout.Scripts; it does nothing on a page that
// uses none of its data-* hooks.
func ScriptHref() string {
	return "/static/ui.js?v=" + itoa(buildTime)
}

// JS returns the raw shared script, for apps that would rather inline it.
func JS() ([]byte, error) { return staticFS.ReadFile("static/ui.js") }

func itoa(n int64) string {
	if n == 0 {
		return "0"
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	return string(b[i:])
}
