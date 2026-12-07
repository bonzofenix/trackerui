// trackerui -- the shared behaviour for the *tracker apps.
//
// Everything here is opt-in by markup. A page that uses none of the data-*
// hooks below gets no behaviour from this file, so the layout loads it on every
// page. No dependencies, no build step, no framework: plain ES5 so an old
// iPhone runs it.
//
// The patterns degrade without this file: a load-more link is a real link to
// the next page, a menu is a <details>, a sheet's content can also live on its
// own page. The deck is the exception -- it needs the script, so a deck page
// links its plain CRUD list as the fallback (see README).
//
//   details.ui-menu            closes on an outside click and on Escape
//   [data-ui-sheet=ID]    opens <dialog id=ID class="sheet">, backdrop click closes
//   textarea[data-ui-enter-send]  Enter submits the form, Shift+Enter is a newline
//   button[data-ui-busy=TEXT]  disabled with TEXT on submit, so a double tap cannot repeat a slow action
//   a[data-ui-more=SEL]   fetches its href, appends the new SEL children, loads
//                           the next one on its own when it scrolls into view;
//                           then fires ui:loaded on SEL (detail.nodes = the new children)
//   [data-ui-deck]             the triage deck: one card at a time, swipe, keys, undo;
//                           an action posts JSON when it or its card has data-ui-body='{...}',
//                           and a 409 {"confirm": TEXT} is asked and resent with confirm: true;
//                           drag stamps (data-ui-stamp), a swipe up (data-ui-swipe="up"),
//                           tap-to-zoom (data-ui-deck-zoom), an info panel (button[data-ui-deck-info]);
//                           a card's <video> plays only on top; an action answering {"undo": false}
//                           changed nothing, so its Undo just puts the card back
//   .ui-deck-actions           a row of labelled deck buttons: .ui-deck-tight where a word does not
//                           fit beside its icon, so the words go under the icons (v0.11)
//   form[data-ui-search]       "/" focuses its field, Escape clears it (Layout.Search)
//   ul[data-ui-sort=URL]       hold a row (or grab its [data-ui-sort-handle]) and drag it;
//                           on drop POSTs after=<id of the row above> (or before=<id below>)
//                           then fires ui:sorted; trackerui.sort(list) for a list swapped in later
//   dialog[data-ui-open]       a sheet the server wants open on load (?part=2, a form error)
//   [data-ui-confirm=TEXT]     on a form, a submit button (it wins over its form), a link
//                           or a plain button: asks TEXT first; {count} = the form's
//                           checked name=id boxes. A guard against a misclick, not a check.
//   [data-ui-copy=SEL]         copies SEL's text (or value) to the clipboard;
//   [data-ui-copy-text=TEXT]   copies TEXT. The button says "Copiado" for a moment.
//   [data-ui-passkey]          loads ui-passkey.js from next to this file (the ceremony)
//   ul[data-ui-expand=SEL]     a tap on a row opens its detail page's SEL in the row (?open=ID); ui:expanded / ui:collapsed
//   form[data-ui-fetch]        posted with fetch: toggles (aria-pressed) that flip at once and roll back, parts of the
//                           page swapped from the response (data-ui-refresh), data-ui-busy; ui:posted / ui:postfailed
//   [data-ui-hover]            on a card: ui:previewstart / ui:previewend on its .ui-thumb while a mouse rests on it
//   [data-ui-chat]             a chat thread (v0.9): .ui-msg bubbles (.ui-msg-mine on the right), quick replies under the
//                           last message only ([data-ui-reply] sends its text), a sticky .ui-chat-composer
//                           (posted with fetch when it has data-ui-chat-send, the text shown at once),
//                           a typing row, and a server-sent event stream (data-ui-chat-stream=URL):
//                           typing / delta / item / done / fail events; ui:chat, ui:chatdone, ui:chatsent,
//                           ui:chatreconnect; trackerui.chat(root) for add / typing / item / delta / done / stream;
//                           in a .ui-chat-page (v0.10) the log scrolls, not the page, and is kept at the end
//   [data-ui-linkify]          its text's web addresses become links (v0.10), as ui.Linkify does on the server;
//                           trackerui.linkify(el, rules) and trackerui.linkRules for an app's own links;
//                           a streamed chat message is linked on its done event
//   [data-ui-snooze=URL]       Gmail's "Snooze until…": named times (Madrid's, or [data-ui-tz]'s) and Pick date & time;
//                           a pick POSTs {"until": "YYYY-MM-DDTHH:MM"}, hides the row, toasts with Undo (data-ui-undo);
//                           ui:snoozed / ui:unsnoozed. On a deck action button: the picker for the top card
//   trackerui.toast(text, {undo: fn})   a short status message, optional Undo
(function () {
  'use strict';

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // typing reports whether a key press belongs to a form control rather than
  // to the page's shortcuts.
  function typing(el) {
    if (!el) return false;
    var t = el.tagName;
    return t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || el.isContentEditable;
  }

  // es reports whether el's nearest [lang] (the page's, Layout.Lang) is
  // Spanish; the words this script adds follow it.
  function es(el) {
    var l = el && el.closest ? el.closest('[lang]') : document.documentElement;
    return !!l && /^es/i.test(l.getAttribute('lang') || '');
  }

  // W is a word this script says itself, in the page's language: English unless
  // <html lang> (Layout.Lang) says Spanish. el picks the nearest [lang].
  var WORDS = {
    undo: ['Undo', 'Deshacer'], close: ['Close', 'Cerrar'],
    loadMore: ['Could not load more · ', 'No se pudo cargar más · '], retry: ['retry', 'reintentar'],
    loadFail: ['Could not load', 'No se pudo cargar'],
    deckFail: ['Could not save. Try again.', 'No se pudo guardar. Probá de nuevo.'],
    undoFail: ['Could not undo', 'No se pudo deshacer'], noUndo: ['This cannot be undone', 'Esta acción no se puede deshacer'],
    moveFail: ['Could not move', 'No se pudo mover'], saveFail: ['Could not save', 'No se pudo guardar'],
    sure: ['Are you sure?', '¿Seguro?'], copied: ['Copied', 'Copiado'], selected: ['Selected: copy it', 'Seleccionado: copialo'], copyFail: ['Could not copy', 'No se pudo copiar'],
    typing: ['Typing…', 'Escribiendo…'], notSent: ['Not sent · tap to retry', 'No se envió · tocá para reintentar'],
    offline: ['Connection lost · reconnecting…', 'Sin conexión · reconectando…'],
    snz_title: ['Snooze until…', 'Posponer hasta…'], snz_today: ['Later today', 'Más tarde hoy'], snz_tomorrow: ['Tomorrow', 'Mañana'],
    snz_week: ['Later this week', 'Más adelante esta semana'], snz_weekend: ['This weekend', 'Este fin de semana'],
    snz_next: ['Next week', 'La semana que viene'], snz_pick: ['Pick date & time', 'Elegir fecha y hora'],
    snz_date: ['Date', 'Fecha'], snz_time: ['Time', 'Hora'], snz_back: ['Back', 'Volver'], snz_save: ['Snooze', 'Posponer'],
    snz_done: ['Snoozed until ', 'Pospuesto hasta '], snz_fail: ['Could not snooze', 'No se pudo posponer'],
    snz_noDate: ['Pick a date', 'Elegí una fecha'], snz_past: ['It has to be in the future', 'Tiene que ser en el futuro'],
    snz_year: ['One year at most', 'Máximo un año']
  };
  function W(key, el) { return WORDS[key][es(el) ? 1 : 0]; }

  function modalOpen() {
    return !!document.querySelector('dialog[open]');
  }

  // ---- toast ----------------------------------------------------------------

  var region = null;

  function toast(text, opts) {
    opts = opts || {};
    if (!region) {
      region = document.createElement('div');
      region.className = 'ui-toasts';
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      document.body.appendChild(region);
    }
    var el = document.createElement('div');
    el.className = 'ui-toast' + (opts.error ? ' ui-toast-error' : '');
    var msg = document.createElement('span');
    msg.textContent = text;
    el.appendChild(msg);
    var timer;
    function close() {
      clearTimeout(timer);
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    if (opts.undo) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = opts.undoLabel || W('undo');
      b.addEventListener('click', function () { close(); opts.undo(); });
      el.appendChild(b);
    }
    region.appendChild(el);
    // Errors stay until the next action; a toast that vanishes before it is
    // read is the "stuck or lost message" complaint in another form.
    timer = setTimeout(close, opts.error ? 8000 : 4000);
    return close;
  }

  // ---- menu -----------------------------------------------------------------

  document.addEventListener('click', function (e) {
    var open = document.querySelectorAll('details.ui-menu[open]');
    for (var i = 0; i < open.length; i++) {
      var m = open[i];
      var inLink = e.target.closest && e.target.closest('details.ui-menu a');
      if (!m.contains(e.target) || (inLink && m.contains(inLink))) m.removeAttribute('open');
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var open = document.querySelectorAll('details.ui-menu[open]');
    for (var i = 0; i < open.length; i++) {
      open[i].removeAttribute('open');
      var s = open[i].querySelector('summary');
      if (s) s.focus();
    }
  });

  // Arrow keys walk an open menu's items; Home and End jump to the ends.
  document.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'Home' && k !== 'End') return;
    var m = e.target.closest && e.target.closest('details.ui-menu[open]');
    if (!m) return;
    var items = Array.prototype.slice.call(m.querySelectorAll('.ui-menu-items a, .ui-menu-items button'));
    if (!items.length) return;
    e.preventDefault();
    var i = items.indexOf(document.activeElement);
    if (k === 'Home') i = 0;
    else if (k === 'End') i = items.length - 1;
    else if (k === 'ArrowDown') i = i < 0 ? 0 : (i + 1) % items.length;
    else i = i <= 0 ? items.length - 1 : i - 1;
    items[i].focus();
  });

  // ---- sheet ----------------------------------------------------------------

  document.addEventListener('click', function (e) {
    var opener = e.target.closest && e.target.closest('[data-ui-sheet]');
    if (opener) {
      var d = document.getElementById(opener.getAttribute('data-ui-sheet'));
      if (d && d.showModal && !d.open) { e.preventDefault(); d.showModal(); }
      return;
    }
    if (e.target.closest && e.target.closest('[data-ui-sheet-close]')) {
      var dlg = e.target.closest('dialog');
      if (dlg) dlg.close();
      return;
    }
    // A click on the backdrop lands on the dialog itself, outside its box.
    var t = e.target;
    if (t.tagName === 'DIALOG' && t.classList.contains('ui-sheet')) {
      var r = t.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) t.close();
    }
  });

  // ---- enter to send --------------------------------------------------------

  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !t.matches ||
        !t.matches('textarea[data-ui-enter-send]')) return;
    e.preventDefault();
    if (t.form && t.value.trim() !== '') {
      if (t.form.requestSubmit) t.form.requestSubmit(); else t.form.submit();
    }
  });

  // ---- busy submit ----------------------------------------------------------
  // A slow action (send an email, start a print) must not run twice from a
  // double tap: its submit button gets disabled with its text swapped the
  // moment the form is submitted. Back/forward cache restores undo it.

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.querySelector || e.defaultPrevented) return;
    var btn = form.querySelector('button[data-ui-busy]');
    if (!btn) return;
    if (btn.disabled) { e.preventDefault(); return; }
    // After dispatch: a disabled submitter cancels the submit in some browsers.
    setTimeout(function () {
      btn.setAttribute('data-ui-idle', btn.textContent);
      btn.textContent = btn.getAttribute('data-ui-busy');
      btn.disabled = true;
    }, 0);
  });
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    var btns = document.querySelectorAll('button[data-ui-idle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = btns[i].getAttribute('data-ui-idle');
      btns[i].removeAttribute('data-ui-idle');
      btns[i].disabled = false;
    }
  });

  // ---- confirm --------------------------------------------------------------
  // Before an action that cannot be undone (revoke a token, delete for good):
  // window.confirm, blocking and plain, which is the point. Runs in the
  // capture phase, so a cancelled submit never reaches data-ui-busy or an
  // app's own submit handler. With JavaScript off the form posts straight
  // through, so the button's own label must say what it does.

  var lastPressed = null; // Safari before 15.4 has no SubmitEvent.submitter

  function confirmText(src, form) {
    var t = src.getAttribute('data-ui-confirm');
    if (t.indexOf('{count}') !== -1) {
      var n = form ? form.querySelectorAll('input[name="id"]:checked').length : 0;
      t = t.split('{count}').join(String(n));
    }
    return t;
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('a, button, input[type="submit"]');
    lastPressed = el;
    if (!el || !el.hasAttribute('data-ui-confirm')) return;
    // A submit button's confirm is asked on submit, after validation.
    if (el.tagName !== 'A' && el.type === 'submit' && el.form) return;
    if (!window.confirm(confirmText(el, el.form))) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.getAttribute) return;
    var by = e.submitter || lastPressed;
    var src = by && by.form === form && by.hasAttribute('data-ui-confirm') ? by
      : form.hasAttribute('data-ui-confirm') ? form : null;
    lastPressed = null;
    if (!src) return;
    if (!window.confirm(confirmText(src, form))) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // ---- copy -----------------------------------------------------------------
  // For a value shown once (a new API token): selecting 43 characters of
  // base64 by hand is where one gets dropped. The clipboard API needs https
  // and a permission that can be refused, so it falls back to execCommand,
  // then to selecting the text for the usual keys. A button that silently did
  // nothing would be worse than none.

  function execCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function writeClipboard(text) {
    var api = navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext;
    var first = api ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'));
    return first.catch(function () {
      if (!execCopy(text)) throw new Error('copy refused');
    });
  }

  // settle says it worked on the button itself: its text (the last text in
  // it, so an icon stays) reads "Copiado" for a moment; a button with no text
  // toasts instead.
  function settle(btn, word) {
    btn.setAttribute('data-ui-copied', '');
    clearTimeout(btn.uiCopyTimer);
    var spot = null, walk = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT, null, false), n;
    while ((n = walk.nextNode())) if (n.nodeValue.trim()) spot = n;
    if (spot) {
      if (btn.uiCopyIdle === undefined) btn.uiCopyIdle = spot.nodeValue;
      spot.nodeValue = word;
    } else {
      toast(word);
    }
    btn.uiCopyTimer = setTimeout(function () {
      btn.removeAttribute('data-ui-copied');
      if (spot && btn.uiCopyIdle !== undefined) { spot.nodeValue = btn.uiCopyIdle; btn.uiCopyIdle = undefined; }
    }, 1500);
  }

  function selectText(el) {
    if (!el) return false;
    if (el.select) { el.focus(); el.select(); return true; }
    var range = document.createRange();
    range.selectNodeContents(el);
    var sel = window.getSelection();
    if (!sel) return false;
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-ui-copy], [data-ui-copy-text]');
    if (!btn) return;
    e.preventDefault();
    var text = btn.getAttribute('data-ui-copy-text'), src = null;
    if (text === null) {
      src = document.querySelector(btn.getAttribute('data-ui-copy'));
      if (!src) return;
      text = ('value' in src && /^(INPUT|TEXTAREA)$/.test(src.tagName) ? src.value : src.textContent).trim();
    }
    writeClipboard(text).then(function () {
      settle(btn, W('copied', btn));
    }, function () {
      settle(btn, selectText(src) ? W('selected', btn) : W('copyFail', btn));
    });
  });

  // ---- load more ------------------------------------------------------------

  function parse(html) {
    return new DOMParser().parseFromString(html, 'text/html');
  }

  // fetchPage loads a page as a document. A failure is an Error whose status
  // is the HTTP status (401: the session expired), or 0 for the network.
  function fetchPage(url) {
    return fetch(url, {credentials: 'same-origin', headers: {'Accept': 'text/html'}})
      .then(function (r) {
        if (!r.ok) { var err = new Error(String(r.status)); err.status = r.status; throw err; }
        return r.text().then(function (html) { var d = parse(html); d.uiRedirected = r.redirected; return d; });
      }, function (e) { e.status = 0; throw e; });
  }

  function loadMore(link) {
    if (link.getAttribute('aria-busy') === 'true') return;
    var sel = link.getAttribute('data-ui-more');
    var target = document.querySelector(sel);
    if (!target) return;
    link.setAttribute('aria-busy', 'true');
    if (link.uiIdle !== undefined) { link.innerHTML = link.uiIdle; link.removeAttribute('data-ui-error'); }
    fetchPage(link.href).then(function (doc) {
      var from = doc.querySelector(sel);
      // A page without the list is not the next page: a sign-in page an
      // expired session was redirected to, most likely.
      if (!from) { var err = new Error('no ' + sel); err.status = doc.uiRedirected ? 401 : 200; throw err; }
      var added = [];
      while (from.firstElementChild) added.push(target.appendChild(document.adoptNode(from.firstElementChild)));
      var next = doc.querySelector('a[data-ui-more]');
      if (next) {
        link.href = next.getAttribute('href');
        link.removeAttribute('aria-busy');
        watch(link);
      } else {
        link.parentNode.removeChild(link);
      }
      // The page wires what it needs on the new rows (thumbnail hover, a
      // counter). Fired after the link is updated, and only when rows came.
      if (added.length) {
        target.dispatchEvent(new CustomEvent('ui:loaded', {bubbles: true, detail: {nodes: added, more: !!next}}));
      }
    }).catch(function (err) {
      // Not silently stopping: the link says so and is the retry (a click, or
      // the observer once it scrolls back into view after a manual retry).
      link.removeAttribute('aria-busy');
      if (link.uiIdle === undefined) link.uiIdle = link.innerHTML;
      link.setAttribute('data-ui-error', '');
      link.innerHTML = '<span>' + W('loadMore', link) + '</span><span class="ui-more-retry">' + W('retry', link) + '</span>';
      target.dispatchEvent(new CustomEvent('ui:loaderror', {bubbles: true,
        detail: {status: err && err.status !== undefined ? err.status : 0, link: link}}));
    });
  }

  var observer = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) { observer.unobserve(en.target); loadMore(en.target); }
    });
  }, {rootMargin: '600px 0px'}) : null;

  function watch(link) {
    if (observer && link.getAttribute('data-ui-auto') !== 'false') observer.observe(link);
  }

  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a[data-ui-more]');
    if (!link) return;
    e.preventDefault();
    loadMore(link);
  });

  // ---- search ---------------------------------------------------------------
  //
  // form[data-ui-search] (the top-bar box, Layout.Search): "/" focuses its
  // field from anywhere unless a field already has the focus; Escape in it
  // clears the query, and on an empty field hands the focus back to the page.

  function searchField() {
    var all = document.querySelectorAll('form[data-ui-search] input[type="search"], form[data-ui-search] input[type="text"]');
    for (var i = 0; i < all.length; i++) if (all[i].getClientRects().length) return all[i];
    return null;
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented &&
        !typing(document.activeElement) && !modalOpen()) {
      var f = searchField();
      if (!f) return;
      e.preventDefault();
      f.focus();
      f.select();
      return;
    }
    var t = e.target;
    if (e.key === 'Escape' && t.matches && t.matches('form[data-ui-search] input')) {
      e.preventDefault();
      if (t.value) t.value = ''; else t.blur();
    }
  });

  // ---- snooze picker ----------------------------------------------------------
  // Gmail's "Snooze until…": [data-ui-snooze=URL] opens one menu of named times, each with its time on the right,
  // and "Pick date & time". A popover by its trigger on a wide screen, a bottom sheet on a phone. The times are the
  // wall clock of the nearest [data-ui-tz] (an IANA zone; else the device's), from the nearest [data-ui-now]
  // ("YYYY-MM-DDTHH:MM", moved on by the time since the page loaded) or the device's clock. A pick POSTs
  // {"until": "YYYY-MM-DDTHH:MM"} to URL ({id} = the trigger's or its row's data-ui-id), hides the row, toasts
  // "Snoozed until Tue 08:00" with Undo (POST data-ui-undo), and fires ui:snoozed / ui:unsnoozed. In a deck, an
  // action button with data-ui-snooze opens the picker for the top card and the pick is that action with "until".

  var loadedAt = Date.now();
  var SNZ_MORNING = 8, SNZ_EVENING = 18, SNZ_LATE = 17;   // presets at 08:00; "Later today" 18:00, offered before 17:00
  var SNZ_DOW = [['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']];
  var SNZ_MON = [['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']];
  var CAL_ICON = '<svg class="ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // A wall time is a Date read in UTC: its fields are the zone's clock, so day arithmetic never meets a DST jump.
  function snzWall(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s || '');
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0))) : null;
  }
  function snzISO(d) {
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) + 'T' +
      pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }
  function snzAt(now, days, hour) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, hour, 0));
  }

  // snzNow is the wall clock for el: its [data-ui-now] moved on by the time since load, else the device's clock
  // in its [data-ui-tz].
  function snzNow(el) {
    var n = el && el.closest && el.closest('[data-ui-now]');
    var fixed = n && snzWall(n.getAttribute('data-ui-now'));
    if (fixed) return new Date(fixed.getTime() + Math.floor((Date.now() - loadedAt) / 60000) * 60000);
    var z = el && el.closest && el.closest('[data-ui-tz]'), tz = z && z.getAttribute('data-ui-tz');
    var d = new Date();
    if (tz) {
      try {
        var p = {};
        new Intl.DateTimeFormat('en-US', {timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit'}).formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
        return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute));
      } catch (e) { /* an unknown zone or an old browser: the device's clock */ }
    }
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()));
  }

  // snzWhen says a wall time the short way: "18:00" today, "Tue 08:00" within a week, "15 Dec 08:00" further.
  function snzWhen(t, now, l) {
    var days = Math.round((Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) -
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 864e5);
    var hm = pad2(t.getUTCHours()) + ':' + pad2(t.getUTCMinutes());
    if (days === 0) return hm;
    if (days > 0 && days <= 7) return SNZ_DOW[l][(t.getUTCDay() + 6) % 7] + ' ' + hm;
    return t.getUTCDate() + ' ' + SNZ_MON[l][t.getUTCMonth()] +
      (t.getUTCFullYear() !== now.getUTCFullYear() ? ' ' + t.getUTCFullYear() : '') + ' ' + hm;
  }

  // snzPresets is the menu for a wall clock: Later today (before 17:00), Tomorrow, Later this week (Mon, Tue),
  // This weekend (Mon-Fri), Next week. Each: {id, label, until "YYYY-MM-DDTHH:MM", when}.
  function snzPresets(now, el) {
    var l = es(el) ? 1 : 0, wd = (now.getUTCDay() + 6) % 7, out = [];   // wd: Monday 0 … Sunday 6
    function add(id, days, hour) {
      var t = snzAt(now, days, hour);
      out.push({id: id, label: W('snz_' + id, el), until: snzISO(t), when: snzWhen(t, now, l)});
    }
    if (now.getUTCHours() < SNZ_LATE) add('today', 0, SNZ_EVENING);
    add('tomorrow', 1, SNZ_MORNING);
    if (wd < 2) add('week', 3 - wd, SNZ_MORNING);
    if (wd < 5) add('weekend', 5 - wd, SNZ_MORNING);
    add('next', 7 - wd, SNZ_MORNING);
    return out;
  }

  var snz = null;   // the open picker: {dlg, trigger, pick(until, when)}

  function snzDialog() {
    var d = document.getElementById('ui-snooze');
    if (d) return d;
    d = document.createElement('dialog');
    d.id = 'ui-snooze';
    d.className = 'ui-snooze';
    d.setAttribute('aria-labelledby', 'ui-snooze-h');
    d.innerHTML = '<h2 class="ui-snooze-head" id="ui-snooze-h"></h2><ul class="ui-snooze-list"></ul>' +
      '<form class="ui-snooze-pick" novalidate hidden><div class="ui-snooze-fields">' +
      '<div class="ui-field"><label for="ui-snooze-d"></label><input id="ui-snooze-d" type="date" name="d" required></div>' +
      '<div class="ui-field"><label for="ui-snooze-t"></label><input id="ui-snooze-t" type="time" name="t" required></div></div>' +
      '<p class="ui-form-error" role="alert" hidden></p><div class="ui-snooze-actions">' +
      '<button type="button" class="btn btn-ghost" data-ui-snooze-back></button><button type="submit" class="btn"></button></div></form>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b && b.hasAttribute('data-ui-snooze-until')) { e.preventDefault(); snzChoose(b.getAttribute('data-ui-snooze-until')); return; }
      if (b && b.hasAttribute('data-ui-snooze-pick')) { e.preventDefault(); snzPickForm(true); return; }
      if (b && b.hasAttribute('data-ui-snooze-back')) { e.preventDefault(); snzPickForm(false); return; }
      // A click on the backdrop lands on the dialog itself, outside its box.
      if (e.target === d) {
        var r = d.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
      }
    });
    d.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || !d.querySelector('.ui-snooze-pick').hidden) return;
      var k = e.key;
      if (/^[1-9]$/.test(k)) {   // 1-5: the presets, in order
        var p = d.querySelectorAll('[data-ui-snooze-until]')[+k - 1];
        if (p) { e.preventDefault(); p.click(); }
        return;
      }
      if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'Home' && k !== 'End') return;
      e.preventDefault();
      var opts = Array.prototype.slice.call(d.querySelectorAll('.ui-snooze-opt')), i = opts.indexOf(document.activeElement);
      i = k === 'Home' ? 0 : k === 'End' ? opts.length - 1 : k === 'ArrowDown' ? (i + 1) % opts.length : (i <= 0 ? opts.length - 1 : i - 1);
      opts[i].focus();
    });
    d.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, err = f.querySelector('.ui-form-error'), now = snzNow(snz && snz.trigger);
      var t = snzWall(f.d.value + 'T' + (f.t.value || pad2(SNZ_MORNING) + ':00')), msg = '';
      if (!f.d.value || !t) msg = W('snz_noDate', f);
      else if (t <= now) msg = W('snz_past', f);
      else if (t - now > 366 * 864e5) msg = W('snz_year', f);
      err.textContent = msg;
      err.hidden = !msg;
      if (!msg) snzChoose(snzISO(t));
    });
    d.addEventListener('close', function () { if (snz && snz.dlg === d) snz = null; });
    return d;
  }

  function snzPickForm(on) {
    var d = snz && snz.dlg;
    if (!d) return;
    var f = d.querySelector('.ui-snooze-pick');
    d.querySelector('.ui-snooze-list').hidden = on;
    f.hidden = !on;
    if (on) {
      var now = snzNow(snz.trigger);
      f.d.min = snzISO(now).slice(0, 10);
      f.d.max = snzISO(snzAt(now, 365, 0)).slice(0, 10);
      if (!f.d.value) f.d.value = snzISO(snzAt(now, 1, 0)).slice(0, 10);
      if (!f.t.value) f.t.value = pad2(SNZ_MORNING) + ':00';
      f.d.focus();
    } else {
      d.querySelector('[data-ui-snooze-pick]').focus();
    }
    snzPlace();
  }

  // snzPlace puts the picker by its trigger (a popover), or leaves it to the CSS (a bottom sheet on a phone).
  function snzPlace() {
    var d = snz && snz.dlg;
    if (!d) return;
    var sheet = !!(window.matchMedia && window.matchMedia('(max-width: 640px)').matches);
    d.classList.toggle('ui-snooze-sheet', sheet);
    if (sheet) { d.style.left = d.style.top = ''; return; }
    var r = snz.trigger.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight, gap = 6, m = 8;
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    if (!r.width && !r.height) r = {left: (vw - w) / 2, right: (vw + w) / 2, top: vh / 3, bottom: vh / 3};   // a hidden trigger: centred
    var left = r.left + w > vw - m ? r.right - w : r.left;
    var top = r.bottom + gap + h <= vh - m ? r.bottom + gap : r.top - gap - h;
    d.style.left = Math.max(m, Math.min(left, vw - w - m)) + 'px';
    d.style.top = Math.max(m, Math.min(top, vh - h - m)) + 'px';
  }

  // openSnooze shows the picker for trigger. pick(until, when) does the snoozing; without it the trigger's own
  // data-ui-snooze URL is posted (snoozeVia).
  function openSnooze(trigger, pick) {
    var d = snzDialog();
    if (d.open) d.close();
    snz = {dlg: d, trigger: trigger, pick: pick};
    var ps = snzPresets(snzNow(trigger), trigger);
    d.setAttribute('lang', es(trigger) ? 'es' : 'en');
    d.querySelector('.ui-snooze-head').textContent = W('snz_title', trigger);
    var list = d.querySelector('.ui-snooze-list');
    list.innerHTML = '';
    ps.forEach(function (p, i) {
      var li = document.createElement('li'), b = document.createElement('button'), a = document.createElement('span'),
        c = document.createElement('span');
      b.type = 'button';
      b.className = 'ui-snooze-opt';
      b.setAttribute('data-ui-snooze-until', p.until);
      b.setAttribute('data-ui-snooze-id', p.id);
      b.setAttribute('aria-keyshortcuts', String(i + 1));
      a.textContent = p.label;
      c.className = 'ui-snooze-when';
      c.textContent = p.when;
      b.appendChild(a);
      b.appendChild(c);
      li.appendChild(b);
      list.appendChild(li);
    });
    var pl = document.createElement('li');
    pl.innerHTML = '<button type="button" class="ui-snooze-opt" data-ui-snooze-pick>' + CAL_ICON + '<span></span></button>';
    pl.querySelector('span').textContent = W('snz_pick', trigger);
    list.appendChild(pl);
    var f = d.querySelector('.ui-snooze-pick');
    f.reset();
    f.querySelector('label[for="ui-snooze-d"]').textContent = W('snz_date', trigger);
    f.querySelector('label[for="ui-snooze-t"]').textContent = W('snz_time', trigger);
    f.querySelector('[data-ui-snooze-back]').textContent = W('snz_back', trigger);
    f.querySelector('[type="submit"]').textContent = W('snz_save', trigger);
    f.querySelector('.ui-form-error').hidden = true;
    list.hidden = false;
    f.hidden = true;
    d.showModal();
    snzPlace();
    list.querySelector('.ui-snooze-opt').focus();
  }

  function snzChoose(until) {
    var s = snz;
    if (!s) return;
    var when = snzWhen(snzWall(until), snzNow(s.trigger), es(s.trigger) ? 1 : 0);
    s.dlg.close();
    snz = null;
    if (s.pick) s.pick(until, when);
    else snoozeVia(s.trigger, until, when);
  }

  function snzFire(el, name, detail) {
    (el && el.isConnected ? el : document).dispatchEvent(new CustomEvent(name, {bubbles: true, detail: detail}));
  }

  // snoozeVia posts a pick to the trigger's data-ui-snooze URL. The row ([data-ui-snooze-item], else the .ui-item
  // around the trigger) leaves at once and comes back if the server says no or the toast's Undo is pressed.
  function snoozeVia(trigger, until, when) {
    var idEl = trigger.hasAttribute('data-ui-id') ? trigger : trigger.closest('[data-ui-id]');
    var id = idEl ? idEl.getAttribute('data-ui-id') : '';
    var url = fill(trigger.getAttribute('data-ui-snooze'), id);
    var undoTpl = trigger.getAttribute('data-ui-undo');
    var item = trigger.closest('[data-ui-snooze-item]') || trigger.closest('.ui-item');
    var detail = {id: id, until: until, when: when, item: item};
    if (item) item.hidden = true;
    decide(url, {until: until}).then(function () {
      snzFire(trigger, 'ui:snoozed', detail);
      toast(W('snz_done', trigger) + when, !undoTpl ? {} : {undo: function () {
        post(fill(undoTpl, id)).then(function () {
          if (item) item.hidden = false;
          snzFire(trigger, 'ui:unsnoozed', detail);
        }, function () { toast(W('undoFail', trigger), {error: true}); });
      }});
    }, function (err) {
      if (item) item.hidden = false;
      if (!err.cancelled) toast(err.message || W('snz_fail', trigger), {error: true});
    });
  }

  // Any [data-ui-snooze] opens the picker, but a deck's action button: the deck opens it for its top card.
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-ui-snooze]');
    if (!t || t.disabled || (t.hasAttribute('data-ui-deck-action') && t.closest('[data-ui-deck]'))) return;
    e.preventDefault();
    openSnooze(t, null);
  });
  window.addEventListener('resize', function () { if (snz) snzPlace(); });

  // ---- deck -----------------------------------------------------------------

  var THRESHOLD = 0.25;   // share of the card's width (height, going up) a drag must cover to count
  var TAP = 6;            // px a tap may wander; past it a press is a drag
  var ZOOM = 2.5;         // tap-to-zoom scale
  var uid = 0;
  var X_ICON = '<svg class="ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
  var ARROWS = {ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓'};

  function post(url) {
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded'},
      body: ''
    }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r;
    });
  }

  function fill(tpl, id) {
    return tpl.replace(/\{id\}/g, encodeURIComponent(id));
  }

  // send POSTs a deck action: an empty form, or JSON when it has a body.
  // Same origin, so the browser sends the Origin a same-origin guard checks.
  function send(url, body) {
    var json = body !== null && body !== undefined;
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {'Accept': 'application/json', 'Content-Type': json ? 'application/json' : 'application/x-www-form-urlencoded'},
      body: json ? JSON.stringify(body) : ''
    });
  }

  // bodyOf is an action's JSON body: the card's data-ui-body merged with the
  // button's ({id} in the button's is the card's id), or null for none.
  function bodyOf(card, btn, id) {
    var out = null;
    [card.getAttribute('data-ui-body'), btn.getAttribute('data-ui-body')].forEach(function (src, i) {
      if (!src) return;
      if (i === 1) src = src.replace(/\{id\}/g, JSON.stringify(String(id)).slice(1, -1));
      var o;
      try { o = JSON.parse(src); } catch (e) { return; }
      out = out || {};
      for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = o[k];
    });
    return out;
  }

  // decide posts an action. A 409 that asks to be confirmed ({"confirm":
  // "¿Seguro? Vence en 45 días"}, or {"needs_confirm": true, "error": ...}) is
  // asked with window.confirm and, on OK, sent again with confirm: true (a
  // form gets confirm=1). Cancelled, it fails with .cancelled set.
  function decide(url, body) {
    return send(url, body).then(function (r) {
      if (r.ok) return r;
      return r.json().catch(function () { return null; }).then(function (j) {
        var ask = r.status === 409 && j && (typeof j.confirm === 'string' ? j.confirm :
          j.needs_confirm ? (j.message || j.error || (j.errors && j.errors[0]) || W('sure')) : null);
        var err;
        if (!ask) {
          err = new Error((j && ((j.errors && j.errors[0]) || j.error)) || '');
          err.status = r.status;
          throw err;
        }
        if (!window.confirm(ask)) { err = new Error(''); err.cancelled = true; throw err; }
        var again = 'confirm=1';
        if (body !== null && body !== undefined) {
          again = {};
          for (var k in body) if (Object.prototype.hasOwnProperty.call(body, k)) again[k] = body[k];
          again.confirm = true;
        }
        return fetch(url, {
          method: 'POST', credentials: 'same-origin',
          headers: {'Accept': 'application/json', 'Content-Type': typeof again === 'string' ? 'application/x-www-form-urlencoded' : 'application/json'},
          body: typeof again === 'string' ? again : JSON.stringify(again)
        }).then(function (r2) {
          if (!r2.ok) { var e2 = new Error(''); e2.status = r2.status; throw e2; }
          return r2;
        });
      });
    });
  }

  // label is a deck button's word: its visible .ui-deck-label, else its aria-label.
  function label(b) {
    if (!b) return '';
    var l = b.querySelector('.ui-deck-label');
    return ((l && l.textContent) || b.getAttribute('aria-label') || '').trim();
  }

  // dirOf is the way a button sends the card off: 1 right, -1 left, 'up', 0 nowhere.
  function dirOf(b) {
    var s = b.getAttribute('data-ui-swipe');
    if (s === 'up') return 'up';
    var d = parseInt(b.getAttribute('data-ui-dir') || '', 10);
    if (!isNaN(d)) return d;
    return s === 'right' ? 1 : s === 'left' ? -1 : 0;
  }

  function sideOf(dir) {
    return dir === 'up' ? 'up' : dir > 0 ? 'right' : dir < 0 ? 'left' : '';
  }

  function Deck(root) {
    var stage = root.querySelector('[data-ui-deck-stage]');
    var empty = root.querySelector('[data-ui-deck-empty]');
    var more = root.querySelector('a[data-ui-deck-more]');
    // The count usually sits in the page head, outside the deck.
    var count = root.querySelector('[data-ui-deck-count]') || document.querySelector('[data-ui-deck-count]');
    var undoBtn = root.querySelector('[data-ui-deck-undo]');
    var infoBtn = root.querySelector('button[data-ui-deck-info]');
    var zoomable = root.hasAttribute('data-ui-deck-zoom');
    var history = [];
    var loading = false;
    var panel = null, panelBody = null, infoFor = null, infoCache = {};

    if (bySwipe('up')) root.classList.add('ui-deck-up');

    function cards() {
      return Array.prototype.filter.call(stage.querySelectorAll('[data-ui-deck-card]'), function (c) {
        return !c.classList.contains('leaving');
      });
    }

    function top() { return cards()[0] || null; }

    function draw() {
      var list = cards();
      list.forEach(function (c, i) {
        c.classList.toggle('behind', i === 1);
        c.hidden = i > 1;
        c.style.transform = '';
        c.removeAttribute('data-ui-lean');
        stampOff(c);
        if (i !== 0 && c.uiZoom) zoom(c, false);
        if (i === 0) c.removeAttribute('aria-hidden'); else c.setAttribute('aria-hidden', 'true');
      });
      if (list[0]) touch(list[0]);
      clips(list);
      if (empty) empty.hidden = list.length > 0;
      if (count) {
        var n = parseInt(count.getAttribute('data-ui-total') || '', 10);
        count.textContent = isNaN(n) ? String(list.length) : String(Math.max(0, n));
      }
      if (undoBtn) undoBtn.disabled = history.length === 0;
      root.querySelectorAll('[data-ui-deck-action],[data-ui-deck-skip],button[data-ui-deck-info]').forEach(function (b) {
        b.disabled = list.length === 0;
      });
      if (list.length) showInfo(); else closeInfo();
      if (list.length < 3) refill();
    }

    // clips keeps a deck of <video> cards in step: the card on top plays (not
    // under reduced motion), the one behind it loads paused, every other one,
    // a leaving card included, is paused. preload="none" in the markup keeps the
    // cards further back from loading anything until they come up.
    function clips(list) {
      var vids = stage.querySelectorAll('[data-ui-deck-card] video');
      if (!vids.length) return;
      vids.forEach(function (v) {
        var i = list.indexOf(v.closest('[data-ui-deck-card]'));
        if (i === 0 || i === 1) { if (v.preload !== 'auto') v.preload = 'auto'; }
        if (i === 0 && !reduceMotion) {
          var p = v.play();
          if (p && p.catch) p.catch(function () {});
        } else if (!v.paused) {
          v.pause();
        }
      });
    }

    function bump(delta) {
      if (!count) return;
      var n = parseInt(count.getAttribute('data-ui-total') || '', 10);
      if (!isNaN(n)) count.setAttribute('data-ui-total', String(n + delta));
    }

    function refill() {
      if (!more || loading) return;
      loading = true;
      fetchPage(more.href).then(function (doc) {
        var seen = {};
        cards().forEach(function (c) { seen[c.getAttribute('data-ui-id')] = true; });
        doc.querySelectorAll('[data-ui-deck-card]').forEach(function (c) {
          if (!seen[c.getAttribute('data-ui-id')]) stage.appendChild(document.adoptNode(c));
        });
        var next = doc.querySelector('a[data-ui-deck-more]');
        if (next) more.href = next.getAttribute('href'); else { more.parentNode.removeChild(more); more = null; }
        loading = false;
        draw();
      }).catch(function () { loading = false; });
    }

    // ---- stamps: the word of the action a release would take, fading in with the drag

    function stampOn(card, btn, side, v) {
      var text = btn && side && v > 0 ? (btn.hasAttribute('data-ui-stamp') ? btn.getAttribute('data-ui-stamp') : label(btn)) : '';
      var s = card.uiStamp;
      if (!text) { if (s) s.style.opacity = '0'; return; }
      if (!s) {
        s = card.uiStamp = document.createElement('span');
        s.className = 'ui-deck-stamp';
        s.setAttribute('aria-hidden', 'true');
        card.appendChild(s);
      }
      if (s.textContent !== text || s.getAttribute('data-ui-side') !== side) {
        s.textContent = text;
        s.setAttribute('data-ui-side', side);
        s.style.color = getComputedStyle(btn).color;
      }
      s.style.transition = 'none';
      // The card may be scrolled: the stamp stays where the eye is.
      s.style.top = (side === 'up' ? card.scrollTop + card.clientHeight - s.offsetHeight - 24 : card.scrollTop + 16) + 'px';
      s.style.opacity = String(v);
    }

    function stampOff(card, fade) {
      var s = card.uiStamp;
      if (!s) return;
      s.style.transition = fade && !reduceMotion ? 'opacity .18s ease-out' : 'none';
      s.style.opacity = '0';
    }

    // ---- zoom (data-ui-deck-zoom): a tap zooms the picture at that point, a drag pans, a tap fits

    function media(card) {
      return zoomable ? card.querySelector('[data-ui-deck-media]') || card.querySelector('img') : null;
    }

    // touch says which drags the browser keeps: none while zoomed (they pan);
    // pan-y for a card whose content scrolls in a deck that swipes up.
    function touch(card) {
      card.style.touchAction = card.uiZoom ? 'none' :
        root.classList.contains('ui-deck-up') && card.scrollHeight > card.clientHeight + 1 ? 'pan-y' : '';
    }

    function pan(card, tx, ty) {
      var z = card.uiZoom, m = z.m;
      var limX = Math.max(0, (m.offsetWidth * ZOOM - card.clientWidth) / 2);
      var limY = Math.max(0, (m.offsetHeight * ZOOM - card.clientHeight) / 2);
      z.tx = Math.min(limX, Math.max(-limX, tx));
      z.ty = Math.min(limY, Math.max(-limY, ty));
      m.style.transform = 'translate(' + z.tx + 'px,' + z.ty + 'px) scale(' + ZOOM + ')';
    }

    function zoom(card, on, x, y) {
      var m = on ? media(card) : card.uiZoom && card.uiZoom.m;
      if (!m) return;
      m.style.transition = reduceMotion ? 'none' : 'transform .2s ease-out';
      if (!on) {
        card.uiZoom = null;
        m.style.transform = '';
        card.classList.remove('ui-zoomed');
        touch(card);
        return;
      }
      var r = m.getBoundingClientRect();
      card.uiZoom = {m: m, tx: 0, ty: 0};
      card.classList.add('ui-zoomed');
      touch(card);
      // Keep the tapped point under the finger.
      pan(card, (x - r.left - r.width / 2) * (1 - ZOOM), (y - r.top - r.height / 2) * (1 - ZOOM));
    }

    // ---- info panel (button[data-ui-deck-info]): the top card's details, following it

    function infoOpen() { return !!panel && !panel.hidden; }

    function openInfo() {
      if (!panel) {
        panel = root.querySelector('[data-ui-deck-info-panel]');
        if (!panel) {
          panel = document.createElement('aside');
          panel.className = 'ui-deck-info';
          panel.setAttribute('data-ui-deck-info-panel', '');
          panel.innerHTML = '<button type="button" class="btn-icon ui-deck-info-close" data-ui-deck-info-close aria-label="' + W('close', root) + '">' +
            X_ICON + '</button><div class="ui-deck-info-body" data-ui-deck-info-body></div>';
          stage.appendChild(panel);
        }
        if (!panel.getAttribute('aria-label')) panel.setAttribute('aria-label', label(infoBtn) || 'Info');
        if (!panel.id) panel.id = 'ui-deck-info-' + (++uid);
        infoBtn.setAttribute('aria-controls', panel.id);
        panelBody = panel.querySelector('[data-ui-deck-info-body]') || panel;
      }
      panel.hidden = false;
      infoBtn.setAttribute('aria-expanded', 'true');
      infoFor = null;
      showInfo();
    }

    function closeInfo() {
      if (!infoOpen()) return;
      panel.hidden = true;
      infoBtn.setAttribute('aria-expanded', 'false');
    }

    // showInfo fills the panel for the card on top: its <template data-ui-deck-info>,
    // else the HTML fragment at the button's data-ui-deck-info URL ({id} = the card's).
    function showInfo() {
      if (!infoOpen()) return;
      var card = top();
      if (!card || card === infoFor) return;
      infoFor = card;
      panelBody.removeAttribute('aria-busy');
      var tpl = card.querySelector('template[data-ui-deck-info]');
      if (tpl) {
        panelBody.textContent = '';
        panelBody.appendChild(tpl.content.cloneNode(true));
        return;
      }
      var url = infoBtn.getAttribute('data-ui-deck-info');
      var id = card.getAttribute('data-ui-id');
      if (!url) { panelBody.textContent = ''; return; }
      if (infoCache[id] !== undefined) { panelBody.innerHTML = infoCache[id]; return; }
      panelBody.setAttribute('aria-busy', 'true');
      fetch(fill(url, id), {credentials: 'same-origin', headers: {'Accept': 'text/html'}}).then(function (r) {
        if (!r.ok) throw new Error(String(r.status));
        return r.text();
      }).then(function (html) {
        infoCache[id] = html;
        if (infoFor === card) { panelBody.removeAttribute('aria-busy'); panelBody.innerHTML = html; }
      }).catch(function () {
        if (infoFor === card) { panelBody.removeAttribute('aria-busy'); panelBody.textContent = W('loadFail', root); }
      });
    }

    if (infoBtn) {
      infoBtn.setAttribute('aria-expanded', 'false');
      // A tap outside the panel closes it. Watched, not intercepted, and a drag
      // (a swipe of the card) is no tap, so swiping leaves it open on the next
      // card. The deck's own buttons keep it open too.
      var down = null;
      document.addEventListener('pointerdown', function (e) {
        down = {x: e.clientX, y: e.clientY, t: e.target};
      }, true);
      document.addEventListener('pointerup', function (e) {
        var d = down;
        down = null;
        if (!d || !infoOpen() || !d.t.closest) return;
        if (Math.abs(e.clientX - d.x) > TAP || Math.abs(e.clientY - d.y) > TAP) return;
        if (d.t.closest('[data-ui-deck-info-panel]') || (root.contains(d.t) && d.t.closest('button'))) return;
        closeInfo();
      }, true);
    }

    // ---- deciding

    function fly(el, dir) {
      el.classList.add('leaving');
      var gone = function () { if (el.parentNode) el.parentNode.removeChild(el); };
      if (reduceMotion || !dir) { gone(); return; }
      away(el, dir);
      setTimeout(gone, 240);
    }

    function away(el, dir) {
      el.style.transition = 'transform .22s ease-out, opacity .22s ease-out';
      el.style.transform = dir === 'up' ? 'translateY(-115%) scale(0.96)' :
        'translateX(' + (dir * 130) + '%) rotate(' + (dir * 14) + 'deg)';
      el.style.opacity = '0';
    }

    function putBack(el, atTop) {
      el.classList.remove('leaving');
      el.style.transition = '';
      el.style.opacity = '';
      if (atTop) stage.insertBefore(el, stage.querySelector('[data-ui-deck-card]'));
      else stage.appendChild(el);
    }

    // act decides the top card with one of the action buttons; extra's fields go over its body (a snooze's until).
    function act(btn, dir, extra) {
      var card = top();
      if (!card || btn.disabled) return;
      if (dir === undefined) dir = dirOf(btn);
      var id = card.getAttribute('data-ui-id');
      var url = fill(btn.getAttribute('data-ui-deck-action'), id);
      var body = bodyOf(card, btn, id);
      if (extra) {
        body = body || {};
        for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) body[k] = extra[k];
      }
      var snoozed = btn.hasAttribute('data-ui-snooze') && body && typeof body.until === 'string' && snzWall(body.until);
      var undoURL = btn.getAttribute('data-ui-undo');
      var keep = card;
      stampOn(card, btn, sideOf(dir), 1);
      fly(card, dir);
      var entry = {el: keep, undo: undoURL ? fill(undoURL, id) : null, kind: 'action'};
      history.push(entry);
      bump(-1);
      draw();
      // The undo waits for this: an undo that reached the server first would undo nothing.
      entry.done = decide(url, body).then(function (r) {
        // An undoable action's answer may say what undoing it takes:
        // {"undo": false} when it changed nothing (a favourite that already was
        // one), so Undo only puts the card back; {"undo": "/url"} for another
        // undo request than the button's data-ui-undo.
        // A snooze says until when, with an Undo for this card (whatever was decided since).
        if (snoozed) toast(W('snz_done', root) + snzWhen(snoozed, snzNow(btn), es(btn) ? 1 : 0), {undo: function () { undo(entry); }});
        var type = r.headers.get('Content-Type') || '';
        if (!entry.undo || r.status === 204 || type.indexOf('json') === -1) return true;
        return r.json().then(function (j) {
          if (j && typeof j === 'object' && Object.prototype.hasOwnProperty.call(j, 'undo')) {
            entry.undo = typeof j.undo === 'string' && j.undo ? j.undo : false;
          }
          return true;
        }, function () { return true; });
      }, function (err) {
        var i = history.indexOf(entry);
        if (i >= 0) history.splice(i, 1);
        if (!entry.undone) {
          bump(1);
          putBack(keep, true);
          draw();
        }
        // A cancelled confirm is not an error: the card is simply back.
        if (!err.cancelled) toast(err.message || W('deckFail', root), {error: true});
        return false;
      });
    }

    // skip sends the top card to the back. With a direction it flies out first
    // so the gesture reads the same as an action.
    function skip(dir, btn) {
      var card = top();
      if (!card) return;
      history.push({el: card, kind: 'skip'});
      if (dir && !reduceMotion && cards().length > 1) {
        if (btn) stampOn(card, btn, sideOf(dir), 1);
        card.classList.add('leaving');
        away(card, dir);
        draw();
        setTimeout(function () {
          if (card.classList.contains('leaving')) { putBack(card, false); draw(); }  // unless undone meanwhile
        }, 240);
        return;
      }
      stage.appendChild(card);
      draw();
    }

    // undo takes back the last decision, or the given one (a toast's Undo) if it is still standing.
    function undo(which) {
      var entry;
      if (which) {
        var i = history.indexOf(which);
        if (i < 0) return;
        entry = history.splice(i, 1)[0];
      } else {
        entry = history.pop();
      }
      if (!entry) return;
      if (entry.kind === 'skip') {
        putBack(entry.el, true);
        draw();
        return;
      }
      if (entry.undo === null) { history.push(entry); toast(W('noUndo', root)); return; }
      entry.undone = true;
      putBack(entry.el, true);
      bump(1);
      draw();
      entry.done.then(function (saved) {
        if (!saved) return;   // the action never happened: nothing to undo
        if (entry.undo === false) return;   // it changed nothing: nothing to put back
        return post(entry.undo);
      }).catch(function () {
        toast(W('undoFail', root), {error: true});
      });
    }

    // bySwipe is the button a swipe that way presses ('right', 'left', 'up',
    // or a sign): an action, or the skip button ("keep, next" with no request).
    function bySwipe(dir) {
      var side = typeof dir === 'string' ? dir : dir > 0 ? 'right' : 'left';
      return root.querySelector('[data-ui-deck-action][data-ui-swipe="' + side + '"],[data-ui-deck-skip][data-ui-swipe="' + side + '"]');
    }

    // press is a swipe (or a snooze button's arrow key): a snooze button's swipe is its quick time,
    // data-ui-snooze-swipe = a preset (tomorrow), with no picker.
    function press(btn, dir) {
      if (btn.hasAttribute('data-ui-deck-skip')) { skip(dir, btn); return; }
      var quick = btn.getAttribute('data-ui-snooze-swipe'), extra = null;
      if (quick) {
        snzPresets(snzNow(btn), btn).forEach(function (p) { if (p.id === quick) extra = {until: p.until}; });
      }
      act(btn, dir, extra);
    }

    // ---- drag: sideways (and up, when a button takes it) is ours; a card's
    // vertical scroll stays the browser's (touch-action)
    var drag = null;

    // gesture reads a drag: which way it goes, how far, how far it must go.
    function gesture(d) {
      var upward = -d.dy > Math.abs(d.dx) && !!bySwipe('up');
      var side = upward ? 'up' : d.dx > 0 ? 'right' : 'left';
      return {side: side, dist: upward ? -d.dy : Math.abs(d.dx), span: (upward ? d.h : d.w) * THRESHOLD, btn: bySwipe(side)};
    }

    stage.addEventListener('pointerdown', function (e) {
      var card = top();
      if (!card || !card.contains(e.target) || e.button > 0) return;
      if (e.target.closest('a,button,input,select,textarea,summary')) return;
      drag = {card: card, x: e.clientX, y: e.clientY, dx: 0, dy: 0, id: e.pointerId,
        w: card.offsetWidth, h: card.offsetHeight, pan: !!card.uiZoom, info: infoOpen()};
      if (drag.pan) {
        drag.tx = card.uiZoom.tx;
        drag.ty = card.uiZoom.ty;
        card.uiZoom.m.style.transition = 'none';
      } else {
        card.style.transition = 'none';
      }
    });

    stage.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dx = e.clientX - drag.x;
      drag.dy = e.clientY - drag.y;
      var up = !!bySwipe('up');
      if (!drag.moved) {
        if (Math.abs(drag.dx) < TAP && (!(up || drag.pan) || Math.abs(drag.dy) < TAP)) return;
        drag.moved = true;
        try { drag.card.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (drag.pan) { pan(drag.card, drag.tx + drag.dx, drag.ty + drag.dy); return; }
      drag.card.style.transform = 'translate(' + drag.dx + 'px,' + (up ? Math.min(0, drag.dy) : 0) + 'px) rotate(' +
        (drag.dx / drag.w * 10) + 'deg)';
      var g = gesture(drag);
      stampOn(drag.card, g.btn, g.side, g.btn ? Math.min(g.dist / g.span, 1) : 0);
      if (g.btn && g.dist > g.span) drag.card.setAttribute('data-ui-lean', g.side);
      else drag.card.removeAttribute('data-ui-lean');
    });

    function lift(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      if (d.pan) {   // zoomed: a drag panned; a tap fits the picture again
        if (!d.moved && !cancelled && !d.info) zoom(d.card, false);
        return;
      }
      if (d.moved && !cancelled) {
        var g = gesture(d);
        if (g.btn && g.dist > g.span) { press(g.btn, g.side === 'up' ? 'up' : g.side === 'right' ? 1 : -1); return; }
      }
      if (!d.moved && !cancelled && !d.info) tap(d.card, e);
      d.card.style.transition = reduceMotion ? 'none' : 'transform .18s ease-out';
      d.card.style.transform = '';
      d.card.removeAttribute('data-ui-lean');
      stampOff(d.card, true);
    }
    stage.addEventListener('pointerup', function (e) { lift(e, false); });
    stage.addEventListener('pointercancel', function (e) { lift(e, true); });

    // A tap on the card's picture zooms it there.
    function tap(card, e) {
      var m = media(card);
      if (!m) return;
      var r = m.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      zoom(card, true, e.clientX, e.clientY);
    }

    // ---- buttons and keys
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || !root.contains(b)) return;
      if (b.hasAttribute('data-ui-deck-action') && b.hasAttribute('data-ui-snooze')) {
        e.preventDefault();
        if (top() && !b.disabled) openSnooze(b, function (until) { act(b, dirOf(b), {until: until}); });
      }
      else if (b.hasAttribute('data-ui-deck-action')) { e.preventDefault(); act(b); }
      else if (b.hasAttribute('data-ui-deck-skip')) { e.preventDefault(); skip(b.hasAttribute('data-ui-swipe') ? dirOf(b) : 0, b); }
      else if (b.hasAttribute('data-ui-deck-undo')) { e.preventDefault(); undo(); }
      else if (b === infoBtn) { e.preventDefault(); if (infoOpen()) closeInfo(); else openInfo(); }
      else if (b.hasAttribute('data-ui-deck-info-close')) { e.preventDefault(); closeInfo(); }
    });

    var keyed = root.querySelectorAll('[data-ui-key]');
    // The keys are the buttons' own: say them to assistive tech and in the tooltip.
    keyed.forEach(function (b) {
      var keys = b.getAttribute('data-ui-key').split(/\s+/).filter(Boolean);
      if (!b.hasAttribute('aria-keyshortcuts')) b.setAttribute('aria-keyshortcuts', keys.join(' '));
      if (!b.title && label(b)) b.title = label(b) + ' (' + keys.map(function (k) { return ARROWS[k] || k; }).join(', ') + ')';
    });
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || typing(document.activeElement) || modalOpen()) return;
      if (e.key === 'Escape') {
        var c = top();
        if (infoOpen()) { e.preventDefault(); closeInfo(); }
        else if (c && c.uiZoom) { e.preventDefault(); zoom(c, false); }
        return;
      }
      for (var i = 0; i < keyed.length; i++) {
        var keys = keyed[i].getAttribute('data-ui-key').split(/\s+/);
        if (keys.indexOf(e.key) === -1) continue;
        e.preventDefault();
        // A snooze button's arrow key is its swipe (the quick time); its other keys open the picker.
        if (ARROWS[e.key] && keyed[i].hasAttribute('data-ui-snooze') && keyed[i].hasAttribute('data-ui-deck-action')) {
          if (!keyed[i].disabled) press(keyed[i], dirOf(keyed[i]));
        } else keyed[i].click();
        return;
      }
    });

    root.classList.add('ui-deck-ready');
    draw();
  }

  document.querySelectorAll('[data-ui-deck]').forEach(function (root) { Deck(root); });

  // A row of labelled deck buttons puts each word beside its icon, as the
  // page's buttons do. Where a word does not fit (a phone, five buttons, long
  // words) the row gets .ui-deck-tight and the words go under their icons.
  // Measured again once the web font is in and when the window changes size.
  var deckRows = Array.prototype.filter.call(document.querySelectorAll('.ui-deck-actions'), function (a) {
    return a.querySelector('.ui-deck-label');
  });
  function fitDeckRows() {
    deckRows.forEach(function (a) {
      a.classList.remove('ui-deck-tight');
      a.classList.toggle('ui-deck-tight', Array.prototype.some.call(a.querySelectorAll('.ui-deck-label'),
        function (l) { return l.scrollWidth > l.clientWidth + 1; }));
    });
  }
  if (deckRows.length) {
    fitDeckRows();
    var fitQueued = false;
    window.addEventListener('resize', function () {
      if (fitQueued) return;
      fitQueued = true;
      requestAnimationFrame(function () { fitQueued = false; fitDeckRows(); });
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitDeckRows);
  }
  document.querySelectorAll('a[data-ui-more]').forEach(watch);

  // ---- sort -----------------------------------------------------------------
  //
  // <ul class="ui-list" data-ui-sort="/items/{id}/move"> of <li data-ui-id>. Hold a
  // row still for a moment (touch or mouse), or press its [data-ui-sort-handle],
  // then drag. On drop the row's new place is POSTed as after=<the row above>, or
  // before=<the row below> when it lands first. A failed POST puts the row back
  // and toasts the server's error. Rows with data-ui-sort-locked do not move. A press inside
  // [data-ui-sort-ignore] (a row opened in place, a 3D view) is that content's, not a drag.
  // Once the server takes the move the list fires a bubbling `ui:sorted` event
  // (detail.id = the moved row), so a page can refresh what depends on the order.
  // A list swapped in after load is made sortable with trackerui.sort(list).

  var HOLD = 380;      // ms a row must be held before it lifts
  var SLOP = 8;        // px a finger may wander during the hold

  function errorText(r) {
    return r.json().then(function (j) {
      return (j && j.errors && j.errors[0]) || (j && j.error) || 'Error ' + r.status;
    }, function () { return 'Error ' + r.status; });
  }

  function Sort(list) {
    if (list.uiSort) return;   // already sortable
    list.uiSort = true;
    var url = list.getAttribute('data-ui-sort');
    var st = null;    // {li, id, pointer, startY, timer, lifted, origNext, base, scroll}

    function rows() {
      return Array.prototype.filter.call(list.children, function (x) { return x.hasAttribute('data-ui-id'); });
    }

    function lift() {
      st.lifted = true;
      st.origNext = st.li.nextElementSibling;
      st.base = st.y;
      st.li.classList.add('ui-sorting');
      list.classList.add('ui-sort-active');
      if (navigator.vibrate) navigator.vibrate(8);
    }

    function follow(y) {
      st.y = y;
      var li = st.li;
      // Swap with a neighbour once the pointer passes its middle.
      var prev = li.previousElementSibling, next = li.nextElementSibling;
      var r;
      if (next && next.hasAttribute('data-ui-id') && (r = next.getBoundingClientRect()) && y > r.top + r.height / 2 &&
          !next.hasAttribute('data-ui-sort-locked')) {
        list.insertBefore(next, li);
        st.base += r.height;
      } else if (prev && prev.hasAttribute('data-ui-id') && (r = prev.getBoundingClientRect()) && y < r.top + r.height / 2 &&
          !prev.hasAttribute('data-ui-sort-locked')) {
        list.insertBefore(li, prev);
        st.base -= r.height;
      }
      li.style.transform = 'translateY(' + (y - st.base) + 'px)';
      // Scroll the page when the row nears an edge of the screen.
      var edge = 64, h = window.innerHeight;
      st.scroll = y < edge ? -8 : y > h - edge ? 8 : 0;
      if (st.scroll && !st.raf) st.raf = requestAnimationFrame(autoscroll);
    }

    function autoscroll() {
      st && (st.raf = 0);
      if (!st || !st.lifted || !st.scroll) return;
      window.scrollBy(0, st.scroll);
      st.base -= st.scroll;
      follow(st.y);
    }

    function end(cancelled) {
      if (!st) return;
      clearTimeout(st.timer);
      var s = st;
      st = null;
      if (!s.lifted) return;
      s.li.classList.remove('ui-sorting');
      s.li.style.transform = '';
      list.classList.remove('ui-sort-active');
      // A lifted row swallows the click that ends the drag.
      var swallow = function (e) { e.preventDefault(); e.stopPropagation(); };
      s.li.addEventListener('click', swallow, true);
      setTimeout(function () { s.li.removeEventListener('click', swallow, true); }, 0);
      var putBack = function () { list.insertBefore(s.li, s.origNext && s.origNext.parentNode === list ? s.origNext : null); };
      if (cancelled) { putBack(); return; }
      if (s.li.nextElementSibling === s.origNext) return;   // dropped where it was
      var above = s.li.previousElementSibling, below = s.li.nextElementSibling;
      var body = above && above.hasAttribute('data-ui-id') ? 'after=' + encodeURIComponent(above.getAttribute('data-ui-id'))
        : below && below.hasAttribute('data-ui-id') ? 'before=' + encodeURIComponent(below.getAttribute('data-ui-id')) : '';
      if (!body) return;
      fetch(url.replace('{id}', encodeURIComponent(s.id)), {
        method: 'POST', credentials: 'same-origin',
        headers: {'Accept': 'application/json', 'Content-Type': 'application/x-www-form-urlencoded'},
        body: body
      }).then(function (r) {
        if (r.ok) {
          list.dispatchEvent(new CustomEvent('ui:sorted', {bubbles: true, detail: {id: s.id}}));
          return;
        }
        return errorText(r).then(function (t) { throw new Error(t); });
      }).catch(function (err) {
        putBack();
        toast(err.message || W('moveFail', list), {error: true});
      });
    }

    list.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || st) return;
      var li = e.target.closest('[data-ui-id]');
      if (!li || li.parentNode !== list || li.hasAttribute('data-ui-sort-locked')) return;
      var handle = e.target.closest('[data-ui-sort-handle]');
      if (!handle && e.target.closest('button, input, select, textarea, [data-ui-sort-ignore]')) return;
      st = {li: li, id: li.getAttribute('data-ui-id'), pointer: e.pointerId, startY: e.clientY, y: e.clientY, lifted: false};
      if (handle) { e.preventDefault(); lift(); return; }
      st.timer = setTimeout(function () { if (st) lift(); }, HOLD);
    });
    document.addEventListener('pointermove', function (e) {
      if (!st || e.pointerId !== st.pointer) return;
      if (!st.lifted) {
        if (Math.abs(e.clientY - st.startY) > SLOP) { clearTimeout(st.timer); st = null; }
        return;
      }
      e.preventDefault();
      follow(e.clientY);
    });
    document.addEventListener('pointerup', function (e) { if (st && e.pointerId === st.pointer) end(false); });
    document.addEventListener('pointercancel', function (e) { if (st && e.pointerId === st.pointer) end(st.lifted); });
    // Once a row is lifted the finger drags it, not the page.
    document.addEventListener('touchmove', function (e) { if (st && st.lifted) e.preventDefault(); }, {passive: false});
    // A long press on a link would open the phone's link preview instead.
    list.addEventListener('contextmenu', function (e) { if (st) e.preventDefault(); });
    list.addEventListener('dragstart', function (e) { if (st) e.preventDefault(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && st) end(true); });
  }

  document.querySelectorAll('ul[data-ui-sort], ol[data-ui-sort]').forEach(Sort);

  // ---- forms posted with fetch ------------------------------------------------
  // form[data-ui-fetch]: a submit is sent with fetch, the page stays where it is.
  // With no script the form posts and redirects as it always did, so the server
  // keeps that path; a request from here says Accept: application/json first.
  //   [aria-pressed] in the form (its submitter, else the first) is a toggle: it flips at once
  //     (optimistic) and rolls back, with an error toast, if the server says no. The server's
  //     {"pressed": bool} (data-ui-pressed-key renames it: "hearted") settles it. An
  //     input[data-ui-toggle-input="WHEN_OFF,WHEN_ON"] carries the value to send next time;
  //     data-ui-label-off / -on on the button reword its aria-label and title;
  //     data-ui-count="SEL" on the form moves the number in SEL by one each way.
  //   data-ui-refresh="SEL" (empty: every [data-ui-refresh][id]) swaps those parts of the page
  //     for the same ones from the response (when it is the page) or from a refetch of this URL.
  //   data-ui-remove="SEL" removes the closest SEL (a deleted row) once the server took it.
  //   data-ui-toast="TEXT" says it worked. button[data-ui-busy] is disabled with its text swapped.
  //   data-ui-confirm still asks first (it runs before this).
  // ui:posted / ui:postfailed fire on the form (detail: data, status, message).
  // trackerui.refresh(SEL) does the swap on its own and returns a promise.

  function failText(el) { return W('saveFail', el); }

  function nodesOf(sel, root) {
    var out = [];
    (root || document).querySelectorAll(sel).forEach(function (n) { out.push(n); });
    return out;
  }

  // keep puts the focus back where it was after the part around it was replaced:
  // the same form's same kind of control, or the same id.
  function focusTarget(root, active) {
    if (!active || !root.contains(active)) return null;
    return function (fresh) {
      var t = null;
      if (active.id) t = fresh.querySelector('#' + (window.CSS && CSS.escape ? CSS.escape(active.id) : active.id));
      if (!t && active.form) {
        var action = active.form.getAttribute('action');
        var forms = fresh.querySelectorAll('form');
        for (var i = 0; i < forms.length && !t; i++) {
          if (forms[i].getAttribute('action') === action) {
            t = forms[i].querySelector(active.tagName.toLowerCase() + (active.name ? '[name="' + active.name + '"]' : ''));
          }
        }
      }
      if (t && t.focus) t.focus();
    };
  }

  function rebind(el) {
    var l = [];
    if (el.matches('[data-ui-sort]')) l.push(el);
    nodesOf('[data-ui-sort]', el).forEach(function (n) { l.push(n); });
    l.forEach(Sort);
    var x = [];
    if (el.matches('[data-ui-expand]')) x.push(el);
    nodesOf('[data-ui-expand]', el).forEach(function (n) { x.push(n); });
    x.forEach(Expand);
  }

  // swap replaces the parts matching sel with the same parts of doc. It reports
  // whether every one had a counterpart: a page that lacks them (the sign-in
  // page a dead session was sent to) is not a refresh.
  function swap(sel, doc) {
    var olds = nodesOf(sel || '[data-ui-refresh][id]');
    if (!olds.length) return true;
    var fresh = nodesOf(sel || '[data-ui-refresh][id]', doc);
    var pairs = [];
    for (var i = 0; i < olds.length; i++) {
      var f = olds[i].id ? doc.getElementById(olds[i].id) : fresh[i];
      if (!f) return false;
      pairs.push([olds[i], f]);
    }
    pairs.forEach(function (p) {
      var refocus = focusTarget(p[0], document.activeElement);
      var n = document.adoptNode(p[1]);
      p[0].parentNode.replaceChild(n, p[0]);
      rebind(n);
      if (refocus) refocus(n);
      n.dispatchEvent(new CustomEvent('ui:refreshed', {bubbles: true, detail: {node: n}}));
    });
    return true;
  }

  function refresh(sel, doc) {
    var src = doc ? Promise.resolve(doc) : fetchPage(location.href);
    return src.then(function (d) {
      if (!swap(sel, d)) { location.reload(); return false; }
      return true;
    });
  }

  function countBy(sel, delta) {
    nodesOf(sel).forEach(function (n) {
      var v = parseInt(n.textContent, 10);
      if (!isNaN(v)) n.textContent = String(Math.max(0, v + delta));
    });
  }

  // press sets a toggle to on/off everywhere it shows: the attribute, the value
  // the form sends next, the label, the count.
  function setPressed(form, btn, on) {
    var was = btn.getAttribute('aria-pressed') === 'true';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    nodesOf('input[data-ui-toggle-input]', form).forEach(function (i) {
      var v = i.getAttribute('data-ui-toggle-input').split(',');
      i.value = on ? v[1] : v[0];
    });
    var label = btn.getAttribute(on ? 'data-ui-label-on' : 'data-ui-label-off');
    if (label) { btn.setAttribute('aria-label', label); btn.title = label; }
    var count = form.getAttribute('data-ui-count');
    if (count && was !== on) countBy(count, on ? 1 : -1);
  }

  function reason(res, data) {
    if (data && typeof data === 'object') {
      if (data.errors && data.errors.length) return String(data.errors[0]);
      if (data.error) return String(data.error);
      if (data.message) return String(data.message);
    }
    return '';
  }

  function postForm(form, submitter) {
    if (form.uiFlight) return;
    form.uiFlight = true;
    var btn = submitter && submitter.form === form ? submitter : form.querySelector('button[type=submit], button:not([type])');
    var tog = submitter && submitter.hasAttribute && submitter.hasAttribute('aria-pressed') ? submitter : form.querySelector('[aria-pressed]');
    var was = tog ? tog.getAttribute('aria-pressed') === 'true' : false;
    var key = form.getAttribute('data-ui-pressed-key') || 'pressed';

    var fd = new FormData(form);
    if (submitter && submitter.name && !fd.has(submitter.name)) fd.append(submitter.name, submitter.value);
    // A button's formaction/formmethod/formenctype count only when it sets them: the
    // properties answer with the page's own URL otherwise.
    var own = function (n) { return submitter && submitter.hasAttribute && submitter.hasAttribute(n) ? submitter.getAttribute(n) : ''; };
    var multi = (own('formenctype') || form.enctype) === 'multipart/form-data';
    var method = (own('formmethod') || form.method || 'post').toUpperCase();
    var url = own('formaction') ? submitter.formAction : form.action;
    var init = {method: method, credentials: 'same-origin', headers: {'Accept': 'application/json, text/html;q=0.8'}};
    var qs = new URLSearchParams(fd).toString();
    if (method === 'GET') url += (url.indexOf('?') < 0 ? '?' : '&') + qs;
    else if (multi) init.body = fd;
    else { init.body = qs; init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }

    // Optimistic: the toggle flips before the answer; busy text on the buttons.
    if (tog) setPressed(form, tog, !was);
    var busy = nodesOf('button[data-ui-busy]', form);
    busy.forEach(function (b) {
      b.setAttribute('data-ui-idle', b.textContent);
      b.textContent = b.getAttribute('data-ui-busy');
      b.disabled = true;
    });
    form.setAttribute('aria-busy', 'true');

    function done() {
      form.uiFlight = false;
      form.removeAttribute('aria-busy');
      busy.forEach(function (b) {
        if (b.hasAttribute('data-ui-idle')) { b.textContent = b.getAttribute('data-ui-idle'); b.removeAttribute('data-ui-idle'); }
        b.disabled = false;
      });
    }
    function fail(status, message) {
      if (tog) setPressed(form, tog, was);
      var text = message || failText(form);
      toast(text, {error: true});
      form.dispatchEvent(new CustomEvent('ui:postfailed', {bubbles: true, detail: {status: status, message: text}}));
    }

    fetch(url, init).then(function (res) {
      var ct = res.headers.get('Content-Type') || '';
      var body = res.status === 204 ? Promise.resolve(null)
        : ct.indexOf('json') >= 0 ? res.json().catch(function () { return null; })
        : res.text();
      return body.then(function (b) {
        var data = b && typeof b === 'object' ? b : null;
        var doc = typeof b === 'string' && ct.indexOf('html') >= 0 ? parse(b) : null;
        if (!res.ok) { fail(res.status, reason(res, data)); done(); return; }
        if (tog && data && typeof data[key] === 'boolean') setPressed(form, tog, data[key]);
        var rm = form.getAttribute('data-ui-remove');
        var gone = rm && form.closest(rm);
        if (gone && gone.parentNode) gone.parentNode.removeChild(gone);
        var msg = form.getAttribute('data-ui-toast');
        if (msg) toast(msg);
        form.dispatchEvent(new CustomEvent('ui:posted', {bubbles: true, detail: {status: res.status, data: data}}));
        done();
        if (form.hasAttribute('data-ui-refresh')) {
          var sel = form.getAttribute('data-ui-refresh');
          // The response is the page when it has what is to be swapped (a redirect back
          // to the list); otherwise the page is fetched again.
          var from = doc && (sel ? doc.querySelector(sel) : doc.querySelector('[data-ui-refresh][id]')) ? doc : null;
          return refresh(sel, from).catch(function () { location.reload(); });
        }
      });
    }, function () { fail(0, ''); done(); });
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.matches || !form.matches('form[data-ui-fetch]') || e.defaultPrevented) return;
    e.preventDefault();
    postForm(form, e.submitter);
  }, true);

  // ---- row that opens in place ------------------------------------------------
  // <ul class="ui-list" data-ui-expand="[data-ui-detail]">: a tap on a row fetches the
  // page its title link points at, takes the first SEL from it and mounts that in
  // the row (div.ui-item-panel, with a shimmer while it loads). One row is open at a
  // time; the open one is kept in the URL (?open=ID; data-ui-expand-param renames it),
  // so a refresh or a form that redirects back comes back with it open. A tap on
  // the open row closes it. Modifier-clicks, middle clicks and taps on the row's own
  // buttons, links and fields are not ours; a failed fetch (or a page without SEL)
  // navigates to the link. data-ui-expand-link names the link (default a.ui-item-title).
  // ui:expanded / ui:collapsed fire on the row (bubbling; detail.panel, detail.id): mount
  // a viewer there, stop it there. trackerui.expand(list) binds a list swapped in later.

  function Expand(list) {
    if (list.uiExpand) return;
    list.uiExpand = true;
    var sel = list.getAttribute('data-ui-expand');
    var linkSel = list.getAttribute('data-ui-expand-link') || 'a.ui-item-title';
    var param = list.getAttribute('data-ui-expand-param') || 'open';
    var open = null; // {li, panel, link}

    function remember(id) {
      try {
        var u = new URL(location.href);
        if (id) u.searchParams.set(param, id); else u.searchParams.delete(param);
        history.replaceState(null, '', u);
      } catch (e) { /* an old browser keeps the URL as it was */ }
    }
    function fire(li, type, panel) {
      li.dispatchEvent(new CustomEvent(type, {bubbles: true, detail: {id: li.getAttribute('data-ui-id'), panel: panel}}));
    }
    function close() {
      if (!open) return;
      var o = open;
      open = null;
      fire(o.li, 'ui:collapsed', o.panel);
      if (o.panel.parentNode) o.panel.parentNode.removeChild(o.panel);
      o.li.classList.remove('ui-open');
      o.link.setAttribute('aria-expanded', 'false');
      remember('');
    }
    function expand(li, scroll) {
      var link = li.querySelector(linkSel);
      if (!link) return;
      close();
      var panel = document.createElement('div');
      panel.className = 'ui-item-panel ui-skeleton';
      panel.setAttribute('data-ui-sort-ignore', '');
      panel.setAttribute('aria-busy', 'true');
      li.appendChild(panel);
      li.classList.add('ui-open');
      link.setAttribute('aria-expanded', 'true');
      var me = open = {li: li, panel: panel, link: link};
      remember(li.getAttribute('data-ui-id'));
      if (scroll) li.scrollIntoView({block: 'start'});
      fetchPage(link.href).then(function (doc) {
        var body = doc.querySelector(sel);
        if (!body || doc.uiRedirected) throw new Error('no ' + sel); // the sign-in page is not a detail
        if (open !== me) return; // closed, or another row opened, while it loaded
        panel.classList.remove('ui-skeleton');
        panel.removeAttribute('aria-busy');
        panel.appendChild(document.adoptNode(body));
        fire(li, 'ui:expanded', panel);
      }).catch(function () {
        if (open === me) { open = null; location.href = link.href; } // the page itself always works
      });
    }

    list.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var li = e.target.closest && e.target.closest('li[data-ui-id]');
      if (!li || li.parentNode !== list) return;
      if (e.target.closest('.ui-item-panel, [data-ui-sort-handle]')) return; // taps inside the open row are its own
      var hit = e.target.closest('a, button, input, select, textarea, label, summary, form');
      var link = li.querySelector(linkSel);
      if (hit && hit !== link && li.contains(hit)) return;
      if (!link) return;
      e.preventDefault();
      if (open && open.li === li) close(); else expand(li, false);
    });

    var want = new URLSearchParams(location.search).get(param);
    if (want) {
      var kids = list.children;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].getAttribute('data-ui-id') === want) { expand(kids[i], true); return; }
      }
      remember('');
    }
  }

  document.querySelectorAll('[data-ui-expand]').forEach(Expand);

  // ---- hover on a card's thumbnail ---------------------------------------------
  // [data-ui-hover] on a card (ui-media-card, or your own): the pointer resting on its
  // .ui-thumb for a moment (a mouse only; a touch screen has no hover) fires ui:previewstart
  // on the thumb; leaving the thumb, ui:previewend. trackerui draws nothing: the app scrubs
  // a sprite or plays a muted clip there. detail = {card, thumb, hover: the attribute's value}.
  // data-ui-hover-delay (ms, on the card) changes the 250ms wait.

  var hoverThumb = null, hoverTimer = 0, hoverOn = false;
  function hoverDetail(th) {
    var card = th.closest('[data-ui-hover]');
    return {card: card, thumb: th, hover: card && card.getAttribute('data-ui-hover')};
  }
  function hoverEnd() {
    clearTimeout(hoverTimer);
    if (hoverThumb && hoverOn) {
      hoverThumb.dispatchEvent(new CustomEvent('ui:previewend', {bubbles: true, detail: hoverDetail(hoverThumb)}));
    }
    hoverThumb = null; hoverOn = false;
  }
  document.addEventListener('mouseover', function (e) {
    if (!e.target.closest || !window.matchMedia || !window.matchMedia('(hover: hover)').matches) return;
    var th = e.target.closest('.ui-thumb');
    var card = th && th.closest('[data-ui-hover]');
    if (th === hoverThumb && card) return;
    hoverEnd();
    if (!card) return;
    hoverThumb = th;
    hoverTimer = setTimeout(function () {
      hoverOn = true;
      th.dispatchEvent(new CustomEvent('ui:previewstart', {bubbles: true, detail: hoverDetail(th)}));
    }, parseInt(card.getAttribute('data-ui-hover-delay'), 10) || 250);
  });
  document.addEventListener('mouseout', function (e) {
    if (hoverThumb && (!e.relatedTarget || !hoverThumb.contains(e.relatedTarget))) hoverEnd();
  });
  // A card that was removed or swapped under the pointer must not stay "hovered".
  document.addEventListener('ui:refreshed', hoverEnd);

  // ---- links in text (v0.10) -------------------------------------------------
  // linkify(el, rules) turns the web addresses in el's text into links that open
  // in a new tab, shown as their host and an arrow ("bcnbarberclub.com ↗", the
  // whole address in the title), as ui.Linkify does on the server: the same
  // text gives the same DOM. rules ({re: RegExp, href: fn(match) -> href or ''})
  // and trackerui.linkRules add an app's own links (a vault path). Only text
  // nodes are rewritten, with createElement/createTextNode; text already in a
  // link, code, pre or a control is left alone, so running it twice changes
  // nothing.

  var linkURL = /https?:\/\/[^\t\n\v\f\r \u00a0\u2028\u2029<>"]+/i;
  var linkSkip = 'a, code, pre, textarea, input, button, select, script, style';

  function countOf(s, c) { return s.split(c).length - 1; }

  // linkEnd takes sentence punctuation, and a bracket that closes nothing
  // inside the address, off its end (ui.linkEnd).
  function linkEnd(u) {
    while (u.length) {
      var c = u.charAt(u.length - 1);
      if (".,;:!?'\"".indexOf(c) < 0 &&
          !(c === ')' && countOf(u, ')') > countOf(u, '(')) &&
          !(c === ']' && countOf(u, ']') > countOf(u, '['))) return u;
      u = u.slice(0, -1);
    }
    return u;
  }

  // linkHost is what an address is shown as: host (and port), lower case, no
  // "www."; '' when it has none (ui.linkHost).
  function linkHost(u) {
    var i = u.indexOf('://');
    if (i < 0) return '';
    var a = u.slice(i + 3), j = a.search(/[\/?#]/);
    if (j >= 0) a = a.slice(0, j);
    j = a.lastIndexOf('@');
    if (j >= 0) a = a.slice(j + 1);
    var name = a;
    j = name.indexOf(':');
    if (j >= 0 && name.charAt(0) !== '[') name = name.slice(0, j);
    if (!/[A-Za-z0-9\u0080-\uffff]/.test(name)) return '';
    a = a.toLowerCase();
    if (a.indexOf('www.') === 0 && a.length > 4) a = a.slice(4);
    return a;
  }

  // safeHref: only http, https, mailto, tel and obsidian, and nothing a
  // browser would strip to find another scheme (ui.safeHref).
  function safeHref(h) {
    if (typeof h !== 'string' || /[\u0000-\u0020\u007f]/.test(h)) return false;
    var m = /^([A-Za-z][A-Za-z0-9+.\-]*):/.exec(h);
    return !!m && /^(https?|mailto|tel|obsidian)$/i.test(m[1]);
  }

  // linkParts splits s into plain text ({text}) and links ({text, href}). At
  // each point the earliest match wins: the address first, then the rules in
  // order. A rule's pattern runs on the rest of the text, as Go's does.
  function linkParts(s, rules) {
    var out = [], pos = 0;
    function plain(t) {
      if (!t) return;
      var last = out[out.length - 1];
      if (last && !last.href) last.text += t; else out.push({text: t});
    }
    while (pos < s.length) {
      var rest = s.slice(pos), start = -1, end = 0, rule = -1, m = linkURL.exec(rest);
      if (m) { start = m.index; end = m.index + m[0].length; }
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (!r || !(r.re instanceof RegExp) || typeof r.href !== 'function') continue;
        r.re.lastIndex = 0;
        var n = r.re.exec(rest);
        if (!n || !n[0].length) continue;
        if (start < 0 || n.index < start) { start = n.index; end = n.index + n[0].length; rule = i; }
      }
      if (start < 0) { plain(rest); break; }
      plain(rest.slice(0, start));
      var match = rest.slice(start, end);
      if (rule < 0) {
        var u = linkEnd(match), host = linkHost(u);
        end = start + u.length;
        if (host) out.push({text: host, href: u}); else plain(u);
      } else {
        var href = '';
        try { href = rules[rule].href(match); } catch (x) { /* a broken rule links nothing */ }
        if (href && safeHref(href)) out.push({text: match, href: href}); else plain(match);
      }
      pos += end;
    }
    return out;
  }

  function linkify(el, rules) {
    if (!el || !el.ownerDocument) return el;
    var all = (rules || []).concat((window.trackerui && window.trackerui.linkRules) || []);
    el.normalize();   // a streamed message arrives as one text node per delta
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), nodes = [], t;
    while ((t = w.nextNode())) {
      if (t.parentNode && t.parentNode.closest && t.parentNode.closest(linkSkip)) continue;
      nodes.push(t);
    }
    nodes.forEach(function (node) {
      var parts = linkParts(node.data, all);
      if (parts.length === 1 && !parts[0].href) return;
      var f = document.createDocumentFragment();
      parts.forEach(function (p) {
        if (!p.href) { f.appendChild(document.createTextNode(p.text)); return; }
        var a = document.createElement('a');
        a.setAttribute('href', p.href);
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
        a.setAttribute('title', p.href);
        a.textContent = p.text + ' ↗';
        f.appendChild(a);
      });
      node.parentNode.replaceChild(f, node);
    });
    return el;
  }

  // linkifyIn links every [data-ui-linkify] in (and at) root: on load, and on
  // what is put in later (a refresh, a chat item, a page loaded more, an
  // opened row).
  function linkifyIn(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.matches && root.matches('[data-ui-linkify]')) linkify(root);
    root.querySelectorAll('[data-ui-linkify]').forEach(function (n) { linkify(n); });
  }
  // After the deferred scripts (an app's own pushes its linkRules first); a
  // second run changes nothing, so load is a fallback for a late ui.js.
  if (document.readyState === 'complete') linkifyIn(document.body);
  else {
    document.addEventListener('DOMContentLoaded', function () { linkifyIn(document.body); });
    window.addEventListener('load', function () { linkifyIn(document.body); });
  }
  document.addEventListener('ui:refreshed', function (e) { linkifyIn(e.detail && e.detail.node); });
  document.addEventListener('ui:loaded', function (e) { ((e.detail && e.detail.nodes) || []).forEach(linkifyIn); });
  document.addEventListener('ui:expanded', function (e) { linkifyIn(e.detail && e.detail.panel); });

  // ---- chat (v0.9) ---------------------------------------------------------
  // A thread between "me" (.ui-msg.ui-msg-mine, right) and the other side (left). The
  // page renders what is there; this keeps the end in view, sends the composer
  // with fetch (the text shows at once, a failure keeps it for a retry), turns a
  // quick reply into a sent message, and plays a server-sent event stream:
  //   event: typing  data: {"on": true, "label": "…"}      the typing row
  //   event: delta   data: {"id": "m7", "text": "…"}       text appended to message m7 (made if missing)
  //   event: item    data: {"id": "c3", "html": "<li…>"}   one row put in place of #c3, or appended
  //   event: done    data: {"id": "m7"}                     m7 is complete; ui:chatdone
  //   event: fail    data: {"text": "…"}                    a system row with the text; the typing row goes
  // Every event is also fired as ui:chat {type, data} on the [data-ui-chat].

  // The thread scrolls with the page, or (.ui-chat-page, v0.10) in its own log:
  // whichever scrolls is the one kept at the end.
  function scroller() { return document.scrollingElement || document.documentElement; }
  function scrollerOf(log) {
    var o = log ? getComputedStyle(log).overflowY : '';
    return o === 'auto' || o === 'scroll' ? log : scroller();
  }

  var chats = [];

  function Chat(root) {
    if (root.uiChat) return root.uiChat;
    chats.push(root);
    // The log is looked up each time: trackerui.refresh may swap it (an
    // [data-ui-refresh][id] log) under a chat whose stream stays open.
    function L() { return root.querySelector('.ui-chat-log'); }
    var form = root.querySelector('form.ui-chat-composer');
    var source = null, lost = false, streamURL = '', paused = false;

    function fire(name, detail) { root.dispatchEvent(new CustomEvent(name, {bubbles: true, detail: detail})); }

    function typingRow() { return L().querySelector('[data-ui-typing]'); }

    // atEnd: the reader is at (or near) the newest row; a reader who scrolled
    // up is left where they are, and followed again once back at the end.
    function atEnd() { var s = scrollerOf(L()); return s.scrollHeight - s.scrollTop - s.clientHeight < 120; }
    function toEnd() { var s = scrollerOf(L()); s.scrollTop = s.scrollHeight; }
    // pinned is atEnd as of the last scroll: what a resize (the on-screen
    // keyboard, a rotated phone) keeps, since by then the end has moved.
    var pinned = true;
    function track() { pinned = atEnd(); }
    root.addEventListener('scroll', track, true);   // the log's own scroll (capture: scroll does not bubble)
    window.addEventListener('scroll', track, {passive: true});
    function keep() { if (pinned) toEnd(); }
    window.addEventListener('resize', keep);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', keep);

    // put adds a row before the typing row, keeping the end in view when the
    // reader was there (or when it is their own message).
    function put(li, mine) {
      var end = mine || atEnd(), t = typingRow();
      if (t && li !== t) L().insertBefore(li, t); else L().appendChild(li);
      if (end) toEnd();
      return li;
    }

    function add(o) {
      o = o || {};
      var li = document.createElement('li');
      li.className = 'ui-msg' + (o.mine ? ' ui-msg-mine' : '');
      if (o.id) li.id = o.id;
      var b = document.createElement('div');
      b.className = 'ui-msg-bubble';
      if (o.who) {
        var w = document.createElement('span');
        w.className = 'ui-msg-who';
        w.textContent = o.who;
        b.appendChild(w);
      }
      var t = document.createElement('div');
      t.className = 'ui-msg-text';
      t.textContent = o.text || '';
      b.appendChild(t);
      li.appendChild(b);
      return put(li, o.mine);
    }

    function typing(on, text) {
      var row = typingRow();
      if (!on) { if (row) row.remove(); return; }
      if (!row) {
        row = document.createElement('li');
        row.className = 'ui-msg ui-msg-typing';
        row.setAttribute('data-ui-typing', '');
        row.innerHTML = '<div class="ui-msg-bubble"><span class="ui-typing" aria-hidden="true"><i></i><i></i><i></i></span> <span class="ui-typing-label"></span></div>';
        put(row);
      }
      row.querySelector('.ui-typing-label').textContent = text || root.getAttribute('data-ui-chat-typing') || W('typing', root);
    }

    function item(id, html) {
      var tpl = document.createElement('template');
      tpl.innerHTML = String(html || '').trim();
      var li = tpl.content.firstElementChild;
      if (!li) return null;
      linkifyIn(li);   // its [data-ui-linkify] text, as on a page load (v0.10)
      // in place of #id (the row may carry another id: a streamed message
      // replaced by the saved one), else of the row with its own id, else appended
      var old = (id && document.getElementById(id)) || (li.id && document.getElementById(li.id));
      if (!li.id && id) li.id = id;
      if (old && L().contains(old)) {
        // a replaced row may be taller (the saved answer with its draft or card):
        // the reader at the end stays there (v0.9.2)
        var end = atEnd();
        old.replaceWith(li);
        if (end) toEnd();
        return li;
      }
      return put(li);
    }

    function delta(id, text) {
      var li = id && document.getElementById(id);
      if (!li || !L().contains(li)) li = add({id: id, who: root.getAttribute('data-ui-chat-who') || ''});
      li.classList.add('ui-msg-streaming');
      var end = atEnd();
      typing(false);
      li.querySelector('.ui-msg-text').appendChild(document.createTextNode(text || ''));
      if (end) toEnd();
      return li;
    }

    // done: message id is whole. It streamed as plain text; now its links are
    // made (v0.10), so it reads as the server's rendering of it will.
    function done(id) {
      var li = id && document.getElementById(id);
      if (li && L().contains(li)) {
        li.classList.remove('ui-msg-streaming');
        var end = atEnd(), t = li.querySelector('.ui-msg-text');
        if (t) linkify(t);
        if (end) toEnd();
      }
      typing(false);
      return li || null;
    }

    function sys(text) {
      var li = document.createElement('li');
      li.className = 'ui-msg-sys';
      li.setAttribute('role', 'status');
      li.textContent = text;
      return put(li);
    }

    function data(e) { try { return JSON.parse(e.data); } catch (x) { return {}; } }

    function stream(url) {
      if (source) source.close();
      source = null;
      streamURL = url || '';
      if (!url || !window.EventSource) return null;
      source = new EventSource(url, {withCredentials: true});
      source.addEventListener('typing', function (e) { var d = data(e); typing(d.on !== false, d.label); fire('ui:chat', {type: 'typing', data: d}); });
      source.addEventListener('delta', function (e) { var d = data(e); delta(d.id, d.text); fire('ui:chat', {type: 'delta', data: d}); });
      source.addEventListener('item', function (e) { var d = data(e); item(d.id, d.html); fire('ui:chat', {type: 'item', data: d}); });
      source.addEventListener('done', function (e) {
        var d = data(e);
        done(d.id);
        fire('ui:chat', {type: 'done', data: d});
        fire('ui:chatdone', d);
      });
      source.addEventListener('fail', function (e) {
        var d = data(e);
        typing(false);
        L().querySelectorAll('.ui-msg.ui-msg-streaming').forEach(function (m) { m.classList.remove('ui-msg-streaming'); });
        if (d.text) sys(d.text);
        fire('ui:chat', {type: 'fail', data: d});
      });
      source.addEventListener('open', function () {
        root.removeAttribute('data-ui-chat-offline');
        if (lost) { lost = false; fire('ui:chatreconnect', {}); }   // missed events: the page refetches
      });
      source.addEventListener('error', function () {
        lost = true;
        root.setAttribute('data-ui-chat-offline', W('offline', root));
      });
      return source;
    }

    // send posts the composer: urlencoded, or JSON with data-ui-chat-send="json".
    function send(text, retry) {
      if (!form || !text) return;
      var li = retry || add({text: text, mine: true});
      li.classList.remove('ui-msg-failed');
      li.classList.add('ui-msg-sending');
      var fd = new FormData(form), body, headers = {'Accept': 'application/json'};
      var field = form.querySelector('textarea, input[type="text"]');
      if (field && field.name) fd.set(field.name, text);
      if (form.getAttribute('data-ui-chat-send') === 'json') {
        var o = {};
        fd.forEach(function (v, k) { o[k] = v; });
        body = JSON.stringify(o);
        headers['Content-Type'] = 'application/json';
      } else {
        body = new URLSearchParams(fd);
      }
      if (field && !retry) { field.value = ''; grow(field); }
      return fetch(form.getAttribute('action') || location.href, {method: 'POST', credentials: 'same-origin', headers: headers, body: body})
        .then(function (r) {
          return r.text().then(function (t) {
            var j = null;
            try { j = JSON.parse(t); } catch (x) { /* not JSON */ }
            if (!r.ok || (j && j.ok === false)) { var err = new Error((j && j.error) || String(r.status)); throw err; }
            li.classList.remove('ui-msg-sending');
            fire('ui:chatsent', {text: text, el: li, response: j});
          });
        })
        .catch(function (err) {
          li.classList.remove('ui-msg-sending');
          li.classList.add('ui-msg-failed');
          li.setAttribute('title', W('notSent', root));
          li.uiRetry = function () { send(text, li); };
          fire('ui:chatsendfailed', {text: text, el: li, error: err.message});
        });
    }

    function grow(t) {
      t.style.height = 'auto';
      t.style.height = Math.min(t.scrollHeight + 2, 160) + 'px';
    }

    if (form && form.hasAttribute('data-ui-chat-send')) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var field = form.querySelector('textarea, input[type="text"]');
        var text = field ? field.value.trim() : '';
        if (text) send(text);
      });
    }
    if (form) form.addEventListener('input', function (e) { if (e.target.tagName === 'TEXTAREA') grow(e.target); });
    root.addEventListener('click', function (e) {
      var r = e.target.closest && e.target.closest('[data-ui-reply]');
      if (r && root.contains(r)) {
        e.preventDefault();
        var text = r.getAttribute('data-ui-reply') || r.textContent.trim();
        var field = form && form.querySelector('textarea, input[type="text"]');
        if (form && form.hasAttribute('data-ui-chat-send')) { send(text); return; }
        if (field) {
          field.value = text;
          if (form.requestSubmit) form.requestSubmit(); else form.submit();
          return;
        }
        fire('ui:reply', {text: text});
        return;
      }
      var f = e.target.closest && e.target.closest('.ui-msg.ui-msg-failed');
      if (f && f.uiRetry) { e.preventDefault(); f.uiRetry(); }
    });

    if (root.getAttribute('data-ui-chat-stream')) stream(root.getAttribute('data-ui-chat-stream'));
    // Leaving the page closes its stream (v0.12.1): a page kept in the back/forward cache
    // would hold its connection open, and a browser has 6 per host over HTTP/1.1, so a
    // few chats visited in a row left the app's own requests queued behind them. Back
    // on the page, the stream opens again and ui:chatreconnect fetches what it missed.
    function hide() {
      if (!source) return;
      source.close();
      source = null;
      paused = true;
    }
    function show(e) {
      if (!paused || !e.persisted || !document.contains(root)) return;
      paused = false;
      lost = true;
      stream(streamURL);
    }
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    if (!location.hash) {
      // a reload lands at the end too: the browser would put back the old
      // scroll position, which is short of the rows that came since (v0.9.2)
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      toEnd();
      // fonts and pictures that arrive later grow the page: still at the end once it has loaded
      if (document.readyState !== 'complete') window.addEventListener('load', toEnd);
    }

    root.uiChat = {add: add, typing: typing, item: item, delta: delta, done: done, sys: sys, stream: stream, send: send,
      close: function () {
        if (source) source.close();
        source = null;
        paused = false;
        window.removeEventListener('pagehide', hide);
        window.removeEventListener('pageshow', show);
        window.removeEventListener('scroll', track);
        window.removeEventListener('resize', keep);
        if (window.visualViewport) window.visualViewport.removeEventListener('resize', keep);
      }};
    return root.uiChat;
  }

  document.querySelectorAll('[data-ui-chat]').forEach(Chat);
  // A chat swapped in by trackerui.refresh keeps working; the one it replaced
  // closes its stream.
  document.addEventListener('ui:refreshed', function () {
    chats = chats.filter(function (c) { if (document.contains(c)) return true; c.uiChat.close(); return false; });
    document.querySelectorAll('[data-ui-chat]').forEach(Chat);
  });

  // ---- open on load -----------------------------------------------------------

  document.querySelectorAll('dialog[data-ui-open]').forEach(function (d) {
    if (d.showModal && !d.open) d.showModal();
  });

  // ---- passkeys --------------------------------------------------------------
  // The ceremony lives in ui-passkey.js, next to this file; only a page with a
  // passkey button pays for it.

  var selfSrc = document.currentScript && document.currentScript.src;
  if (selfSrc && document.querySelector('[data-ui-passkey]') && !(window.trackerui && window.trackerui.passkey) &&
      !document.querySelector('script[src*="ui-passkey.js"]')) {
    var ps = document.createElement('script');
    ps.src = selfSrc.replace(/ui\.js(?=\?|#|$)/, 'ui-passkey.js');
    document.head.appendChild(ps);
  }

  // Merged, not replaced: ui-passkey.js may have added to it first.
  var api = window.trackerui = window.trackerui || {};
  api.toast = toast;
  api.sort = Sort;
  api.expand = Expand;
  api.refresh = refresh;
  api.chat = Chat;
  api.linkify = linkify;
  api.linkRules = api.linkRules || [];
  api.snooze = function (trigger, pick) { openSnooze(trigger, pick || null); };
  // snoozePresets('2026-12-07T10:15', el) -> [{id, label, until, when}]: the menu for that wall clock.
  api.snoozePresets = function (now, el) { return snzPresets(snzWall(now) || snzNow(el), el || document.documentElement); };
})();
