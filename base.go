package ui

import (
	"bytes"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

// WithBase serves an app under a path prefix (PUBLIC_URL=https://host:10000/books).
//
// Several tailnet-only apps share one HTTPS port, one path each, through
// `tailscale serve --set-path=/books http://127.0.0.1:8088`, the way Hermes
// serves /3d, /loops and the rest on the Mac. Tailscale strips the prefix, so
// the app routes as if it were at / and only the URLs it hands the browser need
// the prefix back. WithBase adds it on the way out, in one place, instead of in
// every template, redirect and handler:
//
//   - HTML: root-relative href/src/action/formaction/content and data-ui-* values;
//   - the web manifest: its root-relative strings (start_url, scope, icons);
//   - redirects: a root-relative Location;
//   - cookies: their Path, so they stay with this app (Path=/ becomes Path=/books).
//
// An app's own JS takes the prefix from its script URL (document.currentScript.src).

var (
	htmlURL     = regexp.MustCompile(`(\s(?:href|src|action|formaction|content|data-ui-[a-z-]+)=")/([^/"]|")`)
	manifestURL = regexp.MustCompile(`(":\s*")/([^/"]|")`)
	cookiePath  = regexp.MustCompile(`Path=/[^;]*`)
)

func WithBase(base string, next http.Handler) http.Handler {
	base = strings.TrimRight(base, "/")
	if base == "" {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		bw := &baseWriter{ResponseWriter: w, base: base}
		next.ServeHTTP(bw, r)
		bw.finish()
	})
}

type baseWriter struct {
	http.ResponseWriter
	base    string
	code    int
	rewrite *regexp.Regexp // set for a body that carries root-relative URLs; it is buffered
	buf     bytes.Buffer
	wrote   bool
}

func (b *baseWriter) WriteHeader(code int) {
	if b.wrote {
		return
	}
	b.wrote = true
	h := b.Header()
	if loc := h.Get("Location"); strings.HasPrefix(loc, "/") && !strings.HasPrefix(loc, "//") {
		h.Set("Location", b.base+loc)
	}
	if cs := h.Values("Set-Cookie"); len(cs) > 0 {
		h.Del("Set-Cookie")
		for _, c := range cs {
			h.Add("Set-Cookie", cookiePath.ReplaceAllStringFunc(c, func(m string) string {
				if p := m[len("Path="):]; p != "/" {
					return "Path=" + b.base + p
				}
				return "Path=" + b.base // "/books" covers /books and /books/...
			}))
		}
	}
	ct := h.Get("Content-Type")
	switch {
	case strings.HasPrefix(ct, "text/html"):
		b.rewrite = htmlURL
	case strings.Contains(ct, "manifest+json"):
		b.rewrite = manifestURL
	}
	if b.rewrite != nil {
		h.Del("Content-Length")
		b.code = code
		return
	}
	b.ResponseWriter.WriteHeader(code)
}

func (b *baseWriter) Write(p []byte) (int, error) {
	if !b.wrote {
		if b.Header().Get("Content-Type") == "" {
			b.Header().Set("Content-Type", http.DetectContentType(p))
		}
		b.WriteHeader(http.StatusOK)
	}
	if b.rewrite != nil {
		return b.buf.Write(p)
	}
	return b.ResponseWriter.Write(p)
}

func (b *baseWriter) finish() {
	if b.rewrite == nil {
		return
	}
	out := b.rewrite.ReplaceAll(b.buf.Bytes(), []byte("${1}"+b.base+"/${2}"))
	b.ResponseWriter.Header().Set("Content-Length", strconv.Itoa(len(out)))
	b.ResponseWriter.WriteHeader(b.code)
	b.ResponseWriter.Write(out)
}
