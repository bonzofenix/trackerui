package ui

import (
	"html/template"
	"sort"
	"strings"
)

// The action icons. Actions sit inline as icons, not words (an icon button
// still carries an aria-label for the word). Line art on a 24-unit grid,
// stroked in currentColor so an icon takes the colour of the button it sits
// in. Paths follow Lucide (ISC licence, https://lucide.dev).
var iconPaths = map[string]string{
	"archive": `<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>`,
	"back":    `<path d="m15 18-6-6 6-6"/>`,
	"check":   `<path d="M20 6 9 17l-5-5"/>`,
	"edit":    `<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>`,
	"filter":  `<path d="M22 3H2l8 9.46V19l4 2v-8.54Z"/>`,
	"heart":   `<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>`,
	"info":    `<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>`,
	"more":    `<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>`,
	"next":    `<path d="m9 18 6-6-6-6"/>`,
	"plus":    `<path d="M12 5v14"/><path d="M5 12h14"/>`,
	"printer": `<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>`,
	"search":  `<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>`,
	"skip":    `<path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/>`,
	"trash":   `<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>`,
	"up":      `<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>`,
	"undo":    `<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>`,
	"x":       `<path d="M18 6 6 18"/><path d="m6 6 12 12"/>`,
}

// Icon returns the inline SVG for a named icon, decorative (aria-hidden): the
// control it sits in names the action. An unknown name returns an empty
// string rather than failing the page, but IconNames lists the valid ones and
// the tests render every name the README documents.
func Icon(name string) template.HTML {
	p, ok := iconPaths[name]
	if !ok {
		return ""
	}
	var b strings.Builder
	b.WriteString(`<svg class="ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">`)
	b.WriteString(p)
	b.WriteString(`</svg>`)
	return template.HTML(b.String())
}

// IconNames lists every icon Icon knows, sorted.
func IconNames() []string {
	out := make([]string, 0, len(iconPaths))
	for k := range iconPaths {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}
