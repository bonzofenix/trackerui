package ui_test

import (
	"net/url"
	"regexp"
	"strings"
	"testing"

	ui "github.com/bonzofenix/trackerui"
)

const barberURL = "https://www.bcnbarberclub.com/booking-calendar/corte-de-pelo?referral=service_list_widget"

// link is the markup Linkify makes for href shown as label.
func link(href, label string) string {
	return `<a href="` + href + `" target="_blank" rel="noopener noreferrer" title="` + href + `">` + label + ` ↗</a>`
}

// vaultRule links Cards/<note> to Obsidian when the note exists, as loops does.
var vaultRule = ui.LinkRule{Pattern: regexp.MustCompile(`Cards/[a-z0-9_-]+`), Href: func(m string) (string, bool) {
	if m != "Cards/barberclub" {
		return "", false
	}
	return "obsidian://open?vault=Notas&file=" + url.QueryEscape(m), true
}}

// Links in text (v0.10). ui.js's trackerui.linkify gives the same DOM for the
// same text; cmd/demo/check.mjs compares the two on /links.
func TestLinkify(t *testing.T) {
	barber := "reservar turno con rolando (" + barberURL + ") para cortarme el pelo en Cards/barberclub mitad de mes"
	for _, c := range []struct {
		name, in, want string
		rules          []ui.LinkRule
	}{
		{"an address in brackets: the host, the brackets stay text", barber,
			"reservar turno con rolando (" + link(barberURL, "bcnbarberclub.com") + ") para cortarme el pelo en Cards/barberclub mitad de mes", nil},
		{"a rule links the vault path too", barber,
			"reservar turno con rolando (" + link(barberURL, "bcnbarberclub.com") + ") para cortarme el pelo en " +
				link("obsidian://open?vault=Notas&amp;file=Cards%2Fbarberclub", "Cards/barberclub") + " mitad de mes", []ui.LinkRule{vaultRule}},
		{"a rule that says no leaves the text", "en Cards/nope", "en Cards/nope", []ui.LinkRule{vaultRule}},
		{"a bare host, then more brackets", "Confirmar en SERPAVI (https://serpavi.mivau.gob.es) (ref…)",
			"Confirmar en SERPAVI (" + link("https://serpavi.mivau.gob.es", "serpavi.mivau.gob.es") + ") (ref…)", nil},
		{"a full stop, a comma, a bang end the address", "a https://x.es/a. b https://x.es/b, c https://x.es/c!",
			"a " + link("https://x.es/a", "x.es") + ". b " + link("https://x.es/b", "x.es") + ", c " + link("https://x.es/c", "x.es") + "!", nil},
		{"so do ;:?' and a quote", `"https://x.es/q?";'https://x.es/r':`,
			"&#34;" + link("https://x.es/q", "x.es") + "?&#34;;&#39;" + link("https://x.es/r", "x.es") + "&#39;:", nil},
		{"balanced brackets stay in the address", "see https://en.wikipedia.org/wiki/Foo_(bar) and [https://x.es/a[1]]",
			"see " + link("https://en.wikipedia.org/wiki/Foo_(bar)", "en.wikipedia.org") + " and [" + link("https://x.es/a[1]", "x.es") + "]", nil},
		{"& in the query is escaped in the href", "https://example.com/buscar?q=pelo&zona=gracia",
			link("https://example.com/buscar?q=pelo&amp;zona=gracia", "example.com"), nil},
		{"javascript: and <script> stay escaped text", "javascript:alert(1) <script>alert(1)</script>",
			"javascript:alert(1) &lt;script&gt;alert(1)&lt;/script&gt;", nil},
		{"no host, no link", "https:// y https://./x", "https:// y https://./x", nil},
		{"port and user info: the host shown with its port", "HTTP://user@WWW.Example.COM:8080/x",
			link("HTTP://user@WWW.Example.COM:8080/x", "example.com:8080"), nil},
		{"plain text is only escaped", `a < b & "c"`, `a &lt; b &amp; &#34;c&#34;`, nil},
	} {
		if got := string(ui.LinkifyRules(c.in, c.rules...)); got != c.want {
			t.Errorf("%s:\n got %s\nwant %s", c.name, got, c.want)
		}
	}
	if got, want := ui.Linkify(barber), ui.LinkifyRules(barber); got != want {
		t.Errorf("Linkify is LinkifyRules without rules: %s", got)
	}
}

// A rule's href is only http, https, mailto, tel or obsidian: anything else,
// or a scheme hidden behind whitespace a browser strips, leaves the text.
func TestLinkifyRuleSchemes(t *testing.T) {
	re := regexp.MustCompile(`#[a-z]+`)
	for href, ok := range map[string]bool{
		"mailto:a@b.es": true, "tel:+34600000000": true, "obsidian://open?vault=V": true, "HTTPS://x.es": true,
		"javascript:alert(1)": false, "JavaScript:alert(1)": false, "data:text/html,x": false, "vbscript:x": false,
		" javascript:alert(1)": false, "java\tscript:alert(1)": false, "/relative": false, "": false,
	} {
		rule := ui.LinkRule{Pattern: re, Href: func(string) (string, bool) { return href, true }}
		got := string(ui.LinkifyRules("see #tag", rule))
		if linked := strings.Contains(got, "<a "); linked != ok {
			t.Errorf("href %q: linked %v, want %v (%s)", href, linked, ok, got)
		}
	}
	// a rule without a pattern or href, or one that matches nothing, is skipped
	if got := string(ui.LinkifyRules("x https://x.es", ui.LinkRule{}, ui.LinkRule{Pattern: regexp.MustCompile(`z*`), Href: func(string) (string, bool) { return "https://y", true }})); got != "x "+link("https://x.es", "x.es") {
		t.Errorf("empty rules: %s", got)
	}
	// the earliest match wins; at the same place the address wins
	r := ui.LinkRule{Pattern: regexp.MustCompile(`https://x\.es/[a-z]+|ticket-[0-9]+`), Href: func(m string) (string, bool) { return "https://t.es/" + m, true }}
	if got, want := string(ui.LinkifyRules("ticket-7 https://x.es/a", r)), link("https://t.es/ticket-7", "ticket-7")+" "+link("https://x.es/a", "x.es"); got != want {
		t.Errorf("order:\n got %s\nwant %s", got, want)
	}
}

func TestLinkifyTemplateFunc(t *testing.T) {
	out := renderCards2(t, `<p>{{linkify "ver https://x.es/a."}}</p>`)
	if want := "<p>ver " + link("https://x.es/a", "x.es") + ".</p>"; !strings.Contains(out, want) {
		t.Errorf("linkify is not a template func:\n%s", out)
	}
}

// The chat card's actions and the chat page (v0.10). The behaviour (a link
// made when a streamed message is done, the log scrolling and kept at the end
// while the page stays put) is driven in a browser by check.mjs on /chat,
// /chat/page and /links; these keep the rules from going.
func TestChatV010(t *testing.T) {
	c, j := css(t), js(t)
	for _, want := range []string{
		`.ui-chat-card-actions { display: flex; flex-wrap: wrap; gap: var(--s2);`,
		`html:has(.ui-chat-page) { height: 100%; overflow: hidden;`,
		`body:has(.ui-chat-page) { height: 100vh; height: 100dvh; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }`,
		`.ui-chat-page > .ui-chat-log { flex: 1 1 auto; min-height: 0; overflow-y: auto;`,
		`.ui-chat-page > .ui-chat-composer { position: static; }`,
	} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
	for _, want := range []string{
		"function linkify(el, rules)", "function linkParts(s, rules)", "function linkEnd(u)", "function linkHost(u)", "function safeHref(h)",
		"/^(https?|mailto|tel|obsidian)$/i",
		"el.normalize();", // a streamed message's deltas are one text node again
		"document.createTextNode(p.text)", "a.textContent = p.text + ' ↗';",
		"closest(linkSkip)",
		"api.linkify = linkify;", "api.linkRules = api.linkRules || [];",
		"document.addEventListener('ui:refreshed', function (e) { linkifyIn(e.detail && e.detail.node); });",
		"linkifyIn(li);   // its [data-ui-linkify] text", // a chat item
		"if (t) linkify(t);",       // a streamed message, once done
		"function scrollerOf(log)", // .ui-chat-page: the log scrolls
		"root.addEventListener('scroll', track, true);",
		"done: done,",
	} {
		if !strings.Contains(j, want) {
			t.Errorf("ui.js lacks %s", want)
		}
	}
	// ui.js writes no text as HTML in the links it makes
	if i := strings.Index(j, "function linkify(el, rules)"); i < 0 || strings.Contains(j[i:i+1500], "innerHTML") {
		t.Error("linkify must build links with createElement / createTextNode")
	}
}

// v0.12.1: a chat closes its stream when the page is left (a page in the back/forward cache must not hold one of the
// browser's 6 connections per host) and opens it again, with ui:chatreconnect, when the page is shown from that cache.
func TestChatStreamPagehide(t *testing.T) {
	j := js(t)
	for _, want := range []string{
		"window.addEventListener('pagehide', hide);", "window.addEventListener('pageshow', show);",
		"if (!paused || !e.persisted || !document.contains(root)) return;",
		"lost = true;\n      stream(streamURL);",
		"window.removeEventListener('pagehide', hide);",
	} {
		if !strings.Contains(j, want) {
			t.Errorf("ui.js lacks %q", want)
		}
	}
}
