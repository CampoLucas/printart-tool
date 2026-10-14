/**
 * A group in the layer tree. Its layers stay on the canvas in one block and point to the group
 * through their gid.
 */
class GNode {
  constructor(id, name) {
    this.id = id;
    this.name = name || 'Group';
    this.gid = null;
    this.visible = true;
    this.locked = false;
    this.open = true;
    this.opacity = 1;
    this.masks = [];
    this.isMask = false;
    this.maskId = null;
  }
}

const MASK_MODES = ['intersect', 'add', 'subtract'];
const isNode = e => e instanceof GNode;
const isProxy = o => !!o && !!o.__proxy;
const groupsOf = c => c.groups || (c.groups = {});
const imgFill = o => !!o && !!o.fillSpec && o.fillSpec.kind === 'image';
const cleanEntries = list => (Array.isArray(list)
  ? list.filter(m => m && m.ref).map(m => ({
    ref: m.ref,
    mode: MASK_MODES.includes(m.mode) ? m.mode : 'intersect',
    inv: !!m.inv,
    hide: !!m.hide
  }))
  : []);

function loadGroups(c, data) {
  const G = {};
  (data.groups || []).forEach(g => {
    const n = Object.assign(new GNode(g.id, g.name), g);
    n.masks = cleanEntries(n.masks);
    G[n.id] = n;
  });
  c.groups = G;
}

function migrateSnap(j) {
  const byMask = {};
  (j.objects || []).forEach(o => { if (o.isMask && o.maskId) byMask[o.maskId] = o; });
  (j.objects || []).forEach(o => {
    const list = cleanEntries(o.masks);
    if (o.maskRef) list.push({
      ref: o.maskRef,
      mode: 'intersect',
      inv: !!(byMask[o.maskRef] && byMask[o.maskRef].maskInvert),
      hide: false
    });
    o.masks = list;
    delete o.maskRef;
    delete o.maskInvert;
  });
  j.groups = Array.isArray(j.groups) ? j.groups : [];
  return j;
}

const RS = { w: 1, h: 1 };
const scratchPool = [];

function scr(lvl, slot, vt) {
  const row = scratchPool[lvl] || (scratchPool[lvl] = []);
  const c = row[slot] || (row[slot] = document.createElement('canvas'));
  if (c.width !== RS.w || c.height !== RS.h) { c.width = RS.w; c.height = RS.h; }
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'source-over';
  x.globalAlpha = 1;
  x.clearRect(0, 0, RS.w, RS.h);
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  if (vt) x.setTransform(vt);
  return x;
}

function freeScratch() {
  scratchPool.forEach(r => r.forEach(c => { c.width = c.height = 0; }));
  scratchPool.length = 0;
}

function sceneIndex(c) {
  if (c.__ix) return c.__ix;
  const G = groupsOf(c);
  const kids = {}, src = {};
  c._objects.forEach(o => {
    if (o.isMask && o.maskId) src[o.maskId] = o;
    for (let g = o.gid, k = 0; g && G[g] && k < 50; g = G[g].gid, k++) (kids[g] || (kids[g] = [])).push(o);
  });
  Object.values(G).forEach(n => { if (n.isMask && n.maskId) src[n.maskId] = n; });
  const ix = { kids, src };
  if (c.__inRender) c.__ix = ix;
  return ix;
}

const leavesOf = (c, n) => sceneIndex(c).kids[n.id] || [];
const srcOf = (c, id) => sceneIndex(c).src[id] || null;
const entLeaves = (c, e) => (isNode(e) ? leavesOf(c, e) : [e]);

function ancestors(c, e) {
  const G = groupsOf(c), out = [];
  for (let g = e.gid, k = 0; g && G[g] && k < 50; g = G[g].gid, k++) out.push(G[g]);
  return out;
}

function activeMasks(c, e) {
  if (!e.masks || !e.masks.length) return [];
  const out = [];
  e.masks.forEach(en => {
    if (en.hide) return;
    const s = srcOf(c, en.ref);
    if (!s || s === e || s.visible === false) return;
    out.push({ en, s });
  });
  return out;
}

const hasEffect = (c, n) => !!n.isMask || (n.opacity != null && n.opacity < 1) || activeMasks(c, n).length > 0;

function flowOf(c, o, root) {
  const chain = ancestors(c, o);
  let end = chain.length;
  if (root) {
    const i = chain.indexOf(root);
    if (i >= 0) end = i;
  }
  for (let i = end - 1; i >= 0; i--) {
    if (chain[i].visible === false) return { hidden: true };
    if (hasEffect(c, chain[i])) return { node: chain[i] };
  }
  return {};
}

function isUsed(c, e) {
  if (!e.maskId) return false;
  const hit = x => (x.masks || []).some(m => m.ref === e.maskId);
  return c._objects.some(hit) || Object.values(groupsOf(c)).some(hit);
}

function paintLeaf(o, ctx, vt, lvl) {
  if (imgFill(o)) renderImageFill(o, ctx, vt, lvl);
  else baseObjRender.call(o, ctx);
}

function drawEntity(c, s, ctx, vt, lvl) {
  if (isNode(s)) drawNode(c, s, ctx, vt, lvl, true);
  else drawLeaf(c, s, ctx, vt, lvl);
}

/**
 * Cuts the content canvas A by the alpha of each mask in order: intersect multiplies, add unions,
 * subtract removes. Invert flips one mask before it is combined.
 */
function applyMasks(c, A, ms, vt, lvl) {
  const R = scr(lvl, 1);
  ms.forEach(({ en, s }, i) => {
    const M = scr(lvl, 2, vt);
    drawEntity(c, s, M, vt, lvl + 1);
    M.setTransform(1, 0, 0, 1, 0, 0);
    let from = M.canvas;
    if (en.inv) {
      const T = scr(lvl, 3);
      T.fillStyle = '#ffffff';
      T.fillRect(0, 0, RS.w, RS.h);
      T.globalCompositeOperation = 'destination-out';
      T.drawImage(M.canvas, 0, 0);
      T.globalCompositeOperation = 'source-over';
      from = T.canvas;
    }
    const mode = en.mode || 'intersect';
    if (i === 0) {
      if (mode === 'subtract') {
        R.fillStyle = '#ffffff';
        R.fillRect(0, 0, RS.w, RS.h);
        R.globalCompositeOperation = 'destination-out';
      }
    } else {
      R.globalCompositeOperation = mode === 'add'
        ? 'source-over'
        : mode === 'subtract' ? 'destination-out' : 'destination-in';
    }
    R.drawImage(from, 0, 0);
    R.globalCompositeOperation = 'source-over';
  });
  A.save();
  A.setTransform(1, 0, 0, 1, 0, 0);
  A.globalCompositeOperation = 'destination-in';
  A.drawImage(R.canvas, 0, 0);
  A.restore();
}

function drawLeaf(c, o, ctx, vt, lvl) {
  if (o.visible === false || lvl > 12) return;
  const ms = activeMasks(c, o);
  if (!ms.length) {
    paintLeaf(o, ctx, vt, lvl);
    return;
  }
  const A = scr(lvl, 0, vt);
  paintLeaf(o, A, vt, lvl + 1);
  applyMasks(c, A, ms, vt, lvl);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(A.canvas, 0, 0);
  ctx.restore();
}

function drawNode(c, n, ctx, vt, lvl, asMask) {
  if (lvl > 12) return;
  if (n.isMask && !asMask) {
    drawGhost(c, n, ctx, vt, lvl);
    return;
  }
  const A = scr(lvl, 0, vt);
  leavesOf(c, n).forEach(o => renderIn(c, o, A, vt, n, lvl + 1));
  const ms = activeMasks(c, n);
  if (ms.length) applyMasks(c, A, ms, vt, lvl);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha *= n.opacity == null ? 1 : n.opacity;
  ctx.drawImage(A.canvas, 0, 0);
  ctx.restore();
}

function drawGhost(c, e, ctx, vt, lvl) {
  if (e.visible === false || !c.getActiveObjects) return;
  const picked = entLeaves(c, e).some(o => c.getActiveObjects().includes(o));
  if (isUsed(c, e) && !picked) return;
  const M = scr(lvl, 2, vt);
  drawEntity(c, e, M, vt, lvl + 1);
  M.setTransform(1, 0, 0, 1, 0, 0);
  M.globalCompositeOperation = 'source-in';
  M.fillStyle = 'rgba(217, 58, 16, .38)';
  M.fillRect(0, 0, RS.w, RS.h);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(M.canvas, 0, 0);
  ctx.restore();
}

/**
 * Draws one layer in the context of the group it is being rendered for. A group with an effect
 * (opacity, masks, or being a mask) is drawn once, as a whole, when its first layer comes up.
 */
function renderIn(c, o, ctx, vt, root, lvl) {
  if (lvl > 12) return;
  const f = flowOf(c, o, root);
  if (f.hidden) return;
  if (f.node) {
    if (leavesOf(c, f.node)[0] === o) drawNode(c, f.node, ctx, vt, lvl, false);
    return;
  }
  if (o.isMask) {
    drawGhost(c, o, ctx, vt, lvl);
    return;
  }
  drawLeaf(c, o, ctx, vt, lvl);
}

function renderSolo(c, o, ctx) {
  const s = c.__solo;
  RS.w = ctx.canvas.width;
  RS.h = ctx.canvas.height;
  const vt = ctx.getTransform();
  if (c.__soloMode === 'mask') {
    if (c.__maskDone) return;
    c.__maskDone = true;
    const A = scr(0, 0);
    A.fillStyle = '#ffffff';
    A.fillRect(0, 0, RS.w, RS.h);
    A.setTransform(vt);
    applyMasks(c, A, activeMasks(c, s), vt, 0);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(A.canvas, 0, 0);
    ctx.restore();
    return;
  }
  if (isNode(s)) {
    if (leavesOf(c, s)[0] === o) drawNode(c, s, ctx, vt, 0, true);
  } else if (s === o) {
    drawLeaf(c, o, ctx, vt, 0);
  }
}

const imgEls = {};

function loadImgEl(id) {
  const url = app.imgs[id];
  if (!url) return Promise.resolve(null);
  const hit = imgEls[id];
  if (hit && hit.url === url) return hit.p;
  const ent = { url, el: null };
  ent.p = new Promise(res => {
    const el = new Image();
    el.onload = () => { ent.el = el; res(el); };
    el.onerror = () => res(null);
    el.src = url;
  });
  imgEls[id] = ent;
  return ent.p;
}

function readyImg(id) {
  const h = imgEls[id];
  return h && h.el && h.url === app.imgs[id] ? h.el : null;
}

function preloadFills(c) {
  return Promise.all(c.getObjects().filter(imgFill).map(o => loadImgEl(o.fillSpec.imgId)));
}

/**
 * Maps the fill image (centered, in its own pixels) into the shape's local space, from the fit mode
 * plus the user's offset, scale and rotation.
 */
function imageMatrix(spec, o, el) {
  const w = o.width, h = o.height, iw = el.naturalWidth, ih = el.naturalHeight;
  const fit = Math.min(w / iw, h / ih);
  let bx, by;
  if (spec.fit === 'stretch') { bx = w / iw; by = h / ih; }
  else if (spec.fit === 'fit') bx = by = fit;
  else if (spec.fit === 'tile') bx = by = fit / 2;
  else bx = by = Math.max(w / iw, h / ih);
  const rot = (spec.rot || 0) * Math.PI / 180;
  const sx = bx * (spec.sx == null ? 1 : spec.sx), sy = by * (spec.sy == null ? 1 : spec.sy);
  const cos = Math.cos(rot), sin = Math.sin(rot);
  return [cos * sx, sin * sx, -sin * sy, cos * sy, spec.cx || 0, spec.cy || 0];
}

/**
 * Draws a shape or text whose fill is an image: the shape gives the clip, the image is placed
 * inside it, then alpha, opacity and shadow apply to the result and the outline goes on top.
 */
function renderImageFill(o, ctx, vt, lvl) {
  const spec = o.fillSpec;
  const el = readyImg(spec.imgId);
  if (!el) loadImgEl(spec.imgId).then(() => { if (o.canvas) o.canvas.requestRenderAll(); });
  const keep = { fill: o.fill, stroke: o.stroke, opacity: o.opacity, shadow: o.shadow, cache: o.objectCaching };
  try {
    o.objectCaching = false;
    o.shadow = null;
    if (el) {
      o.fill = '#000000';
      o.stroke = null;
      o.opacity = 1;
      const S = scr(lvl, 0, vt);
      baseObjRender.call(o, S);
      S.save();
      S.globalCompositeOperation = 'source-in';
      S.transform(...o.calcOwnMatrix());
      const m = imageMatrix(spec, o, el);
      if (spec.fit === 'tile') {
        const pat = S.createPattern(el, 'repeat');
        pat.setTransform(new DOMMatrix(m).translateSelf(-el.naturalWidth / 2, -el.naturalHeight / 2));
        S.fillStyle = pat;
        const pad = (keep.stroke ? o.strokeWidth || 0 : 0) + 4;
        S.fillRect(-o.width / 2 - pad, -o.height / 2 - pad, o.width + pad * 2, o.height + pad * 2);
      } else {
        S.transform(...m);
        S.drawImage(el, -el.naturalWidth / 2, -el.naturalHeight / 2);
      }
      S.restore();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha *= (keep.opacity == null ? 1 : keep.opacity) * (spec.alpha == null ? 1 : spec.alpha);
      if (o.globalCompositeOperation) ctx.globalCompositeOperation = o.globalCompositeOperation;
      const sh = keep.shadow;
      if (sh && sh.color) {
        const k = Math.hypot(vt.a, vt.b), sc = o.getObjectScaling();
        ctx.shadowColor = sh.color;
        ctx.shadowBlur = sh.blur * k * (sc.scaleX + sc.scaleY) / 2;
        ctx.shadowOffsetX = sh.offsetX * k * sc.scaleX;
        ctx.shadowOffsetY = sh.offsetY * k * sc.scaleY;
      }
      ctx.drawImage(S.canvas, 0, 0);
      ctx.restore();
    }
    if (keep.stroke && o.strokeWidth > 0) {
      o.fill = null;
      o.stroke = keep.stroke;
      o.opacity = keep.opacity;
      baseObjRender.call(o, ctx);
    }
  } finally {
    o.fill = keep.fill;
    o.stroke = keep.stroke;
    o.opacity = keep.opacity;
    o.shadow = keep.shadow;
    o.objectCaching = keep.cache;
  }
}

const IMG_CTL = new fabric.Control({
  x: 0.5, y: -0.5, offsetX: 20, offsetY: -20, sizeX: 24, sizeY: 24, cursorStyle: 'pointer',
  mouseUpHandler: (e, t) => { if (t.target && imgFill(t.target)) enterImageEdit(t.target); return true; },
  render(ctx, left, top) {
    ctx.save();
    ctx.translate(left, top);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#d93a10';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeRect(-5, -4, 10, 8);
    ctx.beginPath();
    ctx.moveTo(-5, 3);
    ctx.lineTo(-1, -1);
    ctx.lineTo(2, 2);
    ctx.lineTo(5, -1);
    ctx.stroke();
    ctx.restore();
  }
});

function syncImgControl(o) {
  const on = imgFill(o);
  if (on === !!o.__imgCtl) return;
  const c = Object.assign({}, o.controls);
  if (on) c.imgEdit = IMG_CTL;
  else delete c.imgEdit;
  o.controls = c;
  o.__imgCtl = on;
}

function placeProxy(p, o, el) {
  const m = fabric.util.multiplyTransformMatrices(o.calcTransformMatrix(), imageMatrix(o.fillSpec, o, el));
  const d = fabric.util.qrDecompose(m);
  p.set({
    left: d.translateX, top: d.translateY,
    scaleX: d.scaleX, scaleY: d.scaleY,
    angle: d.angle, skewX: d.skewX || 0, skewY: 0,
    flipX: false, flipY: false
  });
  p.setCoords();
}

function syncFromProxy() {
  const ed = app.imgEdit;
  if (!ed || !ed.target.canvas) return;
  const o = ed.target, spec = o.fillSpec;
  const L = fabric.util.multiplyTransformMatrices(
    fabric.util.invertTransform(o.calcTransformMatrix()),
    ed.proxy.calcTransformMatrix()
  );
  const d = fabric.util.qrDecompose(L);
  const base = imageMatrix({ ...spec, sx: 1, sy: 1, rot: 0, cx: 0, cy: 0 }, o, ed.el);
  spec.cx = round3(d.translateX);
  spec.cy = round3(d.translateY);
  spec.rot = round3(d.angle);
  spec.sx = round3(d.scaleX / base[0]);
  spec.sy = round3(d.scaleY / base[3]);
  o.dirty = true;
  o.canvas.requestRenderAll();
}

async function enterImageEdit(o) {
  if (!imgFill(o) || isLockedEff(o) || !o.canvas) return;
  if (app.imgEdit) exitImageEdit(false);
  const el = await loadImgEl(o.fillSpec.imgId);
  if (!el || !o.canvas) return;
  const cv = app.cv;
  const p = new fabric.Image(el, {
    originX: 'center', originY: 'center', opacity: 0.45, objectCaching: false,
    borderColor: '#d93a10', cornerColor: '#d93a10', cornerStyle: 'circle', transparentCorners: false, name: '__imgedit'
  });
  p.__proxy = true;
  p.excludeFromExport = true;
  placeProxy(p, o, el);
  app.imgEdit = { target: o, proxy: p, el };
  p.on({ moving: syncFromProxy, scaling: syncFromProxy, rotating: syncFromProxy });
  app.busy = true;
  app.normalizing = true;
  try {
    cv.add(p);
    cv.setActiveObject(p);
  } finally {
    app.busy = false;
    app.normalizing = false;
  }
  $('imgBarName').textContent = o.name || 'shape';
  $('imgBar').hidden = false;
  onSel();
  cv.requestRenderAll();
}

function exitImageEdit(reselect) {
  const ed = app.imgEdit;
  if (!ed) return;
  app.imgEdit = null;
  const cv = app.cv;
  app.busy = true;
  app.normalizing = true;
  try {
    cv.remove(ed.proxy);
  } finally {
    app.busy = false;
    app.normalizing = false;
  }
  $('imgBar').hidden = true;
  if (reselect !== false && ed.target.canvas) selectLeaves([ed.target]);
  else cv.requestRenderAll();
}

function resetImagePlacement(spec) {
  Object.assign(spec, { cx: 0, cy: 0, sx: 1, sy: 1, rot: 0 });
  return spec;
}

const baseRenderCanvas = fabric.StaticCanvas.prototype.renderCanvas;
fabric.StaticCanvas.prototype.renderCanvas = function (ctx, objects) {
  this.__inRender = true;
  this.__ix = null;
  try {
    return baseRenderCanvas.call(this, ctx, objects);
  } finally {
    this.__inRender = false;
    this.__ix = null;
  }
};

const baseObjRender = fabric.Object.prototype.render;
fabric.Object.prototype.render = function (ctx) {
  if (this.fillSpec || this.strokeSpec) ensurePaints(this);
  const c = this.canvas;
  if (!c || this.__proxy || (this.group && this.group.type !== 'activeSelection')) return baseObjRender.call(this, ctx);
  if (c.__solo) return renderSolo(c, this, ctx);
  if (!this.gid && !this.isMask && !(this.masks && this.masks.length) && !imgFill(this))
    return baseObjRender.call(this, ctx);
  RS.w = ctx.canvas.width;
  RS.h = ctx.canvas.height;
  renderIn(c, this, ctx, ctx.getTransform(), null, 0);
};

const entName = e => (isNode(e) ? e.name : layerName(e));
const entMasks = e => e.masks || (e.masks = []);

function entZ(c, e) {
  const l = entLeaves(c, e);
  return l.length ? Math.max(...l.map(o => c._objects.indexOf(o))) : -1;
}

const isLockedEff = o => !!o.locked || ancestors(app.cv, o).some(n => n.locked);
const entLocked = e => (isNode(e) ? !!e.locked || ancestors(app.cv, e).some(n => n.locked) : isLockedEff(e));

function sceneTree(c) {
  const G = groupsOf(c);
  const lists = { '': [] };
  const seen = new Set();
  c._objects.forEach(o => {
    if (o.name === '__bg' || isProxy(o)) return;
    const path = [];
    for (let g = o.gid, k = 0; g && G[g] && k < 50; g = G[g].gid, k++) path.unshift(G[g]);
    let key = '';
    path.forEach(n => {
      if (!seen.has(n.id)) {
        seen.add(n.id);
        (lists[key] || (lists[key] = [])).push(n);
        lists[n.id] = lists[n.id] || [];
      }
      key = n.id;
    });
    (lists[key] || (lists[key] = [])).push(o);
  });
  return lists;
}

/**
 * Finds a circular mask dependency (A masks B while B depends on A, directly or through groups) and
 * returns the mask entry that closes the loop.
 */
function findCycle(c) {
  const lists = sceneTree(c), ix = sceneIndex(c);
  const state = new Map();
  const chain = [], edges = [];
  let bad = null;
  const deps = e => {
    const out = [];
    (e.masks || []).forEach(m => { const s = ix.src[m.ref]; if (s) out.push({ s, owner: e, entry: m }); });
    if (isNode(e)) (lists[e.id] || []).forEach(k => out.push({ s: k }));
    return out;
  };
  const visit = (e, edge) => {
    state.set(e, 1);
    chain.push(e);
    edges.push(edge);
    for (const d of deps(e)) {
      const st = state.get(d.s);
      if (st === 1) {
        const loop = edges.slice(chain.indexOf(d.s) + 1).concat(d).filter(x => x && x.entry);
        bad = loop[loop.length - 1] || null;
        return;
      }
      if (!st) visit(d.s, d);
      if (bad) return;
    }
    chain.pop();
    edges.pop();
    state.set(e, 2);
  };
  const all = c._objects.filter(o => o.name !== '__bg' && !isProxy(o)).concat(Object.values(groupsOf(c)));
  for (const e of all) {
    if (!state.get(e)) visit(e, null);
    if (bad) break;
  }
  return bad;
}

function cleanScene() {
  const c = app.cv, G = groupsOf(c), objs = c._objects;
  objs.forEach(o => { if (o.gid && !G[o.gid]) o.gid = null; });
  Object.values(G).forEach(n => { if (n.gid && (!G[n.gid] || n.gid === n.id)) n.gid = null; });
  Object.values(G).forEach(n => {
    const seen = new Set([n.id]);
    for (let g = n.gid; g; g = G[g] && G[g].gid) {
      if (seen.has(g)) { n.gid = null; break; }
      seen.add(g);
    }
  });
  const alive = {};
  objs.forEach(o => { for (let g = o.gid, k = 0; g && G[g] && k < 50; g = G[g].gid, k++) alive[g] = 1; });
  Object.keys(G).forEach(id => { if (!alive[id]) delete G[id]; });
  const lists = sceneTree(c);
  const out = [];
  const walk = key => (lists[key] || []).forEach(e => (isNode(e) ? walk(e.id) : out.push(e)));
  walk('');
  const head = objs.filter(o => o.name === '__bg');
  const tail = objs.filter(o => isProxy(o));
  const next = head.concat(out, tail);
  if (next.length === objs.length && next.some((o, i) => o !== objs[i])) objs.splice(0, objs.length, ...next);
  const ids = new Set();
  objs.forEach(o => { if (o.isMask && o.maskId) ids.add(o.maskId); });
  Object.values(G).forEach(n => { if (n.isMask && n.maskId) ids.add(n.maskId); });
  const clean = e => {
    if (e.masks && e.masks.length) e.masks = e.masks.filter(m => ids.has(m.ref) && m.ref !== e.maskId);
  };
  objs.forEach(clean);
  Object.values(G).forEach(clean);
  for (let k = 0; k < 20; k++) {
    const bad = findCycle(c);
    if (!bad) break;
    bad.owner.masks = bad.owner.masks.filter(m => m !== bad.entry);
  }
}

function applyFlags() {
  const c = app.cv;
  if (!c) return;
  const act = c.getActiveObjects();
  c._objects.forEach(o => {
    if (o.name === '__bg' || isProxy(o)) return;
    const chain = ancestors(c, o);
    const locked = !!o.locked || chain.some(n => n.locked);
    const hidden = chain.some(n => n.visible === false);
    const role = !!o.isMask || chain.some(n => n.isMask);
    o.hasControls = !locked;
    o.selectable = !locked && !hidden;
    o.evented = !locked && !hidden && (!role || act.includes(o));
  });
}

const setMaskFlags = applyFlags;
const cleanMasks = cleanScene;

function enterIds() {
  const c = app.cv, out = new Set();
  if (!app.enter || !groupsOf(c)[app.enter]) return out;
  out.add(app.enter);
  ancestors(c, groupsOf(c)[app.enter]).forEach(n => out.add(n.id));
  return out;
}

function unitOf(o) {
  const c = app.cv, chain = enterIds();
  const anc = ancestors(c, o);
  for (let i = anc.length - 1; i >= 0; i--) if (!chain.has(anc[i].id)) return anc[i];
  return o;
}

function selUnits() {
  const act = app.cv.getActiveObjects().filter(o => o.name !== '__bg' && !isProxy(o));
  return [...new Set(act.map(unitOf))];
}

function selEntity() {
  const c = app.cv, a = c.getActiveObject();
  if (!a || isProxy(a)) return null;
  if (a.type !== 'activeSelection') return a.name === '__bg' ? null : a;
  const objs = a.getObjects();
  const units = [...new Set(objs.map(unitOf))];
  if (units.length === 1 && isNode(units[0]) && leavesOf(c, units[0]).length === objs.length) return units[0];
  return null;
}

function updateEnterBar() {
  const bar = $('enterBar');
  if (!bar) return;
  const g = app.enter && groupsOf(app.cv)[app.enter];
  bar.hidden = !g;
  if (g) $('enterName').textContent = g.name;
}

function fixEnter(act) {
  if (!app.enter) return;
  const c = app.cv, G = groupsOf(c);
  let e = app.enter;
  while (e && !act.every(o => ancestors(c, o).some(n => n.id === e))) e = G[e] ? G[e].gid : null;
  app.enter = e || null;
}

function normalizeSelection() {
  const c = app.cv;
  if (app.normalizing || !c) return;
  const act = c.getActiveObjects().filter(o => o.name !== '__bg' && !isProxy(o));
  if (!act.length) return;
  fixEnter(act);
  const want = new Set();
  [...new Set(act.map(unitOf))].forEach(u => entLeaves(c, u).forEach(o => want.add(o)));
  if (want.size !== act.length || !act.every(o => want.has(o))) {
    const list = c._objects.filter(o => want.has(o));
    app.normalizing = true;
    try {
      c.discardActiveObject();
      c.setActiveObject(list.length === 1 ? list[0] : new fabric.ActiveSelection(list, { canvas: c }));
    } finally {
      app.normalizing = false;
    }
  }
  const a = c.getActiveObject();
  if (a && a.type === 'activeSelection') {
    const lock = a.getObjects().some(isLockedEff);
    a.set({
      lockMovementX: lock, lockMovementY: lock, lockRotation: lock,
      lockScalingX: lock, lockScalingY: lock, hasControls: !lock
    });
  }
}

function onSel() {
  if (app.imgEdit && !app.normalizing && app.cv.getActiveObject() !== app.imgEdit.proxy) exitImageEdit(false);
  normalizeSelection();
  applyFlags();
  updateEnterBar();
  refreshLayers();
  refreshProps();
}

function selectLeaves(list) {
  const c = app.cv;
  app.normalizing = true;
  try {
    c.discardActiveObject();
    const arr = c._objects.filter(o => list.includes(o));
    if (arr.length) c.setActiveObject(arr.length === 1 ? arr[0] : new fabric.ActiveSelection(arr, { canvas: c }));
  } finally {
    app.normalizing = false;
  }
  onSel();
  c.requestRenderAll();
}

function selectEntity(e) {
  const c = app.cv;
  app.enter = e.gid || null;
  selectLeaves(entLeaves(c, e));
}

function exitGroup(all) {
  const c = app.cv, G = groupsOf(c);
  const cur = app.enter && G[app.enter];
  if (!cur) return false;
  app.enter = all ? null : cur.gid || null;
  updateEnterBar();
  const act = c.getActiveObjects();
  if (act.length) selectLeaves(act);
  else { refreshLayers(); refreshProps(); }
  return true;
}

function pickLeaf(e) {
  const c = app.cv;
  const t = e.target;
  if (t && t.type !== 'activeSelection') return t;
  return c._searchPossibleTargets(c._objects.filter(o => o.evented), c.getPointer(e.e, true)) || null;
}

function onDblClick(e) {
  const leaf = pickLeaf(e);
  if (!leaf || isProxy(leaf) || leaf.name === '__bg') return;
  const u = unitOf(leaf);
  if (isNode(u)) {
    app.enter = u.id;
    selectLeaves(entLeaves(app.cv, unitOf(leaf)));
    return;
  }
  if (imgFill(leaf)) enterImageEdit(leaf);
}

function newGroupName() {
  const used = Object.values(groupsOf(app.cv)).map(n => n.name);
  let i = 1;
  while (used.includes('Group ' + i)) i++;
  return 'Group ' + i;
}

function moveEntity(src, tgt, pos) {
  const c = app.cv, objs = c._objects;
  const block = entLeaves(c, src).slice();
  const set = new Set(block);
  src.gid = pos === 'into' ? tgt.id : tgt.gid || null;
  const rest = objs.filter(o => !set.has(o));
  const tl = entLeaves(c, tgt).filter(o => !set.has(o));
  let idx;
  if (pos === 'into') idx = tl.length ? rest.indexOf(tl[tl.length - 1]) + 1 : rest.length;
  else if (pos === 'above') idx = rest.indexOf(tl[tl.length - 1]) + 1;
  else idx = rest.indexOf(tl[0]);
  if (idx < 0) idx = rest.length;
  objs.splice(0, objs.length, ...rest.slice(0, idx), ...block, ...rest.slice(idx));
}

async function guarded(fn) {
  const prev = snapshot();
  fn();
  const bad = findCycle(app.cv);
  if (!bad) return true;
  await restore(prev);
  toast('That would make a circular mask. A layer cannot depend on a mask that depends on it, directly or through a group.', true);
  return false;
}

async function dropLayer(src, tgt, pos) {
  const c = app.cv;
  if (src === tgt) return;
  const into = pos === 'into' ? tgt : null;
  const probe = into || tgt;
  if (isNode(src) && (probe === src || ancestors(c, probe).includes(src))) return;
  const ok = await guarded(() => moveEntity(src, tgt, pos));
  if (!ok) return;
  cleanScene();
  applyFlags();
  c.requestRenderAll();
  queueCommit();
}

function groupSelection() {
  const c = app.cv;
  const units = selUnits().filter(u => !entLocked(u));
  if (!units.length) { toast('Select layers to group.', true); return; }
  if (units.length === 1 && isNode(units[0])) {
    toast('Select two or more layers, or one layer, to put in a new group.', true);
    return;
  }
  const parents = new Set(units.map(u => u.gid || null));
  if (parents.size > 1) { toast('Select layers that are in the same group to group them together.', true); return; }
  const n = new GNode(uid(), newGroupName());
  n.gid = [...parents][0];
  const leaves = c._objects.filter(o => units.some(u => entLeaves(c, u).includes(o)));
  const set = new Set(leaves);
  const hi = Math.max(...leaves.map(o => c._objects.indexOf(o)));
  const rest = c._objects.filter(o => !set.has(o));
  const idx = rest.filter(o => c._objects.indexOf(o) < hi).length;
  c._objects.splice(0, c._objects.length, ...rest.slice(0, idx), ...leaves, ...rest.slice(idx));
  groupsOf(c)[n.id] = n;
  units.forEach(u => { u.gid = n.id; });
  cleanScene();
  selectEntity(n);
  queueCommit();
}

function ungroupSelection() {
  const c = app.cv, e = selEntity();
  if (!e || !isNode(e)) { toast('Select a group to ungroup.', true); return; }
  if (entLocked(e)) return;
  const G = groupsOf(c);
  const kids = [];
  c._objects.forEach(o => { if (o.gid === e.id) kids.push(o); });
  Object.values(G).forEach(n => { if (n.gid === e.id) kids.push(n); });
  const lost = e.isMask && isUsed(c, e);
  kids.forEach(k => {
    k.gid = e.gid || null;
    if (isNode(k)) {
      k.opacity = (k.opacity == null ? 1 : k.opacity) * (e.opacity == null ? 1 : e.opacity);
      entMasks(k).push(...e.masks.map(m => ({ ...m })));
    } else {
      k.opacity = (k.opacity == null ? 1 : k.opacity) * (e.opacity == null ? 1 : e.opacity);
      entMasks(k).push(...e.masks.map(m => ({ ...m })));
    }
  });
  delete G[e.id];
  if (lost) toast(`${e.name} was a mask. The layers it masked are now released.`, true);
  const sel = kids.filter(k => !isNode(k));
  cleanScene();
  const flat = kids.flatMap(k => entLeaves(c, k));
  app.enter = e.gid || null;
  selectLeaves(flat.length ? flat : sel);
  c.requestRenderAll();
  queueCommit();
}

function reorder(kind) {
  const c = app.cv, e = selEntity();
  if (!e || entLocked(e)) return;
  const list = sceneTree(c)[e.gid || ''] || [];
  const i = list.indexOf(e);
  let tgt, pos;
  if (i < 0) return;
  if (kind === 'front' || kind === 'up') {
    if (i === list.length - 1) return;
    tgt = kind === 'front' ? list[list.length - 1] : list[i + 1];
    pos = 'above';
  } else {
    if (i === 0) return;
    tgt = kind === 'back' ? list[0] : list[i - 1];
    pos = 'below';
  }
  moveEntity(e, tgt, pos);
  cleanScene();
  c.requestRenderAll();
  queueCommit();
}

function setNodeLock(n, b) {
  n.locked = b;
  applyFlags();
  const a = app.cv.getActiveObject();
  if (a && a.type === 'activeSelection') normalizeSelection();
}

async function duplicateSelected() {
  const c = app.cv;
  const act = c.getActiveObjects().filter(o => o.name !== '__bg' && !isProxy(o) && !isLockedEff(o));
  if (!act.length) return;
  const units = [...new Set(act.map(unitOf))];
  const leaves = c._objects.filter(o => act.includes(o));
  c.discardActiveObject();
  const G = groupsOf(c);
  const inUnit = n => units.includes(n) || ancestors(c, n).some(a => units.includes(a));
  const nodes = Object.values(G).filter(inUnit);
  const idMap = {}, maskMap = {};
  nodes.forEach(n => { idMap[n.id] = uid(); if (n.maskId) maskMap[n.maskId] = uid(); });
  leaves.forEach(o => { if (o.maskId) maskMap[o.maskId] = uid(); });
  const remap = list => list.map(m => ({ ...m, ref: maskMap[m.ref] || m.ref }));
  nodes.forEach(n => {
    const k = Object.assign(new GNode(idMap[n.id], n.name), n, { id: idMap[n.id] });
    k.gid = idMap[n.gid] || n.gid;
    k.maskId = n.maskId ? maskMap[n.maskId] : null;
    k.masks = remap(n.masks.map(m => ({ ...m })));
    G[k.id] = k;
  });
  const clones = await Promise.all(leaves.map(o => new Promise(res => o.clone(res, EXTRA_PROPS))));
  clones.forEach((k, i) => {
    const o = leaves[i];
    k.name = o.name;
    k.gid = idMap[o.gid] || o.gid || null;
    if (o.maskId) k.maskId = maskMap[o.maskId];
    k.masks = remap(entMasks(k));
    k.set({ left: o.left + K * 3, top: o.top + K * 3 });
    c.add(k);
  });
  cleanScene();
  selectLeaves(clones);
  c.requestRenderAll();
  queueCommit();
}

function deleteSelected() {
  const c = app.cv;
  const act = c.getActiveObjects().filter(o => o.name !== '__bg' && !isProxy(o) && !isLockedEff(o));
  if (!act.length) return;
  c.discardActiveObject();
  act.forEach(o => c.remove(o));
  c.requestRenderAll();
  queueCommit();
}

function alignSel(kind) {
  const c = app.cv;
  const act = c.getActiveObjects().filter(o => !isLockedEff(o) && o.name !== '__bg' && !isProxy(o));
  if (!act.length) return;
  const units = [...new Set(act.map(unitOf))];
  c.discardActiveObject();
  const g = geo(app.cur);
  const boxes = units.map(u => {
    const ls = entLeaves(c, u).filter(o => act.includes(o));
    const rs = ls.map(o => { o.setCoords(); return o.getBoundingRect(true, true); });
    return {
      ls,
      l: Math.min(...rs.map(r => r.left)), t: Math.min(...rs.map(r => r.top)),
      r: Math.max(...rs.map(r => r.left + r.width)), b: Math.max(...rs.map(r => r.top + r.height))
    };
  });
  let ref = { l: g.margin * K, t: g.margin * K, r: (g.margin + g.w) * K, b: (g.margin + g.h) * K };
  if ($('alignTo').value === 'sel' && boxes.length > 1) {
    ref = {
      l: Math.min(...boxes.map(b => b.l)),
      t: Math.min(...boxes.map(b => b.t)),
      r: Math.max(...boxes.map(b => b.r)),
      b: Math.max(...boxes.map(b => b.b))
    };
  }
  boxes.forEach(b => {
    let dx = 0, dy = 0;
    if (kind === 'left') dx = ref.l - b.l;
    else if (kind === 'right') dx = ref.r - b.r;
    else if (kind === 'center') dx = (ref.l + ref.r) / 2 - (b.l + b.r) / 2;
    else if (kind === 'top') dy = ref.t - b.t;
    else if (kind === 'bottom') dy = ref.b - b.b;
    else dy = (ref.t + ref.b) / 2 - (b.t + b.b) / 2;
    b.ls.forEach(o => { o.left += dx; o.top += dy; o.setCoords(); });
  });
  selectLeaves(act);
  c.requestRenderAll();
  queueCommit();
  refreshProps();
}

const MODE_SYM = { intersect: 'Intersect', add: 'Add', subtract: 'Subtract' };

function startRename(span, e) {
  const input = document.createElement('input');
  input.type = 'text';
  input.value = entName(e).replace(/^"|"$/g, '');
  input.maxLength = 60;
  span.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = ok => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    if (ok && v && !(!isNode(e) && isText(e))) {
      e.name = v.slice(0, 60);
      queueCommit();
    }
    refreshLayers();
    refreshProps();
  };
  input.addEventListener('keydown', k => {
    k.stopPropagation();
    if (k.key === 'Enter') finish(true);
    else if (k.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', k => k.stopPropagation());
}

function dropZone(li, ev, node) {
  const r = li.getBoundingClientRect();
  const y = (ev.clientY - r.top) / r.height;
  if (node && y > 0.25 && y < 0.75) return 'into';
  return y < 0.5 ? 'above' : 'below';
}

function entRow(e, depth, active, sel) {
  const c = app.cv;
  const node = isNode(e);
  const li = document.createElement('li');
  const leafSel = !node && active.includes(e);
  li.className = 'item' + (sel === e || (leafSel && sel == null) ? ' on' : '');
  li.style.marginLeft = depth * 14 + 'px';
  const parts = [];
  if (node) {
    const caret = document.createElement('button');
    caret.textContent = e.open ? '▾' : '▸';
    caret.title = e.open ? 'Collapse group' : 'Expand group';
    caret.setAttribute('aria-label', caret.title);
    caret.onclick = ev => { ev.stopPropagation(); e.open = !e.open; refreshLayers(); queueCommit(); };
    parts.push(caret);
  }
  const eye = document.createElement('button');
  eye.textContent = e.visible === false ? '○' : '◉';
  eye.title = e.visible === false ? 'Show layer' : 'Hide layer';
  eye.setAttribute('aria-label', eye.title);
  eye.onclick = ev => {
    ev.stopPropagation();
    e.visible = e.visible === false;
    if (e.visible === false && entLeaves(c, e).some(o => c.getActiveObjects().includes(o))) c.discardActiveObject();
    applyFlags();
    c.requestRenderAll();
    queueCommit();
  };
  const tag = document.createElement('span');
  tag.className = 'tag';
  tag.textContent = node ? 'GRP' : layerTag(e);
  if (!node && e.isMask) tag.classList.add('mask');
  const nm = document.createElement('span');
  nm.className = 'nm';
  nm.textContent = entName(e);
  nm.title = 'Double-click to rename';
  nm.ondblclick = ev => { ev.stopPropagation(); if (!entLocked(e)) startRename(nm, e); };
  const lock = document.createElement('button');
  const locked = node ? e.locked : e.locked;
  lock.textContent = locked ? '▣' : '□';
  lock.title = locked ? 'Unlock layer' : 'Lock layer';
  lock.setAttribute('aria-label', lock.title);
  lock.onclick = ev => {
    ev.stopPropagation();
    if (node) setNodeLock(e, !e.locked);
    else setLock(e, !e.locked);
    c.requestRenderAll();
    queueCommit();
  };
  parts.push(eye, tag);
  if (node && e.isMask) {
    const t2 = document.createElement('span');
    t2.className = 'tag mask';
    t2.textContent = 'MASK';
    parts.push(t2);
  }
  parts.push(nm, lock);
  li.append(...parts);
  const ul = $('layers');
  li.draggable = true;
  li.ondragstart = ev => {
    app.dragObj = e;
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', 'layer');
    li.classList.add('dragging');
  };
  li.ondragend = () => {
    app.dragObj = null;
    ul.querySelectorAll('.dragging, .over-top, .over-bottom, .over-into')
      .forEach(n => n.classList.remove('dragging', 'over-top', 'over-bottom', 'over-into'));
  };
  li.ondragover = ev => {
    if (!app.dragObj || app.dragObj === e) return;
    ev.preventDefault();
    const z = dropZone(li, ev, node);
    li.classList.toggle('over-top', z === 'above');
    li.classList.toggle('over-bottom', z === 'below');
    li.classList.toggle('over-into', z === 'into');
  };
  li.ondragleave = () => li.classList.remove('over-top', 'over-bottom', 'over-into');
  li.ondrop = ev => {
    ev.preventDefault();
    const d = app.dragObj;
    if (d && d !== e) dropLayer(d, e, dropZone(li, ev, node));
  };
  li.onclick = () => {
    if (e.visible === false || ancestors(c, e).some(n => n.visible === false)) return;
    if (selEntity() === e && (app.enter || null) === (e.gid || null)) return;
    selectEntity(e);
  };
  const rows = [li];
  entMasks(e).forEach(en => {
    const s = srcOf(c, en.ref);
    if (!s) return;
    const sub = document.createElement('li');
    sub.className = 'item sub';
    sub.style.marginLeft = (depth + 1) * 14 + 'px';
    const hide = document.createElement('button');
    hide.textContent = en.hide ? '○' : '◉';
    hide.title = en.hide ? 'Turn this mask on' : 'Turn this mask off';
    hide.setAttribute('aria-label', hide.title);
    hide.onclick = ev => { ev.stopPropagation(); en.hide = !en.hide; maskChanged(); refreshLayers(); refreshProps(); };
    const t = document.createElement('span');
    t.className = 'tag mask';
    t.textContent = MODE_SYM[en.mode] + (en.inv ? ', inverted' : '');
    const n2 = document.createElement('span');
    n2.className = 'nm';
    n2.textContent = entName(s);
    sub.append(hide, t, n2);
    sub.title = 'Mask. Click to select the mask layer.';
    sub.onclick = () => selectEntity(s);
    rows.push(sub);
  });
  return rows;
}

function refreshLayers() {
  const c = app.cv, ul = $('layers');
  ul.textContent = '';
  const lists = sceneTree(c);
  const top = lists[''] || [];
  if (!top.length) {
    const li = document.createElement('li');
    li.className = 'hint';
    li.textContent = 'No layers yet. Add text, a shape or an image.';
    ul.appendChild(li);
    return;
  }
  const active = c.getActiveObjects();
  const sel = selEntity();
  const walk = (list, depth) => {
    list.slice().reverse().forEach(e => {
      entRow(e, depth, active, sel).forEach(li => ul.appendChild(li));
      if (isNode(e) && e.open) walk(lists[e.id] || [], depth + 1);
    });
  };
  walk(top, 0);
}

function maskSources(c) {
  return c._objects.filter(o => o.isMask).concat(Object.values(groupsOf(c)).filter(n => n.isMask));
}

function maskChanged() {
  applyFlags();
  app.cv.requestRenderAll();
  queueCommit();
}

function addMaskEntry(target, src) {
  const list = entMasks(target);
  if (list.some(m => m.ref === src.maskId)) return false;
  const entry = { ref: src.maskId, mode: 'intersect', inv: false, hide: false };
  list.push(entry);
  if (findCycle(app.cv)) {
    list.pop();
    toast(`Circular mask: ${entName(target)} cannot be masked by ${entName(src)}, because ${entName(src)} already depends on ${entName(target)}.`, true);
    return false;
  }
  return true;
}

function makeMask(e) {
  e.isMask = true;
  e.maskId = e.maskId || uid();
}

function releaseMask(e) {
  const id = e.maskId;
  const drop = x => { if (x.masks) x.masks = x.masks.filter(m => m.ref !== id); };
  app.cv._objects.forEach(drop);
  Object.values(groupsOf(app.cv)).forEach(drop);
  e.isMask = false;
  e.maskId = null;
}

function maskWithTop() {
  const c = app.cv;
  const units = selUnits().filter(u => !entLocked(u));
  if (units.length < 2) { toast('Select at least two layers. The top one becomes the mask.', true); return; }
  units.sort((a, b) => entZ(c, a) - entZ(c, b));
  const mask = units.pop();
  makeMask(mask);
  units.forEach(u => addMaskEntry(u, mask));
  maskChanged();
  selectEntity(mask);
}

function useAsMask() {
  const e = selEntity();
  if (!e || entLocked(e)) return;
  if (e.isMask) releaseMask(e);
  else makeMask(e);
  maskChanged();
  refreshLayers();
  refreshProps();
}

function syncMaskPanel(e, multi) {
  const c = app.cv;
  const one = !multi && !!e;
  $('mkMulti').hidden = !(multi && selUnits().length >= 2);
  ['mkListWrap', 'mkAddRow', 'mkRoleRow'].forEach(id => { $(id).hidden = !one; });
  $('mkHint').textContent = '';
  if (!one) return;
  const ul = $('mkList');
  ul.textContent = '';
  const list = entMasks(e);
  list.forEach((en, i) => {
    const s = srcOf(c, en.ref);
    const li = document.createElement('li');
    li.className = 'mkrow' + (en.hide ? ' off' : '');
    const mk = (txt, title, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = txt;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.onclick = fn;
      return b;
    };
    const done = () => { maskChanged(); refreshLayers(); refreshProps(); };
    const eye = mk(en.hide ? '○' : '◉', en.hide ? 'Turn this mask on' : 'Turn this mask off', () => {
      en.hide = !en.hide;
      done();
    });
    const nm = mk(s ? entName(s) : 'Missing mask', 'Select the mask layer', () => { if (s) selectEntity(s); });
    nm.className = 'mkname';
    const mode = document.createElement('select');
    mode.setAttribute('aria-label', 'Mask mode');
    mode.innerHTML = '<option value="intersect">Intersect</option><option value="add">Add</option><option value="subtract">Subtract</option>';
    mode.value = en.mode;
    mode.onchange = () => { en.mode = mode.value; done(); };
    const inv = document.createElement('label');
    inv.className = 'mkinv';
    inv.innerHTML = '<input type="checkbox"> Invert';
    inv.firstChild.checked = !!en.inv;
    inv.firstChild.onchange = () => { en.inv = inv.firstChild.checked; done(); };
    const up = mk('↑', 'Move up the list (evaluated earlier)', () => {
      if (i > 0) {
        list.splice(i - 1, 0, list.splice(i, 1)[0]);
        done();
      }
    });
    const dn = mk('↓', 'Move down the list (evaluated later)', () => {
      if (i < list.length - 1) {
        list.splice(i + 1, 0, list.splice(i, 1)[0]);
        done();
      }
    });
    const rm = mk('✕', 'Remove this mask from the layer', () => { list.splice(i, 1); done(); });
    up.disabled = i === 0;
    dn.disabled = i === list.length - 1;
    const top = document.createElement('div');
    top.className = 'mktop';
    top.append(eye, nm, up, dn, rm);
    const bot = document.createElement('div');
    bot.className = 'mkbot';
    bot.append(mode, inv);
    li.append(top, bot);
    ul.appendChild(li);
  });
  $('mkEmpty').hidden = list.length > 0;
  const sel = $('mkSel');
  sel.textContent = '';
  const none = document.createElement('option');
  none.value = '';
  none.textContent = 'Add a mask…';
  sel.appendChild(none);
  maskSources(c).forEach(s => {
    if (s === e || list.some(m => m.ref === s.maskId)) return;
    const op = document.createElement('option');
    op.value = s.maskId;
    op.textContent = entName(s);
    sel.appendChild(op);
  });
  sel.value = '';
  $('mkAddRow').hidden = sel.options.length < 2;
  $('mkUse').textContent = e.isMask ? 'Stop using as mask' : 'Use as mask';
  $('mkUse').title = e.isMask
    ? 'Turn this back into a normal layer. Layers it masked are released.'
    : 'Use this layer or group as a mask for other layers';
  if (e.isMask) {
    const n = c._objects
      .concat(Object.values(groupsOf(c)))
      .filter(x => x !== e && (x.masks || []).some(m => m.ref === e.maskId))
      .length;
    $('mkHint').textContent = `${n} layer${n === 1 ? '' : 's'} use this mask. It is not drawn itself. Its alpha (fill, outline, gradient stops and opacity, after its own masks) decides how much of the layers below shows. Move, scale or rotate it freely.`;
  } else if (list.length) {
    $('mkHint').textContent = 'Masks are evaluated from the top of this list down. Intersect multiplies the alpha, Add unites it, Subtract removes it.';
  }
}

function bindMaskUI() {
  bind('mkApply', 'click', maskWithTop);
  bind('mkUse', 'click', useAsMask);
  bind('mkSel', 'change', () => {
    const e = selEntity();
    const s = e && srcOf(app.cv, $('mkSel').value);
    if (!e || !s || entLocked(e)) return;
    addMaskEntry(e, s);
    maskChanged();
    refreshLayers();
    refreshProps();
  });
}

async function cloneForExport(o) {
  const c = await new Promise(res => o.clone(res, EXTRA_PROPS));
  noCache(c);
  if (c.type === 'curved-text') {
    c._glyphs = o._glyphs;
    c._off = o._off;
    c.width = o.width;
    c.height = o.height;
    c.set({ left: o.left, top: o.top, angle: o.angle, scaleX: o.scaleX, scaleY: o.scaleY });
    c.initDimensions = () => {};
  }
  return c;
}

const r3 = v => Math.round(v * 1000) / 1000;

async function toneShape(o, tone) {
  const c = await cloneForExport(o);
  c.set({ shadow: null, visible: true });
  c.masks = [];
  c.gid = null;
  c.isMask = false;
  ['fill', 'stroke'].forEach(k => {
    const spec = o[k + 'Spec'];
    if (spec && spec.kind !== 'image') {
      setObjPaint(c, k, { ...cloneSpec(spec), stops: spec.stops.map(t => ({ ...t, c: tone })) });
      return;
    }
    const pc = typeof o[k] === 'string' ? parseColor(o[k]) : null;
    if (pc) c.set(k, solidStr(tone, pc.a));
  });
  return c;
}

/**
 * Turns masks, group opacity and image fills into SVG. Where it can, masks stay vector (clip paths,
 * or SVG masks built from white and black shapes). Anything that cannot be expressed becomes a
 * bitmap at the export DPI, and a note says so.
 */
async function svgEffects(sc, region, opts, forPdf, notes) {
  const dpi = opts.dpi;
  const defs = [];
  const plan = new Map();
  let n = 0;
  const box = `maskUnits="userSpaceOnUse" x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}"`;
  const full = `<rect x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}" fill="#ffffff"/>`;
  const visibleLeaves = s => leavesOf(sc, s).filter(l => l.visible !== false && !flowOf(sc, l, s).hidden);

  const exprLeaf = l => isShape(l) && !imgFill(l) && !activeMasks(sc, l).length;
  const expr = s => {
    if (!isNode(s)) return exprLeaf(s);
    if (activeMasks(sc, s).length) return false;
    return visibleLeaves(s).every(l => {
      if (l.isMask) return true;
      const f = flowOf(sc, l, s);
      return !f.node && exprLeaf(l);
    });
  };
  const opaque = l => {
    const pc = typeof l.fill === 'string' ? parseColor(l.fill) : null;
    return !l.fillSpec && !!pc && pc.a === 1 &&
      (l.opacity == null || l.opacity === 1) &&
      !(l.stroke && l.strokeWidth > 0);
  };
  const simple = s => expr(s) && (isNode(s)
    ? (s.opacity == null || s.opacity >= 1) && visibleLeaves(s).every(l => l.isMask || opaque(l))
    : opaque(s));
  const shapesOf = s => (isNode(s) ? visibleLeaves(s).filter(l => !l.isMask) : [s]);

  const toneMarkup = async (s, tone) => {
    if (isNode(s)) {
      let out = '';
      for (const l of shapesOf(s)) out += (await toneShape(l, tone)).toSVG();
      return s.opacity != null && s.opacity < 1 ? `<g opacity="${r3(s.opacity)}">${out}</g>` : out;
    }
    return (await toneShape(s, tone)).toSVG();
  };

  const raster = async (e, mode) => {
    sc.__solo = e;
    sc.__soloMode = mode;
    try {
      return artRaster(sc, region, dpi).toDataURL('image/png');
    } finally {
      sc.__solo = null;
      sc.__soloMode = null;
    }
  };

  const vectorMask = async ms => {
    let R = '';
    for (let i = 0; i < ms.length; i++) {
      const { en, s } = ms[i];
      const flip = en.inv;
      if (i === 0) {
        const inverted = en.mode === 'subtract' ? !flip : flip;
        R = inverted ? full + await toneMarkup(s, '#000000') : await toneMarkup(s, '#ffffff');
        continue;
      }
      const mult = (en.mode === 'intersect' && !flip) || (en.mode === 'subtract' && flip);
      const sub = (en.mode === 'subtract' && !flip) || (en.mode === 'intersect' && flip);
      if (mult) {
        const id = `mk${++n}`;
        defs.push(`<mask id="${id}" ${box}>${await toneMarkup(s, '#ffffff')}</mask>`);
        R = `<g mask="url(#${id})">${R}</g>`;
      } else if (sub) {
        R = `<g>${R}${await toneMarkup(s, '#000000')}</g>`;
      } else {
        R = `<g>${R}${await toneMarkup(s, '#ffffff')}</g>`;
      }
    }
    const id = `mk${++n}`;
    defs.push(`<mask id="${id}" ${box}>${R}</mask>`);
    return id;
  };

  const rasterMask = async e => {
    const id = `mk${++n}`;
    defs.push(`<mask id="${id}" ${box}><image x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}" preserveAspectRatio="none" xlink:href="${await raster(e, 'mask')}"/></mask>`);
    return id;
  };

  const imageFillMarkup = async o => {
    const spec = o.fillSpec;
    const el = await loadImgEl(spec.imgId);
    if (!el || !isShape(o) || spec.fit === 'tile') return null;
    const clip = await toneShape(o, '#000000');
    clip.set({ stroke: null, strokeWidth: 0, fill: '#000000', opacity: 1, fillSpec: null, strokeSpec: null });
    const id = `ifc${++n}`;
    defs.push(`<clipPath id="${id}">${clip.toClipPathSVG()}</clipPath>`);
    const m = o.calcTransformMatrix();
    const pm = fabric.util.multiplyTransformMatrices(m, imageMatrix(spec, o, el));
    const op = r3((o.opacity == null ? 1 : o.opacity) * (spec.alpha == null ? 1 : spec.alpha));
    let out = `<g clip-path="url(#${id})" opacity="${op}"><image x="${-el.naturalWidth / 2}" y="${-el.naturalHeight / 2}" width="${el.naturalWidth}" height="${el.naturalHeight}" preserveAspectRatio="none" transform="matrix(${pm.map(v => Math.round(v * 1e6) / 1e6).join(' ')})" xlink:href="${app.imgs[spec.imgId]}"/></g>`;
    if (o.stroke && o.strokeWidth > 0) {
      const st = await cloneForExport(o);
      st.set({ fill: null, fillSpec: null, masks: [], gid: null, isMask: false });
      out += st.toSVG();
    }
    return out;
  };

  const flatMarkup = async e => `<image x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}" preserveAspectRatio="none" xlink:href="${await raster(e, null)}"/>`;

  const ents = sc.getObjects().filter(o => o.name !== '__bg').concat(Object.values(groupsOf(sc)));
  for (const e of ents) {
    if (e.isMask) continue;
    const ms = activeMasks(sc, e);
    const node = isNode(e);
    const op = node && e.opacity != null && e.opacity < 1 ? `<g opacity="${r3(e.opacity)}">` : '';
    let p = null;
    if (!node && imgFill(e)) {
      const m = await imageFillMarkup(e);
      if (m == null) {
        plan.set(e, { flat: await flatMarkup(e) });
        notes.push(`${entName(e)}: its image fill is ${isShape(e) ? 'tiled' : 'on text'}, so it was drawn as a bitmap at ${dpi} DPI. Image fills that are not tiled on a shape stay vector.`);
        continue;
      }
      p = { inner: m };
    }
    if (ms.length) {
      const why = [];
      if (ms.some(({ s }) => !expr(s))) why.push('a mask made of text, an image or an image fill, or a mask that has masks of its own');
      if (ms.some(({ en }, i) => i > 0 && en.mode === 'add' && en.inv)) why.push('an inverted Add mask');
      const clipOk = ms.every(({ en, s }) => en.mode === 'intersect' && !en.inv && simple(s));
      if (clipOk) {
        let open = op;
        for (const { s } of ms) {
          const id = `cp${++n}`;
          let body = '';
          for (const l of shapesOf(s)) {
            const c = await cloneForExport(l);
            c.set({ masks: [], gid: null, isMask: false, absolutePositioned: false });
            body += c.toClipPathSVG();
          }
          defs.push(`<clipPath id="${id}">${body}</clipPath>`);
          open += `<g clip-path="url(#${id})">`;
        }
        p = { ...(p || {}), open, close: '</g>'.repeat(ms.length) + (op ? '</g>' : '') };
      } else if (forPdf) {
        notes.push(`${entName(e)}: drawn as a bitmap in the PDF at ${dpi} DPI. PDF only keeps plain solid-shape clipping as vector, and this layer uses ${why.length ? why.join(' and ') : 'soft edges, inversion, Add or Subtract'}. The SVG export keeps these masks as vectors where it can.`);
        p = { flat: await flatMarkup(e) };
      } else {
        let id;
        if (!why.length) id = await vectorMask(ms);
        else {
          id = await rasterMask(e);
          notes.push(`${entName(e)}: drawn as a bitmap in the SVG at ${dpi} DPI, because it uses ${why.join(' and ')}, which cannot be kept as a vector mask.`);
        }
        p = { ...(p || {}), open: `${op}<g mask="url(#${id})">`, close: '</g>' + (op ? '</g>' : '') };
      }
    } else if (op && !p) {
      p = { open: op, close: '</g>' };
    }
    if (p) plan.set(e, p);
  }

  const leafStr = o => {
    if (o.visible === false) return '';
    const p = plan.get(o);
    if (p && p.flat) return p.flat;
    const base = p && p.inner != null ? p.inner : Object.getPrototypeOf(o).toSVG.call(o);
    return p && p.open ? p.open + base + p.close : base;
  };
  const nodeStr = nd => {
    const p = plan.get(nd);
    if (p && p.flat) return p.flat;
    const inner = leavesOf(sc, nd).map(l => flowStr(l, nd)).join('');
    return p && p.open ? p.open + inner + p.close : inner;
  };
  const flowStr = (o, root) => {
    const f = flowOf(sc, o, root);
    if (f.hidden) return '';
    if (f.node) return leavesOf(sc, f.node)[0] === o ? nodeStr(f.node) : '';
    if (o.isMask) return '';
    return leafStr(o);
  };
  sc.getObjects().forEach(o => {
    if (o.name === '__bg') return;
    o.toSVG = function () { return flowStr(o, null); };
  });
  return defs.join('');
}

