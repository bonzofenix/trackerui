package ui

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
	Start    bool              // the app puts it in the `.ui-overlay-start` group (top left); ui-overlay-btns draws a list as given
	Tone     string            // "pink" draws a pressed toggle in pink (hearts)
	CountSel string            // a CSS selector whose number moves with the toggle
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
