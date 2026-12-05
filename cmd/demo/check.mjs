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
const VK = { Enter: 13, Escape: 27, ArrowLeft: 37, ArrowRight: 39, s: 83, u: 85 };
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

// a compact .btn-sm keeps 32px on a touch screen but takes taps 44px tall
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
await nav('http://127.0.0.1:8199/kit');
check('.btn-sm stays 32px on touch', await ev(`Math.round(document.querySelector('.btn-sm').getBoundingClientRect().height)`), 32);
check('.btn-sm takes a tap 6px above and below it', await ev(`(()=>{const b=document.querySelector('.btn-sm'),r=b.getBoundingClientRect(),x=r.left+r.width/2;return [r.top-6,r.bottom+5].every(y=>b.contains(document.elementFromPoint(x,y)))})()`), true);

console.log(fails.length ? `${fails.length} FAILED` : 'ALL OK');
ws.close();
process.exit(fails.length ? 1 : 0);
