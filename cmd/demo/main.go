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
	"strconv"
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
	n := []ui.NavItem{{Label: "Lista", Href: "/"}, {Label: "Repasar", Href: "/triage"}, {Label: "Galería", Href: "/gallery"}, {Label: "Kit", Href: "/kit"}}
	for i := range n {
		n[i].Current = n[i].Href == cur
	}
	return n
}

func layout(title, cur, back string) ui.Layout {
	return ui.Layout{Title: title, Brand: ui.Brand{Prefix: "DEMO", Suffix: "TRACKER", Href: "/"},
		Nav: nav(cur), Back: back}
}

func slice(r *http.Request) ([]item, string) {
	after, _ := strconv.Atoi(r.URL.Query().Get("after"))
	if after < 0 || after > len(all) {
		after = 0
	}
	end := min(after+perPage, len(all))
	next := ""
	if end < len(all) {
		next = r.URL.Path + "?after=" + strconv.Itoa(end)
	}
	return all[after:end], next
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
		items, next := slice(req)
		show(w, "list", page{Layout: layout("Lista", "/", ""), Items: items, Next: next, Total: len(all)})
	})
	mux.HandleFunc("GET /triage", func(w http.ResponseWriter, req *http.Request) {
		items, next := slice(req)
		show(w, "triage", page{Layout: layout("Repasar", "/triage", ""), Items: items, Next: next, Total: len(all)})
	})
	mux.HandleFunc("GET /gallery", func(w http.ResponseWriter, req *http.Request) {
		items, next := slice(req)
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
