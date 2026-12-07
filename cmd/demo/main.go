// Command demo serves every trackerui pattern on fake data, as the visual
// reference for the apps and for reviews: go run ./cmd/demo, then open
// http://127.0.0.1:8099 (-addr to change). Nothing is stored; decisions answer 204.
package main

import (
	"bytes"
	"crypto/rand"
	"embed"
	"encoding/base64"
	"encoding/json"
	"flag"
	"fmt"
	"html/template"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	ui "github.com/bonzofenix/trackerui"
)

//go:embed templates/*.html
var tmplFS embed.FS

// clip is the clip deck's video: two seconds of test card, VP9, 8 KB.
//
//go:embed clip.webm
var clip []byte

type item struct {
	ID     int
	Title  string
	Meta   string
	Done   bool
	Unread bool // v0.13: the row's dot
}

type page struct {
	Layout ui.Layout
	Items  []item
	Item   item
	Next   string
	Total  int
	Open   bool // ?info opens the sheet on load (data-ui-open)
	Icons  []string
	SignIn ui.SignIn
	Access ui.Access
	Likes  []like
	Liked  int
	Log    []string
	Cards  []ui.MediaCard
	Charts []ui.Chart
	Text   string    // the chat's server-rendered message with links (v0.10)
	Cases  []string  // /links: text linked by the server and by ui.js
	Chat   []chatMsg // /chat/page: a long thread
	Now    string    // the snooze page's data-ui-now (?now=)
}

type chatMsg struct {
	ID   string
	Mine bool
	Text string
}

// barber is a task title as loops writes them: an address in brackets and a
// path into the notes vault. The chat shows it rendered by the server, and the
// stream sends it as the answer to "enlace", to be linked in the browser.
const barber = "reservar turno con rolando (https://www.bcnbarberclub.com/booking-calendar/corte-de-pelo?referral=service_list_widget) para cortarme el pelo en Cards/barberclub mitad de mes"

// vault is the notes the demo's vault rule knows: Cards/barberclub is a note,
// any other Cards/... path stays text. _linkrules.html is the same rule in JS.
var vault = map[string]bool{"Cards/barberclub": true}

var vaultRule = ui.LinkRule{Pattern: regexp.MustCompile(`Cards/[a-z0-9_-]+`), Href: func(m string) (string, bool) {
	if !vault[m] {
		return "", false
	}
	return "obsidian://open?vault=Notas&file=" + url.QueryEscape(m), true
}}

// linkCases is /links: each text linked by ui.LinkifyRules and by ui.js, which
// check.mjs compares.
var linkCases = []string{
	barber,
	"Confirmar en SERPAVI (https://serpavi.mivau.gob.es) (ref… 2026/114)",
	"Mirá https://example.com/a. Después https://example.com/b, y por último https://example.com/c!",
	"La página https://en.wikipedia.org/wiki/Foo_(bar) explica el resto",
	"javascript:alert(1) y <script>alert(1)</script> quedan como texto",
	"Buscar en https://example.com/buscar?q=pelo&zona=gracia o en Cards/nope (no es una nota)",
	"https:// no tiene host; [https://example.org/x] sí",
}

// chunks cuts s into n-rune pieces: a streamed answer whose address arrives
// across several deltas.
func chunks(s string, n int) []string {
	r := []rune(s)
	var out []string
	for i := 0; i < len(r); i += n {
		out = append(out, string(r[i:min(i+n, len(r))]))
	}
	return out
}

type like struct {
	ID   string
	Name string
	On   bool
}

const perPage = 12

var all = func() []item {
	out := make([]item, 60)
	for i := range out {
		out[i] = item{ID: i + 1, Title: fmt.Sprintf("Cosa número %d", i+1),
			Meta: fmt.Sprintf("%d días · etiqueta", i%9+1), Done: i%7 == 3, Unread: i == 1 || i == 4}
	}
	return out
}()

// nav is text, or icons (tangotracker's) once a page was opened with
// ?nav=icons (a cookie keeps it; ?nav=text goes back).
func nav(r *http.Request, cur string) []ui.NavItem {
	if navMode(r) != "" { // ?navmode=: every item keeps its icon, the layout's NavMode decides what is drawn
		n := []ui.NavItem{{Label: "Lista", Href: "/", Icon: "list"}, {Label: "Repasar", Href: "/triage", Icon: "select"},
			{Label: "Fotos", Href: "/deck", Icon: "heart"}, {Label: "Galería", Href: "/gallery", Icon: "grid"},
			{Label: "Historial", Href: "/kit?h", Icon: "history"}, {Label: "Kit", Href: "/kit", Icon: "library"},
			{Label: "Acceso", Href: "/tokens", Icon: "key"}}
		for i := range n {
			n[i].Current = n[i].Href == cur
		}
		return n
	}
	n := []ui.NavItem{{Label: "Lista", Href: "/", Icon: "list"}, {Label: "Repasar", Href: "/triage", Icon: "select"},
		{Label: "Fotos", Href: "/deck", Icon: "heart"}, {Label: "Galería", Href: "/gallery", Icon: "grid"},
		{Label: "Historial", Href: "/kit?h", Icon: "history"}, {Label: "Kit", Href: "/kit", Icon: "library"}}
	icons := r.URL.Query().Get("nav") == "icons"
	if c, err := r.Cookie("nav"); err == nil && r.URL.Query().Get("nav") == "" {
		icons = c.Value == "icons"
	}
	for i := range n {
		n[i].Current = n[i].Href == cur
		if !icons {
			n[i].Icon = ""
		}
	}
	if !icons {
		n = append(n[:4], n[5])
	}
	return n
}

// navMode is ?navmode= (or its cookie): scroll, wrap or icons -> Layout.NavMode; "none" goes back to the v0.6 nav.
func navMode(r *http.Request) string {
	v := r.URL.Query().Get("navmode")
	if c, err := r.Cookie("navmode"); err == nil && v == "" {
		v = c.Value
	}
	if v == "none" {
		return ""
	}
	return v
}

// navCookie remembers ?nav= for the pages after it.
func navCookie(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if v := r.URL.Query().Get("nav"); v != "" {
			http.SetCookie(w, &http.Cookie{Name: "nav", Value: v, Path: "/"})
		}
		if v := r.URL.Query().Get("navmode"); v != "" {
			http.SetCookie(w, &http.Cookie{Name: "navmode", Value: v, Path: "/"})
		}
		next.ServeHTTP(w, r)
	})
}

// layout puts the search box and the account menu on every page; the photo
// deck drops the search (a page that is all card, like a player).
func layout(r *http.Request, title, cur, back string) ui.Layout {
	l := ui.Layout{Title: title, Brand: ui.Brand{Prefix: "DEMO", Suffix: "TRACKER", Href: "/"},
		Nav: nav(r, cur), Back: back, Search: &ui.Search{Action: "/", Placeholder: "Buscar cosas…"}, Lang: "es",
		Account: &ui.Account{Email: "alan@example.com", Logout: "/logout",
			Links: []ui.NavItem{{Label: "Acceso y tokens", Href: "/tokens", Current: cur == "/tokens"}}}}
	if r.URL.Query().Get("lang") == "en" { // the script's own words follow <html lang>
		l.Lang = "en"
	}
	if m := navMode(r); m != "" {
		l.NavMode = m
		if r.URL.Query().Get("short") != "" || m == "wrap" {
			l.Brand.Short = "DT"
		}
	}
	return l
}

// signedOut is the sign-in page's layout: no nav, search or account.
func signedOut() ui.Layout {
	return ui.Layout{Title: "Entrar", Brand: ui.Brand{Prefix: "DEMO", Suffix: "TRACKER", Href: "/"}, Lang: "es"}
}

func b64(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// rpID is the WebAuthn relying party: the host without the port. A browser
// refuses an IP address, so the passkey checks run on localhost.
func rpID(r *http.Request) string {
	h, _, err := net.SplitHostPort(r.Host)
	if err != nil {
		return r.Host
	}
	return h
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

// creation and assertion are go-webauthn's begin answers, trimmed to what a
// browser needs. The demo verifies nothing: it only answers in the shapes the
// apps' servers do.
func creation(r *http.Request) map[string]any {
	return map[string]any{"publicKey": map[string]any{
		"challenge": b64(32), "rp": map[string]any{"id": rpID(r), "name": "Demo"},
		"user":                   map[string]any{"id": b64(16), "name": "alan", "displayName": "Alan"},
		"pubKeyCredParams":       []map[string]any{{"type": "public-key", "alg": -7}, {"type": "public-key", "alg": -257}},
		"authenticatorSelection": map[string]any{"residentKey": "preferred", "userVerification": "preferred"},
		"timeout":                60000, "excludeCredentials": []any{}}}
}

func assertion(r *http.Request) map[string]any {
	return map[string]any{"publicKey": map[string]any{"challenge": b64(32), "rpId": rpID(r),
		"allowCredentials": []any{}, "userVerification": "preferred", "timeout": 60000}}
}

// slice is one page of the items whose title has ?q=.
func slice(r *http.Request) ([]item, string, int) {
	q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	src := all
	if q != "" {
		src = nil
		for _, it := range all {
			if strings.Contains(strings.ToLower(it.Title), q) {
				src = append(src, it)
			}
		}
	}
	after, _ := strconv.Atoi(r.URL.Query().Get("after"))
	if after < 0 || after > len(src) {
		after = 0
	}
	end := min(after+perPage, len(src))
	next := ""
	if end < len(src) {
		v := url.Values{"after": {strconv.Itoa(end)}}
		if q != "" {
			v.Set("q", q)
		}
		next = r.URL.Path + "?" + v.Encode()
	}
	return src[after:end], next, len(src)
}

// photo is a made-up picture for the photo deck, portrait, with detail to zoom into.
func photo(id int) string {
	h := id * 37 % 360
	return fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="600" height="800">`+
		`<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(%d,45%%,34%%)"/>`+
		`<stop offset="1" stop-color="hsl(%d,50%%,12%%)"/></linearGradient></defs>`+
		`<rect width="600" height="800" fill="url(#g)"/>`+
		`<circle cx="420" cy="230" r="90" fill="hsl(%d,70%%,72%%)" opacity=".85"/>`+
		`<circle cx="420" cy="230" r="30" fill="none" stroke="rgba(255,255,255,.6)" stroke-width="3"/>`+
		`<path d="M0 620 L180 430 L330 560 L440 470 L600 600 V800 H0Z" fill="rgba(0,0,0,.35)"/>`+
		`<text x="40" y="760" font-family="sans-serif" font-size="56" font-weight="700" fill="rgba(255,255,255,.8)">#%d</text></svg>`,
		h, (h+40)%360, (h+180)%360, id)
}

// tokens is the access page's list, in memory.
var (
	tokMu  sync.Mutex
	tokens = []ui.Token{
		{ID: "1", Label: "hermes", Created: time.Date(2026, 11, 2, 0, 0, 0, 0, time.UTC), LastUsed: time.Date(2026, 12, 5, 0, 0, 0, 0, time.UTC)},
		{ID: "2", Label: "mac-pusher-del-estudio", Created: time.Date(2026, 11, 20, 0, 0, 0, 0, time.UTC)},
		{ID: "3", Label: "viejo", Created: time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC), Revoked: time.Date(2026, 9, 9, 0, 0, 0, 0, time.UTC)},
	}
)

func access(secret string) ui.Access {
	tokMu.Lock()
	defer tokMu.Unlock()
	return ui.Access{Lang: "es", Tokens: append([]ui.Token(nil), tokens...), NewToken: secret,
		Passkey: true, PasskeyRedirect: "/tokens?saved=1"}
}

func main() {
	r, err := ui.NewRenderer(tmplFS, "templates", template.FuncMap{
		"linkifyVault": func(s string) template.HTML { return ui.LinkifyRules(s, vaultRule) },
	})
	if err != nil {
		log.Fatal(err)
	}
	show := func(w http.ResponseWriter, name string, p page) {
		if err := r.Render(w, name, p); err != nil {
			http.Error(w, err.Error(), 500)
		}
	}
	mux := http.NewServeMux()
	mux.Handle("GET /static/", ui.StaticHandler())
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, req *http.Request) {
		items, next, total := slice(req)
		l := layout(req, "Lista", "/", "")
		l.Search.Value = req.URL.Query().Get("q")
		show(w, "list", page{Layout: l, Items: items, Next: next, Total: total})
	})
	mux.HandleFunc("GET /triage", func(w http.ResponseWriter, req *http.Request) {
		items, next, total := slice(req)
		show(w, "triage", page{Layout: layout(req, "Repasar", "/triage", ""), Items: items, Next: next, Total: total})
	})
	mux.HandleFunc("GET /deck", func(w http.ResponseWriter, req *http.Request) {
		items, next, total := slice(req)
		l := layout(req, "Fotos", "/deck", "")
		l.Search = nil
		show(w, "deck", page{Layout: l, Items: items, Next: next, Total: total})
	})
	// The clip deck: a video per card; a clip whose id is 1 more than a
	// multiple of 3 already is a favourite (its heart answers {"undo": false}).
	mux.HandleFunc("GET /clips", func(w http.ResponseWriter, req *http.Request) {
		items, next, total := slice(req)
		for i := range items {
			items[i].Done = items[i].ID%3 == 1
		}
		l := layout(req, "Clips", "/clips", "")
		l.Search = nil
		show(w, "clips", page{Layout: l, Items: items, Next: next, Total: total})
	})
	mux.HandleFunc("GET /clip.webm", func(w http.ResponseWriter, req *http.Request) {
		http.ServeContent(w, req, "clip.webm", time.Time{}, bytes.NewReader(clip))
	})
	mux.HandleFunc("GET /img/{id}", func(w http.ResponseWriter, req *http.Request) {
		id, _ := strconv.Atoi(req.PathValue("id"))
		w.Header().Set("Content-Type", "image/svg+xml")
		w.Header().Set("Cache-Control", "max-age=3600")
		w.Write([]byte(photo(id)))
	})
	// A session that expired: the load-more error path in check.mjs.
	mux.HandleFunc("GET /_expired", func(w http.ResponseWriter, req *http.Request) {
		http.Error(w, "sign in", http.StatusUnauthorized)
	})
	mux.HandleFunc("GET /_relogin", func(w http.ResponseWriter, req *http.Request) {
		http.Redirect(w, req, "/kit", http.StatusSeeOther) // to a page without the list, as a sign-in page is
	})
	mux.HandleFunc("GET /gallery", func(w http.ResponseWriter, req *http.Request) {
		items, next, _ := slice(req)
		show(w, "gallery", page{Layout: layout(req, "Galería", "/gallery", ""), Items: items, Next: next})
	})
	// Sign-in: ?new is the first visit (create the owner's passkey), ?google
	// the Google apps, ?code 3d-models' one-time code on its own routes.
	mux.HandleFunc("GET /login", func(w http.ResponseWriter, req *http.Request) {
		q := req.URL.Query()
		s := ui.SignIn{Title: "Demo", Lang: "es", Passkey: true, HasOwner: !q.Has("new"),
			Note: "¿Perdiste todos los dispositivos? En el servidor: demo reset-passkeys.", Error: q.Get("error")}
		switch {
		case q.Has("google"):
			s = ui.SignIn{Title: "Demo", Lang: "es", Intro: "Entrá para ver tus cosas.", Google: "/auth/google", Error: q.Get("error")}
		case q.Has("both"):
			s.Google = "/auth/google"
		case q.Has("code"):
			s = ui.SignIn{Title: "Registrar passkey", Lang: "es", Passkey: true, Code: "Código de un solo uso",
				RegisterBegin: "/auth/register/begin", RegisterFinish: "/auth/register/finish", Redirect: "/kit"}
		}
		show(w, "login", page{Layout: signedOut(), SignIn: s})
	})
	// The ceremony, in booktracker's shape (and plants', gigs', foodtracker's).
	var cmu sync.Mutex
	var ceremonies []string
	note := func(req *http.Request) map[string]any {
		body, _ := io.ReadAll(req.Body)
		var v map[string]any
		json.Unmarshal(body, &v)
		keys := []string{}
		for k := range v {
			keys = append(keys, k)
		}
		if resp, ok := v["response"].(map[string]any); ok {
			for k := range resp {
				keys = append(keys, "response."+k)
			}
		}
		if c, ok := v["code"].(string); ok {
			keys = append(keys, "code="+c)
		}
		cmu.Lock()
		slices.Sort(keys)
		ceremonies = append(ceremonies, req.URL.RequestURI()+" "+strings.Join(keys, ","))
		cmu.Unlock()
		return v
	}
	mux.HandleFunc("GET /_ceremonies", func(w http.ResponseWriter, req *http.Request) {
		cmu.Lock()
		defer cmu.Unlock()
		writeJSON(w, 200, ceremonies)
	})
	mux.HandleFunc("POST /passkey/register/begin", func(w http.ResponseWriter, req *http.Request) {
		note(req)
		writeJSON(w, 200, creation(req))
	})
	mux.HandleFunc("POST /passkey/login/begin", func(w http.ResponseWriter, req *http.Request) {
		note(req)
		writeJSON(w, 200, assertion(req))
	})
	mux.HandleFunc("POST /passkey/{kind}/finish", func(w http.ResponseWriter, req *http.Request) {
		note(req)
		writeJSON(w, 200, map[string]any{"ok": true, "redirect": "/kit"})
	})
	// A server that refuses: the error line.
	mux.HandleFunc("POST /passkey/refuse/begin", func(w http.ResponseWriter, req *http.Request) {
		writeJSON(w, http.StatusConflict, map[string]any{"error": "Todavía no hay ninguna passkey. Recargá para crear una."})
	})
	// 3d-models' shape: {ok, id, options}, the code in the begin body, ?id= on finish.
	mux.HandleFunc("POST /auth/register/begin", func(w http.ResponseWriter, req *http.Request) {
		if v := note(req); v["code"] != "ABCD-1234" {
			writeJSON(w, http.StatusForbidden, map[string]any{"ok": false, "error": "código inválido o vencido"})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true, "id": "c1", "options": creation(req)})
	})
	mux.HandleFunc("POST /auth/register/finish", func(w http.ResponseWriter, req *http.Request) {
		note(req)
		writeJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("POST /logout", func(w http.ResponseWriter, req *http.Request) {
		http.Redirect(w, req, "/login", http.StatusSeeOther)
	})
	mux.HandleFunc("GET /tokens", func(w http.ResponseWriter, req *http.Request) {
		a := access("")
		if req.URL.Query().Has("saved") {
			a.Notice = "Passkey añadida."
		}
		show(w, "tokens", page{Layout: layout(req, "Acceso", "/tokens", ""), Access: a})
	})
	// Mint: the secret is in this answer only, as in the apps.
	mux.HandleFunc("POST /tokens", func(w http.ResponseWriter, req *http.Request) {
		label := strings.TrimSpace(req.PostFormValue("label"))
		tokMu.Lock()
		id := strconv.Itoa(len(tokens) + 1)
		tokens = append([]ui.Token{{ID: id, Label: label, Created: time.Now()}}, tokens...)
		tokMu.Unlock()
		show(w, "tokens", page{Layout: layout(req, "Acceso", "/tokens", ""), Access: access("demo_" + b64(32))})
	})
	mux.HandleFunc("POST /tokens/revoke", func(w http.ResponseWriter, req *http.Request) {
		tokMu.Lock()
		for i := range tokens {
			if tokens[i].ID == req.PostFormValue("id") && tokens[i].Live() {
				tokens[i].Revoked = time.Now()
			}
		}
		tokMu.Unlock()
		http.Redirect(w, req, "/tokens", http.StatusSeeOther)
	})
	mux.HandleFunc("GET /kit", func(w http.ResponseWriter, req *http.Request) {
		show(w, "kit", page{Layout: layout(req, "Kit", "/kit", ""), Icons: ui.IconNames()})
	})
	// The fetch page: three likes (the third one always fails) and a log the
	// forms add to; kept in memory like the rest of the demo.
	var fmu sync.Mutex
	likes := []like{{"a", "Primera", false}, {"b", "Segunda", true}, {"c", "Tercera (el servidor dice que no)", false}}
	flog := []string{"Entrada 1"}
	oks := 0 // POST /fetch/ok, counted: the confirm check reads it
	mux.HandleFunc("GET /fetch", func(w http.ResponseWriter, req *http.Request) {
		fmu.Lock()
		defer fmu.Unlock()
		n := 0
		for _, l := range likes {
			if l.On {
				n++
			}
		}
		show(w, "fetch", page{Layout: layout(req, "Fetch", "/fetch", ""), Likes: append([]like(nil), likes...), Liked: n, Log: append([]string(nil), flog...)})
	})
	mux.HandleFunc("POST /fetch/like/{id}", func(w http.ResponseWriter, req *http.Request) {
		time.Sleep(400 * time.Millisecond)
		if req.PathValue("id") == "c" {
			writeJSON(w, http.StatusConflict, map[string]any{"ok": false, "errors": []string{"No se puede dar like a la tercera"}})
			return
		}
		fmu.Lock()
		defer fmu.Unlock()
		on := false
		for i := range likes {
			if likes[i].ID == req.PathValue("id") {
				likes[i].On = req.PostFormValue("on") == "1"
				on = likes[i].On
			}
		}
		writeJSON(w, 200, map[string]any{"liked": on})
	})
	mux.HandleFunc("POST /fetch/add", func(w http.ResponseWriter, req *http.Request) {
		time.Sleep(300 * time.Millisecond)
		fmu.Lock()
		flog = append(flog, fmt.Sprintf("Entrada %d", len(flog)+1))
		fmu.Unlock()
		http.Redirect(w, req, "/fetch", http.StatusSeeOther) // the no-script path; fetch follows it and gets the page
	})
	mux.HandleFunc("POST /fetch/ping", func(w http.ResponseWriter, req *http.Request) {
		fmu.Lock()
		flog = append(flog, fmt.Sprintf("Ping %d", len(flog)+1))
		fmu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /fetch/ok", func(w http.ResponseWriter, req *http.Request) {
		fmu.Lock()
		oks++
		fmu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /fetch/_reset", func(w http.ResponseWriter, req *http.Request) { // for check.mjs
		fmu.Lock()
		likes = []like{{"a", "Primera", false}, {"b", "Segunda", true}, {"c", "Tercera (el servidor dice que no)", false}}
		flog = []string{"Entrada 1"}
		fmu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /fetch/_oks", func(w http.ResponseWriter, req *http.Request) {
		fmu.Lock()
		defer fmu.Unlock()
		writeJSON(w, 200, oks)
	})
	// The media page: eight cards, a heart on each (the third is refused).
	hearted := map[int]bool{2: true}
	mux.HandleFunc("GET /media", func(w http.ResponseWriter, req *http.Request) {
		fmu.Lock()
		defer fmu.Unlock()
		var cards []ui.MediaCard
		n := 0
		for i := 1; i <= 8; i++ {
			c := ui.MediaCard{ID: strconv.Itoa(i), Href: "/items/" + strconv.Itoa(i), Thumb: "/img/" + strconv.Itoa(i),
				Title: all[i-1].Title, Meta: all[i-1].Meta,
				Overlays: []ui.Overlay{{Icon: "heart", Label: "Favorito", LabelOn: "Quitar de favoritos", Action: "/media/heart/" + strconv.Itoa(i),
					Toggle: true, Pressed: hearted[i], Field: "on", Key: "hearted", Tone: "pink", CountSel: "#hearts"}}}
			if hearted[i] {
				n++
			}
			switch i {
			case 1:
				c.Hover = "/img/1"
				c.Badges = []ui.Badge{{Text: "Nuevo", Tone: "accent"}, {Text: "3:42", End: true}}
			case 2:
				c.Title = "Un título de vídeo largo que no cabe en una sola línea y se corta en la segunda con puntos suspensivos"
				c.Badges = []ui.Badge{{Text: "Listo", Tone: "ok"}}
			case 4:
				c.Ratio = "1/1"
				c.Thumb = ""
				c.Overlays = append(c.Overlays, ui.Overlay{Icon: "download", Label: "Descargar", Href: "/img/4", Start: true})
			}
			cards = append(cards, c)
		}
		show(w, "media", page{Layout: layout(req, "Medios", "/media", ""), Cards: cards, Liked: n})
	})
	mux.HandleFunc("POST /media/heart/{id}", func(w http.ResponseWriter, req *http.Request) {
		time.Sleep(300 * time.Millisecond)
		id, _ := strconv.Atoi(req.PathValue("id"))
		if id == 3 {
			writeJSON(w, http.StatusConflict, map[string]any{"errors": []string{"No se pudo guardar el favorito"}})
			return
		}
		fmu.Lock()
		hearted[id] = req.PostFormValue("on") == "1"
		on := hearted[id]
		fmu.Unlock()
		writeJSON(w, 200, map[string]any{"hearted": on})
	})
	mux.HandleFunc("POST /media/_reset", func(w http.ResponseWriter, req *http.Request) {
		fmu.Lock()
		hearted = map[int]bool{2: true}
		fmu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("GET /stats", func(w http.ResponseWriter, req *http.Request) {
		nan := math.NaN()
		thr := 30.0
		lo, hi := 0.0, 100.0
		charts := []ui.Chart{
			{Series: []ui.Series{{Values: []float64{12, 14, 13, 18, 17, 22, 21, 26}}}, Bare: true},
			{Series: []ui.Series{{Name: "Humedad", Values: []float64{62, 58, 51, 44, nan, 71, 68, 60, 52, 41, 33, 27}},
				{Name: "Luz", Values: []float64{40, 44, 38, 50, 52, 49, 41, 45, 47, 50, 36, 39}}},
				Labels: []string{"1 dic", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12 dic"}, Unit: "%", Min: &lo, Max: &hi, Threshold: &thr, Label: "Humedad y luz, diciembre"},
			{Series: []ui.Series{{Name: "Peso", Values: []float64{74.2, 74.0, 73.8, 74.1, 73.6, 73.4, 73.5}}}, Kind: "area",
				Labels: []string{"L", "M", "X", "J", "V", "S", "D"}, Unit: " kg"},
			{Series: []ui.Series{{Name: "Kcal", Values: []float64{1800, 2100, 1650, 2300, 1900}}, {Name: "Objetivo", Values: []float64{2000, 2000, 2000, 2000, 2000}, Tone: 3}}, Kind: "bars",
				Labels: []string{"L", "M", "X", "J", "V"}},
		}
		show(w, "stats", page{Layout: layout(req, "Cifras", "/stats", ""), Charts: charts})
	})
	mux.HandleFunc("GET /expand", func(w http.ResponseWriter, req *http.Request) {
		show(w, "expand", page{Layout: layout(req, "Filas", "/expand", ""), Items: all[:8]})
	})
	mux.HandleFunc("GET /expand/{id}", func(w http.ResponseWriter, req *http.Request) {
		id, _ := strconv.Atoi(req.PathValue("id"))
		if id < 1 || id > 8 {
			http.NotFound(w, req)
			return
		}
		if id == 3 {
			time.Sleep(600 * time.Millisecond) // long enough to see the shimmer
		}
		show(w, "expand_detail", page{Layout: layout(req, all[id-1].Title, "/expand", "/expand"), Item: all[id-1]})
	})
	mux.HandleFunc("GET /items/{id}", func(w http.ResponseWriter, req *http.Request) {
		id, _ := strconv.Atoi(req.PathValue("id"))
		if id < 1 || id > len(all) {
			http.NotFound(w, req)
			return
		}
		show(w, "item", page{Layout: layout(req, all[id-1].Title, "/", "/"), Item: all[id-1], Open: req.URL.Query().Has("info")})
	})
	// The POSTs as they arrived, for check.mjs: an undo must never reach the server before its action.
	var mu sync.Mutex
	var posts []string
	mux.HandleFunc("GET /_posts", func(w http.ResponseWriter, req *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(posts)
	})
	// Snooze: a JSON body, and a 409 that asks first unless confirm is true.
	snoozes := []string{}
	mux.HandleFunc("GET /_snoozes", func(w http.ResponseWriter, req *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		writeJSON(w, 200, snoozes)
	})
	mux.HandleFunc("POST /snooze/{id}", func(w http.ResponseWriter, req *http.Request) {
		body, _ := io.ReadAll(req.Body)
		var v map[string]any
		json.Unmarshal(body, &v)
		mu.Lock()
		snoozes = append(snoozes, req.PathValue("id")+" "+req.Header.Get("Content-Type")+" "+string(body))
		mu.Unlock()
		if v["confirm"] != true {
			writeJSON(w, http.StatusConflict, map[string]any{"confirm": "¿Seguro? Vence en 45 días"})
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	// The snooze picker: a list, a header button and a deck, in English unless ?lang=es. ?now= fixes the clock.
	// /snoozer/{id} keeps what arrived for check.mjs; item 3 is refused, so its row comes back.
	mux.HandleFunc("GET /snooze", func(w http.ResponseWriter, req *http.Request) {
		l := layout(req, "Snooze", "/snooze", "/")
		l.Lang = "en"
		if req.URL.Query().Get("lang") == "es" {
			l.Lang = "es"
		}
		show(w, "snooze", page{Layout: l, Items: all[:6], Now: req.URL.Query().Get("now")})
	})
	snoozed := []string{}
	mux.HandleFunc("GET /_snoozer", func(w http.ResponseWriter, req *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		writeJSON(w, 200, snoozed)
	})
	mux.HandleFunc("POST /snoozer/_reset", func(w http.ResponseWriter, req *http.Request) {
		mu.Lock()
		snoozed = []string{}
		mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /snoozer/{id}", func(w http.ResponseWriter, req *http.Request) {
		body, _ := io.ReadAll(io.LimitReader(req.Body, 4096))
		mu.Lock()
		snoozed = append(snoozed, req.PathValue("id")+" "+string(body))
		mu.Unlock()
		if req.PathValue("id") == "3" {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"ok": false, "error": "That one is closed"})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("POST /snoozer/{id}/undo", func(w http.ResponseWriter, req *http.Request) {
		mu.Lock()
		snoozed = append(snoozed, req.PathValue("id")+" undo")
		mu.Unlock()
		writeJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("POST /clips/{id}/{action}", func(w http.ResponseWriter, req *http.Request) {
		mu.Lock()
		posts = append(posts, req.URL.Path)
		mu.Unlock()
		id, _ := strconv.Atoi(req.PathValue("id"))
		if req.PathValue("action") == "fav" && id%3 == 1 {
			writeJSON(w, 200, map[string]any{"hearted": true, "undo": false})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
	})
	mux.HandleFunc("POST /items/{id}/{action}", func(w http.ResponseWriter, req *http.Request) {
		if req.PathValue("id") == "1" && req.PathValue("action") == "keep" {
			time.Sleep(700 * time.Millisecond) // a slow save: the undo pressed meanwhile has to wait for it
		}
		mu.Lock()
		posts = append(posts, req.URL.Path)
		mu.Unlock()
		log.Printf("POST %s %s", req.URL.Path, req.PostFormValue("after")+req.PostFormValue("before"))
		if req.PathValue("action") == "move" && req.PathValue("id") == "3" { // the sort pattern's error path
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			w.Write([]byte(`{"ok":false,"errors":["No se puede mover la 3"]}`))
			return
		}
		if req.Header.Get("Accept") == "application/json" {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		http.Redirect(w, req, "/", http.StatusSeeOther)
	})
	// The chat (v0.9): /chat/send takes the composer (a text "falla" answers 500, for the retry);
	// /chat/events streams the answer to whoever listens: typing, the text word by word, done, then the
	// task card moves to "Hecha". /chat/_sent lists what arrived, for check.mjs.
	var chatMu sync.Mutex
	var chatSent []string
	chatSubs := map[chan string]bool{}
	chatN := 0
	chatPush := func(ev string, v any) {
		b, _ := json.Marshal(v)
		chatMu.Lock()
		defer chatMu.Unlock()
		for c := range chatSubs {
			select {
			case c <- "event: " + ev + "\ndata: " + string(b) + "\n\n":
			default:
			}
		}
	}
	mux.HandleFunc("GET /chat", func(w http.ResponseWriter, req *http.Request) {
		show(w, "chat", page{Layout: layout(req, "Conversación", "/chat", "/"), Text: barber})
	})
	// A page that is one chat (v0.10): a long thread in a log that scrolls on its own.
	mux.HandleFunc("GET /chat/page", func(w http.ResponseWriter, req *http.Request) {
		var msgs []chatMsg
		for i := 1; i <= 30; i++ {
			t := fmt.Sprintf("Mensaje %d: ¿seguimos con el viaje? Hay que cerrar hotel, vuelo y la cena del sábado.", i)
			if i%2 == 0 {
				t = fmt.Sprintf("Respuesta %d: sí, lo miro y te aviso. Lo dejo anotado en Cards/barberclub por ahora.", i)
			}
			msgs = append(msgs, chatMsg{ID: fmt.Sprintf("p%d", i), Mine: i%2 == 1, Text: t})
		}
		l := layout(req, "Viaje a Lisboa", "/chat", "/chat")
		l.Search = nil
		show(w, "chatpage", page{Layout: l, Chat: msgs})
	})
	// Links in text (v0.10): the same texts linked by the server (ui.LinkifyRules) and by ui.js.
	mux.HandleFunc("GET /links", func(w http.ResponseWriter, req *http.Request) {
		show(w, "links", page{Layout: layout(req, "Enlaces", "/links", "/"), Cases: linkCases})
	})
	mux.HandleFunc("GET /chat/events", func(w http.ResponseWriter, req *http.Request) {
		fl, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "no streaming", 500)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Accel-Buffering", "no")
		c := make(chan string, 64)
		chatMu.Lock()
		chatSubs[c] = true
		chatMu.Unlock()
		defer func() { chatMu.Lock(); delete(chatSubs, c); chatMu.Unlock() }()
		io.WriteString(w, ": hi\n\n")
		fl.Flush()
		for {
			select {
			case <-req.Context().Done():
				return
			case m := <-c:
				io.WriteString(w, m)
				fl.Flush()
			}
		}
	})
	mux.HandleFunc("POST /chat/send", func(w http.ResponseWriter, req *http.Request) {
		text := strings.TrimSpace(req.PostFormValue("text"))
		chatMu.Lock()
		chatSent = append(chatSent, text)
		chatN++
		id := fmt.Sprintf("r%d", chatN)
		chatMu.Unlock()
		if text == "" || text == "falla" {
			writeJSON(w, 500, map[string]any{"ok": false, "error": "no se pudo"})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
		// "enlace" answers the barber title in 7-letter deltas (its address split
		// across several); "largo" answers a long text word by word (/chat/page).
		parts, step, card := strings.SplitAfter("Perfecto, queda así. Te aviso cuando esté listo.", " "), 80*time.Millisecond, true
		switch text {
		case "enlace":
			parts, step, card = chunks(barber, 7), 50*time.Millisecond, false
		case "largo":
			parts, step, card = strings.SplitAfter(strings.Repeat("Miré los tres hoteles y el de Alfama es el que mejor queda: cerca del tranvía, con desayuno y por debajo de lo que dijimos. ", 5), " "), 25*time.Millisecond, false
		}
		go func() {
			time.Sleep(150 * time.Millisecond)
			chatPush("typing", map[string]any{"on": true})
			time.Sleep(750 * time.Millisecond)
			for _, p := range parts {
				chatPush("delta", map[string]any{"id": id, "text": p})
				time.Sleep(step)
			}
			chatPush("done", map[string]any{"id": id})
			if card {
				chatPush("item", map[string]any{"id": "c1", "html": `<li class="ui-msg" id="c1"><div class="ui-chat-card"><div class="ui-chat-card-head"><span class="ui-chat-card-title">Buscar hotel en Lisboa</span><span class="badge ok">Hecha</span></div><span class="ui-chat-card-sub">Tres opciones encontradas</span><div class="ui-chat-card-actions"><a class="btn btn-sm btn-ghost" href="https://example.com/sesion/c1" target="_blank" rel="noopener noreferrer">Abrir sesión ↗</a></div></div></li>`})
			}
		}()
	})
	mux.HandleFunc("GET /chat/_sent", func(w http.ResponseWriter, req *http.Request) {
		chatMu.Lock()
		defer chatMu.Unlock()
		writeJSON(w, 200, chatSent)
	})
	mux.HandleFunc("POST /chat/_fail", func(w http.ResponseWriter, req *http.Request) { // for check.mjs: a fail event
		chatPush("typing", map[string]any{"on": true})
		chatPush("fail", map[string]any{"text": "El asistente no respondió"})
		w.WriteHeader(http.StatusNoContent)
	})
	addr := flag.String("addr", "127.0.0.1:8099", "listen address")
	flag.Parse()
	// The same demo under a path prefix, as tailscale serve mounts the Mac
	// apps (/books, /3d): /sub/... with the prefix stripped, put back by
	// WithBase on the way out.
	top := http.NewServeMux()
	top.Handle("/sub/", http.StripPrefix("/sub", ui.WithBase("/sub", navCookie(mux))))
	top.Handle("/", navCookie(mux))
	log.Printf("trackerui demo on http://%s (and under /sub/)", *addr)
	log.Fatal(http.ListenAndServe(*addr, top))
}
