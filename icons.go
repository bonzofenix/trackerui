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
	"alert":    `<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>`,
	"archive":  `<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>`,
	"back":     `<path d="m15 18-6-6 6-6"/>`,
	"check":    `<path d="M20 6 9 17l-5-5"/>`,
	"download": `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>`,
	"edit":     `<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>`,
	"eye-off":  `<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="M2 2l20 20"/>`,
	"filter":   `<path d="M22 3H2l8 9.46V19l4 2v-8.54Z"/>`,
	"heart":    `<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>`,
	"info":     `<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>`,
	"more":     `<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>`,
	"next":     `<path d="m9 18 6-6-6-6"/>`,
	"play":     `<path d="M6 3l14 9-14 9Z"/>`,
	"plus":     `<path d="M12 5v14"/><path d="M5 12h14"/>`,
	"printer":  `<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>`,
	"refresh":  `<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>`,
	"search":   `<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>`,
	"select":   `<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m9 12 2 2 4-4"/>`,
	"shuffle":  `<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>`,
	"skip":     `<path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/>`,
	"star":     `<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01Z"/>`,
	"trash":    `<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>`,
	"undo":     `<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>`,
	"up":       `<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>`,
	"x":        `<path d="M18 6 6 18"/><path d="m6 6 12 12"/>`,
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
