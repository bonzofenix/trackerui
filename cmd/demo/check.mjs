// Browser check for static/ui.js: drives the demo through the Chrome DevTools
// Protocol (Node 22+, no packages). Run it after changing ui.js:
//
//   go run ./cmd/demo -addr 127.0.0.1:8199 &
//   chrome --headless=new --remote-debugging-port=9333 about:blank &
//   node cmd/demo/check.mjs "$(curl -s 127.0.0.1:9333/json/list | jq -r '.[] | select(.type=="page") | .webSocketDebuggerUrl' | head -1)"
//
// It expects the demo on 127.0.0.1:8199 and exits non-zero on any failure.
const ws = new WebSocket(process.argv[2]);
let id = 0;
const pending = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
};
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result.value;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`)); if (!ok) fails.push(name); };
const nav = async (url) => { await send('Page.enable'); await send('Page.navigate', { url }); await sleep(1200); };
const VK = { Enter: 13, Escape: 27, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, p: 80, f: 70, n: 78, i: 73, l: 76, s: 83, u: 85, '/': 191 };
const key = async (k, code, modifiers = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: code || k, windowsVirtualKeyCode: VK[k] || 0, modifiers }); await sleep(350); };
const topId = () => ev(`(document.querySelector('[data-ui-deck-card]:not(.leaving):not([hidden]):not(.behind)')||{}).getAttribute?.('data-ui-id')`);
const count = () => ev(`document.querySelector('[data-ui-deck-count]').textContent`);

await send('Emulation.setFocusEmulationEnabled', { enabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await nav('http://127.0.0.1:8199/triage');
check('deck starts on card 1', await topId(), '1');
check('undo disabled at start', await ev(`document.querySelector('[data-ui-deck-undo]').disabled`), true);
await ev(`document.querySelector('[data-ui-deck-action][data-ui-swipe=right]').click()`); await sleep(400);
check('keep advances to 2', await topId(), '2');
check('count drops to 59', await count(), '59');
await ev(`document.querySelector('[data-ui-deck-undo]').click()`); await sleep(400);
check('undo brings 1 back', await topId(), '1');
await sleep(900);
check('undo waits for its slow action', await ev(`fetch('/_posts').then(r=>r.json()).then(p=>p.filter(x=>x.startsWith('/items/1/')).join(' '))`), '/items/1/keep /items/1/unkeep');
check('count back to 60', await count(), '60');
await key('s', 'KeyS');
check('s skips to 2', await topId(), '2');
check('skipped card went to the back', await ev(`[...document.querySelectorAll('[data-ui-deck-card]')].pop().getAttribute('data-ui-id')`), '1');
await key('u', 'KeyU');
check('u undoes the skip', await topId(), '1');
await key('ArrowLeft');
check('ArrowLeft archives -> 2', await topId(), '2');

// swipe right with a mouse drag on the card
const box = await ev(`(()=>{const r=document.querySelector('[data-ui-deck-card]:not(.leaving):not([hidden]):not(.behind)').getBoundingClientRect();return [r.left+r.width/2, r.top+r.height/2, r.width]})()`);
const [x, y, w] = box;
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
for (let i = 1; i <= 10; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (w * 0.4 * i) / 10, y, button: 'left', buttons: 1 }); await sleep(16); }
check('dragging leans right', await ev(`document.querySelector('[data-ui-deck-card][data-ui-lean]')?.getAttribute('data-ui-lean')`), 'right');
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + w * 0.4, y, button: 'left', clickCount: 1 });
await sleep(400);
check('swipe right decides -> 3', await topId(), '3');

// short drag springs back
const b2 = await ev(`(()=>{const r=document.querySelector('[data-ui-deck-card]:not(.leaving):not([hidden]):not(.behind)').getBoundingClientRect();return [r.left+r.width/2, r.top+r.height/2]})()`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b2[0], y: b2[1], button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b2[0] - 30, y: b2[1], button: 'left', buttons: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b2[0] - 30, y: b2[1], button: 'left', clickCount: 1 });
await sleep(400);
check('short drag keeps card 3', await topId(), '3');

// a skip button with data-ui-swipe makes that swipe "keep, next" with no request
await ev(`(()=>{const k=document.querySelector('[data-ui-deck-action][data-ui-swipe=right]');k.removeAttribute('data-ui-swipe');k.id='keepbtn';document.querySelector('[data-ui-deck-skip]').setAttribute('data-ui-swipe','right');window.__posts=0;const f=window.fetch;window.fetch=function(u,o){if(o&&o.method==='POST')window.__posts++;return f.apply(this,arguments)}})()`);
const b3 = await ev(`(()=>{const r=document.querySelector('[data-ui-deck-card]:not(.leaving):not([hidden]):not(.behind)').getBoundingClientRect();return [r.left+r.width/2, r.top+r.height/2, r.width]})()`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b3[0], y: b3[1], button: 'left', clickCount: 1 });
for (let i = 1; i <= 10; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b3[0] + (b3[2] * 0.4 * i) / 10, y: b3[1], button: 'left', buttons: 1 }); await sleep(16); }
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b3[0] + b3[2] * 0.4, y: b3[1], button: 'left', clickCount: 1 });
await sleep(500);
check('swipe-to-skip moves 3 to the back', [await topId(), await ev(`[...document.querySelectorAll('[data-ui-deck-card]')].pop().getAttribute('data-ui-id')`)], ['4', '3']);
check('swipe-to-skip sends no request', await ev(`window.__posts`), 0);
await ev(`(()=>{document.querySelector('[data-ui-deck-skip]').removeAttribute('data-ui-swipe');document.getElementById('keepbtn').setAttribute('data-ui-swipe','right')})()`);

// drain the first page: refill must fetch page 2
for (let i = 0; i < 10; i++) await key('ArrowRight');
check('refill fetched page 2 (card 13 present)', await ev(`!!document.querySelector('[data-ui-deck-card][data-ui-id="13"]')`), true);

// list: load more appends on scroll
await nav('http://127.0.0.1:8199/');
check('list starts with >=12 (prefetch may add a page)', (await ev(`document.querySelectorAll('#items .ui-item').length`)) >= 12, true);
await ev(`(()=>{window.__loaded=[];document.addEventListener('ui:loaded',e=>window.__loaded.push({on:e.target.id,n:e.detail.nodes.length,rows:e.detail.nodes.every(x=>x.parentNode===e.target&&x.matches('li.ui-item')),more:e.detail.more}))})()`);
await ev(`window.scrollTo(0, document.body.scrollHeight)`); await sleep(1000);
const n = await ev(`document.querySelectorAll('#items .ui-item').length`);
check('scroll loaded more (>12)', n > 12, true);
await ev(`(async()=>{for(let i=0;i<8;i++){window.scrollTo(0,document.body.scrollHeight);await new Promise(r=>setTimeout(r,500))}})()`);
check('all 60 loaded', await ev(`document.querySelectorAll('#items .ui-item').length`), 60);
check('link removed at the end', await ev(`!!document.querySelector('a[data-ui-more]')`), false);
check('each appended page fires ui:loaded on the list with its new rows', await ev(`window.__loaded.length>0&&window.__loaded.every(x=>x.on==='items'&&x.n===12&&x.rows)`), true);
check('the last ui:loaded says there is no more', await ev(`window.__loaded[window.__loaded.length-1].more`), false);

// menu: opens, outside click closes, Escape closes
await ev(`document.querySelector('details.ui-menu summary').click()`);
check('menu opens', await ev(`document.querySelector('details.ui-menu').open`), true);
await ev(`document.body.click()`);
check('outside click closes menu', await ev(`document.querySelector('details.ui-menu').open`), false);

// item: sheet + enter-send + back
await nav('http://127.0.0.1:8199/items/3');
check('back link present', await ev(`document.querySelector('.topbar-back').getAttribute('href')`), '/');
await ev(`document.querySelector('[data-ui-sheet]').click()`); await sleep(200);
check('sheet opens', await ev(`document.getElementById('info').open`), true);
await key('Escape');
check('Escape closes sheet', await ev(`document.getElementById('info').open`), false);
await ev(`(()=>{window.__sub=0;const f=document.querySelector('form.ui-form');f.addEventListener('submit',e=>{e.preventDefault();window.__sub++});const t=document.querySelector('textarea');t.focus();t.value='hola'})()`);
await key('Enter');
check('Enter submits textarea form', await ev(`window.__sub`), 1);
await key('Enter', 'Enter', 8);
check('Shift+Enter does not submit', await ev(`window.__sub`), 1);

// sort: hold a row, drag it; a failed move puts it back; a locked row stays
await nav('http://127.0.0.1:8199/');
const order = () => ev(`[...document.querySelectorAll('#items > li')].slice(0,6).map(l=>l.dataset.uiId).join(',')`);
const rect = (n) => ev(`(()=>{const r=document.querySelector('#items > li[data-ui-id="${n}"] .ui-item-meta').getBoundingClientRect();return {x:r.left+20,y:r.top+r.height/2,h:document.querySelector('#items > li[data-ui-id="${n}"]').getBoundingClientRect().height}})()`);
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
const drag = async (n, rows, hold = 500) => {
  const r = await rect(n);
  await mouse('mousePressed', r.x, r.y); await sleep(hold);
  for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', r.x, r.y + (r.h * rows) * i / 10); await sleep(30); }
  await mouse('mouseReleased', r.x, r.y + r.h * rows); await sleep(600);
};
check('sort starts in order', await order(), '1,2,3,4,5,6');
await drag(1, 1.2);
check('drag 1 below 2', await order(), '2,1,3,4,5,6');
await drag(3, -1.2);
check('failed move puts 3 back', await order(), '2,1,3,4,5,6');
check('failed move toasts the server error', await ev(`[...document.querySelectorAll('.ui-toast')].map(t=>t.textContent).join('|').includes('No se puede mover la 3')`), true);
await drag(4, 1.2);
check('locked 5 does not swap with 4', await order(), '2,1,3,4,5,6');
await drag(2, 1.2);
check('a press inside data-ui-sort-ignore is not a drag', await order(), '2,1,3,4,5,6');
await drag(6, 1.2, 80);
check('a quick swipe does not lift a row', await order(), '2,1,3,4,5,6');
await nav('http://127.0.0.1:8199/items/1?info');
check('data-ui-open opens the sheet on load', await ev(`document.getElementById('info').open`), true);

// toast API
check('toast shows', await ev(`(trackerui.toast('hola'), document.querySelector('.ui-toast').textContent)`), 'hola');

// fonts: self-hosted, every weight the sheet uses loads, nothing from Google
await nav('http://127.0.0.1:8199/kit');
check('fonts load from the app', await ev(`document.fonts.ready.then(()=>Promise.all(['400 16px Barlow','600 16px Barlow','700 16px Barlow','600 16px "Barlow Condensed"','700 16px "Barlow Condensed"'].map(f=>document.fonts.load(f).then(l=>l.length>0)))).then(r=>r.every(Boolean))`), true);
check('no request leaves the app', await ev(`performance.getEntriesByType('resource').map(r=>new URL(r.name).host).filter(h=>h!==location.host).join(',')`), '');
check('buttons are condensed uppercase', await ev(`(()=>{const s=getComputedStyle(document.querySelector('.btn:not(.btn-sm)'));return s.textTransform+' '+s.fontFamily.split(',')[0]})()`), 'uppercase "Barlow Condensed"');

// ---- v0.5 ------------------------------------------------------------------

const posts = () => ev(`fetch('/_posts').then(r=>r.json()).then(p=>p.join(' '))`);
const TOP = `document.querySelector('[data-ui-deck-card]:not(.leaving):not([hidden]):not(.behind)')`;
const stamp = () => ev(`(()=>{const s=${TOP}.querySelector('.ui-deck-stamp');return s?[s.textContent,Math.round(+getComputedStyle(s).opacity*10)/10,s.dataset.uiSide]:null})()`);
// press on the top card at (fx, fy) of its box, move by (dx, dy) in steps, then (unless hold) release
const press = async (fx, fy, dx, dy, hold = false) => {
  const [x, y] = await ev(`(()=>{const r=${TOP}.getBoundingClientRect();return [r.left+r.width*${fx}, r.top+r.height*${fy}]})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 8; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + dx * i / 8, y: y + dy * i / 8, button: 'left', buttons: 1 }); await sleep(16); }
  const up = () => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y: y + dy, button: 'left', buttons: 0, clickCount: 1 });
  if (hold) return up;
  await up(); await sleep(400);
};
const cardSize = () => ev(`(()=>{const r=${TOP}.getBoundingClientRect();return [r.width, r.height]})()`);

// stamps on a v0.4 deck: no data-ui-stamp, so the button's aria-label, fading in with the drag
await nav('http://127.0.0.1:8199/triage');
let [cw, ch] = await cardSize();
let release = await press(0.5, 0.5, cw * 0.12, 0, true);
const half = await stamp();
check('a short drag right half-shows the keep stamp', [half[0], half[2], half[1] > 0.2 && half[1] < 0.8], ['Quedármela', 'right', true]);
await release(); await sleep(400);
check('the stamp fades out when the card springs back', [await topId(), (await stamp())[1]], ['1', 0]);
release = await press(0.5, 0.5, -cw * 0.4, 0, true);
check('past the threshold left the archive stamp is full', await stamp(), ['Archivar', 1, 'left']);
await release(); await sleep(400);
check('and the release archives 1', await topId(), '2');
check('keys are told to assistive tech and in the tooltip', await ev(`(()=>{const b=document.querySelector('[data-ui-swipe=right]');return [b.getAttribute('aria-keyshortcuts'), b.title]})()`), ['ArrowRight k', 'Quedármela (→, k)']);

// the photo deck: labelled buttons, a swipe up, the info panel, zoom
await nav('http://127.0.0.1:8199/deck');
check('labelled buttons show their word', await ev(`[...document.querySelectorAll('.ui-deck-actions .ui-deck-label')].map(l=>l.textContent).join(',')`), 'Archivar,Deshacer,Info,Favorita,Me gusta');
check('390: the five buttons share one row on screen', await ev(`(()=>{const r=[...document.querySelectorAll('.ui-deck-actions .ui-deck-btn')].map(b=>b.getBoundingClientRect());return r.every(x=>Math.abs(x.top-r[0].top)<1&&x.left>=0&&x.right<=innerWidth&&x.height>=44)})()`), true);
// v0.11: the deck's buttons are the page's buttons: .btn-sm's face, the 8px
// radius, the one neutral border, no fill; the meaning is the text colour.
const deckLook = `[...document.querySelectorAll('.ui-deck-actions .ui-deck-btn')].map(b=>{const s=getComputedStyle(b);return [s.borderRadius,s.borderTopColor,s.backgroundColor,s.fontFamily.split(',')[0],s.fontWeight].join(' ')})`;
const ghost = `(()=>{const b=document.createElement('button');b.className='btn btn-sm btn-ghost';document.body.append(b);const s=getComputedStyle(b);const r=[s.borderRadius,s.borderTopColor,s.backgroundColor,s.fontFamily.split(',')[0],s.fontWeight].join(' ');b.remove();return r})()`;
const ghostLook = await ev(ghost);
check('the deck buttons have .btn-sm.btn-ghost\'s radius, border, fill and face', [...new Set(await ev(deckLook))], [ghostLook]);
check('the meaning is the text colour: no red, ok green, accent violet, minor muted', await ev(`['no','yes','accent','minor'].map(c=>getComputedStyle(document.querySelector('.ui-deck-btn.'+c)).color)`),
  ['rgb(239, 68, 68)', 'rgb(34, 197, 94)', 'rgb(167, 139, 250)', 'rgb(154, 154, 181)']);
check('390, five buttons: the words do not fit beside the icons, so they go under them, whole', await ev(`(()=>{const a=document.querySelector('.ui-deck-actions');return [a.classList.contains('ui-deck-tight'), getComputedStyle(a.querySelector('.ui-deck-btn')).flexDirection, [...a.querySelectorAll('.ui-deck-label')].every(l=>l.scrollWidth<=l.clientWidth+1)]})()`), [true, 'column', true]);
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); await sleep(300);
check('1280: the word sits beside its icon in a 44px button, as on .btn', await ev(`(()=>{const a=document.querySelector('.ui-deck-actions');const b=[...a.querySelectorAll('.ui-deck-btn')];return [a.classList.contains('ui-deck-tight'), b.every(x=>getComputedStyle(x).flexDirection==='row'&&Math.round(x.getBoundingClientRect().height)===44)]})()`), [false, true]);
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(300);
check('back at 390 the row is tight again', await ev(`document.querySelector('.ui-deck-actions').classList.contains('ui-deck-tight')`), true);
[cw, ch] = await cardSize();
release = await press(0.5, 0.6, 0, -ch * 0.4, true);
check('a drag up shows the stamp of the up action', await stamp(), ['Favorita', 1, 'up']);
check('and leans up', await ev(`${TOP}.dataset.uiLean`), 'up');
await release(); await sleep(400);
check('swipe up decides with the third action -> 2', await topId(), '2');
await key('u', 'KeyU'); await sleep(300);
check('undo brings 1 back', await topId(), '1');
await key('ArrowUp'); await sleep(300);
check('ArrowUp is the third action too -> 2', await topId(), '2');
await key('u', 'KeyU'); await sleep(500);
check('fav and unfav reached the server in order', (await posts()).match(/\/items\/1\/(un)?fav/g).join(' '), '/items/1/fav /items/1/unfav /items/1/fav /items/1/unfav');

await key('i', 'KeyI');
const info = () => ev(`(()=>{const p=document.querySelector('[data-ui-deck-info-panel]');return p&&!p.hidden?p.querySelector('h3').textContent:null})()`);
check('i opens the info panel on the top card', await info(), 'Cosa número 1');
check('the info button says it is open', await ev(`document.querySelector('button[data-ui-deck-info]').getAttribute('aria-expanded')`), 'true');
await key('ArrowRight'); await sleep(300);
check('the panel follows the next card', await info(), 'Cosa número 2');
await press(0.5, 0.15, cw * 0.4, 0);
check('a swipe on the card above the panel still decides -> 3', await topId(), '3');
check('and the panel stays open, on 3', await info(), 'Cosa número 3');
await press(0.5, 0.15, 0, 0);
check('a tap on the card closes the panel', await info(), null);
check('that tap did not zoom', await ev(`${TOP}.classList.contains('ui-zoomed')`), false);
await key('i', 'KeyI'); await key('Escape');
check('Escape closes the panel', await info(), null);

await press(0.3, 0.3, 0, 0);
check('a tap zooms the picture', await ev(`[${TOP}.classList.contains('ui-zoomed'), ${TOP}.querySelector('img').style.transform.includes('scale(2.5)')]`), [true, true]);
const before = await ev(`${TOP}.querySelector('img').style.transform`);
await press(0.5, 0.5, 80, 0);
check('a drag on a zoomed picture pans it, not the card', [await topId(), (await ev(`${TOP}.querySelector('img').style.transform`)) !== before], ['3', true]);
await press(0.5, 0.5, 0, 0);
check('a tap fits it again', await ev(`[${TOP}.classList.contains('ui-zoomed'), ${TOP}.querySelector('img').style.transform]`), [false, '']);
check('the photo deck has no search box', await ev(`!!document.querySelector('form[data-ui-search]')`), false);

// load more: a failed page says so, and the link is the retry
await nav('http://127.0.0.1:8199/');
await ev(`window.__err=[];document.addEventListener('ui:loaderror',e=>window.__err.push(e.detail.status))`);
const more = () => ev(`(()=>{const l=document.querySelector('a[data-ui-more]');return [l.textContent, l.hasAttribute('data-ui-error')]})()`);
await ev(`(()=>{const l=document.querySelector('a[data-ui-more]');window.__next=l.getAttribute('href');l.href='/_expired';l.click()})()`); await sleep(600);
check('a 401 shows a muted retry link instead of stopping', await more(), ['No se pudo cargar más · reintentar', true]);
await ev(`(()=>{const l=document.querySelector('a[data-ui-more]');l.href='/_relogin';l.click()})()`); await sleep(600);
check('so does a redirect to a page without the list (sign-in)', (await more())[1], true);
check('each failure fires ui:loaderror with the status', await ev(`window.__err`), [401, 401]);
const rows0 = await ev(`document.querySelectorAll('#items .ui-item').length`);
await ev(`(()=>{const l=document.querySelector('a[data-ui-more]');l.href=window.__next;l.click()})()`); await sleep(900);
check('the retry loads the page and the link reads as before', [(await ev(`document.querySelectorAll('#items .ui-item').length`)) > rows0, ...(await more())], [true, 'Más', false]);

// the top-bar search: 390px with the back arrow, wordmark, nav, search and account menu
await nav('http://127.0.0.1:8199/items/3');
check('390: nothing overflows the page', await ev(`document.documentElement.scrollWidth <= innerWidth`), true);
check('390: back, wordmark, search and menu are whole and on screen', await ev(`['.topbar-back','.brand','.ui-search-top','.ui-menu summary'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return r.width>20&&r.left>=0&&r.right<=innerWidth}).join()`), 'true,true,true,true');
check('390: the search rests as a 44px magnifier', await ev(`Math.round(document.querySelector('.ui-search-top input').getBoundingClientRect().width)`), 44);
await key('/', 'Slash');
check('/ focuses the search', await ev(`document.activeElement.matches('form[data-ui-search] input')`), true);
check('390: open, it takes the bar', await ev(`document.querySelector('.ui-search-top input').getBoundingClientRect().width >= innerWidth - 40`), true);
await send('Input.insertText', { text: 'hola' });
await key('Escape');
check('Escape clears the query', await ev(`[document.activeElement.matches('form[data-ui-search] input'), document.querySelector('.ui-search-top input').value]`), [true, '']);
await key('Escape');
check('a second Escape leaves the box', await ev(`document.activeElement.matches('form[data-ui-search] input')`), false);
await ev(`document.querySelector('textarea').focus()`);
await key('/', 'Slash');
check('/ in a field types, it does not jump', await ev(`document.activeElement.tagName`), 'TEXTAREA');
await ev(`document.activeElement.blur()`);
await key('/', 'Slash');
await send('Input.insertText', { text: '7' });
for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined });
await sleep(1200);
check('Enter searches', await ev(`[location.pathname + location.search, [...document.querySelectorAll('.ui-item-title')].every(t=>t.textContent.includes('7')), document.querySelector('.ui-search-top input').value]`), ['/?q=7', true, '7']);
check('a query in the folded box tints its magnifier', await ev(`getComputedStyle(document.querySelector('.ui-search-top .ui-icon')).color`), 'rgb(167, 139, 250)');

await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await nav('http://127.0.0.1:8199/');
check('1280: the box sits after the nav, before the menu', await ev(`(()=>{const n=document.querySelector('.topbar nav').getBoundingClientRect(),s=document.querySelector('.ui-search-top').getBoundingClientRect(),m=document.querySelector('.ui-menu').getBoundingClientRect();return n.right<s.left&&s.right<=m.left&&s.width>=200})()`), true);
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

// a compact .btn-sm keeps 32px on a touch screen but takes taps 44px tall
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
await nav('http://127.0.0.1:8199/kit');
check('.btn-sm stays 32px on touch', await ev(`Math.round(document.querySelector('.btn-sm').getBoundingClientRect().height)`), 32);
check('.btn-sm takes a tap 6px above and below it', await ev(`(()=>{const b=document.querySelector('.btn-sm'),r=b.getBoundingClientRect(),x=r.left+r.width/2;return [r.top-6,r.bottom+5].every(y=>b.contains(document.elementFromPoint(x,y)))})()`), true);

// ---- v0.6 ------------------------------------------------------------------

await send('Emulation.setTouchEmulationEnabled', { enabled: false });
await send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

// confirm: a form, a submit button over its form, {count}; cancelled submits go nowhere
await nav('http://127.0.0.1:8199/kit');
await ev(`window.__asked=[];window.__answer=false;window.confirm=m=>{window.__asked.push(m);return window.__answer}`);
await ev(`document.querySelector('#k-confirm button').click()`); await sleep(500);
check('data-ui-confirm on a form asks its text', await ev(`window.__asked`), ['¿Borrar la cosa 9?']);
check('a cancelled confirm does not submit', await ev(`location.pathname`), '/kit');
await ev(`document.querySelector('#k-count button').click()`); await sleep(400);
check('a button wins over its form; {count} is the checked ids', await ev(`window.__asked[1]`), '¿Archivar 2 cosas?');
await ev(`window.__answer=true;document.querySelector('#k-confirm button').click()`); await sleep(1200);
check('a confirmed submit posts', [(await posts()).includes('/items/9/delete'), await ev(`location.pathname`)], [true, '/']);

// copy: the clipboard gets the value, the button says so and comes back
await send('Browser.grantPermissions', { origin: 'http://127.0.0.1:8199', permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
await nav('http://127.0.0.1:8199/kit');
await ev(`document.querySelector('[data-ui-copy="#k-secret"]').click()`); await sleep(300);
const copyBtn = `document.querySelector('[data-ui-copy="#k-secret"]')`;
check('data-ui-copy says Copiado on the button, icon kept', await ev(`[${copyBtn}.textContent.trim(), ${copyBtn}.hasAttribute('data-ui-copied'), !!${copyBtn}.querySelector('svg')]`), ['Copiado', true, true]);
check('the clipboard holds the value', await ev(`navigator.clipboard.readText().catch(e=>'ERR '+e.name)`), 'demo_8f3k2Lq9xP0aZr7TbW1yVnC4mE6sD5uH');
await sleep(1600);
check('the button reads Copiar again', await ev(`[${copyBtn}.textContent.trim(), ${copyBtn}.hasAttribute('data-ui-copied')]`), ['Copiar', false]);
await ev(`document.querySelector('[data-ui-copy-text]').click()`); await sleep(300);
check('an icon-only copy toasts', await ev(`[...document.querySelectorAll('.ui-toast')].map(t=>t.textContent).includes('Copiado')`), true);
check('data-ui-copy-text copies the literal', await ev(`navigator.clipboard.readText()`), 'https://demo.example/items/1');

// dropdowns: one look, the trackerui chevron, the inputs' size
const sel = (q) => ev(`(()=>{const s=getComputedStyle(document.querySelector('${q}'));return [s.appearance, s.backgroundImage.startsWith('linear-gradient'), s.paddingRight, Math.round(document.querySelector('${q}').getBoundingClientRect().height)]})()`);
check('select: no native arrow, the chevron, 44px like an input', await sel('#k-kind'), ['none', true, '36px', 44]);
check('select in .ui-search: the same', await sel('.ui-search select'), ['none', true, '36px', 44]);
check('a disabled select is dimmed', await ev(`getComputedStyle(document.querySelector('#k-off')).opacity`), '0.5');
check('options are dark', await ev(`getComputedStyle(document.querySelector('#k-kind option')).backgroundColor`), 'rgb(28, 28, 43)');
check('an inline-edit select shows no chevron at rest', await ev(`getComputedStyle(document.querySelector('select.ui-inline-edit')).backgroundImage`), 'none');
check('390: the kit does not overflow', await ev(`document.documentElement.scrollWidth <= innerWidth`), true);

// menus: arrows walk the items; a word summary carries a chevron that turns
await ev(`(()=>{const s=document.querySelector('#k-menu-word summary');s.focus();s.click()})()`); await sleep(200);
check('the summary opens a menu', await ev(`document.querySelector('#k-menu-word').open`), true);
await key('ArrowDown', 'ArrowDown'); await key('ArrowDown', 'ArrowDown');
check('ArrowDown walks the items', await ev(`document.activeElement.textContent`), 'Nombre');
await key('ArrowDown', 'ArrowDown');
check('and wraps', await ev(`document.activeElement.textContent`), 'Recientes');
check('a word summary has the chevron', await ev(`getComputedStyle(document.querySelector('#k-menu-word summary'),'::after').transform !== 'none'`), true);
await key('Escape');
check('Escape closes and returns focus', await ev(`[document.querySelector('#k-menu-word').open, document.activeElement.tagName]`), [false, 'SUMMARY']);

// the account menu from Layout.Account
await nav('http://127.0.0.1:8199/tokens');
check('the layout renders the account menu', await ev(`(()=>{const m=document.querySelector('.topbar .slot details.ui-account');return [m.querySelector('summary').getAttribute('aria-label'), m.querySelector('.ui-menu-head').textContent, m.querySelector('a[aria-current=page]').textContent, m.querySelector('form').getAttribute('action')]})()`), ['Menú', 'alan@example.com', 'Acceso y tokens', '/logout']);
check('the top-bar menu is ☰ (menu), the address only inside it', await ev(`(()=>{const s=document.querySelector('.ui-account summary');return [s.querySelector('path').getAttribute('d'), s.textContent.trim(), document.querySelector('.ui-account .ui-menu-items > :first-child').className]})()`), ['M4 6h16', '', 'ui-menu-head']);
check('<html lang> is Layout.Lang', await ev(`document.documentElement.lang`), 'es');

// tokens: mint shows the secret once, copy beside it; revoke asks first
check('390: the tokens table fits', await ev(`document.documentElement.scrollWidth <= innerWidth`), true);
await ev(`document.querySelector('#ui-token-label').value='nuevo-bot';document.querySelector('.ui-inline-form').requestSubmit()`); await sleep(1200);
check('mint shows the secret once, with Copiar', await ev(`[document.querySelector('.ui-secret').textContent.startsWith('demo_'), document.querySelector('.ui-reveal [data-ui-copy="#ui-new-token"]').textContent.trim()]`), [true, 'Copiar']);
check('the new token is listed', await ev(`document.querySelector('.ui-tokens tbody td').textContent`), 'nuevo-bot');
await nav('http://127.0.0.1:8199/tokens');
check('a reload does not show it again', await ev(`!!document.querySelector('.ui-secret, .ui-reveal')`), false);
await ev(`window.__asked=[];window.__answer=false;window.confirm=m=>{window.__asked.push(m);return window.__answer}`);
await ev(`document.querySelector('.ui-tokens tbody tr button').click()`); await sleep(500);
check('revoke asks with the label', await ev(`window.__asked`), ['¿Revocar nuevo-bot? Lo que lo use deja de funcionar ya.']);
await ev(`window.__answer=true;document.querySelector('.ui-tokens tbody tr button').click()`); await sleep(1200);
check('a confirmed revoke marks the row', await ev(`document.querySelector('.ui-tokens tbody tr').className`), 'ui-revoked');

// sign-in under a path prefix (WithBase): endpoints, script and styles carry it
await nav('http://127.0.0.1:8199/sub/login');
check('/sub: the passkey button carries prefixed endpoints', await ev(`(()=>{const b=document.querySelector('[data-ui-passkey]');return [b.dataset.uiPasskey, b.dataset.uiPasskeyBegin, b.dataset.uiPasskeyFinish]})()`), ['login', '/sub/passkey/login/begin', '/sub/passkey/login/finish']);
check('/sub: ui.js loaded ui-passkey.js from next to itself', await ev(`[[...document.scripts].map(s=>new URL(s.src||location.href).pathname).filter(p=>p.endsWith('ui-passkey.js')).join(), typeof trackerui.passkey]`), ['/sub/static/ui-passkey.js', 'function']);
check('/sub: styled (the sheet loads under the prefix)', await ev(`getComputedStyle(document.querySelector('.ui-signin')).textAlign`), 'center');
check('the sign-in page has no account menu', await ev(`!!document.querySelector('.ui-account')`), false);

// the error line: a server that refuses, then the button is back
await nav('http://127.0.0.1:8199/login');
await ev(`document.querySelector('[data-ui-passkey]').dataset.uiPasskeyBegin='/passkey/refuse/begin';document.querySelector('[data-ui-passkey]').click()`); await sleep(800);
check('a refused begin writes its error in the line', await ev(`(()=>{const e=document.getElementById('ui-signin-error');return [e.hidden, e.textContent]})()`), [false, 'Todavía no hay ninguna passkey. Recargá para crear una.']);
check('and the button is back as it was', await ev(`(()=>{const b=document.querySelector('[data-ui-passkey]');return [b.disabled, b.textContent.trim(), !!b.querySelector('svg')]})()`), [false, 'Entrar con passkey', true]);

// the google slot
await nav('http://127.0.0.1:8199/login?google');
check('Google sign-in is a white link to the app\'s route', await ev(`(()=>{const g=document.querySelector('.ui-signin a.btn-google');return [g.getAttribute('href'), getComputedStyle(g).backgroundColor, !!document.querySelector('[data-ui-passkey]')]})()`), ['/auth/google', 'rgb(255, 255, 255)', false]);

// the ceremonies, with a virtual authenticator (WebAuthn needs a domain: localhost)
await send('WebAuthn.enable');
await send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
const cers = () => ev(`fetch('/_ceremonies').then(r=>r.json())`);
await nav('http://localhost:8199/login?new');
check('first visit: Crear passkey, with the owner line', await ev(`[document.querySelector('[data-ui-passkey]').dataset.uiPasskey, document.querySelector('[data-ui-passkey]').textContent.trim(), document.querySelector('.ui-signin p.muted').textContent]`), ['register', 'Crear passkey', 'Todavía no hay dueño. Creá una passkey para serlo.']);
await ev(`document.querySelector('[data-ui-passkey]').click()`); await sleep(2500);
check('registering lands where the server says', await ev(`location.pathname`), '/kit');
let c = await cers();
check('register posts go-webauthn\'s shapes', c.slice(-2), ['/passkey/register/begin ', '/passkey/register/finish id,rawId,response,response.attestationObject,response.clientDataJSON,response.transports,type']);
await nav('http://localhost:8199/sub/login');
await ev(`document.querySelector('[data-ui-passkey]').click()`); await sleep(2500);
check('/sub: signing in keeps the prefix on the server\'s redirect', await ev(`location.pathname`), '/sub/kit');
c = await cers();
check('sign-in posts an assertion', c.slice(-1), ['/passkey/login/finish id,rawId,response,response.authenticatorData,response.clientDataJSON,response.signature,response.userHandle,type']);

// 3d-models' shape: a one-time code in the begin body, {ok,id,options}, ?id= on finish
await nav('http://localhost:8199/login?code');
await ev(`document.querySelector('#ui-signin-code').value='NOPE-0000'`);
await ev(`document.querySelector('.ui-signin-code').requestSubmit()`); await sleep(800);
check('a wrong code: the server\'s error, no navigation', await ev(`[document.getElementById('ui-signin-error').textContent, location.pathname]`), ['código inválido o vencido', '/login']);
await ev(`document.querySelector('#ui-signin-code').value='ABCD-1234'`);
await ev(`document.querySelector('.ui-signin-code button').click()`); await sleep(2500);
c = await cers();
check('the code goes in the begin body, the id on finish', [c.slice(-2)[0], c.slice(-1)[0].split(' ')[0], await ev(`location.pathname`)], ['/auth/register/begin code,code=ABCD-1234', '/auth/register/finish?id=c1', '/kit']);

// icon nav (tangotracker's): six icons, the initials, search and account fit a 390px phone
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }, { name: 'hover', value: 'none' }] });
const fits = (sels) => ev(`(()=>{const nav=document.querySelector('.topbar nav');const out=[];for(const s of ${JSON.stringify(sels)})for(const el of document.querySelectorAll(s)){const r=el.getBoundingClientRect();out.push(r.width>=20&&r.left>=0&&r.right<=innerWidth+0.5)};return [out.every(Boolean), out.length, nav.scrollWidth<=nav.clientWidth, document.documentElement.scrollWidth<=innerWidth]})()`);
await nav('http://127.0.0.1:8199/?nav=icons');
check('icon nav: each item is its icon, named by its label', await ev(`[...document.querySelectorAll('.topbar nav a')].map(a=>[a.getAttribute('aria-label'), a.title, !!a.querySelector('svg.ui-icon'), a.textContent.trim()].join('|')).slice(0,2)`), ['Lista|Lista|true|', 'Repasar|Repasar|true|']);
check('icon nav: the current page is marked', await ev(`document.querySelector('.topbar nav a[aria-current=page]').getAttribute('aria-label')`), 'Lista');
check('390 icon nav: initials, six icons, search and menu all on screen, nothing scrolls', await fits(['.brand', '.topbar nav a', '.ui-search-top', '.ui-account summary']), [true, 9, true, true]);
check('390 icon nav: the wordmark stays the link\'s name', await ev(`[document.querySelector('.brand').textContent.replace(/\s+/g,''), getComputedStyle(document.querySelector('.ui-brand-full')).position]`), ['DEMOTRACKERDT', 'absolute']);
check('390 icon nav: icons are 34px wide, 44px tall; the initials a 44px-tall link', await ev(`(()=>{const r=document.querySelector('.topbar nav a').getBoundingClientRect(),b=document.querySelector('.brand').getBoundingClientRect();return [Math.round(r.width), Math.round(r.height), Math.round(b.height)]})()`), [34, 44, 44]);
await nav('http://127.0.0.1:8199/items/3');
check('390 icon nav on a detail page: the back arrow takes the wordmark\'s place', await ev(`getComputedStyle(document.querySelector('.brand')).display`), 'none');
check('390 icon nav: back, six icons, search and menu fit', await fits(['.topbar-back', '.topbar nav a', '.ui-search-top', '.ui-account summary']), [true, 9, true, true]);
check('a touch screen: the back arrow and ☰ are 44px', await ev(`['.topbar-back','.ui-account summary'].map(s=>Math.round(document.querySelector(s).getBoundingClientRect().width))`), [44, 44]);
await send('Emulation.setEmulatedMedia', { features: [] });
await send('Emulation.setTouchEmulationEnabled', { enabled: false });
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await nav('http://127.0.0.1:8199/kit');
check('1280 icon nav: the full wordmark and the icons', await ev(`[getComputedStyle(document.querySelector('.ui-brand-short')).display, getComputedStyle(document.querySelector('.ui-brand-full')).position, document.querySelectorAll('.topbar nav a.ui-nav-icon').length]`), ['none', 'static', 6]);
await nav('http://127.0.0.1:8199/?nav=text');
check('text nav is the default (no icons, no initials)', await ev(`[!!document.querySelector('.ui-nav-icons, .ui-brand-short, .topbar nav svg'), document.querySelector('.topbar nav a').textContent]`), [false, 'Lista']);

// page language: the layout's own words follow Layout.Lang
await nav('http://127.0.0.1:8199/items/3');
check('lang es: skip link and back arrow in Spanish', await ev(`[document.querySelector('.skip-link').textContent, document.querySelector('.topbar-back').getAttribute('aria-label')]`), ['Saltar al contenido', 'Volver']);

// deck actions with a JSON body, and a 409 that asks first
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await nav('http://127.0.0.1:8199/triage');
const snoozes = () => ev(`fetch('/_snoozes').then(r=>r.json())`);
const n0 = (await snoozes()).length;
await ev(`window.__asked=[];window.__answer=false;window.confirm=m=>{window.__asked.push(m);return window.__answer};${TOP}.setAttribute('data-ui-body','{"from":"deck"}')`);
const first = await topId();
await key('p', 'KeyP'); await sleep(900);
let sn = await snoozes();
check('a data-ui-body action posts JSON, the card\'s body merged with the button\'s ({id} filled)', sn[n0], `${first} application/json {"from":"deck","until":"mañana","id":"${first}"}`);
check('a 409 {confirm} asks with its text', await ev(`window.__asked`), ['¿Seguro? Vence en 45 días']);
check('cancelled: the card is back on top, no error toast', [await topId(), await ev(`[...document.querySelectorAll('.ui-toast-error')].length`)], [first, 0]);
await ev(`window.__answer=true`);
await key('p', 'KeyP'); await sleep(1200);
sn = await snoozes();
check('confirmed: sent again with confirm: true, and the deck moves on', [sn[sn.length - 1], (await topId()) !== first], [`${first} application/json {"from":"deck","until":"mañana","id":"${first}","confirm":true}`, true]);
// ==== v0.7 ====
const phone = async () => { await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true }); };
const desk = async () => { await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); };
const noScroll = () => ev(`document.documentElement.scrollWidth <= innerWidth`);
const inView = (sels) => ev(`(()=>{const out=[];for(const s of ${JSON.stringify(sels)})for(const el of document.querySelectorAll(s)){const r=el.getBoundingClientRect();out.push(r.width>=14&&r.left>=-0.5&&r.right<=innerWidth+0.5)};return [out.length, out.every(Boolean)]})()`);

await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
// -- top bar: NavMode wrap / icons, Brand.Short
await phone();
await nav('http://127.0.0.1:8199/kit?navmode=wrap');
check('390 wrap: brand initials ("DT"), nav on a second row, every tab on screen, no sideways scroll', await ev(`(()=>{const b=document.querySelector('.brand').getBoundingClientRect(),n=document.querySelector('.topbar nav').getBoundingClientRect();return [getComputedStyle(document.querySelector('.ui-brand-short')).display !== 'none', n.top>=b.bottom-1, getComputedStyle(document.querySelector('.topbar nav')).overflowX]})()`), [true, true, 'visible']);
check('390 wrap: all seven tabs visible and inside the bar', await inView(['.topbar nav a']), [7, true]);
check('390 wrap: menu and search stay on the first row', await ev(`(()=>{const b=document.querySelector('.brand').getBoundingClientRect(),m=document.querySelector('.ui-account summary').getBoundingClientRect();return Math.abs(m.top+m.height/2-(b.top+b.height/2))<30})()`), true);
check('390 wrap: page does not scroll sideways', await noScroll(), true);
check('390 wrap: the tabs are text with the current one marked', await ev(`[document.querySelector('.topbar nav svg'), document.querySelector('.topbar nav a[aria-current=page]').textContent.trim()]`), [null, 'Kit']);
await nav('http://127.0.0.1:8199/kit?navmode=icons');
check('390 icons: the label is hidden but is the link\'s name; icons only', await ev(`(()=>{const a=document.querySelector('.topbar nav a');return [a.getBoundingClientRect().width<=44, getComputedStyle(a.querySelector('.ui-nav-label')).position, a.textContent.trim(), !!a.querySelector('svg')]})()`), [true, 'absolute', 'Lista', true]);
check('390 icons: seven icons, initials, search and menu on screen', await inView(['.brand', '.topbar nav a', '.ui-search-top', '.ui-account summary']), [10, true]);
check('390 icons: page does not scroll sideways', await noScroll(), true);
await nav('http://127.0.0.1:8199/kit?navmode=scroll&short=1');
check('390 scroll: the short brand shows, the nav scrolls inside its own box', await ev(`(()=>{const n=document.querySelector('.topbar nav');return [getComputedStyle(document.querySelector('.ui-brand-short')).display !== 'none', getComputedStyle(n).overflowX, document.documentElement.scrollWidth<=innerWidth]})()`), [true, 'auto', true]);
await desk();
await nav('http://127.0.0.1:8199/kit?navmode=icons');
check('1280 icons: icon and label side by side, the full wordmark', await ev(`(()=>{const a=document.querySelector('.topbar nav a'),l=a.querySelector('.ui-nav-label').getBoundingClientRect();return [l.width>20, getComputedStyle(document.querySelector('.ui-brand-short')).display, getComputedStyle(document.querySelector('.ui-brand-full')).position]})()`), [true, 'none', 'static']);
await nav('http://127.0.0.1:8199/kit?navmode=wrap');
check('1280 wrap: one row, the full wordmark, the nav beside it', await ev(`(()=>{const b=document.querySelector('.brand').getBoundingClientRect(),n=document.querySelector('.topbar nav').getBoundingClientRect();return [Math.abs(n.top-b.top)<30, getComputedStyle(document.querySelector('.ui-brand-short')).display]})()`), [true, 'none']);
await nav('http://127.0.0.1:8199/kit?navmode=none');
// ==== end v0.7 topbar ====

// -- row that opens in place
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/expand');
  const rows = `document.querySelectorAll('#rows > li')`;
  await ev(`window.__ev=[];for(const t of ['ui:expanded','ui:collapsed'])document.addEventListener(t,e=>window.__ev.push(t+':'+e.detail.id+':'+(e.detail.panel&&e.detail.panel.children.length)))`);
  await ev(`document.querySelector('#rows > li:nth-child(1) .ui-item-main').click()`); await sleep(500);
  check(label + ' expand: a tap on the row mounts the detail in a panel, the row is open', await ev(`(()=>{const li=document.querySelector('#rows > li[data-ui-id="1"]');return [li.classList.contains('ui-open'), li.querySelector('.ui-item-panel [data-demo-detail]')!==null, li.querySelector('a.ui-item-title').getAttribute('aria-expanded'), document.querySelector('.ui-item-panel').hasAttribute('data-ui-sort-ignore')]})()`), [true, true, 'true', true]);
  check(label + ' expand: the URL keeps ?open=1, ui:expanded fired with the panel', await ev(`[location.search, window.__ev]`), ['?open=1', ['ui:expanded:1:1']]);
  check(label + ' expand: the panel spans the row', await ev(`(()=>{const li=document.querySelector('#rows > li[data-ui-id="1"]').getBoundingClientRect(),p=document.querySelector('.ui-item-panel').getBoundingClientRect();return [p.width>=li.width-40, p.top>=li.top, document.documentElement.scrollWidth<=innerWidth]})()`), [true, true, true]);
  await ev(`document.querySelector('[data-demo-inner]').click()`); await sleep(150);
  check(label + ' expand: a tap inside the panel does not close it', await ev(`document.querySelectorAll('.ui-item-panel').length`), 1);
  await ev(`document.querySelector('#rows > li:nth-child(2) [data-demo-poke]').click()`); await sleep(150);
  check(label + ' expand: a row\'s own button does not open it', await ev(`document.querySelectorAll('.ui-item-panel').length`), 1);
  await ev(`document.querySelector('#rows > li:nth-child(3) .ui-item-meta').click()`);
  await sleep(150);
  check(label + ' expand: one at a time; the new row shows the shimmer while its page loads', await ev(`(()=>{const p=document.querySelectorAll('.ui-item-panel');return [p.length, p[0].classList.contains('ui-skeleton'), p[0].getAttribute('aria-busy'), getComputedStyle(p[0]).animationName, location.search, window.__ev.slice(1)]})()`), [1, true, 'true', 'ui-shimmer', '?open=3', ['ui:collapsed:1:1']]);
  await sleep(900);
  check(label + ' expand: the shimmer goes once the detail is in', await ev(`(()=>{const p=document.querySelector('.ui-item-panel');return [p.classList.contains('ui-skeleton'), p.hasAttribute('aria-busy'), p.querySelector('[data-demo-detail]')!==null]})()`), [false, false, true]);
  await ev(`document.querySelector('#rows > li[data-ui-id="3"] .ui-item-meta').click()`); await sleep(150);
  check(label + ' expand: a second tap closes it and clears ?open', await ev(`[document.querySelectorAll('.ui-item-panel').length, location.search, document.querySelector('a.ui-item-title[aria-expanded]').getAttribute('aria-expanded')]`), [0, '', 'false']);
  await ev(`(()=>{const a=document.querySelector('#rows > li:nth-child(4) a.ui-item-title');a.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true,button:0}))})()`); await sleep(150);
  check(label + ' expand: a modifier-click falls through to the link', await ev(`document.querySelectorAll('.ui-item-panel').length`), 0);
  await nav('http://127.0.0.1:8199/expand?open=2');
  check(label + ' expand: ?open=2 opens that row on load', await ev(`[document.querySelector('#rows > li.ui-open').getAttribute('data-ui-id'), !!document.querySelector('.ui-item-panel [data-demo-detail]')]`), ['2', true]);
  await nav('http://127.0.0.1:8199/expand?open=99');
  check(label + ' expand: an unknown ?open is dropped', await ev(`[document.querySelectorAll('.ui-item-panel').length, location.search]`), [0, '']);
}
await phone();
await nav('http://127.0.0.1:8199/expand');
await ev(`document.querySelector('#rows > li[data-ui-id="6"] .ui-item-main').click()`); await sleep(1500);
check('expand: a detail page without the mount point navigates to the page', await ev(`location.pathname`), '/expand/6');
await ev(`history.back()`); await sleep(800);
await ev(`document.querySelector('[data-ui-expand]').insertAdjacentHTML('beforeend','<li class="ui-item" data-ui-id="9"><a class="ui-item-title" href="/expand/1">Nueva</a></li>');window.trackerui.expand(document.querySelector('[data-ui-expand]'));`);
check('trackerui.expand(list) is safe to call again on a bound list', await ev(`document.querySelectorAll('[data-ui-expand]').length`), 1);
await desk();

// -- forms posted with fetch
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/kit');
  await ev(`fetch('/fetch/_reset',{method:'POST'})`);
  await nav('http://127.0.0.1:8199/fetch');
  const press = (id) => `document.querySelector('#likes > li[data-ui-id="${id}"] button').getAttribute('aria-pressed')`;
  const cnt = () => ev(`document.getElementById('liked-n').textContent`);
  const base = Number(await cnt());
  await ev(`window.__pf=[];document.addEventListener('ui:posted',e=>window.__pf.push('ok:'+e.detail.status));document.addEventListener('ui:postfailed',e=>window.__pf.push('fail:'+e.detail.message));document.querySelector('#likes > li[data-ui-id="a"] button').click()`);
  check(label + ' fetch: the toggle flips before the server answers, the count moves, the value to send flips', await ev(`[${press('a')}, document.getElementById('liked-n').textContent, document.querySelector('#likes > li[data-ui-id="a"] input').value, document.querySelector('#likes > li[data-ui-id="a"] button').getAttribute('aria-label'), document.querySelector('#likes > li[data-ui-id="a"] form').getAttribute('aria-busy')]`), ['true', String(base + 1), '0', 'Quitar like', 'true']);
  check(label + ' fetch: pressed is a solid glyph', await ev(`getComputedStyle(document.querySelector('#likes > li[data-ui-id="a"] svg')).fill`) !== 'none', true);
  await ev(`document.querySelector('#likes > li[data-ui-id="a"] button').click()`);
  check(label + ' fetch: a second tap while in flight is ignored', await ev(`${press('a')}`), 'true');
  await sleep(700);
  check(label + ' fetch: the server settled it (liked), no longer busy, ui:posted fired once', await ev(`[${press('a')}, document.querySelector('#likes > li[data-ui-id="a"] form').hasAttribute('aria-busy'), window.__pf]`), ['true', false, ['ok:200']]);
  await ev(`document.querySelector('#likes > li[data-ui-id="b"] button').click()`); await sleep(700);
  check(label + ' fetch: un-liking sends the other value and the count drops back', await ev(`[${press('b')}, document.getElementById('liked-n').textContent]`), ['false', String(base)]);
  await ev(`document.querySelector('#likes > li[data-ui-id="c"] button').click()`);
  check(label + ' fetch: an optimistic flip before a refusal', await ev(`${press('c')}`), 'true');
  await sleep(700);
  check(label + ' fetch: the refusal rolls the toggle, the count and the label back', await ev(`[${press('c')}, document.getElementById('liked-n').textContent, document.querySelector('#likes > li[data-ui-id="c"] button').getAttribute('aria-label'), document.querySelector('#likes > li[data-ui-id="c"] input').value, window.__pf.filter(x=>x.startsWith('fail'))]`), ['false', String(base), 'Dar like', '1', ['fail:No se puede dar like a la tercera']]);
  check(label + ' fetch: the server\'s reason is in an error toast', await ev(`[...document.querySelectorAll('.ui-toast-error')].map(t=>t.textContent)`), ['No se puede dar like a la tercera']);
  // refresh from the response (a redirect back to the page) and from a refetch
  const rows = () => ev(`document.querySelectorAll('#log li').length`);
  const r0 = await rows();
  await ev(`window.__log=document.getElementById('log');document.getElementById('add').click()`);
  check(label + ' fetch: busy text on the button while it posts', await ev(`[document.getElementById('add').textContent, document.getElementById('add').disabled]`), ['Añadiendo…', true]);
  await sleep(900);
  check(label + ' fetch: the log was swapped from the response, the button is back, a toast says so', await ev(`[document.querySelectorAll('#log li').length, window.__log.isConnected, document.getElementById('add')?.textContent, document.getElementById('add')?.disabled, [...document.querySelectorAll('.ui-toast:not(.ui-toast-error)')].map(t=>t.textContent).includes('Añadida')]`), [r0 + 1, false, 'Añadir', false, true]);
  await ev(`document.getElementById('ping').click()`); await sleep(700);
  check(label + ' fetch: a 204 swaps the [data-ui-refresh] parts from a refetch', await rows(), r0 + 2);
  check(label + ' fetch: the page did not reload (a marker survives)', await ev(`!!window.__pf`), true);
  // confirm runs first
  const ok0 = await ev(`fetch('/fetch/_oks').then(r=>r.json())`);
  await ev(`window.confirm=()=>false;document.getElementById('sure').click()`); await sleep(400);
  check(label + ' fetch: a refused data-ui-confirm sends nothing', await ev(`fetch('/fetch/_oks').then(r=>r.json())`), ok0);
  await ev(`window.confirm=()=>true;document.getElementById('sure').click()`); await sleep(400);
  check(label + ' fetch: a confirmed one is sent', await ev(`fetch('/fetch/_oks').then(r=>r.json())`), ok0 + 1);
  await ev(`document.getElementById('gone').click()`); await sleep(400);
  check(label + ' fetch: data-ui-remove removes the closest match once it is taken', await ev(`document.getElementById('gone-f')===null`), false);
  check(label + ' fetch: no sideways scroll', await noScroll(), true);
}

// -- media card
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/kit');
  await ev(`fetch('/media/_reset',{method:'POST'})`);
  await nav('http://127.0.0.1:8199/media');
  check(label + ' media: eight cards; thumbnails lazy; the thumbnail is the card\'s ratio (16/9, and 1/1 on the fourth)', await ev(`(()=>{const c=[...document.querySelectorAll('.ui-card-media')];const r=(i)=>{const b=c[i].querySelector('.ui-thumb').getBoundingClientRect();return Math.round(100*b.width/b.height)};return [c.length, c.filter(x=>x.querySelector('img')).every(x=>x.querySelector('img').loading==='lazy'), r(0), r(3)]})()`), [8, true, 178, 100]);
  check(label + ' media: the long title stops at two lines', await ev(`(()=>{const t=document.querySelectorAll('.ui-card-title')[1],lh=parseFloat(getComputedStyle(t).lineHeight);return [Math.round(t.getBoundingClientRect().height/lh), t.scrollHeight>t.clientHeight+1, document.querySelectorAll('.ui-card-title')[0].getBoundingClientRect().height/lh<1.2]})()`), [2, true, true]);
  check(label + ' media: badges sit on the image, start and end; the overlay is top right', await ev(`(()=>{const c=document.querySelector('.ui-card-media'),t=c.querySelector('.ui-thumb').getBoundingClientRect(),inside=(el)=>{const b=el.getBoundingClientRect();return b.left>=t.left-0.5&&b.right<=t.right+0.5&&b.top>=t.top-0.5&&b.bottom<=t.bottom+0.5};const s=c.querySelector('.ui-badges').getBoundingClientRect(),e=c.querySelector('.ui-badges-end').getBoundingClientRect(),o=c.querySelector('.ui-overlay-btn').getBoundingClientRect();return [inside(c.querySelector('.ui-badges')), inside(c.querySelector('.ui-badges-end')), s.left<e.left, inside(c.querySelector('.ui-overlay-btn')), o.right>t.right-16, o.top<t.top+16, Math.round(o.width)]})()`), [true, true, true, true, true, true, 36]);
  check(label + ' media: a link overlay on the left of a card without an image', await ev(`(()=>{const c=document.querySelectorAll('.ui-card-media')[3],o=c.querySelector('.ui-overlay-start a.ui-overlay-btn');return [!!o, o.getAttribute('aria-label'), !!c.querySelector('img'), c.querySelector('.ui-thumb').getBoundingClientRect().height>100]})()`), [true, 'Descargar', false, true]);
  check(label + ' media: the heart on the second card starts pressed, solid and pink', await ev(`(()=>{const b=document.querySelectorAll('.ui-card-media')[1].querySelector('.ui-overlay-btn');return [b.getAttribute('aria-pressed'), getComputedStyle(b.querySelector('svg')).fill!=='none', getComputedStyle(b).color, b.getAttribute('aria-label')]})()`), ['true', true, 'rgb(255, 93, 125)', 'Quitar de favoritos']);
  const heart = (i) => `document.querySelectorAll('.ui-card-media')[${i}].querySelector('.ui-overlay-btn')`;
  const n0 = Number(await ev(`document.getElementById('hearts').textContent`));
  await ev(`${heart(0)}.click()`);
  check(label + ' media: tapping the heart flips it at once and moves the count', await ev(`[${heart(0)}.getAttribute('aria-pressed'), document.getElementById('hearts').textContent, ${heart(0)}.getAttribute('aria-label')]`), ['true', String(n0 + 1), 'Quitar de favoritos']);
  await sleep(600);
  check(label + ' media: the server agrees', await ev(`[${heart(0)}.getAttribute('aria-pressed'), document.querySelector('.ui-card-media form input').value]`), ['true', '0']);
  await ev(`${heart(2)}.click()`); await sleep(700);
  check(label + ' media: a refused heart goes back with the server\'s reason in a toast', await ev(`[${heart(2)}.getAttribute('aria-pressed'), document.getElementById('hearts').textContent, [...document.querySelectorAll('.ui-toast-error')].map(t=>t.textContent).pop()]`), ['false', String(n0 + 1), 'No se pudo guardar el favorito']);
  check(label + ' media: the heart is not inside the card\'s link', await ev(`document.querySelectorAll('.ui-card-media a .ui-overlay-btn').length`), 0);
  check(label + ' media: no sideways scroll; ' + (label === '390' ? 'one column' : 'four or more columns'), await ev(`(()=>{const tops=new Set([...document.querySelectorAll('.ui-card-media')].map(c=>Math.round(c.getBoundingClientRect().top)));return [document.documentElement.scrollWidth<=innerWidth, ${label === '390' ? 'tops.size===8' : 'document.querySelectorAll(".ui-card-media").length/tops.size>=4'}]})()`), [true, true]);
  // hover preview: an event, only for a mouse
  await ev(`window.__h=[];for(const t of ['ui:previewstart','ui:previewend'])document.addEventListener(t,e=>window.__h.push(t.slice(3)+':'+e.detail.hover+':'+(e.target===e.detail.thumb)))`);
  const th = await ev(`(()=>{const b=document.querySelector('.ui-card-media .ui-thumb').getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2]})()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: th[0], y: th[1] }); await sleep(100);
  const early = await ev(`window.__h.length`);
  await sleep(350);
  const started = await ev(`window.__h.slice()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 700 }); await sleep(150);
  const ended = await ev(`window.__h.slice()`);
  if (label === '1280') {
    check('1280 media: hovering the thumb rests, then ui:previewstart; leaving it ui:previewend', [early, started, ended], [0, ['previewstart:/img/1:true'], ['previewstart:/img/1:true', 'previewend:/img/1:true']]);
  } else {
    check('390 media: a touch screen fires no preview events', [started, ended], [[], []]);
  }
}

// -- progress bar, stat grid, small charts
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/stats');
  check(label + ' bars: width is the share of the bar, capped at 100%', await ev(`(()=>{const w=[...document.querySelectorAll('#bars .ui-bar:not(.ui-bar-lg)')].map(b=>Math.round(100*b.firstElementChild.getBoundingClientRect().width/b.getBoundingClientRect().width));return w})()`), [40, 72, 91, 100]);
  check(label + ' bars: a progressbar with its value; tones are the status colours', await ev(`(()=>{const b=document.querySelectorAll('#bars .ui-bar:not(.ui-bar-lg)');const col=(el)=>getComputedStyle(el.firstElementChild).backgroundColor;const probe=(v)=>{const d=document.createElement('i');d.style.color='var(--'+v+')';document.body.appendChild(d);const c=getComputedStyle(d).color;d.remove();return c};return [b[0].getAttribute('role'), b[0].getAttribute('aria-valuenow'), col(document.querySelector('#bar-ok .ui-bar'))===probe('ok'), col(b[0])===probe('violet')]})()`), ['progressbar', '40', true, true]);
  check(label + ' bars: segments sit side by side, 30 + 20 + 10 percent, 12px tall', await ev(`(()=>{const b=document.querySelector('.ui-bar-lg'),r=b.getBoundingClientRect();return [[...b.children].map(c=>Math.round(100*c.getBoundingClientRect().width/r.width)), Math.round(r.height)]})()`), [[30, 20, 10], 12]);
  check(label + ' stats: four tiles in a grid inside the page, ' + (label === '390' ? 'two or three across' : 'four across'), await ev(`(()=>{const t=[...document.querySelectorAll('#stats .stat')],tops=new Set(t.map(x=>Math.round(x.getBoundingClientRect().top))),cols=t.length/tops.size;return [t.length, ${label === '390' ? 'cols>=2&&cols<=3' : 'cols===4'}, document.documentElement.scrollWidth<=innerWidth, t.every(x=>x.getBoundingClientRect().right<=innerWidth)]})()`), [4, true, true, true]);
  check(label + ' stats: the unit is small and muted, the note sits under the label', await ev(`(()=>{const v=document.querySelector('#stats .v'),s=v.querySelector('small'),em=document.querySelector('#stats em');return [parseFloat(getComputedStyle(s).fontSize)<parseFloat(getComputedStyle(v).fontSize)*0.7, em.getBoundingClientRect().top>=document.querySelector('#stats .l').getBoundingClientRect().bottom-1]})()`), [true, true]);
  check(label + ' charts: scale to the card, never past it, no sideways scroll', await ev(`(()=>{const c=document.querySelector('#charts').getBoundingClientRect();return [[...document.querySelectorAll('#charts svg')].every(s=>{const r=s.getBoundingClientRect();return r.left>=c.left-0.5&&r.right<=c.right+0.5&&r.height>60}), document.documentElement.scrollWidth<=innerWidth]})()`), [true, true]);
  check(label + ' charts: lines use the --chart-N tokens, one gap breaks the line, the threshold is dashed', await ev(`(()=>{const probe=(v)=>{const d=document.createElement('i');d.style.color='var(--'+v+')';document.body.appendChild(d);const c=getComputedStyle(d).color;d.remove();return c};const g=document.querySelector('[data-chart="1"] svg');const lines=g.querySelectorAll('g.ui-c1 polyline'),l2=g.querySelectorAll('g.ui-c2 polyline');return [lines.length, getComputedStyle(lines[0]).stroke===probe('chart-1'), getComputedStyle(l2[0]).stroke===probe('chart-2'), getComputedStyle(g.querySelector('.ui-chart-threshold')).strokeDasharray!=='none', getComputedStyle(g.querySelector('.ui-chart-grid')).stroke===probe('chart-grid')]})()`), [2, true, true, true, true]);
  check(label + ' charts: axis numbers carry the unit, the x labels are first and last, it is named', await ev(`(()=>{const g=document.querySelector('[data-chart="1"] svg');const t=[...g.querySelectorAll('.ui-chart-axis')].map(x=>x.textContent);return [t.slice(0,3), t.includes('1 dic'), t.includes('12 dic'), g.getAttribute('role'), g.getAttribute('aria-label')]})()`), [['0%', '50%', '100%'], true, true, 'img', 'Humedad y luz, diciembre']);
  check(label + ' charts: an area has a fill, bars are drawn from zero', await ev(`(()=>{const a=document.querySelector('[data-chart="2"] .ui-chart-area'),b=document.querySelectorAll('[data-chart="3"] .ui-chart-bar');return [!!a, +getComputedStyle(a).fillOpacity<0.3, b.length, getComputedStyle(b[0]).fill!==getComputedStyle(b[5]).fill]})()`), [true, true, 10, true]);
  check(label + ' charts: a sparkline is at most 120px wide, inside its tile, with a dot on the last value', await ev(`(()=>{const s=document.querySelector('#spark svg');const r=s.getBoundingClientRect(),t=s.closest('.stat').getBoundingClientRect();return [r.width<=120.5&&r.right<=t.right&&(r.width>=119||r.width>60), s.classList.contains('ui-spark'), s.querySelectorAll('.ui-chart-dot').length, s.querySelectorAll('.ui-chart-axis, .ui-chart-grid').length, s.getAttribute('aria-hidden')]})()`), [true, true, 1, 0, 'true']);
}

// -- collapsible section
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/kit');
  check(label + ' disclosure: shut by default, a 44px summary with one chevron', await ev(`(()=>{const d=document.getElementById('disc'),s=d.querySelector('summary');return [d.open, Math.round(s.getBoundingClientRect().height)>=44, getComputedStyle(s,'::after').content!=='none', getComputedStyle(s).listStyleType]})()`), [false, true, true, 'none']);
  await ev(`document.querySelector('#disc summary').click()`); await sleep(250);
  check(label + ' disclosure: a tap opens it and turns the chevron', await ev(`(()=>{const d=document.getElementById('disc');return [d.open, getComputedStyle(d.querySelector('summary'),'::after').transform!=='none', d.querySelector('p').getBoundingClientRect().height>0, document.documentElement.scrollWidth<=innerWidth]})()`), [true, true, true, true]);
}
await desk();

// -- the script's own words follow <html lang>: English by default, Spanish for es
await desk();
for (const [url, undo, lang] of [['/kit?lang=en', 'Undo', 'en'], ['/kit', 'Deshacer', 'es']]) {
  await nav('http://127.0.0.1:8199' + url);
  check(`lang ${lang}: a toast's undo button is ${undo}`, await ev(`(()=>{trackerui.toast('x',{undo:()=>{}});return [document.documentElement.lang, document.querySelector('.ui-toast button').textContent]})()`), [lang, undo]);
}
await nav('http://127.0.0.1:8199/kit?lang=en');
await ev(`document.documentElement.removeAttribute('lang');document.querySelectorAll('.ui-toast').forEach(t=>t.remove());trackerui.toast('x',{undo:()=>{}})`);
check('no lang at all: English', await ev(`document.querySelector('.ui-toast button').textContent`), 'Undo');

// ==== v0.8 ====
// -- a deck of clips: a <video> per card, a caption under it; only the top card plays
const clipState = () => ev(`[...document.querySelectorAll('[data-ui-deck-card]')].slice(0,4).map(c=>{const v=c.querySelector('video');return [c.getAttribute('data-ui-id'), v.paused, v.preload]})`);
const clipsPosts = (id) => ev(`fetch('/_posts').then(r=>r.json()).then(p=>p.filter(x=>x.startsWith('/clips/${id}/')).join(' '))`);
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/clips'); await sleep(600);
  check(label + ' clips: the top card plays, the one behind loads paused, the rest wait (preload none)', await clipState(),
    [['1', false, 'auto'], ['2', true, 'auto'], ['3', true, 'none'], ['4', true, 'none']]);
  check(label + ' clips: the top clip is actually running', await ev(`document.querySelector('[data-ui-deck-card] video').currentTime > 0`), true);
  check(label + ' clips: the video fills what the caption leaves, framed on black, untouchable, nothing scrolls', await ev(`(()=>{const c=document.querySelector('[data-ui-deck-card]'),v=c.querySelector('video'),cap=c.querySelector('.ui-deck-caption');const r=c.getBoundingClientRect(),vr=v.getBoundingClientRect(),cr=cap.getBoundingClientRect();const s=getComputedStyle(v);return [vr.height>r.height*0.5, vr.bottom<=cr.top+0.5, cr.bottom<=r.bottom+0.5, c.scrollHeight<=c.clientHeight+1, s.objectFit, s.pointerEvents, s.backgroundColor, document.documentElement.scrollWidth<=innerWidth]})()`),
    [true, true, true, true, 'contain', 'none', 'rgb(0, 0, 0)', true]);
  check(label + ' clips: the caption is a title, a muted line and chips', await ev(`(()=>{const cap=document.querySelector('.ui-deck-caption');return [getComputedStyle(cap.querySelector('.ui-deck-title')).fontWeight, getComputedStyle(cap.querySelector('.ui-deck-tags')).display, getComputedStyle(cap.querySelector('.ui-deck-tags .chip')).pointerEvents]})()`), ['600', 'flex', 'none']);
}
await phone();
await nav('http://127.0.0.1:8199/clips'); await sleep(600);
await key('p', 'KeyP'); await sleep(500);
check('clips: deciding moves the playing to the next card', await clipState(), [['2', false, 'auto'], ['3', true, 'auto'], ['4', true, 'none'], ['5', true, 'none']]);
await key('u', 'KeyU'); await sleep(500);
check('clips: undo puts the clip back on top and it plays again, the next one pauses', (await clipState()).slice(0, 2), [['1', false, 'auto'], ['2', true, 'auto']]);
// -- {"undo": false}: an action that changed nothing is undone without a request
await key('ArrowUp'); await sleep(600);
check('clips: up on a clip that already is a favourite moves on', await topId(), '2');
await key('u', 'KeyU'); await sleep(700);
check('clips: its undo puts the card back and posts nothing ({"undo": false})', [await topId(), await clipsPosts(1), await ev(`document.querySelectorAll('.ui-toast-error').length`)], ['1', '/clips/1/done /clips/1/undone /clips/1/fav', 0]);
await key('n', 'KeyN'); await sleep(400);
await key('ArrowUp'); await sleep(600);
await key('u', 'KeyU'); await sleep(700);
check('clips: up on a clip that was not a favourite is undone with its unfav', [await topId(), await clipsPosts(2)], ['2', '/clips/2/fav /clips/2/unfav']);
// an undo pressed before the action answered still reads its {"undo": false}
await ev(`(()=>{const f=window.fetch;window.fetch=function(u,o){return o&&o.method==='POST'&&/\/clips\/4\/fav$/.test(u)?new Promise(r=>setTimeout(r,500)).then(()=>f.apply(this,[u,o])):f.apply(this,arguments)}})()`);
await key('n', 'KeyN'); await key('n', 'KeyN'); await sleep(300);
check('clips: card 4 on top', await topId(), '4');
await key('ArrowUp'); await key('u', 'KeyU'); await sleep(1200);
check('clips: a quick undo waits for {"undo": false} and posts no unfav', [await topId(), await clipsPosts(4)], ['4', '/clips/4/fav']);
// -- reduced motion: nothing plays on its own
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await nav('http://127.0.0.1:8199/clips'); await sleep(600);
check('clips, reduced motion: the top clip loads but does not play', (await clipState())[0], ['1', true, 'auto']);
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
await desk();

// ==== v0.9 ====
// -- chat: bubbles both sides, quick replies under the last message only, a sticky composer, a stream
const log = () => ev(`[...document.querySelectorAll('.ui-chat-log > li')].map(l=>(l.classList.contains('ui-msg-mine')?'me:':l.classList.contains('ui-msg-sys')?'sys:':'them:')+(l.querySelector('.ui-msg-text,.ui-chat-card-title,.ui-draft-text')||l).textContent.trim()).join(' | ')`);
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/chat'); await sleep(400);
  check(label + ' chat: mine on the right, theirs on the left, no sideways scroll', await ev(`(()=>{const m=document.querySelector('#m1 .ui-msg-bubble').getBoundingClientRect(),t=document.querySelector('#m2 .ui-msg-bubble').getBoundingClientRect(),log=document.querySelector('.ui-chat-log').getBoundingClientRect();return [Math.abs(m.right-log.right)<2, Math.abs(t.left-log.left)<2, m.width<log.width, document.documentElement.scrollWidth<=innerWidth]})()`), [true, true, true, true]);
  check(label + ' chat: the bubbles differ (accent tint for me)', await ev(`getComputedStyle(document.querySelector('#m1 .ui-msg-bubble')).backgroundColor!==getComputedStyle(document.querySelector('#m2 .ui-msg-bubble')).backgroundColor`), true);
  check(label + ' chat: quick replies show under the last message', await ev(`[...document.querySelectorAll('.ui-msg-replies')].map(r=>getComputedStyle(r).display)`), ['flex']);
  check(label + ' chat: the page opens at the end, the composer on the bottom edge', await ev(`(()=>{const s=document.scrollingElement,c=document.querySelector('.ui-chat-composer').getBoundingClientRect();return [s.scrollHeight-s.scrollTop-s.clientHeight<2, Math.abs(c.bottom-innerHeight)<2]})()`), [true, true]);
  await ev(`scrollTo(0,0)`); await sleep(100);
  check(label + ' chat: scrolled up, the composer stays on the bottom edge', await ev(`document.scrollingElement.scrollHeight>innerHeight ? Math.abs(document.querySelector('.ui-chat-composer').getBoundingClientRect().bottom-innerHeight)<2 : 'short page'`), await ev(`document.scrollingElement.scrollHeight>innerHeight ? true : 'short page'`));
  check(label + ' chat: the task card and the draft are cards in the thread', await ev(`[getComputedStyle(document.querySelector('.ui-chat-card')).borderTopStyle, getComputedStyle(document.querySelector('.ui-draft')).borderTopStyle, getComputedStyle(document.querySelector('.ui-draft-text')).whiteSpace]`), ['solid', 'dashed', 'pre-wrap']);
}
await phone();
await nav('http://127.0.0.1:8199/chat'); await sleep(500);
await ev(`navigator.clipboard.writeText=t=>{window.__clip=t;return Promise.resolve()}`);
await ev(`document.querySelector('[data-ui-copy="#d1"]').click()`); await sleep(200);
check('chat: Copy on a draft copies its text and says so', await ev(`[window.__clip, document.querySelector('[data-ui-copy="#d1"]').textContent.trim()]`), ['Hola Marta, llego el viernes a las 18 h. ¿Te va bien que pase a buscar las llaves a las 18:30?', 'Copiado']);
await ev(`document.querySelector('[data-ui-reply="Cambiá a las 19 h"]').click()`); await sleep(100);
check('chat: a quick reply is sent at once as my message, and the replies go', [await ev(`document.querySelector('.ui-chat-log > .ui-msg.ui-msg-mine:last-of-type .ui-msg-text')?.textContent`), await ev(`[...document.querySelectorAll('.ui-msg-replies')].filter(r=>getComputedStyle(r).display!=='none').length`)], ['Cambiá a las 19 h', 0]);
await sleep(350);
check('chat: the other side is typing (dots and the page\'s label)', await ev(`(()=>{const t=document.querySelector('[data-ui-typing]');return t?[t.querySelectorAll('.ui-typing i').length, t.querySelector('.ui-typing-label').textContent, t===document.querySelector('.ui-chat-log').lastElementChild]:null})()`), [3, 'El asistente está escribiendo…', true]);
await sleep(700);
const partial = await ev(`(()=>{const m=document.querySelector('.ui-msg.ui-msg-streaming');return m?[m.querySelector('.ui-msg-who').textContent, m.querySelector('.ui-msg-text').textContent.length>0, !!document.querySelector('[data-ui-typing]')]:null})()`);
check('chat: the answer streams in (a growing message, the typing row gone)', partial, ['Asistente', true, false]);
await sleep(1500);
check('chat: done: the whole answer, no caret, at the end of the log', await ev(`(()=>{const l=[...document.querySelectorAll('.ui-chat-log > .ui-msg:not(#c1)')].pop();return [l.querySelector('.ui-msg-text').textContent, l.classList.contains('streaming')]})()`), ['Perfecto, queda así. Te aviso cuando esté listo.', false]);
check('chat: an item event replaced the task card in place', await ev(`[document.querySelectorAll('#c1').length, document.querySelector('#c1 .badge').textContent]`), [1, 'Hecha']);
check('chat: the server got the reply', await ev(`fetch('/chat/_sent').then(r=>r.json()).then(l=>l[l.length-1])`), 'Cambiá a las 19 h');
check('chat: the page stayed at the end', await ev(`(()=>{const s=document.scrollingElement;return s.scrollHeight-s.scrollTop-s.clientHeight<2})()`), true);
// typed text, Enter sends; a failed send stays, marked, and a tap retries it
await ev(`(()=>{const t=document.getElementById('chat-t');t.focus();t.value='falla'})()`);
await key('Enter'); await sleep(400);
check('chat: a failed send stays in the thread, marked, the field empty', await ev(`(()=>{const m=document.querySelector('.ui-chat-log > .ui-msg.ui-msg-mine.ui-msg-failed');return m?[m.querySelector('.ui-msg-text').textContent, getComputedStyle(m.querySelector('.ui-msg-bubble')).borderTopColor, document.getElementById('chat-t').value]:null})()`), ['falla', 'rgb(239, 68, 68)', '']);
const fallas = () => ev(`fetch('/chat/_sent').then(r=>r.json()).then(l=>l.filter(x=>x==='falla').length)`);
const f0 = await fallas();
await ev(`document.querySelector('.ui-msg.ui-msg-mine.ui-msg-failed .ui-msg-bubble').click()`); await sleep(400);
check('chat: a tap on it sends it again (one bubble, not two)', [(await fallas()) - f0, await ev(`[...document.querySelectorAll('.ui-msg.ui-msg-mine')].filter(m=>m.textContent.includes('falla')).length`)], [1, 1]);
// a fail event: the typing row goes, a system line says why
await ev(`fetch('/chat/_fail',{method:'POST'})`); await sleep(500);
check('chat: a fail event drops the typing row and says why', await ev(`[!!document.querySelector('[data-ui-typing]'), document.querySelector('.ui-chat-log').lastElementChild.className, document.querySelector('.ui-chat-log').lastElementChild.textContent]`), [false, 'ui-msg-sys', 'El asistente no respondió']);
// trackerui.chat(root) for an app's own script
check('chat: trackerui.chat(root) adds a message', await ev(`(()=>{const c=trackerui.chat(document.querySelector('[data-ui-chat]'));const li=c.add({text:'<b>hola</b>',mine:true});return [li.querySelector('.ui-msg-text').innerHTML, c===trackerui.chat(document.querySelector('[data-ui-chat]'))]})()`), ['&lt;b&gt;hola&lt;/b&gt;', true]);
await desk();

// -- v0.9.1: a log swapped under the chat (trackerui.refresh) keeps getting the stream; item() replaces #id even
// when the new row has its own id (a streamed message replaced by the saved one)
await phone();
await nav('http://127.0.0.1:8199/chat'); await sleep(500);
await ev(`(()=>{const o=document.querySelector('.ui-chat-log'),n=o.cloneNode(true);n.setAttribute('data-swapped','');o.replaceWith(n)})()`);
await ev(`(()=>{const t=document.getElementById('chat-t');t.value='Otra cosa';t.form.requestSubmit()})()`); await sleep(2600);
check('chat: after the log was swapped, the sent text and the streamed answer land in the new log', await ev(`(()=>{const l=document.querySelector('.ui-chat-log');return [l.hasAttribute('data-swapped'), [...l.querySelectorAll('.ui-msg-mine .ui-msg-text')].pop().textContent, [...l.querySelectorAll('.ui-msg:not(.ui-msg-mine):not(#c1) .ui-msg-text')].pop().textContent]})()`), [true, 'Otra cosa', 'Perfecto, queda así. Te aviso cuando esté listo.']);
check('chat: item(id, html) puts a row with another id in place of #id', await ev(`(()=>{const c=trackerui.chat(document.querySelector('[data-ui-chat]'));const i=[...document.querySelectorAll('.ui-chat-log > li')].indexOf(document.getElementById('m2'));c.item('m2','<li class="ui-msg" id="m2b"><div class="ui-msg-bubble"><div class="ui-msg-text">guardado</div></div></li>');return [!!document.getElementById('m2'), [...document.querySelectorAll('.ui-chat-log > li')].indexOf(document.getElementById('m2b'))===i]})()`), [false, true]);
await desk();

// -- v0.9.2: a row replaced by a taller one keeps the reader at the end; a reload lands at the end of the thread,
// not where the browser would put the page back (short of the rows that came since)
await phone();
await nav('http://127.0.0.1:8199/chat'); await sleep(400);
const atEndJS = `(()=>{const s=document.scrollingElement;return s.scrollHeight - s.scrollTop - s.clientHeight < 4})()`;
await ev(`(()=>{const c=trackerui.chat(document.querySelector('[data-ui-chat]'));c.add({id:'tall',who:'Asistente',text:'corto'});window.scrollTo(0, document.scrollingElement.scrollHeight);
  c.item('tall','<li class="ui-msg" id="tall"><div class="ui-msg-bubble" style="height:600px"><div class="ui-msg-text">largo</div></div></li>')})()`); await sleep(100);
check('chat: a taller row put in place of the last one keeps the end in view', await ev(atEndJS), true);
await ev(`window.scrollTo(0, 120)`); await sleep(100);
await send('Page.reload', {}); await sleep(1200);
check('chat: after a reload the page is at the end', await ev(atEndJS), true);
await desk();

// ==== v0.10 ====
const waitFor = async (expr, ms = 5000) => { for (let t = 0; t < ms; t += 100) { if (await ev(expr)) return true; await sleep(100); } return false; };
const barberURL = 'https://www.bcnbarberclub.com/booking-calendar/corte-de-pelo?referral=service_list_widget';
const vaultHref = 'obsidian://open?vault=Notas&file=Cards%2Fbarberclub';
// links: each text's child nodes, a link as [label, href, title, target, rel, attribute count]
const linkDOM = (sel) => ev(`[...document.querySelector(${JSON.stringify(sel)}).childNodes].map(n=>n.nodeType===3?n.data:[n.textContent,n.getAttribute('href'),n.getAttribute('title'),n.getAttribute('target'),n.getAttribute('rel'),n.attributes.length])`);
const L = (label, href) => [label + ' ↗', href, href, '_blank', 'noopener noreferrer', 4];

// -- links in text: ui.js (data-ui-linkify, trackerui.linkify) gives the DOM the server's ui.LinkifyRules gives
await nav('http://127.0.0.1:8199/links'); await sleep(300);
const cases = await ev(`document.querySelectorAll('.ui-link-cases > li').length`);
check('links: the demo has its cases', cases, 7);
for (let i = 0; i < cases; i++) {
  check(`links ${i}: ui.js makes the server's markup`, await ev(`document.getElementById('js-${i}').innerHTML`), await ev(`document.getElementById('go-${i}').innerHTML`));
}
check('links: an address in brackets is its host, the brackets text; the vault rule links Cards/barberclub', await linkDOM('#js-0'),
  ['reservar turno con rolando (', L('bcnbarberclub.com', barberURL), ') para cortarme el pelo en ', L('Cards/barberclub', vaultHref), ' mitad de mes']);
check('links: (https://serpavi.mivau.gob.es) (ref…) leaves the brackets out', await linkDOM('#js-1'),
  ['Confirmar en SERPAVI (', L('serpavi.mivau.gob.es', 'https://serpavi.mivau.gob.es'), ') (ref… 2026/114)']);
check('links: a full stop, a comma and a bang after an address are text', await linkDOM('#js-2'),
  ['Mirá ', L('example.com', 'https://example.com/a'), '. Después ', L('example.com', 'https://example.com/b'), ', y por último ', L('example.com', 'https://example.com/c'), '!']);
check('links: a Wikipedia address keeps its balanced brackets', await linkDOM('#js-3'),
  ['La página ', L('en.wikipedia.org', 'https://en.wikipedia.org/wiki/Foo_(bar)'), ' explica el resto']);
check('links: javascript: and <script> stay text', [await linkDOM('#js-4'), await ev(`document.querySelectorAll('#js-4 *, #go-4 *').length`)],
  [['javascript:alert(1) y <script>alert(1)</script> quedan como texto'], 0]);
check('links: & in the query is &amp; in the markup; a note the vault lacks stays text', [await linkDOM('#js-5'), await ev(`document.getElementById('js-5').innerHTML.includes('href="https://example.com/buscar?q=pelo&amp;zona=gracia"')`)],
  [['Buscar en ', L('example.com', 'https://example.com/buscar?q=pelo&zona=gracia'), ' o en Cards/nope (no es una nota)'], true]);
check('links: no host, no link; [address] leaves the square brackets out', await linkDOM('#js-6'),
  ['https:// no tiene host; [', L('example.org', 'https://example.org/x'), '] sí']);
check('links: without rules, the same as the server\'s {{linkify}}', await ev(`(()=>{const r=trackerui.linkRules.splice(0);const p=document.createElement('p');p.textContent=document.getElementById('src-plain').textContent;document.body.appendChild(p);trackerui.linkify(p);trackerui.linkRules.push(...r);const out=[p.innerHTML===document.getElementById('go-plain').innerHTML, p.querySelectorAll('a').length];p.remove();return out})()`), [true, 1]);
check('links: a rule\'s href is only http(s), mailto, tel, obsidian', await ev(`(()=>{const p=document.createElement('p');p.textContent='a #1 b #2 c #3';trackerui.linkify(p,[{re:/#1/,href:()=>'javascript:alert(1)'},{re:/#2/,href:()=>'mailto:a@b.es'},{re:/#3/,href:()=>' data:text/html,x'}]);return [...p.querySelectorAll('a')].map(a=>a.getAttribute('href'))})()`), ['mailto:a@b.es']);
check('links: running it again changes nothing', await ev(`(()=>{const e=document.getElementById('js-0'),h=e.innerHTML;trackerui.linkify(e);return e.innerHTML===h})()`), true);
check('links: text in a link, code or a button is left alone', await ev(`(()=>{const p=document.createElement('p');p.innerHTML='<code>https://x.es</code><button>https://x.es</button><a href="/">https://x.es</a>';trackerui.linkify(p);return p.querySelectorAll('a').length})()`), 1);
await ev(`trackerui.refresh('#swap', new DOMParser().parseFromString('<div id="swap" data-ui-refresh data-ui-linkify>ver https://x.es/a.</div>','text/html'))`); await sleep(200);
check('links: a part swapped in by trackerui.refresh is linked', await linkDOM('#swap'), ['ver ', L('x.es', 'https://x.es/a'), '.']);

// -- chat: a task card's actions; a streamed answer is plain text until done, then it has the server's links
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/chat'); await sleep(400);
  check(label + ' chat: the task card\'s actions are a row of buttons at their own width', await ev(`(()=>{const a=document.querySelector('#c1 .ui-chat-card-actions'),b=[...a.children].map(x=>x.getBoundingClientRect()),c=a.closest('.ui-chat-card').getBoundingClientRect();return [getComputedStyle(a).display, getComputedStyle(a).flexWrap, b.length, b.every(r=>r.width<c.width*0.6), b.every(r=>r.left>=c.left&&r.right<=c.right)]})()`), ['flex', 'wrap', 2, true, true]);
}
check('1280 chat: the card\'s actions sit side by side', await ev(`(()=>{const b=[...document.querySelectorAll('#c1 .ui-chat-card-actions > *')].map(x=>x.getBoundingClientRect().top);return Math.abs(b[0]-b[1])<2})()`), true);
await phone();
await nav('http://127.0.0.1:8199/chat'); await sleep(500);
check('chat: a server-rendered row has its links (ui.LinkifyRules)', await linkDOM('#m2b .ui-msg-text'),
  ['reservar turno con rolando (', L('bcnbarberclub.com', barberURL), ') para cortarme el pelo en ', L('Cards/barberclub', vaultHref), ' mitad de mes']);
await ev(`(()=>{const t=document.getElementById('chat-t');t.value='enlace';t.form.requestSubmit()})()`);
await waitFor(`(document.querySelector('.ui-msg-streaming .ui-msg-text')||{}).textContent?.includes('bcnbarberclub.com/booking')`);
check('chat: while it streams, the answer is plain text', await ev(`(()=>{const m=document.querySelector('.ui-msg-streaming .ui-msg-text');return m?[m.querySelectorAll('a').length, m.textContent.includes('https://www.bcnbarberclub.com/booking')]:null})()`), [0, true]);
await waitFor(`!document.querySelector('.ui-msg-streaming')`);
const streamed = `[...document.querySelectorAll('.ui-chat-log > .ui-msg:not(.ui-msg-mine):not(#c1)')].pop()`;
check('chat: done: the streamed answer has the links the server makes', [await ev(`${streamed}.querySelector('.ui-msg-text').innerHTML === document.querySelector('#m2b .ui-msg-text').innerHTML`), await ev(`${streamed}.querySelectorAll('.ui-msg-text a').length`), await ev(`${streamed}.querySelector('.ui-msg-text a').getAttribute('href')`)], [true, 2, barberURL]);
check('chat: an item row\'s [data-ui-linkify] text is linked', await ev(`(()=>{trackerui.chat(document.querySelector('[data-ui-chat]')).item('m2','<li class="ui-msg" id="m2"><div class="ui-msg-bubble"><div class="ui-msg-text" data-ui-linkify>ver https://x.es/a.</div></div></li>');return document.querySelector('#m2 a')?.getAttribute('href')})()`), 'https://x.es/a');
await desk();

// -- a page that is one chat (.ui-chat-page): the top stays, the composer stays, only the log scrolls
const cp = () => ev(`(()=>{const s=document.scrollingElement,l=document.querySelector('.ui-chat-log'),c=document.querySelector('.ui-chat-composer');return {doc:s.scrollTop, docScrolls:s.scrollHeight>s.clientHeight, logScrolls:l.scrollHeight>l.clientHeight+100, end:l.scrollHeight-l.scrollTop-l.clientHeight<2, top:l.scrollTop, bar:Math.round(document.querySelector('.topbar').getBoundingClientRect().top), head:Math.round(document.querySelector('.ui-head').getBoundingClientRect().top), composer:Math.abs(c.getBoundingClientRect().bottom-innerHeight)<2}})()`);
const say = (text) => ev(`fetch('/chat/send',{method:'POST',body:new URLSearchParams({text:${JSON.stringify(text)}})}).then(r=>r.status)`);
for (const [label, setup] of [['390', phone], ['1280', desk]]) {
  await setup();
  await nav('http://127.0.0.1:8199/chat/page'); await sleep(600);
  const s0 = await cp();
  check(label + ' chat page: opens at the end of the log; the page itself does not scroll', [s0.doc, s0.docScrolls, s0.logScrolls, s0.end, s0.bar, s0.composer], [0, false, true, true, 0, true]);
  await ev(`document.querySelector('.ui-chat-log').scrollTop = 200`); await ev(`scrollTo(0, 500); document.getElementById('chat-t').focus()`); await sleep(200);
  const s1 = await cp();
  check(label + ' chat page: the log scrolls; the top bar, the head and the composer stay put', [s1.top, s1.doc, s1.bar, s1.head === s0.head, s1.composer], [200, 0, 0, true, true]);
  if (label === '1280') {
    const lb = await ev(`(()=>{const r=document.querySelector('.ui-chat-log').getBoundingClientRect();return [r.left+r.width/2, r.top+r.height/2]})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: lb[0], y: lb[1], deltaX: 0, deltaY: 300 }); await sleep(400);
    const s2 = await cp();
    check(label + ' chat page: the wheel scrolls the log, not the page', [s2.top > 200, s2.doc, s2.bar, s2.head === s0.head], [true, 0, 0, true]);
  }
  // at the end: a streamed answer keeps the end in view
  await ev(`(()=>{const l=document.querySelector('.ui-chat-log');l.scrollTop=l.scrollHeight})()`); await sleep(150);
  await say('largo');
  await waitFor(`!!document.querySelector('.ui-msg-streaming')`); await sleep(600);
  check(label + ' chat page: streaming, the log stays at the end', [(await cp()).end, (await cp()).doc, await ev(`!!document.querySelector('.ui-msg-streaming')`)], [true, 0, true]);
  await waitFor(`!document.querySelector('.ui-msg-streaming')`); await sleep(100);
  check(label + ' chat page: done, still at the end', [(await cp()).end, (await cp()).doc], [true, 0]);
  // scrolled up: a delta does not pull the reader down
  await ev(`document.querySelector('.ui-chat-log').scrollTop = 0`); await sleep(150);
  await say('largo');
  await waitFor(`!!document.querySelector('.ui-msg-streaming')`); await sleep(600);
  check(label + ' chat page: scrolled up, the stream leaves the log where the reader put it', [(await cp()).top, (await cp()).doc], [0, 0]);
  await waitFor(`!document.querySelector('.ui-msg-streaming')`); await sleep(100);
  check(label + ' chat page: scrolled up, done leaves it there too', (await cp()).top, 0);
  // back at the end: followed again
  await ev(`(()=>{const l=document.querySelector('.ui-chat-log');l.scrollTop=l.scrollHeight})()`); await sleep(150);
  await say('largo');
  await waitFor(`!!document.querySelector('.ui-msg-streaming')`); await sleep(600);
  check(label + ' chat page: back at the end, the stream is followed again', (await cp()).end, true);
  await waitFor(`!document.querySelector('.ui-msg-streaming')`); await sleep(100);
}
// ---- snooze picker -----------------------------------------------------------
// The presets for a wall clock (Madrid's, from data-ui-now), the popover on a wide screen and the sheet on a phone,
// a pick posting {"until"}, the toast's Undo, Pick date & time, keys (s, 1-5, Esc), and the deck's quick swipe up.
const P = (now) => ev(`trackerui.snoozePresets(${JSON.stringify(now)}, document.querySelector('[data-ui-tz]')).map(p=>[p.id,p.until,p.when])`);
await desk();
await nav('http://127.0.0.1:8199/snooze?now=2026-12-07T10:15');
check('snooze presets: Monday 10:15', await P('2026-12-07T10:15'), [['today', '2026-12-07T18:00', '18:00'], ['tomorrow', '2026-12-08T08:00', 'Tue 08:00'],
  ['week', '2026-12-10T08:00', 'Thu 08:00'], ['weekend', '2026-12-12T08:00', 'Sat 08:00'], ['next', '2026-12-14T08:00', 'Mon 08:00']]);
check('snooze presets: Monday 17:00 has no Later today', (await P('2026-12-07T17:00')).map((p) => p[0]), ['tomorrow', 'week', 'weekend', 'next']);
check('snooze presets: Tuesday 16:59', (await P('2026-12-08T16:59')).map((p) => p[0] + ' ' + p[2]), ['today 18:00', 'tomorrow Wed 08:00', 'week Thu 08:00', 'weekend Sat 08:00', 'next Mon 08:00']);
check('snooze presets: Wednesday drops Later this week', (await P('2026-12-09T09:00')).map((p) => p[0]), ['today', 'tomorrow', 'weekend', 'next']);
check('snooze presets: Friday night', await P('2026-12-11T22:00'), [['tomorrow', '2026-12-12T08:00', 'Sat 08:00'], ['weekend', '2026-12-12T08:00', 'Sat 08:00'], ['next', '2026-12-14T08:00', 'Mon 08:00']]);
check('snooze presets: Saturday drops This weekend', (await P('2026-12-12T10:00')).map((p) => p[0] + ' ' + p[2]), ['today 18:00', 'tomorrow Sun 08:00', 'next Mon 08:00']);
check('snooze presets: Sunday, next week is tomorrow', (await P('2026-12-13T20:00')).map((p) => p[1]), ['2026-12-14T08:00', '2026-12-14T08:00']);
check('snooze presets: across the year', (await P('2026-12-31T18:00')).map((p) => p[1]), ['2027-01-01T08:00', '2027-01-02T08:00', '2027-01-04T08:00']);
check('snooze presets: the night the clocks go forward', (await P('2027-03-27T23:30')).map((p) => p[1] + ' ' + p[2]), ['2027-03-28T08:00 Sun 08:00', '2027-03-29T08:00 Mon 08:00']);

const snzPosts = () => ev(`fetch('/_snoozer').then(r=>r.json())`);
const snzReset = () => ev(`fetch('/snoozer/_reset',{method:'POST'}).then(()=>1)`);
const dlgOpen = () => ev(`!!document.querySelector('dialog.ui-snooze[open]')`);
const opts = () => ev(`[...document.querySelectorAll('dialog.ui-snooze[open] .ui-snooze-opt')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())`);
const toastText = () => ev(`[...document.querySelectorAll('.ui-toast')].map(t=>t.firstChild.textContent).pop()||''`);
const rowHidden = (id) => ev(`document.querySelector('#snz-rows [data-ui-id="${id}"]').hidden`);
const clickRow = (id) => ev(`document.querySelector('#snz-rows [data-ui-id="${id}"] [data-ui-snooze]').click()`);
await snzReset();
await ev(`window.__snz=[];['ui:snoozed','ui:unsnoozed'].forEach(n=>document.addEventListener(n,e=>window.__snz.push(n+' '+e.detail.id+' '+e.detail.until)))`);
await clickRow(1); await sleep(200);
check('snooze: a row\'s clock opens "Snooze until…"', [await dlgOpen(), await ev(`document.querySelector('.ui-snooze-head').textContent`)], [true, 'Snooze until…']);
check('snooze: Monday 10:15 lists the five presets with their times, then Pick date & time', await opts(),
  ['Later today 18:00', 'Tomorrow Tue 08:00', 'Later this week Thu 08:00', 'This weekend Sat 08:00', 'Next week Mon 08:00', 'Pick date & time']);
check('snooze: on a wide screen it is a popover by its trigger, the first time focused', await ev(`(()=>{const d=document.querySelector('dialog.ui-snooze'),r=d.getBoundingClientRect(),t=document.querySelector('#snz-rows [data-ui-id="1"] [data-ui-snooze]').getBoundingClientRect();
  return [d.classList.contains('ui-snooze-sheet'), r.width <= 320, Math.abs(r.top-(t.bottom+6))<2 || Math.abs(r.bottom-(t.top-6))<2, r.right<=innerWidth, document.activeElement.getAttribute('data-ui-snooze-id')]})()`), [false, true, true, true, 'today']);
await ev(`[...document.querySelectorAll('.ui-snooze-opt')].find(b=>b.textContent.startsWith('Tomorrow')).click()`); await sleep(300);
check('snooze: one tap posts {"until"} and the row leaves', [await snzPosts(), await rowHidden(1), await dlgOpen()], [['1 {"until":"2026-12-08T08:00"}'], true, false]);
check('snooze: the toast says until when, with Undo', [await toastText(), await ev(`[...document.querySelectorAll('.ui-toast')].pop().querySelector('button').textContent`)], ['Snoozed until Tue 08:00', 'Undo']);
await ev(`[...document.querySelectorAll('.ui-toast')].pop().querySelector('button').click()`); await sleep(300);
check('snooze: Undo posts data-ui-undo and the row is back', [(await snzPosts()).pop(), await rowHidden(1)], ['1 undo', false]);
check('snooze: ui:snoozed and ui:unsnoozed', await ev(`window.__snz`), ['ui:snoozed 1 2026-12-08T08:00', 'ui:unsnoozed 1 2026-12-08T08:00']);
await clickRow(2); await sleep(200);
await key('Escape'); await sleep(100);
check('snooze: Escape closes, nothing posted', [await dlgOpen(), (await snzPosts()).length], [false, 2]);
await clickRow(2); await sleep(200);
await key('ArrowDown'); await key('ArrowDown');
check('snooze: arrows walk the times', await ev(`document.activeElement.getAttribute('data-ui-snooze-id')`), 'week');
await key('3', 'Digit3');
check('snooze: 3 picks the third time (Later this week)', [(await snzPosts()).pop(), await rowHidden(2)], ['2 {"until":"2026-12-10T08:00"}', true]);
await clickRow(4); await sleep(200);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1200, y: 780, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1200, y: 780, button: 'left', clickCount: 1 }); await sleep(200);
check('snooze: a click outside closes it', await dlgOpen(), false);
await clickRow(4); await sleep(200);
await ev(`document.querySelector('[data-ui-snooze-pick]').click()`); await sleep(150);
check('snooze: Pick date & time shows a date and a time field (tomorrow, 08:00), the list goes',
  await ev(`(()=>{const f=document.querySelector('.ui-snooze-pick');return [f.hidden, document.querySelector('.ui-snooze-list').hidden, f.d.type, f.d.value, f.d.min, f.d.max, f.t.type, f.t.value, document.activeElement===f.d]})()`),
  [false, true, 'date', '2026-12-08', '2026-12-07', '2027-12-07', 'time', '08:00', true]);
await ev(`(()=>{const f=document.querySelector('.ui-snooze-pick');f.d.value='2026-12-07';f.t.value='09:00';f.requestSubmit()})()`); await sleep(150);
check('snooze: a time gone by is refused', [await ev(`document.querySelector('.ui-snooze-pick .ui-form-error').textContent`), await dlgOpen()], ['It has to be in the future', true]);
await ev(`(()=>{const f=document.querySelector('.ui-snooze-pick');f.d.value='2028-01-03';f.requestSubmit()})()`); await sleep(150);
check('snooze: more than a year is refused', await ev(`document.querySelector('.ui-snooze-pick .ui-form-error').textContent`), 'One year at most');
await ev(`(()=>{const f=document.querySelector('.ui-snooze-pick');f.d.value='2026-12-24';f.t.value='09:30';f.requestSubmit()})()`); await sleep(300);
check('snooze: a picked date and time is posted as it is', [(await snzPosts()).pop(), await toastText(), await rowHidden(4)], ['4 {"until":"2026-12-24T09:30"}', 'Snoozed until 24 Dec 09:30', true]);
await clickRow(3); await sleep(200);
await key('1', 'Digit1'); await sleep(300);
check('snooze: refused by the server, the row comes back with its error', [(await snzPosts()).pop(), await rowHidden(3), await toastText()], ['3 {"until":"2026-12-07T18:00"}', false, 'That one is closed']);
await ev(`document.getElementById('snz-head').click()`); await sleep(200);
await key('5', 'Digit5'); await sleep(300);
check('snooze: a header button (no row) posts its own id', [(await snzPosts()).pop(), await ev(`window.__snz.pop()`)], ['head {"until":"2026-12-14T08:00"}', 'ui:snoozed head 2026-12-14T08:00']);

// the deck: s opens the picker for the top card, a pick is the button's action with "until"; up is the quick time
await snzReset();
await nav('http://127.0.0.1:8199/snooze?now=2026-12-07T10:15');
await ev(`document.querySelector('[data-ui-deck]').scrollIntoView()`);
const deckTop = () => ev(`document.querySelector('[data-ui-deck] [data-ui-deck-card]:not(.leaving):not([hidden]):not(.behind)').getAttribute('data-ui-id')`);
await key('s', 'KeyS'); await sleep(200);
check('snooze deck: s opens the picker, the card stays', [await dlgOpen(), await deckTop(), (await snzPosts()).length], [true, '1', 0]);
await key('Escape'); await sleep(100);
check('snooze deck: Escape closes it', [await dlgOpen(), await deckTop()], [false, '1']);
await ev(`document.querySelector('[data-ui-deck] [data-ui-snooze]').click()`); await sleep(200);
check('snooze deck: the Snooze button opens it too', await dlgOpen(), true);
await key('2', 'Digit2'); await sleep(400);
check('snooze deck: 2 = Tomorrow, the card leaves', [(await snzPosts()).pop(), await deckTop(), await toastText()], ['1 {"until":"2026-12-08T08:00"}', '2', 'Snoozed until Tue 08:00']);
await ev(`document.querySelector('[data-ui-deck] [data-ui-deck-skip]').click()`); await sleep(400);
await ev(`[...document.querySelectorAll('.ui-toast')].find(t=>t.textContent.startsWith('Snoozed')).querySelector('button').click()`); await sleep(400);
check('snooze deck: the toast\'s Undo brings that card back on top, past a later skip', [await deckTop(), (await snzPosts()).pop()], ['1', '1 undo']);
await key('ArrowUp'); await sleep(400);
check('snooze deck: ArrowUp is the quick Tomorrow, no picker', [await dlgOpen(), (await snzPosts()).pop(), await deckTop()], [false, '1 {"until":"2026-12-08T08:00"}', '3']);
await key('a', 'KeyA'); await sleep(400);   // 3 is one the demo refuses: keep it for later
const ub = await ev(`(()=>{const c=document.querySelector('[data-ui-deck] [data-ui-deck-card]:not(.leaving):not([hidden]):not(.behind)');c.scrollIntoView({block:'center'});const r=c.getBoundingClientRect();return [r.left+r.width/2, r.top+r.height/2, r.height]})()`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: ub[0], y: ub[1], button: 'left', clickCount: 1 });
for (let i = 1; i <= 10; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ub[0], y: ub[1] - (ub[2] * 0.5 * i) / 10, button: 'left', buttons: 1 }); await sleep(16); }
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ub[0], y: ub[1] - ub[2] * 0.5, button: 'left', clickCount: 1 }); await sleep(500);
check('snooze deck: a swipe up is the quick Tomorrow too', [await dlgOpen(), (await snzPosts()).pop(), await deckTop()], [false, '4 {"until":"2026-12-08T08:00"}', '5']);

// unread rows (v0.13): a violet 8px dot with its own label, the title bold; the others have neither
for (const [w, h, mobile] of [[1280, 800, false], [390, 844, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await nav('http://127.0.0.1:8199/');
  check(`unread ${w}: rows 2 and 5 have the dot, labelled, round, violet, before the title, title bold`, await ev(`(()=>{const rows=['1','2','3','4','5','6'].map(i=>document.querySelector('#items > .ui-item[data-ui-id="'+i+'"]'));return rows.map(r=>{const d=r.querySelector(':scope > .ui-dot');if(!d)return [r.dataset.uiId, getComputedStyle(r.querySelector('.ui-item-title')).fontWeight];const s=getComputedStyle(d),b=d.getBoundingClientRect(),t=r.querySelector('.ui-item-title').getBoundingClientRect();return [r.dataset.uiId, d.getAttribute('role'), d.getAttribute('aria-label'), Math.round(b.width), s.borderRadius, s.backgroundColor, b.right<=t.left, getComputedStyle(r.querySelector('.ui-item-title')).fontWeight]})})()`),
    [['1', '600'], ['2', 'img', 'Sin leer', 8, '50%', 'rgb(167, 139, 250)', true, '700'], ['3', '600'], ['4', '600'], ['5', 'img', 'Sin leer', 8, '50%', 'rgb(167, 139, 250)', true, '700'], ['6', '600']]);
}
await desk();

// a phone: the same menu as a bottom sheet
await phone();
await nav('http://127.0.0.1:8199/snooze?now=2026-12-11T18:30');
await clickRow(5); await sleep(300);
check('snooze phone: a bottom sheet across the width', await ev(`(()=>{const d=document.querySelector('dialog.ui-snooze[open]'),r=d.getBoundingClientRect();return [d.classList.contains('ui-snooze-sheet'), Math.round(r.left), Math.round(r.width), Math.abs(r.bottom-innerHeight)<2, document.querySelector('.ui-snooze-opt').getBoundingClientRect().height>=52]})()`), [true, 0, 390, true, true]);
check('snooze phone: Friday 18:30 offers Tomorrow, This weekend, Next week', await opts(), ['Tomorrow Sat 08:00', 'This weekend Sat 08:00', 'Next week Mon 08:00', 'Pick date & time']);
await key('Escape');
await nav('http://127.0.0.1:8199/snooze?now=2026-12-07T10:15&lang=es');
await clickRow(5); await sleep(300);
check('snooze phone: in Spanish on a Spanish page', [await ev(`document.querySelector('.ui-snooze-head').textContent`), (await opts())[1]], ['Posponer hasta…', 'Mañana mar 08:00']);
await key('Escape');
await desk();

console.log(fails.length ? `${fails.length} FAILED` : 'ALL OK');
ws.close();
process.exit(fails.length ? 1 : 0);
