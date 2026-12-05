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
const VK = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, f: 70, i: 73, l: 76, s: 83, u: 85, '/': 191 };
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

console.log(fails.length ? `${fails.length} FAILED` : 'ALL OK');
ws.close();
process.exit(fails.length ? 1 : 0);
