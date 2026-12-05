// trackerui -- the passkey ceremony, one copy for every app.
//
// booktracker's passkey.js was copied into plants and gigs (strings
// translated), foodtracker wrote the same flow again, and 3d-models and
// videotracker each inlined a third. This is that script once. ui.js loads it
// from next to itself when a page has a [data-ui-passkey] button, so a page
// needs no <script> tag for it; the ui-signin and ui-tokens partials render
// the buttons.
//
//   button[data-ui-passkey="login"]     sign in with a passkey
//   button[data-ui-passkey="register"]  create one: the first owner on the
//                                       sign-in page, "add a passkey" when signed in
//     data-ui-passkey-begin=URL         the ceremony's begin endpoint (POST)
//     data-ui-passkey-finish=URL        its finish endpoint (POST)
//                                       (default /passkey/<kind>/begin|finish after the base)
//     data-ui-passkey-redirect=URL      where to go after (default: the server's "redirect", else /)
//     data-ui-passkey-error=ID          the line failures are written in (default: the
//                                       nearest .ui-form-error)
//     data-ui-busy=TEXT                 the button's text while the browser asks
//     data-ui-msg-cancel, -exists, -unsupported, -insecure   override a message
//   A submit button inside a form posts the form's fields as the begin body
//   (3d-models' one-time code).
//
//   trackerui.passkey(kind, {begin, finish, body}) -> Promise of the finish answer,
//   for a page that drives the ceremony itself (videotracker's lock).
//   The button fires ui:passkey (detail: {kind, result}) before it navigates;
//   preventDefault() keeps the page.
//
// The server speaks WebAuthn's JSON with binary fields as base64url, either
// bare ({publicKey}, go-webauthn's shape: booktracker and its copies) or
// wrapped ({ok, id, options: {publicKey}}: 3d-models, whose finish takes
// ?id=). A non-2xx answer or "ok": false fails with its "error". These helpers
// convert by hand rather than with parseCreationOptionsFromJSON, which older
// Safari lacks.
(function () {
  'use strict';

  var self = document.currentScript && document.currentScript.src;
  // The app's path prefix (WithBase, Layout.Base), from this script's own URL.
  var base = self ? new URL(self, location.href).pathname.replace(/\/static\/ui-passkey\.js$/, '') : '';

  var MSG = {
    es: {
      unsupported: 'Este navegador no admite passkeys.',
      insecure: 'Las passkeys necesitan https. Abrí esta página en su dirección https://.',
      cancelLogin: 'Se canceló, se agotó el tiempo o este dispositivo no tiene una passkey de esta app. ' +
        'Probá otra vez, o usá el dispositivo donde la creaste (el navegador suele ofrecer un QR para el móvil).',
      cancel: 'Cancelado o se agotó el tiempo. Probá otra vez.',
      exists: 'Este dispositivo ya tiene una passkey de esta app. Añadí una desde otro dispositivo o una llave de seguridad.',
      status: 'El servidor respondió {status}.'
    },
    en: {
      unsupported: 'This browser does not support passkeys.',
      insecure: 'Passkeys need https. Open this page at its https:// address.',
      cancelLogin: 'Sign-in was cancelled, timed out, or this device has no passkey for this app. ' +
        'Try again, or use the device where you created it (most browsers offer a QR code for a phone).',
      cancel: 'Cancelled or timed out. Try again when ready.',
      exists: 'This device already has a passkey for this app. Add one from another device or a security key.',
      status: 'The server answered {status}.'
    }
  };

  function lang(el) {
    var l = el && el.closest && el.closest('[lang]');
    return l && /^es/i.test(l.getAttribute('lang')) ? 'es' : 'en';
  }

  function msg(el, key) {
    var own = el && el.getAttribute && el.getAttribute('data-ui-msg-' + (key === 'cancelLogin' ? 'cancel' : key));
    return own || MSG[lang(el)][key];
  }

  function toBuf(s) {
    var pad = '===='.slice(0, (4 - (s.length % 4)) % 4);
    var bin = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  function toB64(buf) {
    var bytes = new Uint8Array(buf), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function post(url, body, el) {
    var init = {method: 'POST', credentials: 'same-origin', headers: {'Accept': 'application/json'}};
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    return fetch(url, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.ok === false) {
          var err = new Error(d.error || msg(el, 'status').replace('{status}', r.status));
          err.status = r.status;
          throw err;
        }
        return d;
      });
    });
  }

  // ceremony runs one registration or sign-in and resolves with the finish
  // answer.
  function ceremony(kind, opts, el) {
    opts = opts || {};
    var begin = opts.begin || base + '/passkey/' + kind + '/begin';
    var finish = opts.finish || base + '/passkey/' + kind + '/finish';
    var started;
    return post(begin, opts.body, el).then(function (d) {
      started = d;
      var pk = (d.options || d).publicKey;
      if (!pk) throw new Error('No publicKey in the answer from ' + begin);
      pk.challenge = toBuf(pk.challenge);
      var i, list;
      if (kind === 'register') {
        pk.user.id = toBuf(pk.user.id);
        list = pk.excludeCredentials || [];
        for (i = 0; i < list.length; i++) list[i].id = toBuf(list[i].id);
        return navigator.credentials.create({publicKey: pk});
      }
      list = pk.allowCredentials || [];
      for (i = 0; i < list.length; i++) list[i].id = toBuf(list[i].id);
      return navigator.credentials.get({publicKey: pk});
    }).then(function (cred) {
      var r = cred.response, response;
      if (kind === 'register') {
        response = {
          clientDataJSON: toB64(r.clientDataJSON),
          attestationObject: toB64(r.attestationObject),
          transports: r.getTransports ? r.getTransports() : []
        };
      } else {
        response = {
          clientDataJSON: toB64(r.clientDataJSON),
          authenticatorData: toB64(r.authenticatorData),
          signature: toB64(r.signature),
          userHandle: r.userHandle ? toB64(r.userHandle) : null
        };
      }
      var url = finish;
      if (started.id) url += (url.indexOf('?') < 0 ? '?' : '&') + 'id=' + encodeURIComponent(started.id);
      return post(url, {id: cred.id, rawId: toB64(cred.rawId), type: cred.type, response: response}, el);
    });
  }

  // The server's redirect is root-relative to the app, which may sit under a
  // prefix it does not know about (WithBase): put the prefix back.
  function within(to) {
    if (!to) return base + '/';
    if (to.charAt(0) !== '/' || to.charAt(1) === '/') return to;
    if (base && (to === base || to.indexOf(base + '/') === 0)) return to;
    return base + to;
  }

  function errorLine(btn) {
    var id = btn.getAttribute('data-ui-passkey-error');
    var el = id && document.getElementById(id);
    if (el) return el;
    var box = btn.closest('form, section, .ui-signin, .ui-access, .card') || document;
    return box.querySelector('.ui-form-error');
  }

  function say(line, text) {
    if (!line) { if (window.trackerui && window.trackerui.toast) window.trackerui.toast(text, {error: true}); return; }
    line.textContent = text;
    line.hidden = false;
  }

  function run(btn) {
    if (btn.disabled) return;
    var kind = btn.getAttribute('data-ui-passkey') === 'login' ? 'login' : 'register';
    var line = errorLine(btn);
    if (line) { line.hidden = true; line.textContent = ''; }
    if (!window.isSecureContext) return say(line, msg(btn, 'insecure'));
    if (!window.PublicKeyCredential || !navigator.credentials) return say(line, msg(btn, 'unsupported'));
    var body;
    var form = btn.type === 'submit' ? btn.form : null;
    if (form) {
      if (form.reportValidity && !form.reportValidity()) return;
      body = {};
      var fd = new FormData(form);
      fd.forEach(function (v, k) { body[k] = v; });
    }
    var label = btn.innerHTML;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    var busy = btn.getAttribute('data-ui-busy');
    if (busy) btn.textContent = busy;
    function idle() {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.innerHTML = label;
    }
    ceremony(kind, {
      begin: btn.getAttribute('data-ui-passkey-begin'),
      finish: btn.getAttribute('data-ui-passkey-finish'),
      body: body
    }, btn).then(function (out) {
      var ev = new CustomEvent('ui:passkey', {bubbles: true, cancelable: true, detail: {kind: kind, result: out}});
      if (!btn.dispatchEvent(ev)) { idle(); return; }
      var to = btn.getAttribute('data-ui-passkey-redirect');
      location.assign(to || within(out && out.redirect));
    }, function (err) {
      // NotAllowedError is a cancel, a timeout and a device with no matching
      // passkey alike (browsers do not tell them apart), so the message names
      // all three. InvalidStateError is this device already holding one of
      // the owner's passkeys (the server excludes them from a registration).
      if (err && err.name === 'NotAllowedError') say(line, msg(btn, kind === 'login' ? 'cancelLogin' : 'cancel'));
      else if (err && err.name === 'InvalidStateError') say(line, msg(btn, 'exists'));
      else say(line, (err && err.message) || String(err));
      idle();
    });
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-ui-passkey]');
    if (!btn || e.defaultPrevented) return;
    e.preventDefault();
    run(btn);
  });
  // Enter in a code field submits its form: run the form's passkey button.
  document.addEventListener('submit', function (e) {
    var btn = e.target.querySelector && e.target.querySelector('button[data-ui-passkey][type="submit"]');
    if (!btn) return;
    e.preventDefault();
    run(btn);
  });

  var t = window.trackerui = window.trackerui || {};
  t.passkey = function (kind, opts) { return ceremony(kind === 'login' ? 'login' : 'register', opts, document.body); };
})();
