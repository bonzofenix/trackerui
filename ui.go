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
	"strings"
	"time"
)

//go:embed static/ui.css static/ui.js static/ui-passkey.js static/ui-fonts
var staticFS embed.FS

// FontLink used to be the Google Fonts <link> triplet. The fonts are
// self-hosted now: static/ui.css declares them with @font-face and
// StaticHandler serves the files at FontsPath, so no page asks Google for
// anything and FontLink is empty. It stays exported (and the layout still
// calls the fontLink template func) so apps that reference it keep compiling,
// and an app that overrides fontLink to put its own tags in <head> keeps
// working; the "head" block is the way to do that now.
const FontLink = ""

// FontsPath is where ui.css finds its font files (relative to itself, so a
// path prefix carries over). An app that mounts StaticHandler on all of
// /static/ gets them already; one that mounts ui.css and ui.js on their exact
// paths must mount this one too, or every page silently falls back to a
// system font:
//
//	mux.Handle("GET "+ui.FontsPath, ui.StaticHandler())
const FontsPath = "/static/ui-fonts/"

// NavItem is one link in the top bar.
type NavItem struct {
	Label string
	Href  string
	// Current marks the active page so the bar can highlight it.
	Current bool
	// Icon, when set, draws the link as that icon ({{icon}} name), with Label
	// as its aria-label and tooltip: tangotracker's icon nav. A nav with
	// icons also puts the wordmark's initials in its place on a phone.
	Icon string
}

// Brand is the split-accent wordmark: Prefix in plain text, Suffix in the
// accent colour. Every app in the family is "<something>" + "TRACKER".
type Brand struct {
	Prefix string // "TANGO"
	Suffix string // "TRACKER"
	Href   string // where the wordmark links, usually "/"
	// Short is what a phone shows instead of the wordmark ("TT", "FT"): the
	// first half in plain text, the second in the accent colour. Empty keeps
	// the full wordmark, except beside an icon nav, which shows the initials.
	Short string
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
	// NavMode is how the nav fits a phone: "scroll" (the default: one row, it
	// scrolls sideways under a fade), "wrap" (it drops to a second row and
	// wraps; nothing is hidden), or "icons" (an item with an Icon is the icon
	// alone at 640px and below, icon and label above; items without an Icon
	// stay text). Without NavMode, a nav whose items have Icons is the v0.6 icon
	// nav (icons only, everywhere) and one without stays "scroll".
	NavMode string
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
	// Search, when set, puts the search box in the top bar, after the nav and
	// before the slot (the account menu). Set it on every page of an app that
	// searches; leave it nil on a page that should not have one (a player).
	Search *Search
	// Account, when set, renders the account menu at the right of the top bar
	// (details.ui-menu: the address, Links, sign out), unless the page or a
	// partial defines a non-empty "slot". Leave it nil on the sign-in page.
	Account *Account
	// Lang is the page's language, <html lang>: "es" or "en". Empty is "en".
	// It words what the layout says itself ("Saltar al contenido", the back
	// arrow's "Volver", the account menu), and ui.js and ui-passkey.js word
	// their messages by it (the nearest [lang]).
	Lang string
	// Repo is the app's GitHub repository name under bonzofenix
	// ("tangotracker"). The version footer (bottom right of every page,
	// the sign-in page included) links the built commit to
	// github.com/bonzofenix/<Repo>/commit/<sha>; empty shows it unlinked.
	Repo string
}

// Rooted puts Layout.Base before a root-relative URL ("/logout" becomes
// "/3d/logout"), unless it already has it. The account menu's links and sign-out
// go through it, so an app that sets Layout.Base writes them without the prefix
// like the rest of Account. Anything else (an absolute URL, "#", "") is as it was.
// An app served through WithBase needs none of this and leaves Layout.Base empty.
func (l Layout) Rooted(p string) string {
	b := strings.TrimRight(l.Base, "/")
	if b == "" || !strings.HasPrefix(p, "/") || strings.HasPrefix(p, "//") || p == b || strings.HasPrefix(p, b+"/") {
		return p
	}
	return b + p
}

// NavIcons reports whether any nav item is drawn as an icon.
func (l Layout) NavIcons() bool {
	for _, n := range l.Nav {
		if n.Icon != "" {
			return true
		}
	}
	return false
}

// NavIconsPhone reports NavMode "icons": icon and label on a desktop, the icon
// alone on a phone.
func (l Layout) NavIconsPhone() bool { return l.NavMode == "icons" }

// NavWrap reports NavMode "wrap".
func (l Layout) NavWrap() bool { return l.NavMode == "wrap" }

// NavLegacyIcons reports the v0.6 icon nav: items with an Icon and no NavMode
// choosing otherwise. It is icons only on every width.
func (l Layout) NavLegacyIcons() bool { return l.NavIcons() && l.NavMode == "" }

// ShortBrand is what the phone shows in place of the wordmark: Brand.Short
// split in two (the first half plain, the rest in the accent), else the
// initials beside an icon nav, else nothing (the full wordmark stays).
func (l Layout) ShortBrand() [2]string {
	if s := []rune(l.Brand.Short); len(s) > 0 {
		h := (len(s) + 1) / 2
		if len(s) == 1 {
			return [2]string{string(s), ""}
		}
		return [2]string{string(s[:h]), string(s[h:])}
	}
	if l.NavIcons() && l.NavMode != "scroll" && l.NavMode != "wrap" {
		return l.Brand.Initials()
	}
	return [2]string{}
}

// Initials are the wordmark's first letters, plain and accent ("T", "T"),
// the short brand a phone shows beside an icon nav.
func (b Brand) Initials() [2]string {
	first := func(s string) string {
		for _, r := range s {
			return string(r)
		}
		return ""
	}
	return [2]string{first(b.Prefix), first(b.Suffix)}
}

// Search is the top-bar search box: a GET form with one search field. "/"
// focuses it from anywhere on the page (unless a field has the focus), Escape
// clears it, Enter submits. On a phone it rests as a magnifier and opens
// over the top bar while it is being typed in.
type Search struct {
	// Action is where the form goes: "/search". Root-relative like every
	// other URL the app writes, so it carries Layout.Base, or WithBase adds it.
	Action string
	// Param is the query parameter; empty means "q".
	Param string
	// Value is the current query, shown in the field on the results page.
	Value string
	// Placeholder is the field's hint ("Buscar clips, profes, tags…").
	Placeholder string
	// Label is the field's accessible name; empty uses Placeholder.
	Label string
}

// PasskeyScriptPath is where the passkey ceremony script is served. ui.js
// loads it on its own, from next to itself, when a page has a
// [data-ui-passkey] button (the ui-signin and ui-tokens partials). An app that
// mounts StaticHandler on all of /static/ serves it already; one that mounts
// ui.css and ui.js on their exact paths mounts this one too, on the public mux
// (the sign-in page needs it before anyone is signed in):
//
//	public.Handle("GET "+ui.PasskeyScriptPath, ui.StaticHandler())
const PasskeyScriptPath = "/static/ui-passkey.js"

// PasskeyJS returns the raw passkey script.
func PasskeyJS() ([]byte, error) { return staticFS.ReadFile("static/ui-passkey.js") }

// ThemeColor is the colour browser chrome and a launched home-screen app are
// painted with. The layout's theme-color meta and the manifest both read it,
// so those two cannot drift apart; it is a copy of --bg in static/ui.css, and
// the tests pin the two together.
const ThemeColor = "#0b0b12"

// ManifestPath is where the layout links the web app manifest. Mount
// ManifestHandler here.
const ManifestPath = "/manifest.webmanifest"

type manifestIcon struct {
	Src     string `json:"src"`
	Sizes   string `json:"sizes"`
	Type    string `json:"type"`
	Purpose string `json:"purpose,omitempty"`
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

// A ManifestOption adds to the manifest Manifest and ManifestHandler build.
// Every one is optional: an app that passes none gets the one 512 icon.
type ManifestOption func(*manifest)

// WithIcon192 lists a 192x192 PNG next to the 512 one. Android uses it for
// the launcher and the install prompt, where a 512 would be scaled down.
func WithIcon192(src string) ManifestOption {
	return func(m *manifest) {
		m.Icons = append(m.Icons, manifestIcon{Src: src, Sizes: "192x192", Type: "image/png"})
	}
}

// WithMaskableIcon lists a 512x512 PNG with purpose "maskable": full bleed,
// opaque to the edges, the glyph inside the central 80% safe zone. Android
// crops it to the launcher's shape; without one it shrinks the plain icon onto
// a white plate.
func WithMaskableIcon(src string) ManifestOption {
	return func(m *manifest) {
		m.Icons = append(m.Icons, manifestIcon{Src: src, Sizes: "512x512", Type: "image/png", Purpose: "maskable"})
	}
}

// WithShortName sets the home-screen label Android shows under the icon
// ("Food"), where the full wordmark would be cut off. The name stays the
// wordmark. For iOS, put an apple-mobile-web-app-title meta in the "head"
// block.
func WithShortName(name string) ManifestOption {
	return func(m *manifest) { m.ShortName = name }
}

// Manifest returns the web app manifest for an app: its wordmark as the
// name, the dark theme as its colours, and icon (a 512x512 PNG) as its icon,
// plus whatever opts add. Pass the same root-relative URLs as Layout.Icon: a
// relative one would resolve against the manifest's URL here but against the
// page's in the layout.
//
// The manifest is per app, not per page, so it is served from one URL rather
// than embedded in the layout.
func Manifest(brand Brand, icon string, opts ...ManifestOption) []byte {
	name := brand.Prefix + brand.Suffix
	start := brand.Href
	if start == "" {
		start = "/"
	}
	m := manifest{
		Name:            name,
		ShortName:       name,
		StartURL:        start,
		Display:         "standalone",
		BackgroundColor: ThemeColor,
		ThemeColor:      ThemeColor,
		Icons:           []manifestIcon{{Src: icon, Sizes: "512x512", Type: "image/png"}},
	}
	for _, o := range opts {
		o(&m)
	}
	b, err := json.Marshal(m)
	if err != nil {
		// Every field is a string, so Marshal cannot fail.
		panic(err)
	}
	return b
}

// ManifestHandler serves Manifest(brand, icon, opts...). Mount it at
// ManifestPath on the public mux, outside any sign-in gate: browsers fetch the
// manifest without cookies, so behind a login it fails and install breaks
// silently.
func ManifestHandler(brand Brand, icon string, opts ...ManifestOption) http.Handler {
	body := Manifest(brand, icon, opts...)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/manifest+json")
		w.Write(body)
	})
}

// StaticHandler serves the shared stylesheet at /static/ui.css, the shared
// script at /static/ui.js and the fonts under FontsPath.
//
// The files are embedded rather than read from disk so a binary is
// self-contained; gymtracker learned this the hard way when a missing asset
// silently broke the page.
//
// The fonts go out cacheable for a year: their URLs carry no ?v= (ui.css
// names them), so without it a browser would ask again on every page. A
// changed font gets a new file name instead.
func StaticHandler() http.Handler {
	files := http.FileServer(http.FS(staticFS))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, FontsPath) && strings.HasSuffix(r.URL.Path, ".woff2") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		files.ServeHTTP(w, r)
	})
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
