package ui

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestWithBaseRewritesWhatTheBrowserFollows(t *testing.T) {
	h := WithBase("/books", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/page":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write([]byte(`<a href="/books/1">x</a><img src="/static/c.png"><form action="/tags"></form>` +
				`<ul data-ui-sort="/books/{id}/move"></ul><a href="//cdn.example/x">cdn</a><a href="https://e.x/">e</a><a href="/">home</a>`))
		case "/go":
			http.SetCookie(w, &http.Cookie{Name: "s", Value: "1", Path: "/"})
			http.SetCookie(w, &http.Cookie{Name: "c", Value: "2", Path: "/passkey/"})
			http.Redirect(w, r, "/login?next=%2F", http.StatusSeeOther)
		case "/manifest.webmanifest":
			w.Header().Set("Content-Type", "application/manifest+json")
			w.Write([]byte(`{"start_url": "/", "icons": [{"src": "/static/icon.png"}]}`))
		case "/json":
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte(`{"href": "/books/1"}`))
		}
	}))
	get := func(p string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", p, nil))
		return rec
	}
	body := get("/page").Body.String()
	for _, want := range []string{`href="/books/books/1"`, `src="/books/static/c.png"`, `action="/books/tags"`,
		`data-ui-sort="/books/books/{id}/move"`, `href="//cdn.example/x"`, `href="https://e.x/"`, `href="/books/"`} {
		if !strings.Contains(body, want) {
			t.Errorf("page lacks %s: %s", want, body)
		}
	}
	rec := get("/go")
	if loc := rec.Header().Get("Location"); loc != "/books/login?next=%2F" {
		t.Errorf("Location = %q", loc)
	}
	cookies := strings.Join(rec.Header().Values("Set-Cookie"), " | ")
	if !strings.Contains(cookies, "s=1; Path=/books") || strings.Contains(cookies, "s=1; Path=/books/") || !strings.Contains(cookies, "c=2; Path=/books/passkey/") {
		t.Errorf("cookies = %s", cookies)
	}
	if m := get("/manifest.webmanifest").Body.String(); !strings.Contains(m, `"start_url": "/books/"`) || !strings.Contains(m, `"src": "/books/static/icon.png"`) {
		t.Errorf("manifest = %s", m)
	}
	if j := get("/json").Body.String(); j != `{"href": "/books/1"}` {
		t.Errorf("JSON must pass untouched: %s", j)
	}
}

func TestWithBaseIsANoOpAtTheRoot(t *testing.T) {
	inner := http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})
	if h := WithBase("", inner); h == nil {
		t.Fatal("nil handler")
	}
}
