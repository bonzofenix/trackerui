package ui_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	ui "github.com/bonzofenix/trackerui"
)

type authPage struct {
	Layout ui.Layout
	SignIn ui.SignIn
	Access ui.Access
}

func renderAuth(t *testing.T, page string, d authPage) string {
	t.Helper()
	fsys := fstest.MapFS{
		"templates/login.html":  &fstest.MapFile{Data: []byte(`{{define "content"}}{{template "ui-signin" .SignIn}}{{end}}`)},
		"templates/tokens.html": &fstest.MapFile{Data: []byte(`{{define "content"}}<h1>Acceso</h1>{{template "ui-tokens" .Access}}{{end}}`)},
		"templates/own.html": &fstest.MapFile{Data: []byte(`{{define "content"}}x{{end}}` +
			`{{define "slot"}}<div class="slot">counter {{template "ui-account" .Layout}}</div>{{end}}`)},
	}
	r, err := ui.NewRenderer(fsys, "templates", nil)
	if err != nil {
		t.Fatal(err)
	}
	var sb strings.Builder
	if err := r.Render(&sb, page, d); err != nil {
		t.Fatal(err)
	}
	return sb.String()
}

func TestLayoutRendersTheAccountMenu(t *testing.T) {
	acct := &ui.Account{Email: "alan@example.com", Logout: "/auth/logout",
		Links: []ui.NavItem{{Label: "API tokens", Href: "/tokens", Current: true}, {Label: "Settings", Href: "/settings"}}}
	out := renderAuth(t, "tokens", authPage{Layout: ui.Layout{Account: acct}})
	for _, want := range []string{
		`<div class="slot"><details class="ui-menu ui-account">`,
		`<summary class="btn-icon" aria-label="Menu"><svg class="ui-icon"`,
		`<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>`,
		`<p class="ui-menu-head">alan@example.com</p>`,
		`<a href="/tokens" aria-current="page">API tokens</a>`,
		`<a href="/settings">Settings</a>`,
		`<form method="post" action="/auth/logout"><button type="submit">Sign out</button></form>`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("account menu lacks %s", want)
		}
	}
	es := renderAuth(t, "tokens", authPage{Layout: ui.Layout{Lang: "es", Account: &ui.Account{Logout: "/logout"}}})
	if !strings.Contains(es, `aria-label="Menú"`) || !strings.Contains(es, `>Salir</button>`) || !strings.Contains(es, `<html lang="es">`) {
		t.Error("Layout.Lang es does not word the menu in Spanish")
	}
	if strings.Contains(es, "ui-menu-head") {
		t.Error("a menu without an address renders an empty head")
	}
	// No account (the sign-in page): no slot at all.
	if out := renderAuth(t, "login", authPage{}); strings.Contains(out, `class="slot"`) || !strings.Contains(out, `<html lang="en">`) {
		t.Error("a page without Layout.Account renders a slot, or lang is not en by default")
	}
	// A page's own slot wins, and can put the menu back.
	own := renderAuth(t, "own", authPage{Layout: ui.Layout{Account: acct}})
	if strings.Count(own, "ui-account") != 1 || !strings.Contains(own, "counter <details") {
		t.Error("a page's own slot must replace the layout's and may call ui-account")
	}
}

func TestSignInPartial(t *testing.T) {
	out := renderAuth(t, "login", authPage{SignIn: ui.SignIn{Title: "Plantas", Lang: "es", Passkey: true, HasOwner: true,
		Note: "plants reset-passkeys"}})
	for _, want := range []string{
		`<section class="ui-signin" lang="es">`, `<h1>Plantas</h1>`,
		`data-ui-passkey="login" data-ui-passkey-begin="/passkey/login/begin" data-ui-passkey-finish="/passkey/login/finish"`,
		`data-ui-passkey-error="ui-signin-error"`, `data-ui-busy="Esperando la passkey…"`, `Entrar con passkey</button>`,
		`<p class="ui-form-error ui-note danger" id="ui-signin-error" role="alert" hidden></p>`,
		`<p class="muted small">plants reset-passkeys</p>`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("sign-in lacks %s", want)
		}
	}
	if strings.Contains(out, "btn-google") || strings.Contains(out, "dueño") {
		t.Error("a passkey sign-in with an owner shows Google or the owner line")
	}

	first := renderAuth(t, "login", authPage{SignIn: ui.SignIn{Title: "Books", Passkey: true, Base: "/books"}})
	if !strings.Contains(first, `data-ui-passkey="register" data-ui-passkey-begin="/books/passkey/register/begin" data-ui-passkey-finish="/books/passkey/register/finish"`) ||
		!strings.Contains(first, "Create a passkey</button>") || !strings.Contains(first, "No one owns this app yet") {
		t.Error("no owner yet: the register button with Base-prefixed endpoints and the owner line")
	}

	code := renderAuth(t, "login", authPage{SignIn: ui.SignIn{Title: "3D", Passkey: true, Code: "Código",
		RegisterBegin: "/3d/auth/register/begin", RegisterFinish: "/3d/auth/register/finish", Redirect: "/3d/"}})
	if !regexp.MustCompile(`(?s)<form class="ui-signin-code">.*name="code".*<button type="submit" class="btn" data-ui-passkey="register" data-ui-passkey-begin="/3d/auth/register/begin" data-ui-passkey-finish="/3d/auth/register/finish" data-ui-passkey-redirect="/3d/"`).MatchString(code) {
		t.Error("the code variant: a form with the code field and its submit, on the app's endpoints")
	}

	google := renderAuth(t, "login", authPage{SignIn: ui.SignIn{Title: "Tango", Google: "/auth/google", Error: "That account isn't on the allowlist."}})
	if !strings.Contains(google, `<a class="btn btn-google" href="/auth/google">`) || strings.Contains(google, "data-ui-passkey") ||
		!strings.Contains(google, `role="alert">That account isn&#39;t on the allowlist.</p>`) {
		t.Error("Google sign-in: the link, no passkey, the server's error shown")
	}
}

func TestSignInFollowsWithBase(t *testing.T) {
	h := ui.WithBase("/plants", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		io.WriteString(w, renderAuth(t, "login", authPage{SignIn: ui.SignIn{Passkey: true, HasOwner: true}}))
	}))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/login", nil))
	out := rec.Body.String()
	for _, want := range []string{`data-ui-passkey-begin="/plants/passkey/login/begin"`, `data-ui-passkey-finish="/plants/passkey/login/finish"`,
		`<script src="/plants/static/ui.js?v=`} {
		if !strings.Contains(out, want) {
			t.Errorf("under WithBase the sign-in lacks %s", want)
		}
	}
}

func TestTokensPartial(t *testing.T) {
	day := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	a := ui.Access{Lang: "es", NewToken: "pl_secret", Tokens: []ui.Token{
		{ID: "7", Label: "hermes", Created: day, LastUsed: day},
		{ID: "3", Label: "viejo", Created: day, Revoked: day},
	}}
	out := renderAuth(t, "tokens", authPage{Access: a})
	for _, want := range []string{
		`<pre class="ui-secret" id="ui-new-token">pl_secret</pre>`,
		`data-ui-copy="#ui-new-token"`,
		`<form class="ui-inline-form" method="post" action="/tokens">`, `name="label" required`,
		`<form id="ui-token-7" method="post" action="/tokens/revoke" data-ui-confirm="¿Revocar hermes? Lo que lo use deja de funcionar ya."><input type="hidden" name="id" value="7"></form>`,
		`<button form="ui-token-7" type="submit" class="btn-icon danger" aria-label="Revocar hermes"`,
		`<td class="muted small nums">5 dic 2026</td>`,
		`<tr class="ui-revoked">`, `title="5 dic 2026">revocado</span>`,
		`<div class="tablewrap fit">`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("tokens page lacks %s", want)
		}
	}
	if strings.Contains(out, `id="ui-token-3"`) {
		t.Error("a revoked token still has a revoke form")
	}

	b := ui.Access{RevokeAction: "/tokens/{id}/revoke", Tokens: []ui.Token{{ID: "9", Label: "mac", Created: day}}, Passkey: true, PasskeyRedirect: "/tokens?saved=1"}
	out = renderAuth(t, "tokens", authPage{Access: b})
	for _, want := range []string{`action="/tokens/9/revoke"`, `<td class="muted small nums">never</td>`,
		`data-ui-passkey="register" data-ui-passkey-begin="/passkey/register/begin"`, `data-ui-passkey-redirect="/tokens?saved=1"`, `Add a passkey</button>`} {
		if !strings.Contains(out, want) {
			t.Errorf("tokens page (en, {id} route, passkey) lacks %s", want)
		}
	}
	if strings.Contains(out, "ui-secret") || strings.Contains(out, "ui-reveal") {
		t.Error("the secret box renders without a new token")
	}
	if out := renderAuth(t, "tokens", authPage{}); !strings.Contains(out, `<p class="empty">No tokens yet.</p>`) {
		t.Error("no tokens: the empty line")
	}
}

func TestPasskeyScriptIsServedAndNamespaced(t *testing.T) {
	srv := httptest.NewServer(ui.StaticHandler())
	defer srv.Close()
	res, err := http.Get(srv.URL + ui.PasskeyScriptPath)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatalf("GET %s = %d", ui.PasskeyScriptPath, res.StatusCode)
	}
	js, _ := ui.PasskeyJS()
	for _, m := range regexp.MustCompile(`data-([a-z-]+)`).FindAllStringSubmatch(string(js), -1) {
		if !strings.HasPrefix(m[1], "ui-") {
			t.Errorf("ui-passkey.js uses data-%s; hooks must be data-ui-*", m[1])
		}
	}
	// Both servers' shapes: go-webauthn's bare {publicKey} and 3d-models' {ok, id, options}.
	for _, want := range []string{"(d.options || d).publicKey", "d.ok === false", "'id=' + encodeURIComponent(started.id)"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("ui-passkey.js lacks %q", want)
		}
	}
	main, _ := ui.JS()
	if !strings.Contains(string(main), "'ui-passkey.js'") {
		t.Error("ui.js does not load the passkey script")
	}
}

func TestConfirmAndCopyAreBuiltIn(t *testing.T) {
	js, _ := ui.JS()
	for _, want := range []string{"data-ui-confirm", "{count}", "data-ui-copy", "data-ui-copy-text", "execCommand('copy')"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("ui.js lacks %q", want)
		}
	}
}

func TestSelectHasOneLook(t *testing.T) {
	css := cssText(t)
	m := regexp.MustCompile(`(?s)\nselect \{.*?\n\}`).FindString(css)
	if m == "" {
		t.Fatal("no select rule")
	}
	for _, want := range []string{"appearance: none", "linear-gradient", "padding-right: 36px"} {
		if !strings.Contains(m, want) {
			t.Errorf("select rule lacks %q", want)
		}
	}
	if strings.Contains(m, "url(") {
		t.Error("the chevron must not be an image URL (a CSP would need img-src data:)")
	}
	for _, want := range []string{"select option, select optgroup", "select:disabled", ".ui-menu > summary:not(.btn-icon)::after",
		".ui-note.ok", ".ui-form-error:empty", ".tablewrap.fit table", "--font-mono:", "--chart-1:", "--blue:", "--pink:",
		".ui-signin {", ".btn-google {", ".ui-reveal {", ".ui-secret {", ".ui-menu-head {"} {
		if !strings.Contains(css, want) {
			t.Errorf("stylesheet lacks %q", want)
		}
	}
}

func TestNavAsIcons(t *testing.T) {
	l := ui.Layout{Brand: ui.Brand{Prefix: "TANGO", Suffix: "TRACKER", Href: "/"},
		Nav: []ui.NavItem{{Label: "Tags", Href: "/tags", Icon: "tag", Current: true}, {Label: "History", Href: "/history", Icon: "history"}}}
	out := render(t, "home", pageData{Layout: l})
	for _, want := range []string{
		`<header class="topbar ui-nav-icons">`,
		`<a class="ui-nav-icon" href="/tags" aria-label="Tags" title="Tags" aria-current="page"><svg class="ui-icon"`,
		`<span class="ui-brand-full">TANGO<span class="accent">TRACKER</span></span`,
		`<span class="ui-brand-short" aria-hidden="true">T<span class="accent">T</span></span>`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("icon nav lacks %s", want)
		}
	}
	// Without icons nothing changes: the v0.5 markup.
	text := render(t, "home", pageData{Layout: ui.Layout{Brand: l.Brand, Nav: []ui.NavItem{{Label: "Tags", Href: "/tags"}}}})
	if strings.Contains(text, "ui-nav-icons") || strings.Contains(text, "ui-brand") || !strings.Contains(text, `<a href="/tags">Tags</a>`) ||
		!strings.Contains(text, `>TANGO<span class="accent">TRACKER</span></a>`) {
		t.Error("a text nav must render as before")
	}
	for _, name := range []string{"upload", "tag", "list", "user", "users", "history", "library", "graduation", "grid"} {
		if ui.Icon(name) == "" {
			t.Errorf("no %q icon for a nav", name)
		}
	}
}

func TestLayoutLanguage(t *testing.T) {
	es := render(t, "home", pageData{Layout: ui.Layout{Lang: "es", Back: "/"}})
	for _, want := range []string{`<html lang="es">`, `>Saltar al contenido</a>`, `aria-label="Volver"`} {
		if !strings.Contains(es, want) {
			t.Errorf("Lang es lacks %s", want)
		}
	}
	en := render(t, "home", pageData{Layout: ui.Layout{Back: "/"}})
	for _, want := range []string{`<html lang="en">`, `>Skip to content</a>`, `aria-label="Back"`} {
		if !strings.Contains(en, want) {
			t.Errorf("the default (en) lacks %s", want)
		}
	}
}

func TestDeckActionsSendJSONAndAskOn409(t *testing.T) {
	js, _ := ui.JS()
	for _, want := range []string{"data-ui-body", "'Content-Type': json ? 'application/json'", "r.status === 409", "again.confirm = true", "err.cancelled"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("ui.js lacks %q", want)
		}
	}
	if ui.Icon("clock") == "" || ui.Icon("menu") == "" {
		t.Error("no clock or menu icon")
	}
}
