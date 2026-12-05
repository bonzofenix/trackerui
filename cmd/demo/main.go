// Command demo serves every trackerui pattern on fake data, as the visual
// reference for the apps and for reviews: go run ./cmd/demo, then open
// http://127.0.0.1:8099 (-addr to change). Nothing is stored; decisions answer 204.
package main

import (
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	ui "github.com/bonzofenix/trackerui"
)

//go:embed templates/*.html
var tmplFS embed.FS

type item struct {
	ID    int
	Title string
	Meta  string
	Done  bool
}

type page struct {
	Layout ui.Layout
	Items  []item
	Item   item
	Next   string
	Total  int
	Open   bool // ?info opens the sheet on load (data-ui-open)
	Icons  []string
}

const perPage = 12

var all = func() []item {
	out := make([]item, 60)
	for i := range out {
		out[i] = item{ID: i + 1, Title: fmt.Sprintf("Cosa número %d", i+1),
			Meta: fmt.Sprintf("%d días · etiqueta", i%9+1), Done: i%7 == 3}
	}
	return out
}()

func nav(cur string) []ui.NavItem {
	n := []ui.NavItem{{Label: "Lista", Href: "/"}, {Label: "Repasar", Href: "/triage"}, {Label: "Fotos", Href: "/deck"},
		{Label: "Galería", Href: "/gallery"}, {Label: "Kit", Href: "/kit"}}
	for i := range n {
		n[i].Current = n[i].Href == cur
	}
	return n
}

// layout puts the search box on every page; the photo deck drops it (a page
// that is all card, like a player).
func layout(title, cur, back string) ui.Layout {
	return ui.Layout{Title: title, Brand: ui.Brand{Prefix: "DEMO", Suffix: "TRACKER", Href: "/"},
		Nav: nav(cur), Back: back, Search: &ui.Search{Action: "/", Placeholder: "Buscar cosas…"}}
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

func main() {
	r, err := ui.NewRenderer(tmplFS, "templates", nil)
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
		l := layout("Lista", "/", "")
		l.Search.Value = req.URL.Query().Get("q")
		show(w, "list", page{Layout: l, Items: items, Next: next, Total: total})
	})
	mux.HandleFunc("GET /triage", func(w http.ResponseWriter, req *http.Request) {
		items, next, total := slice(req)
		show(w, "triage", page{Layout: layout("Repasar", "/triage", ""), Items: items, Next: next, Total: total})
	})
	mux.HandleFunc("GET /deck", func(w http.ResponseWriter, req *http.Request) {
		items, next, total := slice(req)
		l := layout("Fotos", "/deck", "")
		l.Search = nil
		show(w, "deck", page{Layout: l, Items: items, Next: next, Total: total})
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
		show(w, "gallery", page{Layout: layout("Galería", "/gallery", ""), Items: items, Next: next})
	})
	mux.HandleFunc("GET /kit", func(w http.ResponseWriter, req *http.Request) {
		show(w, "kit", page{Layout: layout("Kit", "/kit", ""), Icons: ui.IconNames()})
	})
	mux.HandleFunc("GET /items/{id}", func(w http.ResponseWriter, req *http.Request) {
		id, _ := strconv.Atoi(req.PathValue("id"))
		if id < 1 || id > len(all) {
			http.NotFound(w, req)
			return
		}
		show(w, "item", page{Layout: layout(all[id-1].Title, "/", "/"), Item: all[id-1], Open: req.URL.Query().Has("info")})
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
	addr := flag.String("addr", "127.0.0.1:8099", "listen address")
	flag.Parse()
	log.Printf("trackerui demo on http://%s", *addr)
	log.Fatal(http.ListenAndServe(*addr, mux))
}
