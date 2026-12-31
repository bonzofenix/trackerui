# trackerui

The shared look and feel for the `*tracker` apps — gymtracker, foodtracker,
tangotracker, phototracker, videotracker, booktracker, plants, gigs, 3d-models, loops.

It exists because the design was previously shared by copy-paste. foodtracker's
stylesheet carried a comment saying its palette "follow[s] gymtracker's
app.css" — an arrangement that drifts the moment either side is touched. This
package is the single copy.

## The theme is fixed

One violet-on-cool-black dark theme. No light mode, no toggle, no per-app
accent. The apps differ in content, not palette — that is what makes them read
as one family.

| token | value | |
|---|---|---|
| `--violet` | `#8b5cf6` | accent |
| `--violet-bright` | `#a78bfa` | accent on dark, wordmark |
| `--violet-soft` | `rgba(139,92,246,.14)` | accent fill |
| `--bg` | `#0b0b12` | ground |
| `--surface` / `--surface-2` / `--surface-3` | `#14141f` / `#1c1c2b` / `#24243a` | elevation |
| `--border` | `#2a2a3d` | |
| `--text` / `--muted` / `--faint` | `#f1f1f7` / `#9a9ab5` / `#8a8aa6` | text ramp |
| `--ok` / `--warn` / `--danger` | `#22c55e` / `#f59e0b` / `#ef4444` | status, never themed |

Type is Barlow Condensed (headings and buttons, uppercase) over Barlow (body).

## Fonts are self-hosted

The fonts ship inside the module: the woff2 files of Barlow 400/500/600/700 and
Barlow Condensed 500/600/700 (latin subset, from Google Fonts, SIL OFL 1.1 —
the licence is `static/ui-fonts/OFL.txt`) are embedded, `ui.css` declares them
with `@font-face`, and `StaticHandler` serves them under `ui.FontsPath`
(`/static/ui-fonts/`, cached for a year). No page asks Google for anything, so
an app's CSP needs no `fonts.googleapis.com` / `fonts.gstatic.com`:
`font-src 'self'` (or `default-src 'self'`) is enough.

`ui.FontLink` is kept so apps still compile, but it is **empty**: the
`@font-face` rules live in `ui.css`, so the stylesheet link is all a page needs.
The layout still calls the `fontLink` template func (an app that overrode it to
put tags in `<head>` keeps working); use the `head` block for that instead.

The font URLs in `ui.css` are relative to it, so they follow a path prefix. An
app that mounts `StaticHandler` on all of `/static/` serves them already; one
that mounts `ui.css` and `ui.js` on their exact paths must mount the fonts too,
or every page silently falls back to a system font:

```go
mux.Handle("GET "+ui.FontsPath, ui.StaticHandler())
```

Only `--container` is meant to vary, via `Layout.Width` — a media grid wants
more room than a dashboard.

**Depth comes from border and surface elevation, not shadows.** The only
shadows in the design are two button hovers. Don't add a shadow scale.

## Use

```go
//go:embed templates/*.html
var tmplFS embed.FS

r, err := ui.NewRenderer(tmplFS, "templates", myFuncs)
mux.Handle("GET /static/", ui.StaticHandler())

r.Render(w, "library", data)   // data has a Layout field
```

Each page template defines `content`, and may define `slot` to fill the top
bar's right-hand area and `head` to add tags at the end of `<head>`:

```html
{{define "content"}}<h1>Library</h1>{{end}}
{{define "slot"}}<div class="slot">192 organized</div>{{end}}
{{define "head"}}<meta name="apple-mobile-web-app-title" content="Food">{{end}}
```

`head` is for what only the app knows: the name iOS suggests for the home
screen (`apple-mobile-web-app-title`; without it iOS offers the `<title>`,
"FOODTRACKER"), extra icon links, a preload. It renders after the shared tags,
so it can override one. Put it in a `_head.html` partial to have it on every
page.

Pages are parsed one set each, because they all define `content` — a single
set would let the last file win and every page would render identically.

Files named `_*.html` are partials: parsed into every page and never a page
themselves. Put the shared `slot` (an account menu) in `_menu.html` once; a
page that defines its own `slot` (the sign-in page: an empty one) overrides it.
The same goes for `head`.

## Components

`.card` `.tile` `.block` (+`.ok`/`.warn`/`.danger`/`.idle`) `.grid` `.stat`
`.badge` (+`.accent`/`.ok`/`.warn`/`.danger`) `.tag` `.btn` `.btn-ghost`
`.btn-sm` `.btn-del` `.btn-icon` `.chip` `.tablewrap` `.empty` `.eyebrow`
`.row-between` `.muted` `.small` `.nums` `.text-ok` `.text-warn` `.text-danger`
`.text-accent` `.mono` `.btn-link` `.btn-google` — and the `ui-` patterns below.

Badges follow one formula: solid text colour over the same hue at ~13% alpha.

Buttons are phototracker's (the family's since v0.4): `.btn` is Barlow
Condensed, uppercase, white on `--violet-dark` (`--violet` itself is under AA
with white), 44px tall. `.btn-sm` and `.btn-del` are compact and in the body
face, sentence case, tracked `0.02em` like `.btn` (phototracker's; v0.4 had
`normal`); `.btn-sm` stays 32px on a phone too, and an invisible
`::after` takes its tap area to 44px. A disabled `.btn` (`disabled` or
`aria-disabled="true"`) keeps its colour, dimmed to half, with no hover and a
not-allowed cursor: a selection-gated Like still reads as violet, a busy
"Imprimir" no longer looks pressable.

## Patterns

The shapes every app is built from. `go run ./cmd/demo` serves all of them on
fake data at http://127.0.0.1:8099 — that page is the reference, for authors and
for UX reviews. `cmd/demo/check.mjs` drives it in headless Chrome and checks
every `ui.js` behaviour; run it after touching the script (CI runs it on every
PR, with `go test`, `go vet` and `gofmt`). The rules behind them: cut what is not used, no hint or
instruction text, each thing shown once, actions inline as icons, edit in place,
infer state instead of asking, undo instead of confirm, never numbered pages. A full-screen page is one viewport tall with one flexible region ("Layout rule: viewport-height pages"), never a guessed `calc(100dvh - Npx)`.

### CRUD list

```html
<div class="ui-head"><h1>Cosas</h1><span class="ui-count">60</span>
  <div class="ui-end"><a class="btn btn-sm" href="/cosas/new">{{icon "plus"}}Nueva</a></div></div>
<nav class="ui-filters"><a class="chip" href="/" aria-current="page">Todas</a> …</nav>
<ul class="ui-list" id="items">
  <li class="ui-item">                       <!-- .ui-item.done greys a finished one -->
    <div class="ui-item-main"><a class="ui-item-title" href="/cosas/1">Nombre</a>
      <div class="ui-item-meta">3 días · etiqueta</div></div>
    <div class="ui-item-end">
      <form method="post" action="/cosas/1/done"><button class="btn-icon ok" aria-label="Hecho">{{icon "check"}}</button></form>
      <a class="btn-icon" href="/cosas/1" aria-label="Editar">{{icon "edit"}}</a></div></li>
</ul>
<a class="ui-more" href="/?after=12" data-ui-more="#items">Más</a>
```

One row per item: name, one line of meta, actions as icons. Long text belongs
on the detail page. The load-more link is a real link; `ui.js` fetches it,
appends the next page's `#items` children and loads the next one by itself as
it nears the viewport. Render it only when there is a next page.

After each page is appended, the list fires a bubbling `ui:loaded` event:
`detail.nodes` is the array of new children, `detail.more` is false once the
last page is in. Wire what the new rows need there (thumbnail hover, a counter):

```js
document.getElementById('items').addEventListener('ui:loaded', function (e) {
  e.detail.nodes.forEach(wireHover);
});
```

A page that fails to load (the network, a 401 from an expired session, or a
redirect to a page without the list, as a sign-in page is) does not stop the
list silently: the link turns into a muted "No se pudo cargar más ·
reintentar" (`data-ui-error` on it) that retries on a click, and the list fires
a bubbling `ui:loaderror` (`detail.status` = the HTTP status, 401 for that
redirect, 0 for the network; `detail.link`).

Order that matters (a print queue, a setlist): `<ul class="ui-list"
data-ui-sort="/cosas/{id}/move">` with `data-ui-id` on each row. Hold a row and
drag it (or give the row a `[data-ui-sort-handle]` to drag at once); the drop
POSTs `after=<id of the row above>`, or `before=<id below>` when it lands first.
A failed POST puts the row back with the server's `errors[0]` as a toast. Mark a
row that must stay put (printing now) with `data-ui-sort-locked`, and content
inside a row that takes its own presses (a row opened in place) with
`data-ui-sort-ignore`. No success
toast: dragging it back is the undo. A saved move fires a bubbling `ui:sorted`
event on the list (`detail.id` = the moved row) for a page that shows something
derived from the order. A list swapped in after load (refetched HTML) is made
sortable with `trackerui.sort(list)`.

### CRUD form

`<form class="ui-form">` of `.ui-field` (label + control), `.ui-field-row` to pair
fields when there is room, `.ui-form-actions` with one primary save and the delete
as an icon at `.ui-end`. One form and one save per entity — no separate edit
panel. `input.ui-inline-edit` makes a value editable in place (reads as text until
hovered or focused). Set `Layout.Back` on every detail page.

### Triage deck

For any queue to decide (bookmarks, photos, loops, prints). One card at a time,
swipe or keys, undo instead of confirm:

```html
<span class="ui-count" data-ui-deck-count data-ui-total="60">60</span>
<section class="ui-deck" data-ui-deck>
  <div class="ui-deck-stage" data-ui-deck-stage>
    <article class="ui-deck-card" data-ui-deck-card data-ui-id="1"><div class="ui-deck-body">…</div></article> …
    <p class="ui-deck-empty" data-ui-deck-empty hidden>Nada pendiente</p>
  </div>
  <a href="/triage?after=12" data-ui-deck-more hidden></a>
  <div class="ui-deck-actions">
    <button type="button" class="ui-deck-btn no" data-ui-deck-action="/cosas/{id}/archive"
      data-ui-undo="/cosas/{id}/restore" data-ui-swipe="left" data-ui-dir="-1" data-ui-key="ArrowLeft x"
      aria-label="Archivar">{{icon "x"}}</button>
    <button type="button" class="ui-deck-btn minor" data-ui-deck-undo data-ui-key="u" aria-label="Deshacer">{{icon "undo"}}</button>
    <button type="button" class="ui-deck-btn minor" data-ui-deck-skip data-ui-key="s ArrowDown" aria-label="Saltar">{{icon "skip"}}</button>
    <button type="button" class="ui-deck-btn yes" data-ui-deck-action="/cosas/{id}/keep"
      data-ui-undo="/cosas/{id}/unkeep" data-ui-swipe="right" data-ui-dir="1" data-ui-key="ArrowRight k"
      aria-label="Quedármela">{{icon "check"}}</button>
  </div>
</section>
```

- An action POSTs its URL (`{id}` = the card's `data-ui-id`, `Accept:
  application/json`, empty body) and answers any 2xx. The card leaves at once;
  if the POST fails it comes back on top with an error toast.
- Undo POSTs the action's `data-ui-undo` URL; an action without one cannot be
  undone. Skip sends the card to the back and needs no server; give the skip
  button `data-ui-swipe` to make a swipe mean "keep, next" with no request.
- When fewer than 3 cards are left, the deck fetches `data-ui-deck-more` and adds
  the `[data-ui-deck-card]`s of that page it does not already have.
- The deck needs the script. Link the plain CRUD list from the page for anyone
  without it. No key-hint paragraph: keys live in `data-ui-key` and `aria-label`.
  `ui.js` copies them into `aria-keyshortcuts` and the button's tooltip
  ("Quedármela (→, k)").

#### Stamps, labelled buttons, a swipe up (v0.5)

Every deck gets **drag stamps**: as a card is dragged, the word of the action
the release would take fades in on it (phototracker's KEEP / ARCHIVE), in that
button's colour, full once the drag passes the threshold. The word is the
button's `data-ui-stamp`, else its label, else its `aria-label`, so a v0.4 deck
shows stamps as soon as it bumps; `data-ui-stamp=""` turns one off. A button
press flies the card off with its stamp too.

**Labelled buttons** are an icon and a short word: put the word in a
`.ui-deck-label`; the `aria-label` can go, the word names it. Keys are
unchanged. On a phone the row shares its width equally (five fit at 390px).
Since v0.11 the word sits beside the icon, as on the page's other buttons, and
goes under it only where it would not fit (see "Moving an app to v0.11").

**A third action**: `data-ui-swipe="up"` on an action button makes a drag up
press it (and its card fly up). `.ui-deck-btn.accent` colours it violet. A deck
with one takes vertical drags, so a card whose content is taller than the card
scrolls instead and swipes up only by button or key. tangotracker's "Repasar":

```html
<button type="button" class="ui-deck-btn minor" data-ui-deck-skip data-ui-swipe="left" data-ui-key="ArrowLeft n"
  data-ui-stamp="Ahora no">{{icon "skip"}}<span class="ui-deck-label">Ahora no</span></button>
<button type="button" class="ui-deck-btn minor" data-ui-deck-undo data-ui-key="u">{{icon "undo"}}<span class="ui-deck-label">Deshacer</span></button>
<button type="button" class="ui-deck-btn accent" data-ui-deck-action="/clips/{id}/fav" data-ui-undo="/clips/{id}/unfav"
  data-ui-swipe="up" data-ui-key="ArrowUp f">{{icon "heart"}}<span class="ui-deck-label">Favorito</span></button>
<button type="button" class="ui-deck-btn yes" data-ui-deck-action="/clips/{id}/practiced" data-ui-undo="/clips/{id}/unpractice"
  data-ui-swipe="right" data-ui-key="ArrowRight p" data-ui-stamp="Practicado">{{icon "check"}}<span class="ui-deck-label">Practicado</span></button>
```

(Left there is the skip: "not now", no request. `data-ui-dir` is optional now:
a button flies the way its `data-ui-swipe` points.)

#### Zoom and info (v0.5, opt-in)

- **Tap to zoom**: `data-ui-deck-zoom` on `[data-ui-deck]`. A tap on the card's
  picture (its `[data-ui-deck-media]`, else its first `img`) zooms it 2.5x at
  that point; zoomed, a drag pans it (no swipe) and a tap or Escape fits it
  again. The next card starts fitted.
- **Info panel**: a `button[data-ui-deck-info]` (with `data-ui-key="i"`) toggles
  a panel of the top card's details. The details are the card's own
  `<template data-ui-deck-info>…</template>` (inert until shown), or, without
  one, the HTML fragment the button's value URL answers
  (`data-ui-deck-info="/photos/{id}/info"`, fetched once per card). The panel
  follows the deck: decide a card and it shows the next one. It has no
  backdrop and never takes the swipe: on a phone it is a sheet over the lower
  part of the card (its top still swipes), from 1100px it sits beside the
  deck. A tap outside it, its ✕ or Escape close it; the deck's buttons do not.
  A `<dl>` in it is laid out as label / value rows.

```html
<section class="ui-deck" data-ui-deck data-ui-deck-zoom>
  <div class="ui-deck-stage" data-ui-deck-stage>
    <article class="ui-deck-card" data-ui-deck-card data-ui-id="7">
      <img src="/photos/7/web" alt="IMG_0007" draggable="false">
      <template data-ui-deck-info><dl><dt>Cámara</dt><dd>X100V</dd></dl></template>
    </article> …
  </div>
  <div class="ui-deck-actions"> …
    <button type="button" class="ui-deck-btn minor" data-ui-deck-info data-ui-key="i">{{icon "info"}}<span class="ui-deck-label">Info</span></button> …
  </div>
</section>
```

Motion is short (the card flies in 220ms, zoom and the panel take 200ms) and
off under `prefers-reduced-motion`. Bursts (phototracker's frame strip) stay in
phototracker.

### Top-bar search

One field in the top bar, after the nav and next to the account menu, on every
page that sets `Layout.Search`:

```go
l.Search = &ui.Search{Action: "/search", Value: r.URL.Query().Get("q"),
	Placeholder: "Buscar clips, profes, tags…"}   // Param "q", Label = Placeholder by default
```

It renders `<form class="ui-search ui-search-top" action="/search" method="get"
role="search" data-ui-search>` with a `type="search"` field. `/` focuses it from
anywhere unless a field has the focus, Escape clears it (a second Escape leaves
it), Enter searches. On a phone it rests as a 44px magnifier (violet when a
query is in it) and, while typed in, opens over the whole bar, so the back
arrow, wordmark, nav and account menu all keep their place at 390px. Leave
`Search` nil on a page that should not have it (a player). Its `action` is
root-relative like every other URL: it carries `Layout.Base`, or `WithBase`
adds the prefix. To put it somewhere else (inside a slot), call
`{{template "ui-search" .Layout.Search}}` there and leave the field nil. An
in-page search form gets the `/` key too by carrying `data-ui-search`.

### Sheet, menu, toast

- `<dialog class="ui-sheet" id="x">` opened by any `[data-ui-sheet="x"]`: bottom
  sheet on a phone, side panel on a wide screen. Escape, a backdrop click or a
  `[data-ui-sheet-close]` button close it. For details and small edits that should
  not leave the page.
- `<details class="ui-menu"><summary>…</summary><div class="ui-menu-items">`. Opens
  with no script; `ui.js` closes it on an outside click and on Escape, and the
  arrow keys (Home, End) walk its items. **A top-bar menu is ☰**
  (`<summary class="btn-icon" aria-label="Menú">{{icon "menu"}}</summary>`, which
  `Layout.Account` renders for you); **⋮ (`{{icon "more"}}`) is for a row's or an
  item's actions** inside the page. A summary that is a word ("Ordenar") gets a
  chevron that turns up while open. `.ui-menu-head` is a first line that is not a
  link (the signed-in address); an `<hr>` separates groups; a link with
  `aria-current="page"` is marked.
- `<dialog class="ui-sheet" data-ui-open>` opens as the page loads: the server
  wants it open (a link like `?part=2` that goes straight to its sheet, a form
  that came back with an error).
- `trackerui.toast(text, {undo: fn, error: true})` for a short status line.
- `<textarea data-ui-enter-send>`: Enter submits, Shift+Enter is a new line.
- `<button data-ui-busy="Sending…">`: on submit the button is disabled with that
  text, so a double tap cannot repeat a slow action (send an email, start a print).
- `<form class="ui-search" role="search"><input type="search"> <select>…</select></form>`:
  the search bar, one row; a tag `<select>` or a filter `.btn-icon` sits at its end.
- `<span class="tag">epub <button class="tag-x" aria-label="Remove epub">×</button></span>`:
  a removable tag; `<ul class="ui-tags">` for a wrapping list of them. Tags stay
  small on a phone (only their tap area grows); filters people tap often are
  `.chip`s in `.ui-filters`.
- `.btn-icon[aria-pressed="true"]`: a toggle icon (pin, favourite) that is on.

### Account menu (v0.6)

The layout renders it at the right of the top bar from `Layout.Account`, so an
app needs no `_menu.html`:

```go
l.Account = &ui.Account{Email: user.Email, Logout: "/logout",
	Links: []ui.NavItem{{Label: "API tokens", Href: "/tokens", Current: page == "tokens"}}}
```

☰ in the bar (`aria-label` "Menú" / "Menu", or `Account.Label`); open, the
address is its first line (`.ui-menu-head`), then the links, then a sign-out
form posting to `Logout` (left out when empty; `LogoutLabel` renames it). Leave
`Account` nil on the sign-in page. With no `Email` the open menu has no first
line (nothing empty is drawn).

> **A page or partial that defines a non-empty `slot` block replaces the account
> menu, silently.** 3d-models lost its menu that way. If the slot has content of
> its own, put the menu back inside it: `{{define "slot"}}<div class="slot">counters
> {{template "ui-account" .Layout}}</div>{{end}}` (tangotracker's slot with
> counters does). Check every `{{define "slot"}}` in the app when moving to `Layout.Account`.

`Logout` and the `Links`' `Href` are written like the rest of the app's URLs; when
`Layout.Base` is set (and `WithBase` is not used) the menu puts it before the
root-relative ones (`"/logout"` is `"/3d/logout"`; one that already has it, or
an absolute URL, is left alone).

#### A sign-out button on its own (v0.7)

A page without the layout (a full-screen player, a kiosk) that still links
`ui.css` gets the same sign-out from `{{template "ui-signout" .SignOut}}`, fed a
`ui.SignOut{Action: "/logout", Base: layout.Base, Lang: "es"}`: a POST form, so a
prefetch or a crawler never signs anyone out. `Label` renames it.

### Sign-in (v0.6)

`{{template "ui-signin" .SignIn}}` is the whole sign-in page, fed a `ui.SignIn`:

```go
ui.SignIn{Title: "Plantas", Lang: "es", Passkey: true, HasOwner: hasOwner,
	Note: "¿Perdiste todos los dispositivos? En el servidor: plants reset-passkeys."}
ui.SignIn{Title: "Your tango, indexed", Intro: "Sign in to browse the library.", Google: "/auth/google", Error: msg}
ui.SignIn{Title: "Registrar passkey", Lang: "es", Passkey: true, Code: "Código de un solo uso",   // 3d-models
	RegisterBegin: base + "/auth/register/begin", RegisterFinish: base + "/auth/register/finish", Redirect: base + "/"}
```

| field | |
|---|---|
| `Passkey`, `HasOwner` | a passkey button: "Entrar con passkey" with an owner, "Crear passkey" (and the one owner line) without one |
| `Code` | the label of a one-time-code field posted with the registration's begin (`{"code": …}`) |
| `LoginBegin` `LoginFinish` `RegisterBegin` `RegisterFinish` | the app's ceremony routes; empty is booktracker's `/passkey/{login,register}/{begin,finish}` (plants, gigs, food) after `Base` |
| `Redirect` | where a finished ceremony goes; empty is the server's `redirect`, else the root |
| `Google` | the Google sign-in URL: a white Google button (Google's guidelines) |
| `Error`, `Note` | the error line (server-side: an OAuth "denied"), a small last line |
| `LoginLabel` `RegisterLabel` `GoogleLabel`, `Lang` | the words; `Lang` "es" or "en" (default) |
| `Base` | `Layout.Base` for an app that prefixes its own URLs; empty under `WithBase` |

The passkey buttons are `button[data-ui-passkey="login|register"]` carrying
`data-ui-passkey-begin`, `-finish`, `-redirect`, `-error` (the error line's id) and
`data-ui-busy`; root-relative, so `WithBase` prefixes them. **`static/ui-passkey.js`**
runs the ceremony; `ui.js` loads it from next to itself when a page has such a
button, so no `<script>` tag is needed. It speaks both servers' shapes: a bare
`{publicKey}` (go-webauthn: booktracker, plants, gigs, food) and 3d-models'
`{ok, id, options: {publicKey}}` with `?id=` on finish; a non-2xx or `"ok": false`
writes its `error` in the error line. A server's root-relative `redirect` gets the
app's prefix back. Messages follow the nearest `lang` (es/en) and can be set per
button (`data-ui-msg-cancel`, `-exists`, `-unsupported`, `-insecure`). A page that
drives the ceremony itself calls `trackerui.passkey("login", {begin, finish})`
(videotracker's per-tab lock); a button fires `ui:passkey` before it navigates,
and `preventDefault()` keeps the page.

**Mount it on the public mux.** An app that mounts `StaticHandler` on all of
`/static/` serves it already; one that mounts `ui.css` and `ui.js` on exact paths
adds `public.Handle("GET "+ui.PasskeyScriptPath, ui.StaticHandler())`.

### Access: API tokens (v0.6)

`{{template "ui-tokens" .Access}}` under the page's heading: a one-row mint form,
the new secret shown once in a violet box with **Copiar**, the tokens table
(name, created, last used, a trash icon that asks before it revokes; revoked rows
stay, struck through), and optionally "Añadir passkey".

```go
ui.Access{Lang: "es", Tokens: rows, NewToken: secret, Notice: notice, Error: errMsg,
	RevokeAction: "/tokens/{id}/revoke",            // empty: /tokens/revoke with id=…
	Passkey: true, PasskeyRedirect: "/tokens?saved=1"}
// rows: []ui.Token{{ID: "7", Label: "hermes", Created: t, LastUsed: t2, Revoked: zero}}
```

`MintAction` defaults to `/tokens` (`label=…`); every revoke form also carries
`id=…`, so both route styles work. `NewToken` is shown on that render only, as the
stores hand it over once. `Placeholder` sets the label field's hint.

### Confirm and copy (v0.6)

- `data-ui-confirm="¿Revocar hermes?"` on a form, a submit button (it wins over
  its form: a batch form with one destructive button), a link or a plain button:
  `window.confirm` first. `{count}` becomes the number of the form's checked
  `name="id"` boxes. Runs before `data-ui-busy`, htmx and an app's own submit
  handler, so a cancel stops all of them. For the irreversible; everything else
  is undo.
- `data-ui-copy="#new-token"` copies that element's text (or an input's value);
  `data-ui-copy-text="…"` copies the literal. The button's text reads "Copiado"
  for a moment (an icon-only button toasts it). Without the clipboard API (http, a
  refused permission) it falls back to `execCommand`, then to selecting the text.

### Dropdowns (v0.6)

A `select` has one look in every browser: no native arrow, a stroked chevron like
the icons (two gradients, so a CSP needs no `img-src data:`), the inputs' 44px
height and padding, the focus ring, dimmed when disabled, dark options. It works
inside `.ui-field`, `.ui-search` and as `select.ui-inline-edit` (the chevron
shows on hover and focus). A list box (`multiple`, `size` > 1) keeps no chevron.
Apps drop their own select rules.

### Icon nav (v0.6)

tangotracker's top bar: give the nav items icons and the bar is icons, with the
label as `aria-label` and tooltip and `aria-current` on the current page:

```go
Nav: []ui.NavItem{{Label: "Upload", Href: "/upload", Icon: "upload"}, {Label: "Tags", Href: "/tags", Icon: "tag"},
	{Label: "Categories", Href: "/categories", Icon: "list"}, {Label: "Teachers", Href: "/teachers", Icon: "graduation"},
	{Label: "Partners", Href: "/partners", Icon: "users"}, {Label: "History", Href: "/history", Icon: "history"}}
```

Icons only, on a desktop too. On a phone the wordmark shows its initials ("TT",
the accent half in violet; the full wordmark stays the link's name), and on a
detail page the back arrow takes its place; the icons are 36px wide (44px tall),
so six of them, the search magnifier and ☰ fit at 390px. A nav without icons is
unchanged.

### Top bar on a phone (v0.7)

One bar, three ways to fit a phone, chosen by `Layout.NavMode`; an app never
overrides `.topbar` or `nav`:

| `NavMode` | at 640px and below | above |
|---|---|---|
| `""` / `"scroll"` | one row, the tabs scroll sideways under a fade | the same row |
| `"wrap"` | the tabs drop to a second row and wrap; nothing is hidden | one row, wrapping if it must |
| `"icons"` | an item with an `Icon` is the icon alone (its label is the link's name) | icon and label side by side |

```go
ui.Layout{
	Brand:   ui.Brand{Prefix: "FOOD", Suffix: "TRACKER", Href: "/", Short: "FT"},
	NavMode: "icons",
	Nav: []ui.NavItem{{Label: "Hoy", Href: "/", Icon: "list"}, {Label: "Gente", Href: "/people", Icon: "people"}},
}
```

`Brand.Short` is what a phone shows in place of the wordmark ("FT": the first
half plain, the rest in the accent; the full wordmark stays the link's name).
Without it, `"icons"` and the v0.6 icon nav show the initials, and the other
modes keep the full wordmark. Items without an `Icon` stay text in every mode.
A tab with `aria-current="true"` (a scroll-spy) is styled like `"page"`.
The v0.6 icon nav (items with an `Icon` and no `NavMode`) is unchanged: icons
only, on every width. New icons for navs: `person` `people` `signout`.

### Row that opens in place (v0.7)

plants' plant rows and 3d-models' print rows: a tap fetches the row's page and
mounts a part of it under the row. One open at a time, kept in the URL.

```html
<ul class="ui-list" id="plants" data-ui-expand="[data-ui-detail]">
  <li class="ui-item" data-ui-id="7">
    <div class="ui-item-main"><a class="ui-item-title" href="/plant/7">Monstera</a></div>
    <div class="ui-item-end"><span class="ui-chevron">{{icon "next"}}</span></div>
  </li>
</ul>
```

`data-ui-expand` is the selector pulled out of the fetched page (the first
match; it is what the app already renders on its detail page (plants'
`[data-plant-detail]`), so there is no second template). The row needs `data-ui-id`
and a title link (`data-ui-expand-link` names another). Then:

- the row gets `.ui-open` and the link `aria-expanded`; the panel is
  `div.ui-item-panel` (full row width, `data-ui-sort-ignore`, so a sortable
  list does not start a drag inside it), `.ui-skeleton` with `aria-busy` while
  the page loads;
- the open row is `?open=ID` (`data-ui-expand-param` renames it), opened and
  scrolled to on load; an id that is not in the list is dropped;
- a tap anywhere on the row opens it, a second one closes it. A modifier-click,
  a tap on a button, link or field in the row, or inside the open panel falls
  through; a page without the selector, or a failed fetch, navigates to the link;
- `ui:expanded` and `ui:collapsed` bubble from the row (`detail.id`,
  `detail.panel`): mount 3d-models' STL viewer on the first, stop it on the
  second. A list swapped in later: `trackerui.expand(list)`;
- `.ui-chevron` turns down while the row is open; `.ui-skeleton` is the shimmer
  for any empty block waiting for content (give it a height).

### Forms posted with fetch (v0.7)

`form[data-ui-fetch]`: the submit is sent with fetch and the page stays put.
With no script the form posts and redirects as before, so the server keeps that
path. The request says `Accept: application/json, text/html;q=0.8`. A refused
`data-ui-confirm` sends nothing (it runs first), and a submit button's
`data-ui-busy` text shows while it is in flight.

```html
<!-- a toggle: flips at once, rolls back with an error toast if the server says no -->
<form method="post" action="/clips/7/heart" data-ui-fetch data-ui-pressed-key="hearted" data-ui-count="#hearts">
  <input type="hidden" name="on" value="1" data-ui-toggle-input="1,0">
  <button class="btn-icon ui-fill" aria-pressed="false" aria-label="Favorito"
    data-ui-label-off="Favorito" data-ui-label-on="Quitar de favoritos">{{icon "heart"}}</button>
</form>

<!-- replace parts of the page: from the response, or from a refetch of this URL -->
<div id="queue" data-ui-refresh>…</div>
<form method="post" action="/books/3/sent" data-ui-fetch data-ui-refresh="#queue, #books">…</form>
```

| attribute | on | does |
|---|---|---|
| `aria-pressed` | the submitter, else the first in the form | the toggle; flipped before the answer, restored on a refusal |
| `data-ui-pressed-key="hearted"` | the form | the answer's `{"hearted": true}` settles it (default key `pressed`) |
| `data-ui-toggle-input="WHEN_OFF,WHEN_ON"` | a hidden input | its value follows the toggle, so the next post asks for the opposite |
| `data-ui-label-off`, `-on` | the toggle | reword `aria-label` and `title` |
| `data-ui-count="SEL"` | the form | the number in `SEL` moves by one with the toggle (and back) |
| `data-ui-refresh="SEL"` | the form | after a 2xx, swap `SEL` (empty: every `[data-ui-refresh][id]`) for the same parts of the response when it is the page (a redirect back to the list), else of a refetch; sortable and expandable lists are re-bound, focus stays on the same control, a page without them (a sign-in page) reloads |
| `data-ui-remove="SEL"` | the form | remove its closest `SEL` once the server took it (a deleted row) |
| `data-ui-toast="TEXT"` | the form | say it worked |

A refusal toasts the answer's `errors[0]` (or `error`, `message`), else
"No se pudo guardar" / "Could not save" by `Layout.Lang`. Events on the form:
`ui:posted` (`detail.status`, `detail.data`: the JSON answer or null) and
`ui:postfailed` (`detail.status`, `detail.message`); `ui:refreshed` on each swapped part.
`trackerui.refresh(sel)` does the swap alone and returns a promise. `.btn-icon.ui-fill`
draws a pressed toggle as a solid glyph (a heart, a star).

### Media card (v0.7)

tangotracker's and videotracker's clips, phototracker's tiles, loops' loops: a
thumbnail, a two-line title, a meta line, badges and buttons on the image.

The markup is the app's own, from these classes (there is no Go struct or
template for the card; `ui.Overlay` and `{{template "ui-overlay-btns" .Overlays}}`
draw the buttons over the image):

- `.tile.ui-card-media` > `.ui-thumb` (aspect ratio from `--ratio`, `img` lazy,
  `object-fit: cover`) + `.ui-card-body` (`a.ui-card-title.ui-clamp-2`,
  `.ui-card-meta`). `.ui-clamp-2` is a utility: two lines, then an ellipsis; on
  a list row's `.ui-item-title` it lets the title wrap (loops).
- Badges: `.ui-badges` bottom left, `.ui-badges-end` bottom right, dark glass
  over the image, tones as `.badge` (`accent`, `ok`, `warn`, `danger`).
- Overlays: `.ui-overlay` top right (`.ui-overlay-start` top left),
  `.ui-overlay-btn` 36px (a 44px target on touch). A `Toggle` is a
  `data-ui-fetch` form: it flips at once, draws solid when on (`Tone: "pink"`
  for a heart), rolls back with a toast on a refusal; `CountSel` moves a counter
  with it. `Href` makes it a link. The buttons are siblings of the thumbnail
  link, never inside it.
- **Hover preview stays in the app.** With `data-ui-hover` on the card, a mouse
  resting on the thumb for 250ms (`data-ui-hover-delay`) fires `ui:previewstart`
  on `.ui-thumb`, leaving it `ui:previewend`; `detail` = `{card, thumb, hover}`.
  A touch screen fires neither. Scrub a sprite or play a muted clip there.

### Progress bar, stat grid, sparkline (v0.7)

```html
{{bar .Done .Total "ok"}}   <!-- value, max, tone: "" (accent) "ok" "warn" "danger" "idle" -->
<div class="ui-bar ui-bar-lg"><i style="width:30%"></i><i class="ok" style="width:20%"></i></div>   <!-- segments -->

<div class="ui-stats">
  <div class="stat"><div class="v">42<small>%</small></div><div class="l">Humedad</div><em>hace 3 h</em></div>
</div>

<div class="stat"><div class="v">74,2<small>kg</small></div>{{sparkline .Weights}}</div>
```

- `.ui-bar` is 8px (`.ui-bar-lg` 12px), the fill an `<i>` whose width is its
  share; several `<i>` sit side by side. `{{bar value max tone}}` (Go:
  `ui.Bar`, `ui.BarSegments(max, ui.Segment{Value, Tone, Title}…)`) writes it with
  `role="progressbar"`, capped at 100%.
- `.ui-stats` is a grid of `.stat` tiles (auto-fit, 110px at least). In a tile,
  `small` after the number is its unit and `em` a note under the label.
- **The sparkline is drawn on the server** as inline SVG in the `--chart-1`
  token (so it follows the palette and needs no script or library).
  `ui.Sparkline(vals)` (`{{sparkline vals}}`) is a bare 120x32 line with a dot on
  the last value; `math.NaN()` is a gap. No finite value is the empty string.
  The full `ui.Chart` (axes, areas, bars) was removed after v0.13: no app used it.

### Collapsible section (v0.7)

`<details class="ui-disclosure"><summary>Lunes <span class="ui-count">3</span></summary>…</details>`:
a 44px summary, one chevron that turns, no script. gymtracker's days,
foodtracker's habit list, tangotracker's facets on a phone.

### Notes, code, links, colours (v0.6)

- `<p class="ui-note ok" role="status">Guardado.</p>`, `.ui-note.danger` with
  `role="alert"`, `.ui-note.warn`: how the last action went.
- `.ui-form-error` takes no room while empty or `hidden` (the line a script fills).
- `code`, `kbd`, `samp`, `pre`, `.mono` are `--font-mono`; inline `code` is a small
  chip, `pre` a box that wraps.
- A link in running text (`main` `a` without a class) is violet; classed links keep
  their look. `.btn-link` is a button that reads as a link.
- `.text-ok` `.text-warn` `.text-danger` `.text-accent`: status as text colour.
- `.tablewrap.fit`: a short table that fits a phone (no 520px floor, cells wrap).
- Data hues `--blue` `--amber` `--pink` (+`-soft`) and chart tokens `--chart-1`…`--chart-6`
  (violet, blue, amber, green, pink, muted), `--chart-grid`, `--chart-axis`,
  `--chart-threshold`: a chart or marker uses these, never its own hex.

### Deck: JSON bodies and a confirm on 409 (v0.6)

- `data-ui-body='{"until":"2026-12-12"}'` on a `data-ui-deck-action` button (`{id}`
  in it is the card's id), and/or on the card (merged, the button's fields win):
  the action posts that JSON as `application/json` instead of an empty form, same
  origin as before.
- An action that answers **409** with `{"confirm": "¿Seguro? Vence en 45 días"}`
  (or `{"needs_confirm": true, "error": "…"}`) is asked with `window.confirm`; OK
  sends it again with `"confirm": true` in the JSON (`confirm=1` for a form),
  Cancel puts the card back with no error. Any other failure toasts the server's
  `errors[0]` / `error`, else the generic line.

### Deck: clips and captions (v0.8)

A card's media can be a `<video>` as well as an `<img>`: straight in the card,
`muted loop playsinline preload="none"`, framed on black like a picture
(`object-fit: contain`, no pointer events, so a drag on it is the swipe). `ui.js`
plays the card on top only (not under `prefers-reduced-motion`), sets
`preload="auto"` on it and the one behind so the next clip is ready, and pauses
every other one, a card flying off included. Nothing to wire up.

A `.ui-deck-caption` after the media sits under it, and the media takes the room
the caption leaves (the card does not scroll): `.ui-deck-title` (clamp it with
`.ui-clamp-2`), `.ui-deck-sub` (a muted line), `.ui-deck-tags` (a row of `.chip`s,
shown, not tapped). Without a caption a picture still fills the card, as before.

An undoable action can answer with what undoing it takes. `{"undo": false}` says
it changed nothing (the heart on a clip that already was a favourite), so Undo
puts the card back and posts nothing; `{"undo": "/url"}` posts there instead of
the button's `data-ui-undo`. Any other answer (204, HTML, JSON without `undo`)
keeps the button's undo. An undo pressed before the answer arrived waits for it.

```html
<article class="ui-deck-card" data-ui-deck-card data-ui-id="{{.ID}}">
  <video src="/media/{{.ID}}" muted loop playsinline preload="none" draggable="false" aria-label="{{.Title}}"></video>
  <div class="ui-deck-caption">
    <h2 class="ui-deck-title ui-clamp-2">{{.Title}}</h2>
    <p class="ui-deck-sub">{{.Teacher}} · practiced {{.Drills}}×</p>
    <p class="ui-deck-tags">{{range .Tags}}<span class="chip">{{.}}</span>{{end}}</p>
  </div>
</article>
…
<button type="button" class="ui-deck-btn accent" data-ui-deck-action="/v/{id}/favourite" data-ui-undo="/v/{id}/unfavourite"
  data-ui-swipe="up" data-ui-key="ArrowUp f">{{icon "heart"}}<span class="ui-deck-label">Favourite</span></button>
```

```go
// POST /v/{id}/favourite: nothing to undo when it already was one.
if was {
	writeJSON(w, map[string]any{"hearted": true, "undo": false})
	return
}
```

The demo's `/clips` is this deck.

### Chat thread (v0.9)

A conversation between the person using the app ("me", on the right) and the
other side (an assistant, a contact, on the left), with a composer stuck to the
bottom of the screen. Rows are `<li>`s in an `ol.ui-chat-log`:

- `.ui-msg` (the other side) and `.ui-msg.ui-msg-mine` hold a `.ui-msg-bubble`:
  `.ui-msg-who` (a name), `.ui-msg-text` (`white-space: pre-wrap`), `.ui-msg-meta`
  (a time). My bubbles are accent-tinted.
- `.ui-msg-sys`: a centred line (a date, "the task finished", an error).
- `.ui-msg-replies` after the bubble: quick replies, `button.chip[data-ui-reply="text"]`.
  They show **under the last row only**: once anything follows, CSS hides them.
  A tap sends the text as my message.
- `.ui-chat-card` in a `.ui-msg`: something the conversation started (a task
  and its status): `.ui-chat-card-head` with `.ui-chat-card-title` and a
  `.badge`, `.ui-chat-card-sub`, and a `{{bar}}` if there is progress.
  `.ui-chat-card-actions` (v0.10) at its bottom is a row of `.btn.btn-sm.btn-ghost`
  ("Open session ↗", "Cancel task" with `data-ui-confirm`), laid out as
  `.ui-draft-actions` is: it wraps, and each button keeps its own width (the
  card itself is a grid, which would stretch them).
- `.ui-draft` in a `.ui-msg`: text written for someone else, to copy and send
  by hand: `.ui-draft-label`, `.ui-draft-text` (give it an id),
  `.ui-draft-actions` with a `.btn.btn-sm` `data-ui-copy="#id"` button and any `.btn.btn-sm.btn-ghost` link.
- The typing row (`li[data-ui-typing]`, three dots and a label) is drawn by
  `ui.js`.

`form.ui-chat-composer` (a `textarea` that grows to 160px, a send button) is
`position: sticky; bottom: 0`, and a page that has one drops the container's
bottom padding, so it sits on the screen's bottom edge, the safe area
included. Give the textarea `data-ui-enter-send` for Enter to send.

What `ui.js` does for a `[data-ui-chat]`:

- **Opens at the end** (unless the URL has a #hash), a reload too (v0.9.2: the
  page sets `history.scrollRestoration = 'manual'`, so the browser does not put
  back a position short of the rows that came since), and keeps the end in view
  when a row arrives, or is replaced by a taller one, while the reader is there.
- **Sends the composer with fetch** when the form has `data-ui-chat-send`
  (`="json"`: the form's fields as a JSON object; otherwise urlencoded). The text
  shows at once as my message and the field empties. A non-2xx answer or
  `{"ok": false}` marks the message (`.ui-msg-failed`, red border, "Not sent ·
  tap to retry"); a tap sends it again. `ui:chatsent` / `ui:chatsendfailed`
  carry `{text, el}`. Without `data-ui-chat-send` the form submits as the app
  wants, and a quick reply fills the field and submits it.
- **Plays a server-sent event stream** from `data-ui-chat-stream="URL"`
  (`EventSource`, credentials included):

  | event | data | effect |
  |---|---|---|
  | `typing` | `{"on": true, "label": "…"}` | the typing row (label: the event's, else `data-ui-chat-typing`, else "Typing…"); `on: false` hides it |
  | `delta` | `{"id": "m7", "text": "…"}` | text appended to `#m7` (made as the other side's message, named `data-ui-chat-who`, if missing); it shows a caret until `done` |
  | `item` | `{"id": "c3", "html": "<li …>"}` | the row put in place of `#c3` (even when it carries another id: a streamed message replaced by the saved one), or appended (a card whose status moved, a finished message) |
  | `done` | `{"id": "m7"}` | `#m7` is complete; the typing row goes; `ui:chatdone` |
  | `fail` | `{"text": "…"}` | the typing row goes, a `.ui-msg-sys` line says why |

  Every event also fires `ui:chat` `{type, data}` on the `[data-ui-chat]`. When
  the connection drops, the chat shows "Connection lost · reconnecting…"
  (`data-ui-chat-offline`); when it is back, `ui:chatreconnect` tells the app
  to fetch what it missed. Leaving the page (`pagehide`) closes the stream, so
  a page in the back/forward cache holds no connection (browsers allow 6 per
  host over HTTP/1.1); coming back to it opens the stream again and fires
  `ui:chatreconnect` (v0.12.1). Text from the stream and from `add` is text, never
  HTML; only `item` takes markup (the app's own, from its server).
- `trackerui.chat(el)` returns `{add({text, mine, who, id}), typing(on, label),
  item(id, html), delta(id, text), done(id), sys(text), stream(url), send(text), close()}`
  for an app's own script. A chat replaced by `trackerui.refresh` closes its
  stream and the new one starts its own; a log swapped under it (an
  `ol.ui-chat-log[data-ui-refresh][id]`, v0.9.1) keeps the stream, and the
  next rows go into the new log. Do not swap the log while a message streams:
  its half-written row would go.

A streaming endpoint must not be buffered: `Content-Type: text/event-stream`,
`Cache-Control: no-store`, `X-Accel-Buffering: no`, and a flush after every
event; a comment line (`: ping`) every 15–30 s keeps proxies from closing it.

```html
<section class="ui-chat" data-ui-chat data-ui-chat-stream="/c/{{.ID}}/events" data-ui-chat-who="Assistant"
         data-ui-chat-typing="The assistant is typing…">
  <ol class="ui-chat-log" aria-live="polite">
    <li class="ui-msg ui-msg-mine" id="m1"><div class="ui-msg-bubble"><div class="ui-msg-text">Find me a hotel</div></div></li>
    <li class="ui-msg" id="c1"><div class="ui-chat-card"><div class="ui-chat-card-head">
      <span class="ui-chat-card-title">Find a hotel</span><span class="badge accent">Running</span></div>
      <div class="ui-chat-card-actions"><a class="btn btn-sm btn-ghost" href="/s/c1" target="_blank" rel="noopener noreferrer">Open session ↗</a>
        <button type="button" class="btn btn-sm btn-ghost" data-ui-confirm="Cancel this task?">Cancel task</button></div></div></li>
    <li class="ui-msg" id="m2"><div class="ui-msg-bubble"><span class="ui-msg-who">Assistant</span>
        <div class="ui-msg-text">I wrote the message for the owner:</div></div>
      <div class="ui-draft"><span class="ui-draft-label">Draft</span><p class="ui-draft-text" id="d1">Hi Marta, …</p>
        <div class="ui-draft-actions"><button type="button" class="btn btn-sm" data-ui-copy="#d1">{{icon "copy"}}<span>Copy</span></button>
          <a class="btn btn-sm btn-ghost" href="https://wa.me/…" target="_blank" rel="noopener">Open the chat</a></div></div>
      <div class="ui-msg-replies"><button type="button" class="chip" data-ui-reply="Looks good">Looks good</button></div></li>
  </ol>
  <form class="ui-chat-composer" action="/c/{{.ID}}/send" method="post" data-ui-chat-send>
    <textarea name="text" rows="1" placeholder="Write a message…" data-ui-enter-send></textarea>
    <button type="submit" class="btn">Send</button>
  </form>
</section>
```

The demo's `/chat` is this thread, with a stream that types, writes the answer
word by word and then moves the task card to done.

### Chat page (v0.10)

A page that is one chat puts `.ui-chat-page` on its `[data-ui-chat]`. The page
is then the screen's height (`100dvh`, so iOS Safari's toolbars and the
on-screen keyboard are counted; `100vh` where `dvh` is unknown): the top bar and
whatever comes before the chat in the content (a `.ui-head` with a back link,
the title, a badge, a ⋮ menu) stay at the top, the composer stays at the
bottom (the safe area included), and **only the log scrolls** between them.
The document itself does not scroll. A short thread sits by the composer.

```html
<div class="ui-head">
  <a class="btn-icon" href="/chats" aria-label="Back">{{icon "back"}}</a>
  <h1>Trip to Lisbon</h1><span class="badge accent">Running</span>
  <div class="ui-end"><details class="ui-menu"><summary class="btn-icon" aria-label="More">{{icon "more"}}</summary>
    <div class="ui-menu-items">…</div></details></div>
</div>
<section class="ui-chat ui-chat-page" data-ui-chat data-ui-chat-stream="/c/{{.ID}}/events">
  <ol class="ui-chat-log" aria-live="polite">…</ol>
  <form class="ui-chat-composer" action="/c/{{.ID}}/send" method="post" data-ui-chat-send>…</form>
</section>
```

`ui.js` keeps the end in view on whichever scrolls: the page for a plain
`[data-ui-chat]`, the log in a `.ui-chat-page` (any log styled
`overflow-y: auto` counts). The rules are the same: a row that arrives, a
message that grows as it streams (`delta`), a row replaced by a taller one, and
a resize (the keyboard opening, a turned phone) keep a reader who is at the
end there; a reader who scrolled up is left where they are, and followed again
once they scroll back to the end. Keep the head to one line: the title
truncates rather than wraps.

The demo's `/chat/page` is a long thread in this layout.

### Links in text (v0.10)

Text a person or an agent wrote (a task title, a chat message) often carries a
web address. `{{linkify .Title}}` (Go: `ui.Linkify(s string) template.HTML`)
renders it with every `http(s)` address as a link that opens in a new tab,
shown as its host and an arrow:

```html
reservar turno con rolando (<a href="https://www.bcnbarberclub.com/booking-calendar/…?referral=service_list_widget"
  target="_blank" rel="noopener noreferrer" title="https://www.bcnbarberclub.com/…">bcnbarberclub.com ↗</a>) para …
```

- The label is the host (and port), lower case, without `www.`; the whole
  address is the `href` and the `title`.
- Where an address ends: `.,;:!?'"` at its end are the sentence's, not the
  address's, and so is a closing `)` or `]` that closes nothing inside it:
  `(https://serpavi.mivau.gob.es)` links `https://serpavi.mivau.gob.es`, and
  `https://en.wikipedia.org/wiki/Foo_(bar)` keeps its paren. An address needs a
  host (`https://` alone is text).
- Everything else is escaped text. Only `http`, `https`, `mailto`, `tel` and
  `obsidian` hrefs are ever written; `javascript:alert(1)` stays text.

An app's own links (a path into a notes vault, a ticket number) are rules:

```go
type LinkRule struct {
	Pattern *regexp.Regexp
	Href    func(match string) (href string, ok bool) // ok false: the text stays plain
}
func LinkifyRules(s string, rules ...LinkRule) template.HTML

vault := ui.LinkRule{Pattern: regexp.MustCompile(`Cards/[a-z0-9_-]+`), Href: func(m string) (string, bool) {
	if !noteExists(m) {
		return "", false
	}
	return "obsidian://open?vault=Notes&file=" + url.QueryEscape(m), true
}}
funcs := template.FuncMap{"linkify": func(s string) template.HTML { return ui.LinkifyRules(s, vault) }}
```

A rule match is shown as the matched text and an arrow (`Cards/barberclub ↗`),
its href in the title; an href with another scheme is refused like `ok` false.
At each point of the text the earliest match wins; an address wins a tie with a
rule, an earlier rule a tie with a later one. A rule's pattern is matched
against the rest of the text from where the last match ended. Name the func
`linkify` to replace the built-in, as above.

In the browser, `trackerui.linkify(el, rules)` does the same to the text inside
`el`, with the same result: the same text gives the same DOM, so a row the
server rendered and a row the browser linked cannot be told apart. It rewrites
text nodes only (`createElement` / `createTextNode`, never HTML), skips text
already in an `a`, `code`, `pre`, `textarea`, `input`, `button` or `select`, and
changes nothing when run twice. `rules` is optional:
`[{re: /Cards\/[a-z0-9_-]+/, href: function (m) { return exists(m) ? 'obsidian://…' : ''; }}]`.
Rules every call should use go on `trackerui.linkRules`; a page can declare
them before `ui.js` runs:

```html
<script>
  var t = window.trackerui = window.trackerui || {};
  (t.linkRules = t.linkRules || []).push({re: /Cards\/[a-z0-9_-]+/, href: function (m) { return …; }});
</script>
```

`ui.js` links every `[data-ui-linkify]` element once the page's deferred
scripts have run (so an app script's `linkRules` count), and again in what is
put in later: a part swapped by `trackerui.refresh`, a chat `item`, a page of
rows loaded by `data-ui-more`, a row opened by `data-ui-expand`.

In a chat, a message that streams (`delta`) stays plain text while it grows;
on its `done` event (or `trackerui.chat(el).done(id)`) its `.ui-msg-text` is
linked, so it ends with the links the server will render for it. Render a saved
row's text with `{{linkify .Text}}`, or as plain text in a
`<div class="ui-msg-text" data-ui-linkify>`: both give the same DOM.

The demo's `/links` shows each case linked by the server and by `ui.js`, side
by side; `check.mjs` compares them, and on `/chat` it streams an answer with an
address in it ("enlace").

### Unread dot (v0.13)

A row with something new since the user last looked: add `ui-unread` to the
`.ui-item` and put a `.ui-dot` first in it. The dot is 8px, round, violet; the
title turns bold. The dot carries its own words for a screen reader.

```html
<li class="ui-item ui-unread">
  <span class="ui-dot" role="img" aria-label="Unread"></span>
  <div class="ui-item-main"><a class="ui-item-title" href="…">…</a> …</div>
</li>
```

`.ui-dot` works anywhere else too (a chip, a heading). The demo's list marks
rows 2 and 5; `check.mjs` checks the dot and the bold title at 390 and 1280.

### Snooze picker (v0.12)

Gmail's snooze menu. Any `[data-ui-snooze]` opens one menu titled "Snooze
until…" with named times, each with its time on the right, and "Pick date &
time" (a native date and time field). A popover by its trigger on a wide
screen, a bottom sheet on a phone (640px and under). One tap snoozes: the row
leaves, a toast says "Snoozed until Tue 08:00" with Undo.

| | when | at |
|---|---|---|
| Later today | before 17:00 | 18:00 |
| Tomorrow | always | 08:00 |
| Later this week | Monday, Tuesday | Thursday 08:00 |
| This weekend | Monday to Friday | Saturday 08:00 |
| Next week | always | Monday 08:00 |

```html
<div data-ui-tz="Europe/Madrid">   <!-- the zone the times are in; data-ui-now="2026-12-07T10:15" pins the clock -->
  <li class="ui-item" data-ui-id="42"> …
    <button type="button" class="btn-icon" data-ui-snooze="/loops/{id}/snooze"
      data-ui-undo="/loops/{id}/unsnooze" aria-label="Snooze">{{icon "clock"}}</button></li>
</div>
```

- The times are the wall clock of the nearest `[data-ui-tz]` (an IANA zone;
  without one, the device's), computed in the page. The nearest
  `[data-ui-now]` ("YYYY-MM-DDTHH:MM", the server's clock in that zone) wins
  over the device's clock, moved on by the time since the page loaded.
- A pick POSTs `{"until": "YYYY-MM-DDTHH:MM"}` (that zone's wall time, 24 h) to
  the trigger's URL; `{id}` is the trigger's `data-ui-id`, else its row's. A
  409 confirm is asked as in the deck. The row (the trigger's
  `[data-ui-snooze-item]`, else its `.ui-item`) is hidden at once and comes
  back with the server's error if the POST fails. Undo POSTs `data-ui-undo`
  (no Undo without it) and shows the row again.
- Events, bubbling from the trigger: `ui:snoozed` and `ui:unsnoozed`, with
  `detail` `{id, until, when, item}`. Re-render there (`trackerui.refresh`).
- Keys while it is open: 1 to 5 pick the times in order, ↑ ↓ Home End walk
  them, Escape closes. "Pick date & time" checks the date is in the future and
  within a year.
- The words are English, Spanish on a Spanish page (`Layout.Lang`).
- `trackerui.snooze(trigger, pick)` opens it from a script (`pick(until, when)`
  instead of the POST); `trackerui.snoozePresets("2026-12-07T10:15")` is the
  list for that clock.

**In a deck**, `data-ui-snooze` on an action button makes the button (and its
non-arrow keys) open the picker for the top card; the pick is that action with
`"until"` in its JSON body, and its toast's Undo takes back that card even after
other decisions. The button's swipe, and its arrow key, skip the picker:
`data-ui-snooze-swipe="tomorrow"` (or `today`, `week`, `weekend`, `next`)
names the time they take.

```html
<button type="button" class="ui-deck-btn accent" data-ui-deck-action="/loops/{id}/snooze" data-ui-undo="/loops/{id}/unsnooze"
  data-ui-snooze data-ui-snooze-swipe="tomorrow" data-ui-swipe="up" data-ui-key="ArrowUp s"
  data-ui-stamp="Tomorrow">{{icon "clock"}}<span class="ui-deck-label">Snooze</span></button>
```

The demo's `/snooze` has a list, a header button and a deck
(`/snooze?now=2026-12-07T10:15` pins a Monday morning).

### Page language (v0.6)

`Layout.Lang` ("es" or "en", the default) sets `<html lang>` and the layout's own
words: the skip link ("Saltar al contenido"), the back arrow ("Volver"), the
account menu ("Menú", "Salir"). `ui.js` and `ui-passkey.js` word their messages by
the nearest `lang`. Alan's apps set `"es"`.

## Action icons

`{{icon "name"}}` renders an inline SVG in the current colour, `aria-hidden`:
the button around it carries the `aria-label`. Put it in `.btn-icon` (36px,
44px on touch), `.ui-deck-btn` or a `.btn`.

Icons: `alert` `archive` `back` `check` `clock` `copy` `download` `edit` `eye-off` `filter` `graduation` `grid` `heart` `history` `info` `key` `library` `list` `menu` `more` `next` `people` `person` `play` `plus` `printer` `refresh` `search` `select` `shuffle` `signout` `skip` `star` `tag` `trash` `undo` `up` `upload` `user` `users` `x`

## Behind a path prefix

The Mac apps are served below the root (`tailscale serve` maps
`https://host:10000/3d` to the app's `/`, stripping `/3d`). Set
`Layout.Base: "/3d"` and the layout prefixes the shared stylesheet, script and
manifest. Every URL the app writes itself (nav, back, form actions, deck
actions, load-more links) must carry the prefix too.

Or leave the app's URLs root-relative and wrap its handler:
`ui.WithBase("/books", mux)` rewrites, on the way out, root-relative
`href`/`src`/`action`/`formaction`/`content`/`data-ui-*` values in HTML, the web
manifest, `Location` redirects and cookie `Path`s. The app's own scripts take the
prefix from `document.currentScript.src`. booktracker works this way.

`WithBase` rewrites cookie `Path`s too (`Path=/` becomes `Path=/books`). A test that
mints a session cookie itself (an e2e that skips the sign-in) must set that path:
a cookie with `Path=/` is never sent to `/books/...`, and the test fails as signed out.

## Layout rule: viewport-height pages

Never size a full-screen page with a guessed number, as in
`height: clamp(.., calc(100dvh - var(--topbar-h) - 230px), ..)`: the guess breaks the moment a banner or an extra row appears above the buttons, and they fall below the fold on an iPhone.
Make the page one viewport tall (`body:has(.page) { height: 100dvh; display: flex; flex-direction: column }`),
give the one flexible region (photo, list, stage) `flex: 1 1 0; min-height: <floor>; max-height: <cap>`, and everything else (banners, captions, strips, button rows, hints) `flex: none`.
`.ui-deck-stage` (v0.13.1) and `.ui-chat-page` (v0.10) follow it.
The check, at 390x844, 375x667 and 393x852: inject a banner of 1 and 2 lines plus extra rows above the primary action, then assert
`el.getBoundingClientRect().bottom <= innerHeight` for every primary action and `document.documentElement.scrollHeight <= innerHeight`. `cmd/demo/check.mjs` does it for the three deck pages.

## What the layout reserves

Two names are load-bearing, and a page that reuses either breaks something
silently rather than visibly.

`id="main"` — the layout puts it on `<main>` as the skip link's target. A
content block that declares its own gives the document two, and the fragment
resolves to whichever comes first, dropping the reader inside the content
instead of at the top of it. Nothing reports this.

`.skip-link` — the first focusable element on every page.

`{{define "ui-search"}}`, `"ui-account"`, `"ui-signin"`, `"ui-tokens"` — the
layout's templates. A page or partial that defines its own template by one of
those names replaces it on every page.

The layout also sets `scroll-padding-top: 4.5rem` on `<html>`, so that jumps to
a fragment clear the sticky top bar. An app with a taller bar should override
it; one that removes the bar entirely can set it to `0`.

## Overriding

`Layout.Styles` loads after the shared sheet, so an app's own rules win **at
equal specificity**. They do not win automatically: a shared rule written as a
type selector (`button:focus-visible`, (0,2,1)) outranks an app's bare class
(`.heart:focus-visible`, (0,2,0)) regardless of load order. When overriding
something the shared sheet styles by element, match or beat its specificity.

## Moving an app to v0.4

- **Fonts**: if the app mounts `ui.css`/`ui.js` on exact paths, also mount
  `ui.FontsPath`. Drop `fonts.googleapis.com` and `fonts.gstatic.com` from its
  CSP, and any test that expects a Google Fonts link. An override of the
  `fontLink` func that adds head tags moves to a `head` block.
- **Buttons**: delete any override that brought back uppercase condensed
  buttons or compact `.btn-sm` (phototracker's "Buttons: phototracker's look,
  kept" block): it is the default now. A `.btn` that was sentence case is
  uppercase now.
- **Icons**: delete local copies of `download` `shuffle` `refresh` `eye-off`
  `star` `play` `alert` `select` and any `icon` func that wraps `ui.Icon` for
  them.
- **Manifest**: an app that served its own manifest for the 192 or maskable
  icon (or its label) can use `ui.ManifestHandler` with the options above.
- **Load more**: a script that re-implemented `data-ui-more` only to hear about
  appended rows can listen for `ui:loaded` instead.

## What belongs in an app

Every UI pattern lives here; an app carries none of its own.

- An app does not override trackerui's classes: `.btn*`, `.chip`, `.tag`,
  `.badge`, `.card`/`.tile`/`.block`, every `.ui-*`, the type (headings,
  `.eyebrow`, fonts, letter-spacing), the icons, the top bar. No "kept"
  blocks that bring back an older look.
- No local copies of an icon: `{{icon "edit"}}`, `{{icon "download"}}`,
  `{{icon "trash"}}`, one line style. An icon trackerui lacks is added here.
- Something trackerui lacks that a second app could use (a pattern, a state, a
  token) is a PR or an issue on trackerui, not CSS in the app.
- App CSS is only for widgets no other app would have: a video player's
  scrubber, a chart, a print's 3D view, a plant's moisture gauge. Its classes
  carry the app's own prefix, never `ui-`.
- An adoption PR that ends with less app CSS is the right one.

## Moving an app to v0.5

Additive: bump the pin and nothing changes but the stamps a v0.4 deck now shows
while dragging (its buttons' `aria-label`s), the tooltips and
`aria-keyshortcuts` on its deck buttons, and a fly-off for a deck button with
`data-ui-swipe` but no `data-ui-dir`. Then, per app:

- **Small buttons**: `.btn-sm` and `.btn-del` are tracked `0.02em` now;
  delete an override that set it (phototracker).
- **Load more**: a script that toasted or retried a failed `data-ui-more`
  page can go; listen for `ui:loaderror` if the page must react (sign in again).
  The toast trackerui showed on that failure is replaced by the link.
- **tangotracker**: set `Layout.Search` in the layout helper (Action `/search`,
  Value `Filter.Query`, the placeholder) and nil on the player; delete the
  `searchbox` template in `_slot.html` and every page, and the `.slot
  .ui-search` rules in `app.css` (desktop width, the 390px magnifier, hiding
  `.account` while typing). The "Repasar" deck is the markup above. Its
  Edit / Download / Delete row uses `{{icon "edit"}}` `{{icon "download"}}`
  `{{icon "trash"}}` in `.btn-icon`s instead of its solid glyphs.
- **phototracker**: the swipe deck can move to `data-ui-deck` with
  `data-ui-deck-zoom`, labelled buttons and an info panel fed by
  `data-ui-deck-info="/photos/info?id={id}"` (an HTML fragment instead of the
  JSON `info.js` draws). Bursts (frame strip, ticks) and pinch zoom are not in
  trackerui: keep `swipe.js` until those are worth porting.
- **booktracker**, **3d-models** (decks already on `data-ui-deck`): optional —
  add `data-ui-stamp` where the `aria-label` is not the word wanted on the card,
  and `.ui-deck-label` words on the buttons. booktracker's library search can
  become `Layout.Search` if it should be on every page.
- **videotracker**: its search becomes `Layout.Search` when it moves onto
  trackerui.
- **gymtracker**, **foodtracker**, **plants**: nothing to do for v0.5.

## Moving an app to v0.6

Additive: an app that bumps the pin and changes nothing keeps working. What it
sees on the bump: every `select` gets the trackerui chevron (and loses its native
arrow), inline `code`/`pre` get the mono chip/box, unclassed links in `main` turn
violet, a word `summary` in a `.ui-menu` gets a chevron (tangotracker's and
phototracker's address summaries), a deck action answering 409 with
`confirm` now asks instead of failing, and the back arrow is 44px on a touch screen
(its 36px rule outranked the touch size before). `<html lang>` stays `en` until
`Layout.Lang` is set. Then, per app — all of it is deletion:

Everywhere: set `Layout.Lang` (`"es"` for plants, gigs, 3d-models, loops); move
`data-confirm` / `data-copy` attributes to `data-ui-confirm` / `data-ui-copy="#id"`
**in the same commit** that deletes the app's `confirm.js` / `copy.js` (ui.js does
not read the old names, so no confirm is asked twice and none is silently lost);
replace `_menu.html` with `Layout.Account`; mount `ui.PasskeyScriptPath` on the
public mux where `ui.css`/`ui.js` are mounted by exact path.

- **plants** (its sign-in and tokens pages are unstyled today: `login.html` and
  `tokens.html` use `.signin`, `.reveal-note`, `.token-reveal`, `.saved-note`,
  `.form-error`, `.visually-hidden`, which `plants.css` never defines; the partials
  replace all of them):
  `templates/login.html` → `{{define "content"}}{{template "ui-signin" .SignIn}}{{end}}` with
  `ui.SignIn{Title: "Plantas", Lang: "es", Passkey: true, HasOwner: …, Note: "¿Perdiste todos los dispositivos? En el servidor: plants reset-passkeys."}`;
  `templates/tokens.html` → `<div class="ui-head"><h1>Acceso</h1></div>{{template "ui-tokens" .Access}}` with
  `ui.Access{Lang: "es", Tokens, NewToken, Notice, Error, Passkey: true, PasskeyRedirect: "/tokens?saved=1"}`
  (the help paragraph goes: no hint text); delete `templates/_menu.html` →
  `Account{Links: Nueva planta /plant/new, Acceso y tokens /tokens; Logout: "/logout"}`;
  delete `static/passkey.js` and `static/confirm.js` and their script tags and allowlist entries
  (`server.go:114-120`, add `ui.PasskeyScriptPath`); `plants.css`: `.chart .water` `#60a5fa` →
  `var(--chart-2)`, `.chart .grid` → `var(--chart-grid)`, `.chart .thr` → `var(--chart-threshold)`,
  `.chart .ax` → `var(--chart-axis)` and `var(--font-mono)`; `advisor/page.go:353` `#fbbf24` → `var(--chart-3)`.
  Stays: the row expand (until a pattern), soil number, photo, stats.
- **gigs**: the same templates as plants: `login.html`, `tokens.html` → the partials,
  `_menu.html` → `Account{Links: Volver al reproductor /, Acceso y tokens /tokens; Logout: "/logout"}`;
  delete `static/passkey.js`, `static/confirm.js` and **all of `static/gigs.css`**
  (lines 1-8: `.signin`, `.form-error`, `.saved-note`, `.reveal-note`, `.token-reveal`,
  `.visually-hidden`) and its `Layout.Styles` entry. The player (`player/app.css`) is not on
  trackerui yet: out of scope here.
- **booktracker**: `login.html` → ui-signin (`Title: "Your books, in one place"`, Passkey,
  HasOwner, the "Lost every device?" Note); `tokens.html` → ui-tokens (routes match the
  defaults; the API sentence may stay as the page's one line); `settings.html:56` "Add a
  passkey" → `<button class="btn" data-ui-passkey="register" data-ui-passkey-redirect="/settings?passkey=added">`
  plus `<p class="ui-form-error" role="alert" hidden></p>`; its passkey remove forms
  `data-confirm` → `data-ui-confirm`; `_menu.html` → `Account{Links: Settings, API tokens; Logout: "/logout"}`;
  delete `static/passkey.js`, `static/confirm.js`; `app.css` `:3-5` `.signin`, `:51-53`
  notes (→ `.ui-note`), `:55-56` reveal, `:58` `.visually-hidden` (→ `.ui-sr-only`), `:40`
  `.tablewrap{position:relative}` (upstream now). Stays: `:82-87` the passkeys list.
- **foodtracker**: `login.html` → ui-signin; `tokens.html` → ui-tokens (`Notice: "Saved."`
  when `.Saved`; the `API_TOKEN` paragraph stays below it) and its script `:79-105`
  (confirm + copy) goes; `passkeys.html` add button → `data-ui-passkey="register"`;
  `_menu.html` → `Account{Links: API tokens, Passkeys; Logout: "/auth/logout"}`; delete
  `static/passkey.js`; `app.css` `:16-19` `.g .a .r .b` → `.text-ok/.text-warn/.text-danger/.text-accent`,
  `:27` → `.tablewrap.fit`, `:106` `.ui-form-error:empty`, `:119-126` `.signin`, `.reveal-row`,
  `.token`, `code`.
- **gymtracker**: `login.html` → ui-signin (`Title: "Carry it forward"`, Intro, `Google: "/auth/google"`);
  `tokens.html` → ui-tokens (`RevokeAction: "/tokens/{id}/revoke"`); the inline confirms
  `tokens.html:39`, `session.html:31` (`onsubmit="return confirm(…)"`) and
  `_logged_sets.html:42` (`hx-confirm`) → `data-ui-confirm` (it runs before htmx);
  `_menu.html` → `Account{Links: Admin (admins), API tokens; Logout: "/auth/logout"}`;
  `app.css` `:6-11` `code`, `:14-15` links, `:17-28` `.menu-email`, `:30-31` `.ui-form-error`,
  `:45-47` `.btn-google`. Stays: `.hero` and `.btn-lg` on the home page.
- **tangotracker**: nav → `NavItem.Icon` (upload `upload`, tags `tag`, categories `list`,
  teachers `graduation`, partners `users`, history `history`) and **delete its nav icon CSS**:
  `app.css:8-110` (masks + the `:root` data URIs it uses), `:1505-1526` brand initials,
  `:1554-1563` nav/slot on a phone, the `.topbar-back + .brand` rule, and the
  href-pinning `nav_test.go`; `login.html` → ui-signin (`Google: "/auth/google"`,
  `Error` when denied); `apitokens.html` → ui-tokens; `_slot.html` "account" →
  `Account{Email, Links: API tokens (not for partners), Logout: "/auth/logout"}`;
  delete `static/confirm.js`, `static/copy.js`; `app.css` `:398-422` sign-in + `.btn-google`,
  `:424-458` and `:1532-1552` account, `:460-492` token reveal and copy, `:1145-1158`
  `.form-error`/`.saved-note` (→ `.ui-note`), `:1408` fit table (→ `.tablewrap.fit`); the heart
  `#ff5d7d` (`:690,700,757`) → `var(--pink)`.
- **phototracker**: `login.html` → ui-signin (`Google: "/auth/google/start"`; when OAuth is off,
  `Error: "Google sign-in is not configured on this server."` and no `Google`);
  `tokens.html` → ui-tokens (`RevokeAction: "/tokens/{id}/revoke"`); `_menu.html` →
  `Account{Email, Links: Recipes, API tokens; Logout: "/logout"}`; delete `static/confirm.js`
  (its batch Delete keeps `data-ui-confirm` on the button; **`{count}` is now the bare
  number**: write "¿Borrar {count} fotos?"), `static/copy.js`, `static/usermenu.js`
  (`aria-current` comes from `Links[].Current`); `app.css` `:13-41` sign-in, `:56-60`
  `.form-error`, `:64-109` and `:153-185` reveal, copy and `.tokentable`, `:133-151`
  `.btn-danger` used by revoke, `:206-249` the account menu restyle (`.user-email`,
  `.ui-menu-items`), and the `summary.user-email`/`usermenu-*` phone rules in `:251-270`.
- **videotracker**: `static/lock.js` ceremony → `trackerui.passkey("login", {begin, finish})`
  (or a `data-ui-passkey` button whose `ui:passkey` it cancels to stay on the page);
  its sign-in → ui-signin (`Google`); `app.css:11,13` select restyles (`.vt-tools select`,
  `.ui-search > select`) except flex sizing, `:55-57` `.link` (→ a plain link or `.btn-link`),
  `:174-181` sign-in and lock. Its CSP needs nothing new.
- **3d-models**: delete `internal/auth/pages.go` (inline `<style>` with system-ui, `#111` and
  the blue `#2d6cdf` button, and its own ceremony JS). Render `/auth/login` with
  `ui.SignIn{Title: "3D", Lang: "es", Passkey: true, HasOwner: true, Base: base,
  LoginBegin: base+"/auth/login/begin", LoginFinish: base+"/auth/login/finish", Redirect: base+"/"}`
  and `/auth/register` with `{Title: "Registrar passkey", Passkey: true, Code: "Código de un solo uso (authctl code)",
  RegisterBegin: base+"/auth/register/begin", RegisterFinish: base+"/auth/register/finish", Redirect: base+"/"}`
  through a `ui.Renderer` (`Layout.Base: base`); serve `ui.css`, `ui.js`, `ui.PasskeyScriptPath`
  and `ui.FontsPath` on the auth mux. The `{ok, id, options}` answers and `?id=` finish
  need no change. `/auth/logout` answers JSON, so an `Account.Logout` form needs it to
  redirect (or keep the current sign-out). `v2tmpl/app.css:48-49` `.v2-flash` → `.ui-note`.
- **loops**: `Layout.Lang: "es"`; snooze is a deck action with `data-ui-body` and
  `{{icon "clock"}}`; the `app.js:79` `window.confirm` on a 409 `needs_confirm` goes (the
  deck asks and resends with `confirm: true`).

## Moving an app to v0.7

Additive: an app that bumps the pin and changes nothing keeps working. What it
sees on the bump: `.stat .v small` (a unit) and `.stat em` (a note) are styled
(an app rule of its own for them still wins, being loaded after), a tab with
`aria-current="true"` is highlighted like `"page"`, and `person` `people`
`signout` are icons. Everything else is behind a new name (`NavMode`,
`Brand.Short`, `data-ui-expand`, `data-ui-fetch`, `.ui-card-media`, `.ui-bar`,
`.ui-stats`, `.ui-disclosure`, `ui.Chart`) that no app uses yet. The audit's
file:line refs are against the snapshots of 5 Dec; per app, all of it deletion:

- **tangotracker**:
  - top bar: delete `app.css:8-110` (nav icon masks and the `:root` data URIs),
    `:1505-1526` (the wordmark's "TT") and `:1554-1563` (nav and slot on a
    phone). Its icon nav is the v0.6 one and needs no `NavMode`; set
    `Brand.Short: "TT"` only if the initials should differ. `NavMode: "icons"`
    adds the labels on a desktop.
  - `static/hearts.js` (124) and `static/drills.js` (110): the heart and the
    drill become `<form method="post" action=… data-ui-fetch data-ui-pressed-key="hearted">` with
    `aria-pressed` and an `input[data-ui-toggle-input="1,0"]`; the server keeps
    answering JSON (`{"hearted": true}`) for `Accept: application/json`.
  - `templates/_videocard.html` (72) becomes `{{template "ui-media-card" .Card}}`
    (`ui.MediaCard`: badges, a heart `Overlay` with `Tone: "pink"`, a drill
    `Overlay`); delete `app.css:200-247,666-760` (card, thumb, badges, `#ff5d7d`
    overlays) and the clamp at `:222-224`. `static/hover.js` (159) stays; it
    starts its sprite scrub on `ui:previewstart` and stops on `ui:previewend`
    instead of binding mouse events on every card (`Card.Hover` = the sprite URL).
  - `app.css:161-199` `.progress` becomes `{{bar done total ""}}` / `.ui-bar`.
  - optional: the facets panel on a phone (`app.css:609-660`) as `details.ui-disclosure`.
- **videotracker**:
  - `app.js:667-705` (heart, rating posts): `data-ui-fetch` toggles (the
    rating stays its own: it posts a value, not a flip, and uses `ui:posted`).
  - `app.css:27-59,76-83` (`.vt-card`, `.thumb`, `.badges`, `.flag`) and the two-line
    clamp at `:50-51,165-166` become `ui.MediaCard`; `:39-40` stops restyling `.badge`.
  - `app.css:66-72` (`.sk` / `.pulse`) becomes `.ui-skeleton`.
  - `app.js:768-806` (muted video on hover) stays, driven by `ui:previewstart` / `ui:previewend`;
    the scrub sprite (`:421-475`) stays.
  - select mode and the tag input are still v0.8 (#14, #12).
- **phototracker**:
  - `grid.js:86-160` (the like post): `data-ui-fetch` toggle on the tile's heart.
  - `app.css:365-381` (the `.tile` redefinition) and `:403-462` (like overlay): the tile is
    `.ui-card-media` with a like `Overlay`; the select checkbox overlay stays until v0.8.
  - `app.css:752-760` (sync meter) becomes `.ui-bar`.
  - `app.css:206-283` (the `.ui-menu-items` restyle, the phone top bar, brand `aria-current`):
    `NavMode: "icons"` with `Brand.Short`, or `"wrap"`, whichever it wants on a phone;
    `static/viewtoggle.js` stays.
- **booktracker**:
  - `app.css:94-101` and `:72-73` (the nav wraps to a second row): `NavMode: "wrap"`.
  - `static/rows.js` (89): the `sent-form` and `move-form` forms get `data-ui-fetch
    data-ui-refresh="#books, #queue"`; the `ui:sorted` listener shrinks to
    `document.addEventListener("ui:sorted", () => trackerui.refresh("#queue"))`. The
    `swapQueue`, the `#books` swap, the re-binding of `data-ui-sort` and the
    refocus are in `trackerui.refresh`; a failed refresh reloads.
  - `app.css:78` (upload progress) becomes `.ui-bar` (the upload itself is v0.8, #15).
- **foodtracker**:
  - `app.css:6-13` (topbar nav, `aria-current="true"`, desktop wrap): `NavMode: "wrap"`; the
    `aria-current="true"` style is built in.
  - `dashboard.html` habit checks: `data-ui-fetch` toggles with `data-ui-count`.
  - `app.css:21-23` (`.cards`, `.stat .spark`) becomes `.ui-stats` with `{{sparkline .Values}}`
    (the Chart.js `sparkline()` in `dashboard.html` goes, and with it the app's Chart.js if
    nothing else uses it); `:38-41` `.bar` becomes `.ui-bar`; `:49-51,84-92` and the
    `toggleDay` script become `details.ui-disclosure`.
- **plants**:
  - `static/plants.js` (65) and `plants.css:3-36`: `<ul id="plants" data-ui-expand="[data-plant-detail]">`;
    delete the rest. The one line that stays is the back input:
    `document.addEventListener("ui:expanded", (e) => e.detail.panel.querySelectorAll("[data-plant-back]").forEach((i) => { i.value = "list"; }))`.
    The `.plant-row` whole-row link overlay (`a.ui-item-title::after`) goes: the row is the target.
    `.plant-panel` becomes `.ui-item-panel` (its compact rules, `.plant-panel .stat` etc., stay, scoped to `.ui-item-panel`).
  - `plants.css:42-47` (`.stats`) becomes `.ui-stats`; `:50-54` (`.chart`) and
    `advisor/page.go:75-135,307-355` (the SVG built by hand, with off-palette colours) become
    `ui.Chart` / `ui.Sparkline` in the `--chart-*` tokens.
- **3d-models**:
  - `viewer.js:223-282` and `app.css:73-83,101`: `<ul id="items" data-ui-expand="[data-v2-detail]">`;
    the viewer mounts on `ui:expanded` (`e.detail.panel`) and stops on `ui:collapsed`
    (the `me.stop()` bookkeeping). `.v2-panel` and `.v2-open` go; the panel is already
    `data-ui-sort-ignore`. The row's own buttons (`.ui-item-end`) keep their taps.
  - `app.css:5-6,37-40,100` (bars) become `.ui-bar` (segmented where it has two fills).
  - `app.css:71` (hides the slot on a phone): `NavMode: "wrap"` or `Brand.Short`.
- **gymtracker**: `app.css:53-95` (`.day`) becomes `details.ui-disclosure`; the stats at
  `:258-287` become `.ui-stats`.
- **loops**: `app.js:42-51` (`[data-refresh]` swap) and `:71-90` become `data-ui-fetch` +
  `data-ui-refresh`; `app.css:4-6` (the two-line clamp) becomes `.ui-clamp-2` on `.ui-item-title`;
  a row that opens in place is now `data-ui-expand`.
- **gigs**: nothing for v0.7.
- **Everywhere** (from the sign-out audit, all additive):
  - `ui.js` no longer says Spanish by default: the toast's "Deshacer", the deck info's
    "Cerrar" and its other messages are English unless `Layout.Lang` is `"es"`. An app that
    relied on the Spanish default must set `Layout.Lang: "es"` (plants, gigs, 3d-models, loops
    already should have since v0.6). An app that passes `undoLabel` is unaffected.
  - **Check every `{{define "slot"}}`**: a page that defines one replaces `Layout.Account`
    (3d-models lost its menu). Add `{{template "ui-account" .Layout}}` inside it.
  - `Layout.Base` now prefixes `Account.Logout` and `Account.Links`; an app that worked around
    it by writing the prefix into them is fine (a URL that already has it is not doubled).
    An app behind `WithBase` leaves `Layout.Base` empty, as before.
  - `Account.Email` empty: the menu has no first line; nothing to do.
  - A page without the layout (3d-models' player, a kiosk) signs out with
    `{{template "ui-signout" .SignOut}}` (`ui.SignOut{Action, Base, Lang}`), not a hand-made form.
  - An e2e test that mints a cookie for an app behind `WithBase` sets `Path` to the base.

Not in v0.7 (still in the apps): tag input (tango `tags.js`, video `app.js:535-640`), edit in
place (tango `inline-edit.js`, `vocab.js`), select mode and its bar (video, photo), the upload
drop zone (tango, book), the service worker, hover preview drawing, `--ui-toast-bottom`.

## Moving an app to v0.8

Additive: an app that bumps the pin and changes nothing keeps working. A deck
`<video>` now plays on its own when its card is on top (an app's own script that
does the same can go), and a deck action's JSON answer with an `undo` key is read
(none of the apps send one). Per app:

- **tangotracker**: the Review deck's card is the markup above. Delete
  `app.css` `.review-card`, `.review-clip`, `.review-meta`, `.review-name`,
  `.review-sub`, `.review-tags` and `static/review.js` (the play/pause
  bookkeeping); `review.html` uses `.ui-deck-caption`, `.ui-deck-title`,
  `.ui-deck-sub`, `.ui-deck-tags`. `/v/{id}/favourite` answers `{"undo": false}`
  when the clip already was a favourite, so Undo no longer unfavourites it.
- **Everyone else**: nothing for v0.8.

## Moving an app to v0.9

Additive: nothing changes for a page without `[data-ui-chat]`. Per app:

- **An app with a hand-made conversation** (bubbles, a sticky composer of its
  own): move it to this markup and delete the app's rules for it.
- **Everyone else**: nothing for v0.9.

## Moving an app to v0.10

Additive: nothing changes for a page without the new classes and attributes.
`linkify` is a new built-in template func; an app that already had its own
`linkify` keeps it (an app's funcs win). Per app:

- **loops**: task cards get `.ui-chat-card-actions` (Open session ↗, Cancel
  task); task titles and chat rows render with
  `{{linkify}}` registered as `ui.LinkifyRules(s, vaultRule)` (the rule's
  `Href` says no unless the note exists). Messages streamed with the built-in
  `data-ui-chat-stream` are linked on `done` by themselves; for the vault paths
  there too, push the same rule onto `trackerui.linkRules`. An app that feeds
  rows into the chat its own way calls `trackerui.chat(el).done(id)` (or
  `trackerui.linkify(row.querySelector('.ui-msg-text'))`) when a message is
  whole. The conversation page becomes `.ui-chat-page`; its own rules for a
  fixed header or a scrolling log can go.
- **Everyone else**: nothing for v0.10.

## Moving an app to v0.11

The deck's buttons join the page's button family. Nothing to change in the
markup; the look changes:

- `.ui-deck-btn` is a `.btn-sm.btn-ghost` at `.btn`'s height: 44px, the 8px
  radius, the one neutral border, no fill, `.btn-sm`'s body face. No more
  circles or coloured outlines. The meaning is the text colour only: `.yes`
  green, `.no` red, `.accent` and a plain button the ghost violet, `.minor`
  muted; a hover tints it (`--ok-soft`, `--danger-soft`, `--violet-soft`), and
  the drag stamp keeps that colour. Disabled is dimmed as `.btn:disabled` is.
- A labelled button puts its word beside its icon. Where any word in the row
  would not fit (a phone, five buttons, long words) `ui.js` gives the row
  `.ui-deck-tight` and the words go under their icons, still in the same
  buttons. An icon-only button is 56px wide, 44px for `.minor`.
- An app that restyled `.ui-deck-btn` to match its own buttons can drop those
  rules. One whose page uses `.btn-sm` alone (without `.btn`) gets a browser
  default button: write `btn btn-sm` (`btn btn-sm btn-ghost` for a quiet one).

## Moving an app to v0.12

Additive: nothing changes for a page without `[data-ui-snooze]`. Per app:

- **An app with its own snooze sheet or fixed snooze buttons** (loops): one
  "Snooze" with `data-ui-snooze` per thing, and `data-ui-tz` around them; delete
  the app's preset rendering and its sheet.
- **Everyone else**: nothing.

## Moving an app to v0.13

Additive: nothing changes for a row without `ui-unread`. An app that shows
something new on a row (loops: Hermes replied) adds the class and the dot.

## Moving an app to v0.13.1

A page with a `.ui-deck-stage` is now one viewport tall (see "Layout rule:
viewport-height pages"): the stage takes what is left between 280px and 640px
instead of `calc(100dvh - 300px)`, so the buttons stay on screen under a banner
and the document does not scroll. Put anything you add above or below the deck
as a direct child of `<main>` or of `.ui-deck` and it takes its own height; do
not add a height to the stage.

## Moving an app to v0.14

The layout now ends every page, the sign-in page included, with a fixed footer
at the bottom right: the 7-character SHA of the commit the app was built from,
linked to `github.com/bonzofenix/<repo>/commit/<sha>`, with `-dirty` after it
when built with local changes. Go stamps `vcs.revision`, `vcs.time` and
`vcs.modified` into the binary when it is built with `go build` inside a git
checkout (no `-ldflags`); the library reads them with `debug.ReadBuildInfo()`,
which describes the app, never trackerui. With no vcs info (`go run`,
`go test`, `-buildvcs=false`) the footer reads `dev`, unlinked.

An app opts in with two lines:

```go
mux.Handle("GET "+ui.VersionPath, ui.VersionHandler()) // {"sha": "...", "built_at": "..."}
// and in every page's Layout:
Layout: ui.Layout{ /* ... */ Repo: "tangotracker"},
```

Without `Repo` the footer shows the SHA unlinked. `GET /version` is public
(like `/login`): mount it on the mux that does not need a session. Nothing
changes for a page that does not set `Repo` beyond the footer appearing.

## Releasing, and what a stale branch costs

Every app pins a version, so a change here reaches production only when each
app bumps its pin. Two things follow from that.

A branch cut before someone else's change landed will **revert it on merge,
with no conflict to warn anyone.** Git sees the older branch as deleting the
lines it never had, the diff shows them as ordinary removals, and GitHub
reports the PR mergeable. This is not hypothetical: #1 was branched before #2
and would have silently removed `min-width: 0` from `.topbar nav`, putting the
tabs back off the edge of the screen on every phone — a regression invisible at
desktop width. Reading the diff does not catch it. Checking the merge result
does:

```sh
# Read the rule out of the MERGED FILE, not out of a diff.
tree=$(git merge-tree --write-tree origin/main <branch> | head -1 | tr -d '\r\n')
blob=$(git ls-tree "$tree" static/ui.css | awk '{print $3}')
git cat-file -p "$blob" | grep -c 'min-width: 0'                 # 0 = gone
```

Grepping `git merge-tree`'s own output instead is this same mistake one level
down, and it sat in this section until someone ran it: that output is the
changed hunks, so a rule neither side touched never appears in it and reads as
missing when it is fine. It answers "did this hunk change", not "is the rule
still there". Only the merged file answers the second, and the second is the
question.

Two details the three lines above exist for. `--write-tree` prints a trailing
carriage return, which silently corrupts the SHA when it is interpolated into a
path. And `<tree-sha>:<path>` does not resolve against a bare tree the way it
does against a commit, so the blob is looked up with `ls-tree` rather than
addressed through the tree. Both fail by returning a clean `0` — the same
answer as a genuinely missing rule.

Rebase any branch older than the last merge here before merging it, and check
the result rather than the diff.

The same hazard arrives downstream one step later: bumping an app's pin to a
version built from a main that lost a rule ships that loss to production, where
it looks like the app's own regression. Bump from a main you have checked.

## JavaScript

The words `ui.js` says itself (the toast's "Undo", the deck info panel's "Close",
"Could not load more · retry", "Copied") are English, and Spanish when `<html lang>`
(`Layout.Lang`) is `es`. An app never needs to translate them.

`static/ui.js` is trackerui's own: no dependencies, plain ES5, inert on a page
that uses none of its `data-*` hooks. The layout loads it on every page,
deferred, before `Layout.Scripts`, so an app script can call
`window.trackerui.toast`.

No library is vendored. gymtracker needs htmx, foodtracker needs Chart.js,
tangotracker needs neither — so each app embeds and serves its own and passes
URLs via `Layout.Scripts`. Vendor rather than CDN: gymtracker already had a
CDN miss silently break every interaction on the page.

## Icons

The layout links a favicon, an Apple touch icon and a web app manifest, all
from one image each app supplies. tangotracker and phototracker can show
different icons by passing different PNGs through the same setup; neither has
to write icon markup.

1. Serve a square PNG of **exactly 512×512** from the app, at a root-relative
   URL such as `/static/icon.png`. The manifest declares `512x512`; Chrome
   rejects an install icon that is not square or is under 144px, and DevTools
   flags one whose real size differs from the declared one.
2. Set `Layout.Icon` to that URL on every page.
3. Mount the manifest at `ui.ManifestPath`, passing the same URL, plus any of
   the optional extras below.

The manifest options (all optional; with none the manifest lists only the 512):

| option | adds |
|---|---|
| `ui.WithIcon192(src)` | a `192x192` PNG, for the Android launcher and install prompt |
| `ui.WithMaskableIcon(src)` | a `512x512` PNG with `"purpose": "maskable"`: full bleed, opaque to the edges, the glyph inside the central 80%. Without one Android shrinks the icon onto a white plate |
| `ui.WithShortName(name)` | the Android home-screen label (`"Food"`); `name` stays the wordmark. iOS reads `apple-mobile-web-app-title` from the `head` block instead |

```go
public.Handle("GET "+ui.ManifestPath, ui.ManifestHandler(brand, "/static/icon-512.png",
	ui.WithIcon192("/static/icon-192.png"),
	ui.WithMaskableIcon("/static/icon-maskable-512.png"),
	ui.WithShortName("Food")))
```

Serve the icon and the manifest on the **public** mux, next to
`/static/ui.css` and `/login`. Browsers fetch both before anyone signs in, and
fetch the manifest without cookies, so behind a sign-in gate install breaks
with no error anywhere.

An app that serves its own `/static/` cannot also mount `ui.StaticHandler()`
there: registering one pattern twice panics. Mount the shared sheet, script and
fonts on their own paths instead (an app that mounts only `ui.css` gets a 404
for `ui.js` and none of the patterns' behaviour; one that skips the fonts gets
a system font):

```go
brand := ui.Brand{Prefix: "TANGO", Suffix: "TRACKER", Href: "/"}

public.Handle("GET /static/ui.css", ui.StaticHandler())
public.Handle("GET /static/ui.js", ui.StaticHandler())
public.Handle("GET "+ui.FontsPath, ui.StaticHandler()) // /static/ui-fonts/
public.Handle("GET "+ui.PasskeyScriptPath, ui.StaticHandler()) // sign-in, "add a passkey"
public.Handle("GET /static/", appStatic) // serves /static/icon.png
public.Handle("GET "+ui.ManifestPath, ui.ManifestHandler(brand, "/static/icon.png"))
```

Do steps 2 and 3 together. `Layout.Icon` without the handler links a manifest
that 404s: tabs and iOS still get the icon, but Chrome on Android and desktop
cannot install the app, and Add to Home screen makes a plain shortcut.
Leaving `Layout.Icon` empty renders none of the three links.

The manifest takes its name from the wordmark (`TANGOTRACKER`, as in
`<title>`) and its colours from `ui.ThemeColor`, the same value as the
`theme-color` meta and `--bg`.
