package ui

import (
	"html/template"
	"regexp"
)

var ratioRe = regexp.MustCompile(`^[0-9]+(\.[0-9]+)?\s*/\s*[0-9]+(\.[0-9]+)?$`)

// RatioStyle is the thumbnail's inline style: --ratio, from Ratio when it is a
// plain "W/H" (anything else, or empty, is 16/9). html/template would blank a
// custom property it cannot vouch for, so the check is here.
func (c MediaCard) RatioStyle() template.CSS {
	if ratioRe.MatchString(c.Ratio) {
		return template.CSS("--ratio:" + c.Ratio)
	}
	return "--ratio:16/9"
}

// MediaCard is one card of a media grid (tangotracker's and videotracker's
// clips, phototracker's tiles, loops' loops): a thumbnail at a fixed aspect
// ratio that loads lazily, a title clamped to two lines, one line of meta,
// badges on the image and buttons over it. Render it with
//
//	<div class="grid">{{range .Cards}}{{template "ui-media-card" .}}{{end}}</div>
//
// An app whose card has more than this (a progress bar, a menu) writes the
// markup itself from the same classes (README, "Media card").
type MediaCard struct {
	ID    string // data-ui-id, for a script that picks the card out
	Href  string // the card's page: the thumbnail and the title link there
	Title string
	Meta  string // one muted line under the title ("3:42 · Juan y Ana · hace 2 días")
	Thumb string // image URL; empty draws the empty placeholder
	Alt   string // the thumbnail's alt; empty (the title says it) is right for most cards
	Ratio string // the thumbnail's aspect ratio, "16/9" (default), "1/1", "4/3"
	// Hover is the app's own key for a preview on hover (a sprite URL, a clip
	// URL): it only becomes data-ui-hover on the card. trackerui draws no
	// preview; it fires ui:previewstart and ui:previewend on the thumbnail.
	Hover    string
	Badges   []Badge
	Overlays []Overlay
}

// Badge sits on the thumbnail, bottom left, or bottom right with End.
type Badge struct {
	Text string
	Tone string // "", "accent", "ok", "warn" or "danger"
	End  bool
}

// Overlay is a button over the thumbnail, top right (Start: top left): a
// heart, a like, a "drill". With Action it is a form posted with fetch
// (data-ui-fetch); with Href a link. Toggle makes it a toggle (aria-pressed,
// flipped at once, rolled back on a refusal).
type Overlay struct {
	Icon     string // an icon name: "heart"
	Label    string // its aria-label and tooltip ("Favorito")
	LabelOn  string // the label while pressed ("Quitar de favoritos"); empty keeps Label
	Action   string // POST here
	Href     string // or link here
	Toggle   bool
	Pressed  bool
	Field    string            // a Toggle's field name: the form sends "1" to turn it on and "0" to turn it off
	Key      string            // the answer's JSON key that settles the toggle (default "pressed")
	Fields   map[string]string // more hidden fields, sent as they are
	Start    bool
	Tone     string // "pink" draws a pressed toggle in pink (hearts)
	CountSel string // a CSS selector whose number moves with the toggle
}

// Value is what a Toggle's form sends to flip it: the opposite of now.
func (o Overlay) Value() string {
	if o.Pressed {
		return "0"
	}
	return "1"
}

// Name is the label for the state the overlay is in.
func (o Overlay) Name() string {
	if o.Pressed && o.LabelOn != "" {
		return o.LabelOn
	}
	return o.Label
}

// Ends and Starts split a card's badges by corner.
func (c MediaCard) Starts() []Badge { return c.badges(false) }
func (c MediaCard) Ends() []Badge   { return c.badges(true) }

func (c MediaCard) badges(end bool) []Badge {
	var out []Badge
	for _, b := range c.Badges {
		if b.End == end {
			out = append(out, b)
		}
	}
	return out
}

// Right and Left split the overlays by corner.
func (c MediaCard) Right() []Overlay { return c.overlays(false) }
func (c MediaCard) Left() []Overlay  { return c.overlays(true) }

func (c MediaCard) overlays(start bool) []Overlay {
	var out []Overlay
	for _, o := range c.Overlays {
		if o.Start == start {
			out = append(out, o)
		}
	}
	return out
}
