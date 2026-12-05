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
//   [data-ui-deck]             the triage deck: one card at a time, swipe, keys, undo
//   ul[data-ui-sort=URL]       hold a row (or grab its [data-ui-sort-handle]) and drag it;
//                           on drop POSTs after=<id of the row above> (or before=<id below>)
//                           then fires ui:sorted; trackerui.sort(list) for a list swapped in later
//   dialog[data-ui-open]       a sheet the server wants open on load (?part=2, a form error)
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
      b.textContent = opts.undoLabel || 'Deshacer';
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

  // ---- load more ------------------------------------------------------------

  function parse(html) {
    return new DOMParser().parseFromString(html, 'text/html');
  }

  function fetchPage(url) {
    return fetch(url, {credentials: 'same-origin', headers: {'Accept': 'text/html'}})
      .then(function (r) {
        if (!r.ok) throw new Error(String(r.status));
        return r.text();
      }).then(parse);
  }

  function loadMore(link) {
    if (link.getAttribute('aria-busy') === 'true') return;
    var sel = link.getAttribute('data-ui-more');
    var target = document.querySelector(sel);
    if (!target) return;
    link.setAttribute('aria-busy', 'true');
    fetchPage(link.href).then(function (doc) {
      var from = doc.querySelector(sel);
      var added = [];
      if (from) {
        while (from.firstElementChild) added.push(target.appendChild(document.adoptNode(from.firstElementChild)));
      }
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
    }).catch(function () {
      link.removeAttribute('aria-busy');
      toast('No se pudo cargar más', {error: true});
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

  // ---- deck -----------------------------------------------------------------

  var THRESHOLD = 0.25;   // share of the card's width a drag must cover to count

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

  function Deck(root) {
    var stage = root.querySelector('[data-ui-deck-stage]');
    var empty = root.querySelector('[data-ui-deck-empty]');
    var more = root.querySelector('a[data-ui-deck-more]');
    // The count usually sits in the page head, outside the deck.
    var count = root.querySelector('[data-ui-deck-count]') || document.querySelector('[data-ui-deck-count]');
    var undoBtn = root.querySelector('[data-ui-deck-undo]');
    var history = [];
    var loading = false;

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
        if (i === 0) c.removeAttribute('aria-hidden'); else c.setAttribute('aria-hidden', 'true');
      });
      if (empty) empty.hidden = list.length > 0;
      if (count) {
        var n = parseInt(count.getAttribute('data-ui-total') || '', 10);
        count.textContent = isNaN(n) ? String(list.length) : String(Math.max(0, n));
      }
      if (undoBtn) undoBtn.disabled = history.length === 0;
      root.querySelectorAll('[data-ui-deck-action],[data-ui-deck-skip]').forEach(function (b) {
        b.disabled = list.length === 0;
      });
      if (list.length < 3) refill();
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

    function fly(el, dir) {
      el.classList.add('leaving');
      var gone = function () { if (el.parentNode) el.parentNode.removeChild(el); };
      if (reduceMotion || !dir) { gone(); return; }
      el.style.transition = 'transform .22s ease-out, opacity .22s ease-out';
      el.style.transform = 'translateX(' + (dir * 130) + '%) rotate(' + (dir * 14) + 'deg)';
      el.style.opacity = '0';
      setTimeout(gone, 240);
    }

    function putBack(el, atTop) {
      el.classList.remove('leaving');
      el.style.transition = '';
      el.style.opacity = '';
      if (atTop) stage.insertBefore(el, stage.querySelector('[data-ui-deck-card]'));
      else stage.appendChild(el);
    }

    // act decides the top card with one of the action buttons.
    function act(btn, dir) {
      var card = top();
      if (!card || btn.disabled) return;
      var id = card.getAttribute('data-ui-id');
      var url = fill(btn.getAttribute('data-ui-deck-action'), id);
      var undo = btn.getAttribute('data-ui-undo');
      var keep = card;
      fly(card, dir || parseInt(btn.getAttribute('data-ui-dir') || '0', 10));
      var entry = {el: keep, undo: undo ? fill(undo, id) : null, kind: 'action'};
      history.push(entry);
      bump(-1);
      draw();
      // The undo waits for this: an undo that reached the server first would undo nothing.
      entry.done = post(url).then(function () { return true; }, function () {
        var i = history.indexOf(entry);
        if (i >= 0) history.splice(i, 1);
        if (!entry.undone) {
          bump(1);
          putBack(keep, true);
          draw();
        }
        toast('No se pudo guardar. Probá de nuevo.', {error: true});
        return false;
      });
    }

    // skip sends the top card to the back. From a swipe it flies out first so
    // the gesture reads the same as an action.
    function skip(dir) {
      var card = top();
      if (!card) return;
      history.push({el: card, kind: 'skip'});
      if (dir && !reduceMotion && cards().length > 1) {
        card.classList.add('leaving');
        card.style.transition = 'transform .22s ease-out, opacity .22s ease-out';
        card.style.transform = 'translateX(' + (dir * 130) + '%) rotate(' + (dir * 14) + 'deg)';
        card.style.opacity = '0';
        draw();
        setTimeout(function () {
          if (card.classList.contains('leaving')) { putBack(card, false); draw(); }  // unless undone meanwhile
        }, 240);
        return;
      }
      stage.appendChild(card);
      draw();
    }

    function undo() {
      var entry = history.pop();
      if (!entry) return;
      if (entry.kind === 'skip') {
        putBack(entry.el, true);
        draw();
        return;
      }
      if (!entry.undo) { history.push(entry); toast('Esta acción no se puede deshacer'); return; }
      entry.undone = true;
      putBack(entry.el, true);
      bump(1);
      draw();
      entry.done.then(function (saved) {
        if (!saved) return;   // the action never happened: nothing to undo
        return post(entry.undo);
      }).catch(function () {
        toast('No se pudo deshacer', {error: true});
      });
    }

    // bySwipe is the button a swipe in that direction presses: an action, or
    // the skip button ("keep, next" with no request).
    function bySwipe(dir) {
      var side = dir > 0 ? 'right' : 'left';
      return root.querySelector('[data-ui-deck-action][data-ui-swipe="' + side + '"],[data-ui-deck-skip][data-ui-swipe="' + side + '"]');
    }

    function press(btn, dir) {
      if (btn.hasAttribute('data-ui-deck-skip')) skip(dir); else act(btn, dir);
    }

    // ---- drag: horizontal is ours, vertical scrolls the card (touch-action: pan-y)
    var drag = null;

    stage.addEventListener('pointerdown', function (e) {
      var card = top();
      if (!card || !card.contains(e.target) || e.button > 0) return;
      if (e.target.closest('a,button,input,select,textarea,summary')) return;
      drag = {card: card, x: e.clientX, y: e.clientY, dx: 0, id: e.pointerId, w: card.offsetWidth};
      card.style.transition = 'none';
    });

    stage.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dx = e.clientX - drag.x;
      if (Math.abs(drag.dx) < 6) return;
      if (!drag.captured) { try { drag.card.setPointerCapture(e.pointerId); } catch (_) {} drag.captured = true; }
      drag.card.style.transform = 'translateX(' + drag.dx + 'px) rotate(' + (drag.dx / drag.w * 10) + 'deg)';
      var lean = Math.abs(drag.dx) > drag.w * THRESHOLD ? (drag.dx > 0 ? 'right' : 'left') : '';
      if (lean && bySwipe(drag.dx)) drag.card.setAttribute('data-ui-lean', lean);
      else drag.card.removeAttribute('data-ui-lean');
    });

    function lift(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      var btn = !cancelled && Math.abs(d.dx) > d.w * THRESHOLD ? bySwipe(d.dx) : null;
      if (btn) { press(btn, d.dx > 0 ? 1 : -1); return; }
      d.card.style.transition = reduceMotion ? 'none' : 'transform .18s ease-out';
      d.card.style.transform = '';
      d.card.removeAttribute('data-ui-lean');
    }
    stage.addEventListener('pointerup', function (e) { lift(e, false); });
    stage.addEventListener('pointercancel', function (e) { lift(e, true); });

    // ---- buttons and keys
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || !root.contains(b)) return;
      if (b.hasAttribute('data-ui-deck-action')) { e.preventDefault(); act(b); }
      else if (b.hasAttribute('data-ui-deck-skip')) { e.preventDefault(); skip(); }
      else if (b.hasAttribute('data-ui-deck-undo')) { e.preventDefault(); undo(); }
    });

    var keyed = root.querySelectorAll('[data-ui-key]');
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || typing(document.activeElement) || modalOpen()) return;
      for (var i = 0; i < keyed.length; i++) {
        var keys = keyed[i].getAttribute('data-ui-key').split(/\s+/);
        if (keys.indexOf(e.key) === -1) continue;
        e.preventDefault();
        keyed[i].click();
        return;
      }
    });

    root.classList.add('ui-deck-ready');
    draw();
  }

  document.querySelectorAll('[data-ui-deck]').forEach(function (root) { Deck(root); });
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
        toast(err.message || 'No se pudo mover', {error: true});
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

  // ---- open on load -----------------------------------------------------------

  document.querySelectorAll('dialog[data-ui-open]').forEach(function (d) {
    if (d.showModal && !d.open) d.showModal();
  });

  window.trackerui = {toast: toast, sort: Sort};
})();
