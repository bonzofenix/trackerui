package ui

import (
	"fmt"
	"strings"
	"time"
)

// Account is the signed-in person, for the account menu the layout renders at
// the right of the top bar (Layout.Account). Seven apps carried their own
// _menu.html with the same details.ui-menu skeleton; this is that skeleton.
//
// WATCH OUT: a page or partial that defines a non-empty "slot" block REPLACES the
// menu (and the layout does not know it did): 3d-models lost its account menu
// that way. A page that needs its own slot content puts the menu back inside it
// with {{template "ui-account" .Layout}}.
//
// Logout and the Links' Href are root-relative like the rest of the app's URLs;
// when Layout.Base is set the menu prefixes them with it (Layout.Rooted).
type Account struct {
	// Email (or a name) heads the open menu and is the summary's tooltip.
	Email string
	// Links are the account pages: API tokens, settings, passkeys. Current
	// marks the page showing (aria-current), as in Layout.Nav.
	Links []NavItem
	// Logout is the sign-out form's action (POST): "/logout", "/auth/logout".
	// Empty leaves the sign-out button out.
	Logout string
	// LogoutLabel and Label (the summary's accessible name) default to the
	// Layout.Lang words: "Sign out" / "Menu", "Salir" / "Menú".
	LogoutLabel string
	Label       string
}

// SignIn is the sign-in page: {{template "ui-signin" .SignIn}} in the app's
// login.html content block. It covers the three ways the apps sign in: a
// passkey (booktracker, plants, gigs, foodtracker, 3d-models), the first
// owner creating that passkey, and Google (gym, tango, photo, video).
//
// The passkey buttons are driven by static/ui-passkey.js, which ui.js loads on
// its own when the page has a [data-ui-passkey] button. It posts to the
// endpoints below, so an app keeps the routes it already has.
type SignIn struct {
	Title string // the h1: "Plantas", "Your books, in one place"
	Intro string // one optional line under it
	// Lang picks the default words, "es" or "en" (empty is "en", like
	// Layout.Lang). Every word can also be set below.
	Lang string

	// Passkey shows the passkey button. HasOwner false turns it into the
	// first-visit "Create a passkey" (registration), whose holder becomes the
	// owner; true is "Sign in with a passkey".
	Passkey  bool
	HasOwner bool
	// Code, when set, is the label of a one-time-code field the registration
	// posts with its begin request ({"code": "..."}), as 3d-models' does.
	Code string
	// The ceremony endpoints. Empty means booktracker's routes, which plants,
	// gigs and foodtracker share: /passkey/login/begin, /passkey/login/finish,
	// /passkey/register/begin, /passkey/register/finish (after Base).
	LoginBegin, LoginFinish       string
	RegisterBegin, RegisterFinish string
	// Redirect is where a finished ceremony goes. Empty: the "redirect" the
	// server answered with, else the app's root.
	Redirect string

	// Google, when set, is the URL of the app's Google sign-in (a GET that
	// starts OAuth): "/auth/google".
	Google string

	// Error is a server-side message shown in the error line (an OAuth
	// "denied"); the passkey script writes its own failures in the same line.
	Error string
	// Note is a small muted line at the end ("Lost every device? ...").
	Note string

	// Labels for the buttons; empty uses the Lang words.
	LoginLabel, RegisterLabel, GoogleLabel string

	// Base is Layout.Base, for an app that prefixes its own URLs (3d-models).
	// It goes before the default endpoints. Leave it empty under WithBase,
	// which adds the prefix itself.
	Base string
}

func (s SignIn) endpoint(set, kind, step string) string {
	if set != "" {
		return set
	}
	return s.Base + "/passkey/" + kind + "/" + step
}

// Begin and Finish are the ceremony URLs the button carries.
func (s SignIn) Begin(kind string) string {
	if kind == "login" {
		return s.endpoint(s.LoginBegin, kind, "begin")
	}
	return s.endpoint(s.RegisterBegin, kind, "begin")
}

func (s SignIn) Finish(kind string) string {
	if kind == "login" {
		return s.endpoint(s.LoginFinish, kind, "finish")
	}
	return s.endpoint(s.RegisterFinish, kind, "finish")
}

// Access is the API tokens page ("Acceso"): {{template "ui-tokens" .Access}}.
// Mint form, the new secret shown once with a Copy button, the tokens with
// their revoke buttons (confirmed), and optionally "Add a passkey". Seven apps
// had their own; they post to the same two kinds of route, so both are set
// here rather than changed in the apps.
type Access struct {
	Lang string // "es" or "en" (empty is "en")

	// Tokens are listed newest first as given, revoked ones too (muted).
	Tokens []Token
	// NewToken is the secret just minted. The store hands it over once, so
	// this render is the only one that shows it.
	NewToken string

	// MintAction receives POST label=...; empty is Base+"/tokens".
	MintAction string
	// RevokeAction receives POST id=...; "{id}" in it is replaced with the
	// token's ID ("/tokens/{id}/revoke", phototracker and gymtracker). Empty is
	// Base+"/tokens/revoke" (booktracker, plants, gigs, tango, food).
	RevokeAction string
	// Placeholder for the label field; empty uses the Lang word.
	Placeholder string

	// Notice and Error are the page's ok and error notes ("Saved.", a refused
	// label).
	Notice, Error string

	// Passkey adds an "Add a passkey" button (a registration while signed
	// in), going to PasskeyRedirect when it is done (empty: where the server
	// says, else the root).
	Passkey         bool
	PasskeyRedirect string
	// RegisterBegin and RegisterFinish as in SignIn.
	RegisterBegin, RegisterFinish string

	// Base is Layout.Base for an app that prefixes its own URLs; empty under
	// WithBase.
	Base string
}

// Mint is the mint form's action.
func (a Access) Mint() string {
	if a.MintAction != "" {
		return a.MintAction
	}
	return a.Base + "/tokens"
}

// Revoke is the revoke form's action for one token.
func (a Access) Revoke(id string) string {
	act := a.RevokeAction
	if act == "" {
		act = a.Base + "/tokens/revoke"
	}
	return strings.ReplaceAll(act, "{id}", id)
}

// Passkeys returns the SignIn the "Add a passkey" button is rendered from.
func (a Access) Passkeys() SignIn {
	return SignIn{Lang: a.Lang, Base: a.Base, RegisterBegin: a.RegisterBegin,
		RegisterFinish: a.RegisterFinish, Redirect: a.PasskeyRedirect}
}

// Token is one API token row.
type Token struct {
	ID       string
	Label    string
	Created  time.Time
	LastUsed time.Time // zero: never used
	Revoked  time.Time // zero: live
}

// Live reports whether the token still works.
func (t Token) Live() bool { return t.Revoked.IsZero() }

// The words the partials say, Spanish and English. Spanish is Alan's
// (rioplatense, as plants and gigs write it).
var words = map[string][2]string{
	"menu":          {"Menú", "Menu"},
	"skip":          {"Saltar al contenido", "Skip to content"},
	"back":          {"Volver", "Back"},
	"logout":        {"Salir", "Sign out"},
	"login":         {"Entrar con passkey", "Sign in with a passkey"},
	"register":      {"Crear passkey", "Create a passkey"},
	"waiting":       {"Esperando la passkey…", "Waiting for the passkey…"},
	"owner":         {"Todavía no hay dueño. Creá una passkey para serlo.", "No one owns this app yet. Create a passkey to become its owner."},
	"google":        {"Entrar con Google", "Sign in with Google"},
	"addPasskey":    {"Añadir passkey", "Add a passkey"},
	"passkeys":      {"Passkeys", "Passkeys"},
	"tokens":        {"Tokens de la API", "API tokens"},
	"copyNow":       {"Copialo ahora: no se vuelve a mostrar.", "Copy it now: it won't be shown again."},
	"copy":          {"Copiar", "Copy"},
	"copyToken":     {"Copiar el token", "Copy the token"},
	"tokenLabel":    {"Nombre del token", "Token label"},
	"mint":          {"Crear token", "Mint token"},
	"label":         {"Nombre", "Label"},
	"created":       {"Creado", "Created"},
	"lastUsed":      {"Último uso", "Last used"},
	"never":         {"nunca", "never"},
	"actions":       {"Acciones", "Actions"},
	"revoke":        {"Revocar %s", "Revoke %s"},
	"revokeConfirm": {"¿Revocar %s? Lo que lo use deja de funcionar ya.", "Revoke %s? Anything using it stops working immediately."},
	"revoked":       {"revocado", "revoked"},
	"noTokens":      {"Ningún token todavía.", "No tokens yet."},
}

// Text returns a partial's word in lang ("es"; anything else is English),
// formatted with args.
func Text(lang, key string, args ...any) string {
	w, ok := words[key]
	if !ok {
		return key
	}
	s := w[1]
	if strings.HasPrefix(lang, "es") {
		s = w[0]
	}
	if len(args) > 0 {
		return fmt.Sprintf(s, args...)
	}
	return s
}

var monthsES = [...]string{"ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"}

// ShortDate is "5 dic 2026" or "5 Dec 2026"; the zero time is "".
func ShortDate(lang string, t time.Time) string {
	if t.IsZero() {
		return ""
	}
	if strings.HasPrefix(lang, "es") {
		return fmt.Sprintf("%d %s %d", t.Day(), monthsES[t.Month()-1], t.Year())
	}
	return t.Format("2 Jan 2006")
}

// SignOut is a sign-out button for a page that does not use the trackerui
// layout (a full-screen player, a kiosk) but loads ui.css: a POST form, so a
// link prefetch or a stray GET never signs anyone out.
//
//	{{template "ui-signout" .SignOut}}
//
// It is what Account.Logout renders in the menu, on its own.
type SignOut struct {
	Action string // the POST target: "/logout"
	// Base is the path prefix the app is served under (Layout.Base), put before
	// a root-relative Action. Leave it empty behind WithBase, which does it.
	Base  string
	Lang  string // "es" or "en" (default): the button's word
	Label string // overrides it
}

// URL is Action with Base before it.
func (s SignOut) URL() string { return Layout{Base: s.Base}.Rooted(s.Action) }

// Text is the button's word.
func (s SignOut) Text() string {
	if s.Label != "" {
		return s.Label
	}
	return Text(s.Lang, "logout")
}
