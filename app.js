'use strict';
// Reframe. Everything happens in this browser tab: no image is ever sent anywhere.

const $ = id => document.getElementById(id);
const all = sel => [...document.querySelectorAll(sel)];

// id, name, width, height. Edit this list to change the platform presets.
const PRESETS = [
  ['ig', 'Instagram post', 1080, 1080],
  ['li', 'LinkedIn post', 1200, 627],
  ['x', 'X post', 1200, 675],
  ['story', 'Instagram story', 1080, 1920],
  ['yt', 'YouTube thumbnail', 1280, 720],
  ['pin', 'Pinterest pin', 1000, 1500],
  ['fb', 'Facebook post', 1200, 630],
  ['xh', 'X header', 1500, 500],
  ['lib', 'LinkedIn banner', 1584, 396],
];
const START_WITH = ['ig', 'li', 'x', 'story'];
const FORMATS = { 'image/jpeg': ['JPG', 'jpg'], 'image/webp': ['WebP', 'webp'], 'image/png': ['PNG', 'png'] };
const MB = 1e6, MAX_SIDE = 8000, BEST_QUALITY = 0.92, LOWEST_QUALITY = 0.2;

const makeSize = ([id, name, w, h]) => ({ id, name, w, h, format: 'image/jpeg', limit: 2, fit: false, pos: 50, on: true, result: null, el: null });
const state = {
  image: null, // { el, small, w, h, name, bytes, url, serial }
  sizes: PRESETS.filter(p => START_WITH.includes(p[0])).map(makeSize),
  selected: 'story', adding: false, bg: '#1b2a4a',
};
const current = () => state.sizes.find(s => s.id === state.selected) || state.sizes[0];
const phone = matchMedia('(max-width: 760px)');

/* ---------- Adding an image ---------- */

let loadSerial = 0;

function showLoadError(text) {
  const el = state.image ? $('replaceError') : $('uploadError');
  el.textContent = text;
  el.hidden = !text;
}

async function openFile(file) {
  if (!file || $('leave').open) return;
  const serial = ++loadSerial;
  showLoadError('');
  const ext = (/\.([^.]+)$/.exec(file.name) || [])[1] || '';
  const ok = FORMATS[file.type] || (!file.type && /^(png|jpe?g|webp)$/i.test(ext));
  if (!ok) {
    const kind = ext && ext.length < 6 ? ext.toUpperCase() + ' files' : 'this file';
    showLoadError(`We can't open ${kind}. Choose a PNG, JPG or WebP image.`);
    return;
  }
  const url = URL.createObjectURL(file);
  const el = new Image();
  el.src = url;
  try {
    await el.decode();
    if (!el.naturalWidth) throw new Error('empty image');
  } catch {
    URL.revokeObjectURL(url);
    if (serial === loadSerial) showLoadError('This file looks damaged. Export it again, then add the new copy.');
    return;
  }
  if (serial !== loadSerial) return URL.revokeObjectURL(url); // a newer file was chosen meanwhile

  if (state.image) URL.revokeObjectURL(state.image.url);
  const w = el.naturalWidth, h = el.naturalHeight, k = Math.min(1, 1600 / Math.max(w, h));
  const small = newCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  small.getContext('2d').drawImage(el, 0, 0, small.width, small.height);
  state.image = { el, small, w, h, name: file.name || 'image', bytes: file.size, url, serial };
  state.sizes.forEach(s => { s.pos = 50; s.result = null; });

  $('upload').hidden = true;
  $('workspace').hidden = false;
  document.body.classList.add('working');
  closeSettings();
  render();
  scrollTo(0, 0);
  $('main').scrollTop = 0;
  $('title').focus({ preventScroll: true });
}

$('file').addEventListener('change', e => { openFile(e.target.files[0]); e.target.value = ''; });
document.addEventListener('click', e => { if (e.target.closest('[data-choose]')) $('file').click(); });
document.addEventListener('paste', e => {
  const file = e.clipboardData && e.clipboardData.files[0];
  if (file) { e.preventDefault(); openFile(file); }
});
const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
document.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); $('dropHint').hidden = false; } });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('dropHint').hidden = true; });
document.addEventListener('drop', e => {
  $('dropHint').hidden = true;
  if (hasFiles(e)) { e.preventDefault(); openFile(e.dataTransfer.files[0]); }
});

/* ---------- Drawing one size (used for both previews and downloads) ---------- */

function newCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// The part of the image a crop keeps, as fractions of the image's width and height.
function cropArea(size) {
  const src = state.image.w / state.image.h, out = size.w / size.h;
  const w = Math.min(1, out / src), h = Math.min(1, src / out), p = size.pos / 100;
  return { w, h, x: (1 - w) * p, y: (1 - h) * p };
}

// Halving in steps keeps large reductions sharp in every browser.
function drawScaled(ctx, src, sx, sy, sw, sh, dx, dy, dw, dh) {
  let temp = null;
  while (sw / 2 >= dw && sh / 2 >= dh && sw >= 2 && sh >= 2) {
    const next = newCanvas(Math.round(sw / 2), Math.round(sh / 2));
    const c = next.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, sx, sy, sw, sh, 0, 0, next.width, next.height);
    if (temp) temp.width = 0; // frees memory promptly on phones
    src = temp = next;
    sx = sy = 0; sw = next.width; sh = next.height;
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
  if (temp) temp.width = 0;
}

function drawSize(canvas, size, src, srcW, srcH) {
  const ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (size.fit || size.format === 'image/jpeg') {
    ctx.fillStyle = size.fit ? state.bg : '#fff';
    ctx.fillRect(0, 0, W, H);
  }
  if (size.fit) {
    const k = Math.min(W / srcW, H / srcH), w = Math.max(1, srcW * k), h = Math.max(1, srcH * k);
    drawScaled(ctx, src, 0, 0, srcW, srcH, (W - w) / 2, (H - h) / 2, w, h);
  } else {
    const a = cropArea(size);
    drawScaled(ctx, src, a.x * srcW, a.y * srcH, a.w * srcW, a.h * srcH, 0, 0, W, H);
  }
}

/* ---------- Making the files ---------- */

const settingsKey = s => [state.image.serial, s.fit ? 'fit' + state.bg : 'crop' + s.pos, s.format, s.limit].join('|');
const isReady = s => !!s.result && s.result.key === settingsKey(s);
const toBlob = (canvas, type, q) => new Promise(done => canvas.toBlob(done, type, q));

async function makeFile(size) {
  const key = settingsKey(size), type = size.format, max = size.limit * MB, img = state.image;
  let blob = null;
  try {
    const canvas = newCanvas(size.w, size.h);
    drawSize(canvas, size, img.el, img.w, img.h);
    blob = await toBlob(canvas, type, BEST_QUALITY);
    if (blob && blob.size > max && type !== 'image/png') {
      // Look for the highest quality that still fits the limit.
      let low = LOWEST_QUALITY, high = BEST_QUALITY;
      blob = await toBlob(canvas, type, low);
      if (blob && blob.size <= max) {
        for (let i = 0; i < 6; i++) {
          const mid = (low + high) / 2, attempt = await toBlob(canvas, type, mid);
          if (attempt && attempt.size <= max) { blob = attempt; low = mid; } else high = mid;
        }
      }
    }
    canvas.width = 0;
  } catch { blob = null; }
  if (blob && blob.type !== type) blob = null;
  return { key, blob, over: !!blob && blob.size > max };
}

let working = false, timer = 0;
function queueFiles() {
  clearTimeout(timer);
  timer = setTimeout(runQueue, 200);
}
async function runQueue() {
  if (working) return;
  working = true;
  // Settings may change while a file is being made, so re-check after each one.
  let next;
  while ((next = state.sizes.find(s => s.on && !isReady(s)))) {
    next.result = await makeFile(next);
    update();
  }
  working = false;
}

/* ---------- Downloading ---------- */

const slug = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
function fileName(s) {
  const base = slug(state.image.name.replace(/\.[^.]+$/, '')) || 'image';
  return `${base}-${slug(s.name) || 'custom'}-${s.w}x${s.h}.${FORMATS[s.format][1]}`;
}

let saving = false;
async function download() {
  if (!state.sizes.length) return openAdd();
  const chosen = state.sizes.filter(s => s.on);
  if (saving || !chosen.length || !chosen.every(isReady)) return;
  const files = chosen.filter(s => s.result.blob).map(s => new File([s.result.blob], fileName(s), { type: s.format }));
  if (!files.length) return;
  saving = true;
  try {
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files })) {
      try {
        await navigator.share({ files });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return; // the person closed the share sheet
      }
    }
    for (const file of files) {
      const a = document.createElement('a'), url = URL.createObjectURL(file);
      a.href = url; a.download = file.name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      await new Promise(done => setTimeout(done, 300));
    }
  } finally { saving = false; }
}

/* ---------- Showing everything on screen ---------- */

function mbText(bytes, over) {
  const n = over ? Math.ceil(bytes / MB * 100) / 100 : bytes / MB; // never show "2.00" for a file just over 2
  return n < 0.01 ? 'under 0.01 MB' : n.toFixed(2) + ' MB';
}
function sizeText(s) {
  if (!s.on) return 'Not included';
  if (!isReady(s)) return 'Preparing…';
  return s.result.blob ? FORMATS[s.format][0] + ' · ' + mbText(s.result.blob.size, s.result.over) : "Couldn't be made";
}

function enlarged(s) {
  const kw = s.w / state.image.w, kh = s.h / state.image.h;
  if ((s.fit ? Math.min(kw, kh) : Math.max(kw, kh)) <= 1) return null;
  const byWidth = s.fit ? kw <= kh : kw >= kh;
  return byWidth ? ['width', s.w, state.image.w] : ['height', s.h, state.image.h];
}

function buildSize(s) {
  const li = document.createElement('li');
  li.innerHTML = '<button type="button" class="pick"><span class="thumb"><canvas></canvas></span><span><b></b><span class="num dims"></span><span class="num mb"></span></span></button><button type="button" class="gear iconBtn"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></button><label class="tick"><input type="checkbox" class="include"></label>';
  const q = c => li.querySelector(c);
  s.el = { li, pick: q('.pick'), canvas: q('canvas'), mb: q('.mb'), include: q('.include'), gear: q('.gear') };
  s.el.gear.setAttribute('aria-label', `Settings for ${s.name}`);
  s.el.gear.onclick = () => { state.selected = s.id; state.adding = false; update(); openSettings(); };
  q('b').textContent = s.name;
  q('.dims').textContent = `${s.w}×${s.h}`;
  s.el.include.setAttribute('aria-label', `Include ${s.name}, ${s.w}×${s.h}`);
  s.el.pick.onclick = () => { state.selected = s.id; state.adding = false; update(); };
  s.el.include.onchange = e => { s.on = e.target.checked; queueFiles(); update(); };
}

function drawThumb(s) {
  const [maxW, maxH] = phone.matches ? [64, 56] : [372, 112];
  const k = Math.min(maxW / s.w, maxH / s.h), dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.max(4, Math.round(s.w * k)), h = Math.max(4, Math.round(s.h * k));
  const key = [settingsKey(s), w, dpr].join();
  if (s.el.drawn === key) return;
  s.el.drawn = key;
  const c = s.el.canvas, small = state.image.small;
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  c.style.width = w + 'px';
  c.style.aspectRatio = w + '/' + h;
  drawSize(c, s, small, small.width, small.height);
}

// After the list of sizes or the image changes.
function render() {
  const img = state.image;
  $('title').textContent = 'Resize ' + img.name;
  $('metaName').textContent = $('metaName').title = img.name;
  $('metaRest').textContent = ` | ${img.w}×${img.h} | ${mbText(img.bytes)}`;
  $('stageImg').src = img.url;
  all('#sizes li:not(#addItem)').forEach(li => li.remove());
  state.sizes.forEach(s => { if (!s.el) buildSize(s); $('addItem').before(s.el.li); });

  $('extras').replaceChildren(...PRESETS.filter(p => !state.sizes.some(s => s.id === p[0])).map(p => {
    const b = document.createElement('button'), dims = document.createElement('span');
    b.type = 'button';
    dims.className = 'num';
    dims.textContent = `${p[2]}×${p[3]}`;
    b.append(p[1], dims);
    b.dataset.id = p[0];
    b.onclick = () => pickPreset(p);
    return b;
  }));
  queueFiles();
  update();
  updateArrows();
}

let noticeKey = '';
function showNotices(list) {
  const key = JSON.stringify(list.map(n => n.slice(0, 2)));
  if (key === noticeKey) return; // avoid repeating the message to screen readers
  noticeKey = key;
  $('notices').replaceChildren(...list.map(([text, label, action]) => {
    const p = document.createElement('p');
    p.className = 'notice';
    p.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.500 22 20.500H2ZM12 10v5M12 17.800v.1"/></svg><span class="noticeText"></span>';
    p.lastChild.textContent = text;
    if (label) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.onclick = action;
      p.append(b);
    }
    return p;
  }));
}

// After any setting changes.
function update() {
  if (!state.image) return;
  const s = current(), img = state.image;
  if (s) state.selected = s.id;

  const fit = !!s && s.fit;
  $('stage').style.setProperty('--r', fit ? s.w / s.h : img.w / img.h);
  $('stage').style.background = fit ? state.bg : '';
  $('stageImg').alt = fit ? `Your whole image inside the ${s.name} shape` : 'Your image' + (s ? `, showing the ${s.name} crop` : '');
  $('box').hidden = !s || fit;
  if (s && !fit) {
    const a = cropArea(s);
    $('box').dataset.move = a.w < 0.9995 ? 'x' : a.h < 0.9995 ? 'y' : '';
    Object.assign($('box').style, { left: a.x * 100 + '%', top: a.y * 100 + '%', width: a.w * 100 + '%', height: a.h * 100 + '%' });
  }

  for (const z of state.sizes) {
    drawThumb(z);
    z.el.pick.setAttribute('aria-pressed', z === s);
    z.el.li.classList.toggle('off', !z.on);
    z.el.include.checked = z.on;
    z.el.mb.textContent = sizeText(z);
  }

  const notices = [];
  if (s) {
    if (s.on && isReady(s) && !s.result.blob) notices.push(['This browser couldn\'t make an image this big. Choose a smaller size.']);
    if (s.on && isReady(s) && s.result.over) {
      const start = `This ${FORMATS[s.format][0]} is ${mbText(s.result.blob.size, true)}, over your ${s.limit} MB limit. `;
      if (s.format === 'image/png') notices.push([start + 'Switch to JPG or choose a smaller size.', 'Switch to JPG', () => { s.format = 'image/jpeg'; queueFiles(); update(); }]);
      else notices.push([start + 'Raise the limit or choose a smaller size.']);
    }
    const big = enlarged(s);
    if (big) notices.push([`May look soft: needs ${big[1]} px ${big[0]}, has ${big[2]} px`]);
  }
  showNotices(notices);

  $('done').hidden = $('downloadPanel').hidden = state.adding;
  $('addPanel').hidden = !state.adding;
  $('editPanel').hidden = state.adding || !s;
  $('addTile').setAttribute('aria-expanded', state.adding);
  $('addTop').setAttribute('aria-expanded', state.adding);
  $('bg').value = state.bg;
  if (s) {
    $('curName').textContent = s.name;
    $('remove').title = 'Delete';
    $('remove').setAttribute('aria-label', `Delete ${s.name}`);
    $('curSize').textContent = `${s.w}×${s.h} px · ${sizeText(s)}`;
    $('cropBtn').setAttribute('aria-pressed', !fit);
    $('fitBtn').setAttribute('aria-pressed', fit);
    $('bgRow').hidden = !fit;
    $('format').value = s.format;
    if (document.activeElement !== $('limit')) $('limit').value = s.limit; // don't fight someone typing
  }
  const area = s && !fit ? cropArea(s) : null;
  const room = area && (area.w < 0.9995 ? 'left or right' : area.h < 0.9995 ? 'up or down' : '');
  all('[data-slider]').forEach(box => {
    box.hidden = !room;
    if (!room) return;
    const name = box.classList.contains('phoneSlider') ? s.name + ' crop' : 'crop';
    box.querySelector('span').textContent = `Move ${name} ${room}`;
    box.querySelector('input').value = s.pos;
  });

  const chosen = state.sizes.filter(z => z.on), done = chosen.filter(isReady).length;
  const busy = done < chosen.length, good = chosen.filter(z => !isReady(z) || z.result.blob).length;
  const label = !state.sizes.length ? 'Add a size' : !good ? 'No sizes to download' : `Download ${good} image${good === 1 ? '' : 's'}`;
  const over = chosen.filter(z => isReady(z) && z.result.over).length;
  all('[data-export]').forEach(box => {
    // Phones have no room for the progress bar, so the button shows progress instead.
    box.querySelector('.download').textContent = busy && box.parentElement.id === 'foot' ? `Preparing ${done} of ${chosen.length}` : label;
    box.querySelector('.download').setAttribute('aria-disabled', busy || (!!state.sizes.length && !good));
    box.querySelector('.idle').hidden = busy;
    box.querySelector('.idle').classList.toggle('warn', over > 0);
    box.querySelector('.idle').textContent = !over ? 'Saved as separate files. Nothing is uploaded.' : over === 1 ? '1 image is over its MB limit. Select it to see why.' : `${over} images are over their MB limits. Select one to see why.`;
    box.querySelector('.busy').hidden = !busy;
    box.querySelector('.count').textContent = `${done} of ${chosen.length} done`;
    const bar = box.querySelector('progress');
    bar.max = chosen.length || 1; bar.value = done;
  });
}

/* ---------- Controls ---------- */

all('[data-export]').forEach(box => {
  box.innerHTML = '<button type="button" class="download"></button><div class="saveNote"><span class="idle">Saved as separate files. Nothing is uploaded.</span><div class="busy"><span class="count"></span><progress aria-label="Images prepared"></progress></div></div>';
  box.querySelector('.download').onclick = download;
});
all('[data-slider] input').forEach(i => i.addEventListener('input', () => { current().pos = Number(i.value); queueFiles(); update(); }));

/* Dragging the crop in the preview. It moves along whichever direction has spare image. */
let drag = null;
$('box').addEventListener('pointerdown', e => {
  if (drag || e.button) return;
  const a = cropArea(current()), stage = $('stage').getBoundingClientRect();
  const sideways = a.w < 0.9995, spare = sideways ? stage.width * (1 - a.w) : stage.height * (1 - a.h);
  if (spare < 1) return;
  drag = { id: e.pointerId, size: current(), sideways, spare, from: sideways ? e.clientX : e.clientY, pos: current().pos };
  $('box').setPointerCapture(e.pointerId);
});
$('box').addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const moved = (drag.sideways ? e.clientX : e.clientY) - drag.from;
  drag.size.pos = Math.min(100, Math.max(0, drag.pos + moved / drag.spare * 100));
  queueFiles();
  update();
});
for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) $('box').addEventListener(end, e => { if (drag && e.pointerId === drag.id) drag = null; });

const setFit = fit => { current().fit = fit; queueFiles(); update(); };
$('cropBtn').onclick = () => setFit(false);
$('fitBtn').onclick = () => setFit(true);
$('bg').oninput = e => { state.bg = e.target.value; queueFiles(); update(); };
$('format').onchange = e => { current().format = e.target.value; queueFiles(); update(); };
$('remove').onclick = () => {
  state.sizes = state.sizes.filter(s => s !== current());
  render();
  if (phone.matches) closeSettings();
  else ((current() && current().el.pick) || $('addTile')).focus();
};

const limitError = bad => { $('limitError').hidden = !bad; $('limit').setAttribute('aria-invalid', bad); };
$('limit').oninput = e => {
  const n = Number(e.target.value), ok = e.target.value !== '' && n > 0;
  limitError(!ok);
  if (ok) { current().limit = n; queueFiles(); update(); }
};
$('limit').onblur = e => { if (current()) e.target.value = current().limit; limitError(false); };

/* The sizes panel scrolls sideways on larger screens, with arrows when there is more to see */
function updateArrows() {
  const u = $('sizes'), more = !phone.matches && u.scrollWidth > u.clientWidth + 1;
  $('prev').hidden = $('next').hidden = !more;
  $('prev').disabled = u.scrollLeft < 2;
  $('next').disabled = u.scrollLeft + u.clientWidth > u.scrollWidth - 2;
}
const slide = way => $('sizes').scrollBy({ left: way * $('sizes').clientWidth * 0.8 });
$('prev').onclick = () => slide(-1);
$('next').onclick = () => slide(1);
$('sizes').addEventListener('scroll', updateArrows);
new ResizeObserver(updateArrows).observe($('sizes'));

/* Adding a size */
let addOpener = 'addTile';
function openAdd(e) {
  addOpener = e && e.currentTarget && e.currentTarget.id === 'addTop' ? 'addTop' : 'addTile';
  state.adding = true;
  update();
  $('addPanel').reset();
  customError();
  markPreset();
  $('settings').scrollTop = 0;
  if (phone.matches) openSettings();
  if (!phone.matches) ($('extras').querySelector('button') || $('cn')).focus();
}
function closeAdd() {
  if (phone.matches) { closeSettings(); return $('footAdd').focus(); }
  state.adding = false;
  update();
  $(addOpener).focus();
}
function addSize(size) {
  state.sizes.push(size);
  state.selected = size.id;
  state.adding = false;
  render();
  closeSettings();
  size.el.pick.focus({ preventScroll: true });
  const li = size.el.li, list = $('sizes');
  if (phone.matches) li.scrollIntoView({ block: 'center' });
  else list.scrollLeft += li.getBoundingClientRect().left - list.getBoundingClientRect().left - (list.clientWidth - li.offsetWidth) / 2;
}
$('addTile').onclick = $('addTop').onclick = e => state.adding ? closeAdd() : openAdd(e);
$('footAdd').onclick = openAdd;
$('cancelAdd').onclick = closeAdd;

function customError(field, text) {
  ['cn', 'cw', 'ch', 'cr', 'am'].forEach(id => $(id).setAttribute('aria-invalid', id === field));
  $('customError').textContent = text || '';
  $('customError').hidden = !text;
  if (field) $(field).focus();
}
function readRatio() {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:/x×]\s*(\d+(?:\.\d+)?)\s*$/i.exec($('cr').value);
  return m && +m[1] > 0 && +m[2] > 0 ? m[1] / m[2] : null;
}
// With a ratio typed in, one side fills in the other.
function fillFrom(id) {
  const r = readRatio(), v = Number($(id).value);
  if (!r) return;
  $(id === 'cw' ? 'ch' : 'cw').value = v > 0 ? Math.max(1, Math.round(id === 'cw' ? v / r : v * r)) : '';
}
$('cw').oninput = () => fillFrom('cw');
$('ch').oninput = () => fillFrom('ch');
$('cr').oninput = () => fillFrom($('cw').value || !$('ch').value ? 'cw' : 'ch');

// Choosing a platform fills in the form, so its format and Max MB can be set before adding.
function pickPreset([, name, w, h]) {
  $('cn').value = name; $('cw').value = w; $('ch').value = h; $('cr').value = '';
  customError();
  markPreset();
}
const typedPreset = () => PRESETS.find(p => p[1] === $('cn').value.trim() && p[2] === Number($('cw').value) && p[3] === Number($('ch').value));
function markPreset() {
  const p = typedPreset();
  for (const b of $('extras').children) b.setAttribute('aria-pressed', !!p && b.dataset.id === p[0]);
}
$('addPanel').addEventListener('input', markPreset);
$('addPanel').onsubmit = e => {
  e.preventDefault();
  if ($('cr').value.trim() && !readRatio()) return customError('cr', 'Enter a ratio like 4:5.');
  for (const [id, side] of [['cw', 'width'], ['ch', 'height']]) {
    const v = $(id).value.trim(), n = Number(v);
    if (!v || !(n >= 1)) return customError(id, `Enter a ${side} of 1 px or more.`);
    if (!Number.isInteger(n)) return customError(id, `Enter the ${side} as a whole number.`);
    if (n > MAX_SIDE) return customError(id, `Enter a ${side} of ${MAX_SIDE} px or less.`);
  }
  const limit = Number($('am').value);
  if (!(limit > 0)) return customError('am', 'Enter a limit above 0 MB.');
  const w = Number($('cw').value), h = Number($('ch').value);
  const name = $('cn').value.trim() || 'Custom size';
  // Same name and dimensions would also mean the same file name.
  if (state.sizes.some(s => slug(s.name) === slug(name) && s.w === w && s.h === h)) return customError('cn', 'You already have this size. Change its name or dimensions.');
  const size = makeSize(typedPreset() || [`custom-${name}-${w}x${h}`, name, w, h]);
  addSize(Object.assign(size, { limit, format: $('af').value }));
};

/* Settings sheet on phones */
const behind = ['bar', 'main', 'foot'];
function openSettings() {
  $('settings').classList.add('open');
  $('settings').setAttribute('role', 'dialog');
  $('settings').setAttribute('aria-modal', 'true');
  $('backdrop').hidden = false;
  behind.forEach(id => { $(id).inert = true; });
  document.body.style.overflow = 'hidden';
  $('settings').scrollTop = 0;
  $(state.adding ? 'addTitle' : 'done').focus();
}
function closeSettings() {
  if (!$('settings').classList.contains('open')) return;
  $('settings').classList.remove('open');
  $('settings').removeAttribute('role');
  $('settings').removeAttribute('aria-modal');
  $('backdrop').hidden = true;
  behind.forEach(id => { $(id).inert = false; });
  document.body.style.overflow = '';
  state.adding = false;
  update();
  ((current() && current().el.gear) || $('footAdd')).focus({ preventScroll: true });
}
$('done').onclick = closeSettings;
$('backdrop').onclick = closeSettings;
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || $('leave').open) return;
  if ($('settings').classList.contains('open')) closeSettings();
  else if (state.adding) closeAdd();
});
phone.addEventListener('change', () => { closeSettings(); update(); });

/* The logo goes back to the first screen, asking first when there is work to lose */
all('.brand').forEach(link => link.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return; // opening in a new tab or window loses nothing
  e.preventDefault();
  if (state.image) $('leave').showModal();
  else location.reload();
}));
$('leaveCancel').onclick = () => $('leave').close();
$('leaveGo').onclick = () => location.reload(); // a fresh page is a full reset; the theme is remembered
$('leave').addEventListener('click', e => {
  const r = $('leave').getBoundingClientRect();
  if (e.target === $('leave') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $('leave').close();
});

/* Dark or light */
function setLight(light) {
  document.body.classList.toggle('light', light);
  $('theme').setAttribute('aria-checked', light);
}
$('theme').onclick = () => {
  const light = !document.body.classList.contains('light');
  setLight(light);
  try { localStorage.setItem('reframe-theme', light ? 'light' : 'dark'); } catch { /* private browsing */ }
};
try { setLight(localStorage.getItem('reframe-theme') === 'light'); } catch { setLight(false); }

// Safari and some others can't create WebP files, so don't offer it there.
if (!newCanvas(1, 1).toDataURL('image/webp').startsWith('data:image/webp')) all('option[value="image/webp"]').forEach(o => o.remove());
