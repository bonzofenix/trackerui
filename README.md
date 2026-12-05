# trackerui

The shared look and feel for the `*tracker` apps — gymtracker, foodtracker,
tangotracker.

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
`.row-between` `.muted` `.small` `.nums` — and the `ui-` patterns below.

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
every `ui.js` behaviour; run it after touching the script. The rules behind them: cut what is not used, no hint or
instruction text, each thing shown once, actions inline as icons, edit in place,
infer state instead of asking, undo instead of confirm, never numbered pages.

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

**Labelled buttons** are an icon over a short word: put the word in a
`.ui-deck-label` and the button becomes a rounded square (phototracker's look);
the `aria-label` can go, the word names it. Keys are unchanged. On a phone the
row shares its width equally (five fit at 390px).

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
- `<details class="ui-menu"><summary>…</summary><div class="ui-menu-items">` for
  account things (API tokens, sign out). Opens with no script; `ui.js` closes it
  on an outside click and on Escape.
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

### Media

`.ui-gallery` is an edge-to-edge grid of square thumbnails (photos, videos) and
grows with the same load-more link.

## Action icons

`{{icon "name"}}` renders an inline SVG in the current colour, `aria-hidden`:
the button around it carries the `aria-label`. Put it in `.btn-icon` (36px,
44px on touch), `.ui-deck-btn` or a `.btn`.

Icons: `alert` `archive` `back` `check` `download` `edit` `eye-off` `filter` `heart` `info` `more` `next` `play` `plus` `printer` `refresh` `search` `select` `shuffle` `skip` `star` `trash` `undo` `up` `x`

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

## What the layout reserves

Two names are load-bearing, and a page that reuses either breaks something
silently rather than visibly.

`id="main"` — the layout puts it on `<main>` as the skip link's target. A
content block that declares its own gives the document two, and the fragment
resolves to whichever comes first, dropping the reader inside the content
instead of at the top of it. Nothing reports this.

`.skip-link` — the first focusable element on every page.

`{{define "ui-search"}}` — the layout's search box template. A page or partial
that defines its own template by that name replaces the box on every page.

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
