package ui

import (
	"html/template"
	"regexp"
	"strings"
)

// LinkRule makes an app's own links in text Linkify would leave plain: a path
// into a notes vault, a ticket number. Pattern finds the text; Href turns the
// matched text into its link, or says no (ok false) and the text stays plain.
// An href whose scheme is not http, https, mailto, tel or obsidian is refused
// the same way, so a rule cannot put javascript: in a page.
type LinkRule struct {
	Pattern *regexp.Regexp
	Href    func(match string) (href string, ok bool)
}

// urlRe is a candidate web address: everything up to whitespace, <, > or ".
// linkEnd then takes off what reads as punctuation after it. ui.js has the
// same pattern (linkURL), so a server-rendered row and a streamed one link
// the same text.
var urlRe = regexp.MustCompile(`(?i)https?://[^\t\n\v\f\r \x{a0}\x{2028}\x{2029}<>"]+`)

// schemeRe is an href's scheme, at its very start.
var schemeRe = regexp.MustCompile(`^([A-Za-z][A-Za-z0-9+.-]*):`)

// Linkify renders text as HTML in which every http(s) address is a link that
// opens in a new tab, shown as its host and an arrow ("bcnbarberclub.com ↗",
// the whole address in its title). Everything else is escaped text. ui.js's
// trackerui.linkify does the same to a page's text, so text linked here and
// text linked in the browser come out as the same DOM. It is the "linkify"
// template func.
func Linkify(s string) template.HTML { return LinkifyRules(s) }

// LinkifyRules is Linkify with an app's own rules. At each point of the text
// the earliest match wins; a web address wins a tie with a rule, and an
// earlier rule a tie with a later one. A rule match is shown as the matched
// text and an arrow, its href in the title.
func LinkifyRules(s string, rules ...LinkRule) template.HTML {
	var b strings.Builder
	for _, p := range linkParts(s, rules) {
		if p.href == "" {
			b.WriteString(template.HTMLEscapeString(p.text))
			continue
		}
		h := template.HTMLEscapeString(p.href)
		b.WriteString(`<a href="` + h + `" target="_blank" rel="noopener noreferrer" title="` + h + `">`)
		b.WriteString(template.HTMLEscapeString(p.text + " ↗"))
		b.WriteString(`</a>`)
	}
	return template.HTML(b.String())
}

// linkPart is a run of plain text (href empty) or a link with its label.
type linkPart struct{ text, href string }

func linkParts(s string, rules []LinkRule) []linkPart {
	var out []linkPart
	plain := func(t string) {
		if t == "" {
			return
		}
		if n := len(out); n > 0 && out[n-1].href == "" {
			out[n-1].text += t
			return
		}
		out = append(out, linkPart{text: t})
	}
	pos := 0
	for pos < len(s) {
		rest := s[pos:]
		// the earliest match: the web address first, then the rules in order
		start, end, rule := -1, 0, -1
		if m := urlRe.FindStringIndex(rest); m != nil {
			start, end = m[0], m[1]
		}
		for i, r := range rules {
			if r.Pattern == nil || r.Href == nil {
				continue
			}
			m := r.Pattern.FindStringIndex(rest)
			if m == nil || m[0] == m[1] {
				continue
			}
			if start < 0 || m[0] < start {
				start, end, rule = m[0], m[1], i
			}
		}
		if start < 0 {
			plain(rest)
			break
		}
		plain(rest[:start])
		match := rest[start:end]
		if rule < 0 {
			u := linkEnd(match)
			end = start + len(u)
			if short := linkHost(u); short != "" {
				out = append(out, linkPart{text: short, href: u})
			} else {
				plain(u)
			}
		} else if href, ok := rules[rule].Href(match); ok && safeHref(href) {
			out = append(out, linkPart{text: match, href: href})
		} else {
			plain(match)
		}
		pos += end
	}
	return out
}

// linkEnd takes the punctuation that ends a sentence off a web address, and a
// closing bracket that closes nothing inside it: "(https://x.es)." links
// https://x.es, ".../Foo_(bar)" keeps its paren.
func linkEnd(u string) string {
	for len(u) > 0 {
		c := u[len(u)-1]
		switch {
		case strings.IndexByte(`.,;:!?'"`, c) >= 0:
		case c == ')' && strings.Count(u, ")") > strings.Count(u, "("):
		case c == ']' && strings.Count(u, "]") > strings.Count(u, "["):
		default:
			return u
		}
		u = u[:len(u)-1]
	}
	return u
}

// linkHost is what a web address is shown as: its host (and port), lower
// case, without "www.". Empty when it has no host (no letter or digit in
// it), which is then no link.
func linkHost(u string) string {
	i := strings.Index(u, "://")
	if i < 0 {
		return ""
	}
	a := u[i+3:]
	if j := strings.IndexAny(a, "/?#"); j >= 0 {
		a = a[:j]
	}
	if j := strings.LastIndexByte(a, '@'); j >= 0 {
		a = a[j+1:]
	}
	name := a
	if j := strings.IndexByte(name, ':'); j >= 0 && !strings.HasPrefix(name, "[") {
		name = name[:j]
	}
	if !strings.ContainsFunc(name, func(r rune) bool {
		return r >= 0x80 || r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9'
	}) {
		return ""
	}
	a = strings.ToLower(a)
	if strings.HasPrefix(a, "www.") && len(a) > 4 {
		a = a[4:]
	}
	return a
}

// safeHref reports whether href may go in a page: one of the schemes a link
// here is for, and no whitespace or control character a browser would strip
// to find another scheme behind it.
func safeHref(href string) bool {
	for _, c := range href {
		if c <= ' ' || c == 0x7f {
			return false
		}
	}
	m := schemeRe.FindStringSubmatch(href)
	if m == nil {
		return false
	}
	switch strings.ToLower(m[1]) {
	case "http", "https", "mailto", "tel", "obsidian":
		return true
	}
	return false
}
