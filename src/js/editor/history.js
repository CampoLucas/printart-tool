let msgTimer = 0;
function toast(text, err) {
  const m = $('msg');
  m.textContent = text;
  m.classList.toggle('err', !!err);
  m.onclick = () => { m.textContent = ''; };
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { m.textContent = ''; }, Math.max(err ? 10000 : 4000, text.length * 70));
}

const isText = o => o && (o.type === 'i-text' || o.type === 'text' || o.type === 'textbox' || o.type === 'curved-text');
const isShape = o => o && ['rect', 'ellipse', 'triangle', 'polygon'].includes(o.type);
const userObjects = () => app.cv.getObjects().filter(o => o.name !== '__bg' && !o.__proxy);
const getBg = () => app.cv.getObjects().find(o => o.name === '__bg');

function snapshot() {
  app.cv.getObjects().forEach(ensurePaints);
  const j = app.cv.toJSON(EXTRA_PROPS);
  j.objects.forEach(o => { if (o.imgId) o.src = 'img:' + o.imgId; });
  j.groups = Object.values(groupsOf(app.cv)).map(n => ({ ...n }));
  return JSON.stringify(j);
}

function resolveSnap(str) {
  const j = JSON.parse(str);
  j.objects.forEach(o => {
    if (o.imgId && String(o.src).startsWith('img:')) o.src = app.imgs[o.imgId] || '';
  });
  return migrateSnap(j);
}

function internSide(obj) {
  const seen = {};
  Object.keys(app.imgs).forEach(id => { seen[app.imgs[id]] = id; });
  (obj.objects || []).forEach(o => {
    if (o.type === 'image' && typeof o.src === 'string' && o.src.startsWith('data:')) {
      let id = o.imgId && app.imgs[o.imgId] === o.src ? o.imgId : seen[o.src];
      if (!id) { id = uid(); app.imgs[id] = o.src; seen[o.src] = id; }
      o.imgId = id;
      o.src = 'img:' + id;
    }
  });
  return obj;
}

let commitTimer = 0;
function queueCommit(delay) {
  if (app.busy) return;
  clearTimeout(commitTimer);
  commitTimer = setTimeout(commit, delay || 80);
}

function flushCommit() {
  if (commitTimer) { clearTimeout(commitTimer); commitTimer = 0; commit(); }
}

function commit() {
  commitTimer = 0;
  if (app.busy || !app.cur) return;
  const b = getBg();
  if (b) app.cv.sendToBack(b);
  cleanMasks();
  refreshCurves();
  const s = snapshot();
  if (app.hist[app.hi] !== s) {
    app.hist = app.hist.slice(0, app.hi + 1);
    app.hist.push(s);
    if (app.hist.length > 80) app.hist.shift();
    app.hi = app.hist.length - 1;
  }
  app.cur.sides[app.cur.opts.tshirt.side === 'back' && app.cur.product === 'tshirt' ? 'back' : 'front'] = s;
  app.cur.updated = Date.now();
  refreshLayers();
  refreshProps();
  syncBgUI();
  updateUndo();
  if (geo(app.cur).diecut) scheduleBack();
  scheduleSave();
}

function sideKey() {
  return app.cur.product === 'tshirt' && app.cur.opts.tshirt.side === 'back' ? 'back' : 'front';
}

function updateUndo() {
  $('undo').disabled = app.hi <= 0;
  $('redo').disabled = app.hi >= app.hist.length - 1;
}

async function restore(str) {
  app.imgEdit = null;
  $('imgBar').hidden = true;
  app.busy = true;
  const cv = app.cv;
  cv.discardActiveObject();
  const data = str ? resolveSnap(str) : migrateSnap({ objects: [] });
  const { groups, ...scene } = data;
  await new Promise(res => cv.loadFromJSON(scene, res));
  loadGroups(cv, data);
  await preloadFills(cv);
  if (app.enter && !cv.groups[app.enter]) app.enter = null;
  await ensureFonts(fontsIn(cv.getObjects()));
  refreshTextLayout();
  syncBg();
  applyFlags();
  updateEnterBar();
  app.busy = false;
  cv.requestRenderAll();
  refreshLayers();
  refreshProps();
  syncBgUI();
  drawBack();
}

async function undo() {
  flushCommit();
  if (app.hi <= 0) return;
  app.hi--;
  await restore(app.hist[app.hi]);
  app.cur.sides[sideKey()] = app.hist[app.hi];
  updateUndo();
  scheduleSave();
}

async function redo() {
  flushCommit();
  if (app.hi >= app.hist.length - 1) return;
  app.hi++;
  await restore(app.hist[app.hi]);
  app.cur.sides[sideKey()] = app.hist[app.hi];
  updateUndo();
  scheduleSave();
}

function resetHistory() {
  app.hist = [snapshot()];
  app.hi = 0;
  updateUndo();
}

function syncBg() {
  const b = getBg();
  if (!b) return;
  const g = geo(app.cur);
  const die = g.diecut;
  b.set({
    left: die ? g.margin * K : 0,
    top: die ? g.margin * K : 0,
    width: die ? g.w * K : g.cw * K,
    height: die ? g.h * K : g.ch * K,
    originX: 'left', originY: 'top', scaleX: 1, scaleY: 1, angle: 0
  });
  b.setCoords();
  app.cv.sendToBack(b);
}

function setBg(on, color) {
  const cv = app.cv;
  let b = getBg();
  if (!on) {
    if (b) cv.remove(b);
    return;
  }
  if (!b) {
    b = new fabric.Rect({
      name: '__bg', selectable: false, evented: false, hoverCursor: 'default',
      strokeWidth: 0, lockMovementX: true, lockMovementY: true
    });
    cv.add(b);
  }
  setObjPaint(b, 'fill', color);
  syncBg();
}

function syncBgUI() {
  const b = getBg();
  $('bgOn').checked = !!b;
  if (b) syncPaint('bgColor', paintOf(b, 'fill', '#ffffff'));
}

const PALETTE = ['#ff5a1f', '#2f5de0', '#f4c20d', '#1fb28a', '#8a4de0', '#f4f4f1', '#17181b'];
let palIdx = 0;

function centerPlace(o) {
  const g = geo(app.cur);
  o.set({ left: g.cw / 2 * K, top: g.ch / 2 * K, originX: 'center', originY: 'center' });
}

function addObject(o, name) {
  o.name = name;
  centerPlace(o);
  if (app.enter && groupsOf(app.cv)[app.enter]) o.gid = app.enter;
  app.cv.add(o);
  app.cv.setActiveObject(o);
  app.cv.requestRenderAll();
  queueCommit();
}

function baseMM() {
  const g = geo(app.cur);
  return Math.min(g.w, g.h);
}

async function addText() {
  await ensureFonts(['Bebas Neue']);
  const dark = app.cur.product === 'tshirt' && luma(app.cur.opts.tshirt.color) < 0.45;
  const t = new fabric.IText('Text', {
    fontFamily: 'Bebas Neue',
    fontSize: baseMM() * 0.22 * K,
    fill: dark ? '#f4f4f1' : '#17181b',
    stroke: '#ffffff',
    strokeWidth: 0,
    paintFirst: 'stroke',
    strokeLineJoin: 'round',
    textAlign: 'center'
  });
  addObject(t, 'Text');
}

function addShape(kind) {
  const s = baseMM() * 0.4 * K;
  const fill = PALETTE[palIdx++ % PALETTE.length];
  const common = { fill, stroke: '#17181b', strokeWidth: 0, strokeLineJoin: 'round', strokeUniform: true };
  let o;
  if (kind === 'rect') o = new fabric.Rect({ ...common, width: s, height: s });
  else if (kind === 'ellipse') o = new fabric.Ellipse({ ...common, rx: s / 2, ry: s / 2 });
  else if (kind === 'tri') o = new fabric.Triangle({ ...common, width: s, height: s * 0.9 });
  else {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const r = i % 2 ? s * 0.22 : s * 0.5;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    o = new fabric.Polygon(pts, common);
  }
  addObject(o, { rect: 'Rectangle', ellipse: 'Ellipse', tri: 'Triangle', star: 'Star' }[kind]);
}

const readFile = (f, as) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  as === 'text' ? r.readAsText(f) : r.readAsDataURL(f);
});

function loadImageEl(url) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = url;
  });
}

async function addFile(f) {
  const g = geo(app.cur);
  const fit = Math.min(g.w, g.h) * 0.6 * K;
  const isSvg = f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
  const label = f.name.replace(/\.[^.]+$/, '') || 'Image';
  if (isSvg) {
    const text = await readFile(f, 'text');
    const grp = await new Promise((res, rej) => {
      fabric.loadSVGFromString(text, (objs, opts) => {
        if (!objs || !objs.length) return rej(new Error('empty'));
        res(fabric.util.groupSVGElements(objs, opts));
      });
    });
    const sc = fit / Math.max(grp.width, grp.height);
    grp.set({ scaleX: sc, scaleY: sc });
    addObject(grp, label);
    return;
  }
  const url = await readFile(f, 'url');
  const id = uid();
  app.imgs[id] = url;
  const img = await new Promise(res => fabric.Image.fromURL(url, res));
  img.imgId = id;
  const sc = Math.min(fit / Math.max(img.width, img.height), 1);
  img.set({ scaleX: sc, scaleY: sc });
  addObject(img, label);
}

async function addFiles(files) {
  for (const f of files) {
    if (!/^image\/(png|jpeg|svg\+xml)$/.test(f.type) && !/\.(png|jpe?g|svg)$/i.test(f.name)) {
      toast(`${f.name} is not a PNG, JPG or SVG file.`, true);
      continue;
    }
    try { await addFile(f); } catch (e) { toast(`Could not import ${f.name}.`, true); }
  }
}

function layerName(o) {
  if (isText(o)) return `"${(o.text || '').replace(/\s+/g, ' ').slice(0, 22)}"`;
  return o.name || o.type;
}

function layerTag(o) {
  if (isText(o)) return 'TXT';
  if (o.isMask) return 'MASK';
  if (o.type === 'image') return 'IMG';
  if (o.type === 'group') return 'SVG';
  return 'SHP';
}

function refreshProps() {
  const cv = app.cv;
  const o = cv.getActiveObject();
  const panel = $('selPanel');
  panel.hidden = !o || isProxy(o);
  syncGroupButtons();
  if (panel.hidden) return;
  const ent = selEntity();
  const multi = !ent;
  const node = isNode(ent) ? ent : null;
  const leaf = multi || node ? null : ent;
  const locked = !multi && entLocked(ent);
  const g = geo(app.cur);
  $('selName').textContent = multi
    ? `${cv.getActiveObjects().length} layers`
    : node ? `${node.name} (group)` : layerName(leaf);
  $('lockNote').hidden = !locked;
  $('selPanel').querySelectorAll('input, select, button').forEach(el => { el.disabled = locked; });
  $('unlockBtn').disabled = false;
  syncMaskPanel(ent, multi);
  if (locked) $('maskPanel').querySelectorAll('input, select, button').forEach(el => { el.disabled = true; });
  ['oFront', 'oUp', 'oDown', 'oBack'].forEach(id => { $(id).disabled = multi || locked; });
  if (locked) {
    $('txtPanel').hidden = true;
    $('shapePanel').hidden = true;
    $('imgPanel').hidden = true;
    return;
  }
  ['pX', 'pY', 'pW', 'pH', 'pRot', 'pOp', 'fH', 'fV'].forEach(id => { $(id).disabled = multi; });
  $('txtPanel').hidden = !leaf || !isText(leaf);
  $('shapePanel').hidden = !leaf || !isShape(leaf);
  $('imgPanel').hidden = !leaf || leaf.type !== 'image';
  if (multi) return;
  const r = o.getBoundingRect(true, true);
  $('pX').value = fmt((r.left + r.width / 2) / K - g.cw / 2);
  $('pY').value = fmt((r.top + r.height / 2) / K - g.ch / 2);
  $('pW').value = fmt(o.getScaledWidth() / K);
  $('pH').value = fmt(o.getScaledHeight() / K);
  $('pRot').value = fmt(((o.angle % 360) + 360) % 360);
  const op = node ? node.opacity : o.opacity;
  $('pOp').value = Math.round((op == null ? 1 : op) * 100);
  if (!leaf) return;
  if (isText(leaf)) {
    $('tFont').value = leaf.fontFamily;
    $('tSize').value = fmt(px2pt(leaf.fontSize * (leaf.scaleY || 1)));
    syncPaint('tFill', paintOf(leaf, 'fill', '#000000'));
    syncPaint('tStroke', paintOf(leaf, 'stroke', '#ffffff'));
    $('tStrokeW').value = fmt((leaf.strokeWidth || 0) / K);
    document.querySelectorAll('#tAlign button').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.a === (leaf.textAlign || 'left')))
    );
  }
  if (isShape(leaf)) {
    syncPaint('sFill', paintOf(leaf, 'fill', '#000000'));
    syncPaint('sStroke', paintOf(leaf, 'stroke', '#17181b'));
    $('sStrokeW').value = fmt((leaf.strokeWidth || 0) / K);
  }
  syncExtraProps(leaf);
}

function syncGroupButtons() {
  if (!app.cv || !$('grpBtn')) return;
  const e = selEntity();
  const units = selUnits().filter(u => !entLocked(u));
  $('grpBtn').disabled = !units.length || (units.length === 1 && isNode(units[0]));
  $('ungrpBtn').disabled = !(e && isNode(e)) || entLocked(e);
}

function toHex(c, fallback) {
  if (typeof c !== 'string') return fallback;
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(c)) return '#' + c.slice(1).split('').map(x => x + x).join('');
  const m = c.match(/\d+/g);
  if (m && m.length >= 3) return '#' + m.slice(0, 3).map(v => (+v).toString(16).padStart(2, '0')).join('');
  return fallback;
}

function withSel(fn, opts) {
  const o = app.cv.getActiveObject();
  const ent = selEntity();
  if (!o || !ent || entLocked(ent)) return;
  fn(o, ent);
  o.dirty = true;
  o.setCoords();
  app.cv.requestRenderAll();
  queueCommit(opts && opts.delay);
  if (!opts || opts.refresh !== false) refreshProps();
}

function setBoxSize(o, w, h, ratio) {
  const cw = o.getScaledWidth() / K, ch = o.getScaledHeight() / K;
  let fx = w ? w / cw : null, fy = h ? h / ch : null;
  if (ratio) { fx = fx || fy; fy = fy || fx; }
  o.set({ scaleX: o.scaleX * (fx || 1), scaleY: o.scaleY * (fy || 1) });
}

