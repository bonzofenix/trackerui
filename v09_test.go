package ui_test

import (
	"strings"
	"testing"
)

// The chat thread (v0.9). The behaviour (quick replies sent at once, the
// stream's typing / delta / item / done / fail, a failed send kept for a retry,
// the composer on the bottom edge) is driven in a browser by cmd/demo/check.mjs
// on /chat; these keep the rules from going.
func TestChatThread(t *testing.T) {
	c, j := css(t), js(t)
	for _, want := range []string{
		`.ui-chat-log { list-style: none;`,
		`.ui-msg.ui-msg-mine { align-items: flex-end; }`,
		`.ui-msg.ui-msg-mine .ui-msg-bubble { background: var(--violet-soft);`,
		`.ui-chat-log > :not(:last-child) .ui-msg-replies, .ui-msg.ui-msg-mine .ui-msg-replies { display: none; }`, // last message only
		`.ui-msg.ui-msg-streaming .ui-msg-text::after`,
		`.ui-typing i {`,
		`.ui-chat-card, .ui-draft {`, `.ui-draft { border: 1px dashed var(--violet); }`, `.ui-draft-text {`,
		`.ui-chat-composer { position: sticky; bottom: 0;`,
		`.container:has(.ui-chat-composer) { padding-bottom: 0; }`,
		`.ui-msg.ui-msg-failed .ui-msg-bubble { border-color: var(--danger);`,
		`[data-ui-chat-offline]::before`,
	} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
	for _, want := range []string{
		"function Chat(root)",
		"source.addEventListener('typing'", "source.addEventListener('delta'", "source.addEventListener('item'",
		"source.addEventListener('done'", "source.addEventListener('fail'",
		"fire('ui:chatdone', d);", "fire('ui:chatreconnect', {});", "fire('ui:chatsent'",
		"t.textContent = o.text || '';", // a message is text, never HTML
		"li.querySelector('.ui-msg-text').appendChild(document.createTextNode(text || ''));", // so is a delta
		"form.getAttribute('data-ui-chat-send') === 'json'",
		"closest('[data-ui-reply]')",
		"c.uiChat.close();", // a chat swapped out by refresh closes its stream
		"api.chat = Chat;",
		"typing: ['Typing…', 'Escribiendo…']",
		"function L() { return root.querySelector('.ui-chat-log'); }", // v0.9.1: a swapped log keeps working
		"var old = (id && document.getElementById(id)) || (li.id && document.getElementById(li.id));",
		"history.scrollRestoration = 'manual'",            // v0.9.2: a reload lands at the end
		"old.replaceWith(li);\n        if (end) toEnd();", // v0.9.2: a taller replaced row keeps the end in view
	} {
		if !strings.Contains(j, want) {
			t.Errorf("ui.js lacks %s", want)
		}
	}
}
