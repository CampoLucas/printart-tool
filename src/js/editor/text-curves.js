function beginKeyScale(t, ctl) {
  const a = fabric.util.degreesToRadians(t.angle || 0);
  return {
    c: t.getCenterPoint(),
    cos: Math.cos(a),
    sin: Math.sin(a),
    W: t.getScaledWidth(),
    H: t.getScaledHeight(),
    sx: t.scaleX,
    sy: t.scaleY,
    sw: t.strokeUniform ? t.strokeWidth || 0 : 0,
    hx: Math.round(ctl.x * 2),
    hy: Math.round(ctl.y * 2)
  };
}

/**
 * Scales an object from any of its eight handles: free stretch, Shift keeps the ratio, Alt scales
 * from the center with the ratio kept. Works on rotated objects.
 */
function keyScaleHandler(e, tr, x, y) {
  const t = tr.target;
  const s = tr.keyScale || (tr.keyScale = beginKeyScale(t, t.controls[tr.corner]));
  const center = !!e.altKey;
  const prop = center || !!e.shiftKey;
  const half = center ? 0.5 : 1;
  const dx = x - s.c.x, dy = y - s.c.y;
  const lx = dx * s.cos + dy * s.sin;
  const ly = -dx * s.sin + dy * s.cos;
  const ax = center ? 0 : -s.hx * s.W / 2;
  const ay = center ? 0 : -s.hy * s.H / 2;
  const vx = (lx - ax) * s.hx, vy = (ly - ay) * s.hy;
  let fx = s.hx ? vx / (s.W * half) : 1;
  let fy = s.hy ? vy / (s.H * half) : 1;
  if (prop) {
    const f = s.hx && s.hy ? (vx * s.W + vy * s.H) / (half * (s.W * s.W + s.H * s.H)) : s.hx ? fx : fy;
    fx = fy = f;
  }
  const grow = (f, size, sw, sc) => {
    const d = size - sw;
    return d > 0 ? sc * Math.max(f * size - sw, 1) / d : sc;
  };
  const nsx = prop || s.hx ? grow(Math.max(fx, 0.01), s.W, s.sw, s.sx) : s.sx;
  const nsy = prop || s.hy ? grow(Math.max(fy, 0.01), s.H, s.sw, s.sy) : s.sy;
  t.set({ scaleX: nsx, scaleY: nsy });
  const ax2 = center ? 0 : -s.hx * t.getScaledWidth() / 2;
  const ay2 = center ? 0 : -s.hy * t.getScaledHeight() / 2;
  const wx = s.c.x + ax * s.cos - ay * s.sin;
  const wy = s.c.y + ax * s.sin + ay * s.cos;
  t.setPositionByOrigin(
    new fabric.Point(wx - (ax2 * s.cos - ay2 * s.sin), wy - (ax2 * s.sin + ay2 * s.cos)),
    'center',
    'center'
  );
  return true;
}

function installScaleHandles() {
  const cu = fabric.controlsUtils;
  const handler = cu.wrapWithFireEvent('scaling', keyScaleHandler);
  const sets = [fabric.Object.prototype.controls, fabric.Textbox && fabric.Textbox.prototype.controls];
  sets.filter(Boolean).forEach(ctrls => {
    ['tl', 'tr', 'bl', 'br', 'ml', 'mr', 'mt', 'mb'].forEach(k => {
      if (!ctrls[k]) return;
      ctrls[k].actionHandler = handler;
      ctrls[k].cursorStyleHandler = cu.scaleCursorStyleHandler;
      ctrls[k].getActionName = (ev, c) => c.actionName;
    });
  });
}

const CURVE_KEYS = ['arc', 'startAngle', 'dir', 'follow', 'pad', 'mode', 'p1', 'p2', 'bend', 'refId'];

/**
 * Text laid out glyph by glyph along a circle or ellipse. Arc, start angle, side and pin-edge
 * padding are plain properties, so it serializes and stays editable.
 */
fabric.CurvedText = fabric.util.createClass(fabric.Text, {
  type: 'curved-text',
  originX: 'center',
  originY: 'center',
  arc: 180,
  startAngle: 270,
  dir: 'out',
  follow: false,
  pad: 2,
  mode: 'arc',
  p1: null,
  p2: null,
  bend: 0,
  refId: null,
  cacheProperties: fabric.Text.prototype.cacheProperties.concat(CURVE_KEYS),

  _set(key, value) {
    this.callSuper('_set', key, value);
    if (!this.__skipDimension && CURVE_KEYS.includes(key)) {
      this.initDimensions();
      this.setCoords();
    }
  },

  _curveCenter() {
    if (!this._off || !this._ctr) return null;
    return fabric.util.transformPoint(
      new fabric.Point(this._ctr.x - this._off.x, this._ctr.y - this._off.y),
      this.calcTransformMatrix()
    );
  },

  _toScene(p) {
    return fabric.util.transformPoint(
      new fabric.Point(p.x - this._off.x, p.y - this._off.y),
      this.calcTransformMatrix()
    );
  },

  _refEllipse() {
    const cv = this.canvas || (this.group && this.group.canvas);
    if (!cv || !this.refId) return null;
    return cv.getObjects().find(o => o.type === 'ellipse' && o.linkId === this.refId) || null;
  },

  sceneGeo() {
    const g = this._geo;
    if (!g) return null;
    const m = this.calcTransformMatrix();
    return {
      p1: this._toScene(g.p1),
      pm: this._toScene(g.pm),
      p2: this._toScene(g.p2),
      tm: fabric.util.transformPoint(new fabric.Point(g.tm.x, g.tm.y), m, true)
    };
  },

  initDimensions() {
    if (this.__skipDimension) return;
    const mode = this.mode || 'arc';
    const ref = mode === 'ellipse' ? this._refEllipse() : null;
    if (mode === 'ellipse' && !ref && this.canvas && this._glyphs) return;
    const before = mode === 'arc' ? this._curveCenter() : null;
    const chars = Array.from(String(this.text == null ? '' : this.text).replace(/\s*\n\s*/g, ' '));
    const size = this.fontSize;
    const mctx = fabric.util.createCanvasElement().getContext('2d');
    mctx.font = this._getFontDeclaration();
    const spacing = (this.charSpacing || 0) / 1000 * size;
    const adv = chars.map(c => mctx.measureText(c).width + spacing);
    const total = Math.max(adv.reduce((a, b) => a + b, 0), 1);
    const dir = this.dir === 'in' ? -1 : 1;
    const g = app && app.cur ? geo(app.cur) : null;
    const follow = mode === 'arc' && !!(this.follow && g && g.clip);
    const arc = clamp(Number(this.arc) || 180, 5, 360);
    const N = 720;
    const ring = (rx, ry, off) => {
      const out = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N * Math.PI * 2;
        const sx = Math.sin(t), cy = Math.cos(t);
        let x = rx * sx, y = -ry * cy;
        if (off) {
          const nx = sx / rx, ny = -cy / ry, nl = Math.hypot(nx, ny) || 1;
          x += nx / nl * off;
          y += ny / nl * off;
        }
        out.push({ x, y });
      }
      return out;
    };
    let pts, closed = true, ctr = { x: 0, y: 0 }, absolute = false, ellipseAxes = null;
    if (mode === 'points') {
      closed = false;
      absolute = true;
      const p1 = this.p1 || { x: 0, y: 0 }, p2 = this.p2 || { x: 100, y: 0 };
      const dx = p2.x - p1.x, dy = p2.y - p1.y, c = Math.hypot(dx, dy) || 1;
      const nx = dy / c, ny = -dx / c;
      const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      const sg = this.bend || 0;
      pts = [];
      if (Math.abs(sg) < 0.5) {
        for (let i = 0; i <= N; i++) pts.push({ x: p1.x + dx * i / N, y: p1.y + dy * i / N });
        ctr = null;
      } else {
        const R = (c * c / 4 + sg * sg) / (2 * Math.abs(sg));
        const sgn = Math.sign(sg);
        const C = { x: mx + nx * (sg - sgn * R), y: my + ny * (sg - sgn * R) };
        const a1 = Math.atan2(p1.y - C.y, p1.x - C.x);
        const half = Math.atan2(c / 2, R - Math.abs(sg));
        const aM = Math.atan2(my + ny * sg - C.y, mx + nx * sg - C.x);
        let dm = aM - a1;
        while (dm > Math.PI) dm -= Math.PI * 2;
        while (dm < -Math.PI) dm += Math.PI * 2;
        const sw = dm < 0 ? -1 : 1;
        for (let i = 0; i <= N; i++) {
          const a = a1 + sw * 2 * half * i / N;
          pts.push({ x: C.x + R * Math.cos(a), y: C.y + R * Math.sin(a) });
        }
        ctr = C;
      }
    } else if (mode === 'ellipse' && ref) {
      absolute = true;
      const m = ref.calcTransformMatrix();
      const rx = Math.max(ref.rx * Math.hypot(m[0], m[1]), 1), ry = Math.max(ref.ry * Math.hypot(m[2], m[3]), 1);
      const ang = Math.atan2(m[1], m[0]);
      const sw = (ref.strokeWidth || 0) *
        (ref.strokeUniform ? 1 : (Math.hypot(m[0], m[1]) + Math.hypot(m[2], m[3])) / 2);
      const off = dir * (this.pad * K + sw / 2);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      pts = ring(rx, ry, off).map(p => ({ x: m[4] + p.x * ca - p.y * sa, y: m[5] + p.x * sa + p.y * ca }));
      ctr = { x: m[4], y: m[5] };
      ellipseAxes = { rx, ry };
    } else if (follow) {
      const inset = this.pad * K + (dir === 1 ? size * 0.72 : size * 0.2);
      pts = ring(Math.max(g.w / 2 * K - inset, size * 0.3), Math.max(g.h / 2 * K - inset, size * 0.3), 0);
    } else {
      const r = total / (Math.PI * 2 * arc / 360);
      pts = ring(r, r, 0);
    }
    const lens = [0];
    for (let i = 1; i < pts.length; i++)
      lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const perim = Math.max(lens[lens.length - 1], 1e-6);
    const posAt = s => {
      s = closed ? ((s % perim) + perim) % perim : clamp(s, 0, perim);
      let lo = 0, hi = lens.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (lens[mid] <= s) lo = mid; else hi = mid;
      }
      const a = pts[lo], b = pts[hi];
      const seg = Math.max(lens[hi] - lens[lo], 1e-9);
      const f = (s - lens[lo]) / seg;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, tx: (b.x - a.x) / seg, ty: (b.y - a.y) / seg };
    };
    let s0 = 0, at = 0, extra = 0;
    if (closed) {
      const phi = (Number(this.startAngle) || 0) * Math.PI / 180;
      const axes = ellipseAxes || (follow
        ? { rx: Math.abs(pts[N / 4].x - ctr.x), ry: Math.abs(pts[0].y - ctr.y) }
        : { rx: 1, ry: 1 });
      let t0 = Math.atan2(axes.ry * Math.sin(phi), axes.rx * Math.cos(phi));
      if (t0 < 0) t0 += Math.PI * 2;
      const i0 = Math.min(Math.floor(t0 / (Math.PI * 2) * N), N - 1);
      s0 = lens[i0] + (t0 / (Math.PI * 2) * N - i0) * (lens[i0 + 1] - lens[i0]);
      at = (perim * arc / 360 - total) / 2;
    } else if (chars.length > 1) {
      extra = (perim - total) / (chars.length - 1);
    }
    const glyphs = [];
    let cum = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const asc = size * 0.85, desc = size * 0.25;
    chars.forEach((c, i) => {
      const a = adv[i];
      const s = closed ? s0 + dir * (at + cum + a / 2) : chars.length === 1 ? perim / 2 : cum + a / 2 + extra * i;
      cum += a;
      const p = posAt(s);
      const rot = Math.atan2(dir * p.ty, dir * p.tx);
      const cs = Math.cos(rot), sn = Math.sin(rot);
      [[-a / 2, -asc], [a / 2, -asc], [a / 2, desc], [-a / 2, desc]].forEach(([u, v]) => {
        const X = p.x + u * cs - v * sn, Y = p.y + u * sn + v * cs;
        minX = Math.min(minX, X); maxX = Math.max(maxX, X);
        minY = Math.min(minY, Y); maxY = Math.max(maxY, Y);
      });
      glyphs.push({ c, x: p.x, y: p.y, rot, a });
    });
    if (!glyphs.length) { minX = maxX = minY = maxY = 0; }
    const m = (this.strokeWidth || 0) / 2 + 2;
    this._glyphs = glyphs;
    this._pts = pts;
    this._ctr = ctr;
    this._total = total;
    this._off = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    this.width = maxX - minX + 2 * m;
    this.height = maxY - minY + 2 * m;
    if (glyphs.length) {
      const sStart = closed ? s0 + dir * at : 0;
      const sEnd = closed ? s0 + dir * (at + total) : perim;
      const sMid = closed ? s0 + dir * (at + total / 2) : perim / 2;
      const pm = posAt(sMid);
      this._geo = {
        p1: posAt(sStart),
        p2: posAt(sEnd),
        pm: { x: pm.x, y: pm.y },
        tm: { x: dir * pm.tx, y: dir * pm.ty }
      };
    }
    if (absolute) {
      this.angle = 0;
      this.scaleX = this.scaleY = 1;
      this.flipX = this.flipY = false;
      this.left = this._off.x;
      this.top = this._off.y;
      this._cen = { x: this.left, y: this.top };
    } else {
      const target = follow ? new fabric.Point(g.cw / 2 * K, g.ch / 2 * K) : this._target || before;
      if (target) {
        const now = this._curveCenter();
        this.left += target.x - now.x;
        this.top += target.y - now.y;
      }
    }
    this._target = null;
    this.dirty = true;
  },

  setCurveCenter(C) {
    if (this.mode === 'points') {
      const p1 = this.p1, p2 = this.p2;
      const c = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const nx = (p2.y - p1.y) / c, ny = -(p2.x - p1.x) / c;
      const u = (C.x - (p1.x + p2.x) / 2) * nx + (C.y - (p1.y + p2.y) / 2) * ny;
      const sgn = Math.sign(this.bend) || 1;
      this.set('bend', clamp(sgn * (Math.hypot(c / 2, u) + sgn * u), -4 * c, 4 * c));
      return;
    }
    if (this.mode === 'ellipse' || this.follow || !this._geo) return;
    const p = arcParams(this.sceneGeo().pm, C, this._total, this.dir === 'in' ? -1 : 1);
    this._target = new fabric.Point(C.x, C.y);
    this.arc = p.arc;
    this.set('startAngle', p.start);
  },

  syncPoints() {
    if (this.mode !== 'points' || !this._cen) return;
    const c = this.getCenterPoint();
    const dx = c.x - this._cen.x, dy = c.y - this._cen.y;
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
    this.p1 = { x: this.p1.x + dx, y: this.p1.y + dy };
    this.p2 = { x: this.p2.x + dx, y: this.p2.y + dy };
    this.initDimensions();
    this.setCoords();
  },

  _render(ctx) {
    if (!this._glyphs) return;
    ctx.font = this._getFontDeclaration();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = this.strokeLineJoin || 'round';
    ctx.lineWidth = this.strokeWidth || 0;
    ctx.fillStyle = this.fill;
    ctx.strokeStyle = this.stroke;
    const stroke = this.stroke && this.strokeWidth > 0;
    const W = this.width, H = this.height;
    this._glyphs.forEach(g => {
      const gx = g.x - this._off.x, gy = g.y - this._off.y;
      const cs = Math.cos(g.rot), sn = Math.sin(g.rot);
      const toGlyph = (x, y) => {
        const X = x - W / 2 - gx, Y = y - H / 2 - gy;
        return [X * cs + Y * sn, -X * sn + Y * cs];
      };
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(g.rot);
      if (this.fillSpec && this.fillSpec.kind !== 'image')
        ctx.fillStyle = canvasGradient(ctx, this.fillSpec, W, H, toGlyph);
      if (this.strokeSpec) ctx.strokeStyle = canvasGradient(ctx, this.strokeSpec, W, H, toGlyph);
      if (stroke && this.paintFirst === 'stroke') ctx.strokeText(g.c, 0, 0);
      if (this.fill) ctx.fillText(g.c, 0, 0);
      if (stroke && this.paintFirst !== 'stroke') ctx.strokeText(g.c, 0, 0);
      ctx.restore();
    });
  },

  toObject(props) {
    return fabric.util.object.extend(this.callSuper('toObject', props), {
      arc: this.arc, startAngle: this.startAngle, dir: this.dir, follow: this.follow, pad: this.pad,
      mode: this.mode, p1: this.p1, p2: this.p2, bend: this.bend, refId: this.refId
    });
  },

  toSVG(reviver) {
    return this._createBaseSVGMarkup(this._toSVG(), { reviver, noStyle: true });
  },

  _toSVG() {
    const r = v => Math.round(v * 1000) / 1000;
    const esc = c => c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const font = `font-family="'${String(this.fontFamily).replace(/["']/g, '')}'" font-size="${r(this.fontSize)}" font-weight="${this.fontWeight}" font-style="${this.fontStyle}" text-anchor="middle"`;
    const W = this.width, H = this.height;
    let gid = 0;
    const pass = kind => this._glyphs.filter(g => g.c.trim()).map(g => {
      const gx = g.x - this._off.x, gy = g.y - this._off.y, deg = r(g.rot * 180 / Math.PI);
      const spec = kind === 'fill' ? this.fillSpec : this.strokeSpec;
      const solid = kind === 'fill' ? this.fill : this.stroke;
      let defs = '', paint = solid;
      if (spec && spec.kind !== 'image') {
        const id = `cg${this.__svgUid || (this.__svgUid = Math.random().toString(36).slice(2, 7))}_${kind}${++gid}`;
        defs = svgGradient(id, { ...spec }, W, H, `rotate(${-deg}) translate(${r(-gx)} ${r(-gy)})`)
          .replace(/(x1|x2|cx|fx)="([-\d.]+)"/g, (m, a, v) => `${a}="${r(v - W / 2)}"`)
          .replace(/(y1|y2|cy|fy)="([-\d.]+)"/g, (m, a, v) => `${a}="${r(v - H / 2)}"`);
        paint = `url(#${id})`;
      }
      const pc = spec && spec.kind !== 'image' ? null : parseColor(solid);
      if (pc) paint = pc.rgb;
      const op = pc && pc.a < 1 ? ` ${kind}-opacity="${r(pc.a)}"` : '';
      const attrs = kind === 'fill'
        ? `fill="${paint}"${op} stroke="none"`
        : `fill="none" stroke="${paint}"${op} stroke-width="${r(this.strokeWidth)}" stroke-linejoin="${this.strokeLineJoin || 'round'}"`;
      return `${defs}<text ${font} ${attrs} transform="translate(${r(gx)} ${r(gy)}) rotate(${deg})">${esc(g.c)}</text>\n`;
    });
    const stroke = this.stroke && this.strokeWidth > 0;
    let parts = pass('fill');
    if (stroke) parts = this.paintFirst === 'stroke' ? [...pass('stroke'), ...parts] : [...parts, ...pass('stroke')];
    return [
      `<g opacity="${this.opacity}"${this.visible === false ? ' visibility="hidden"' : ''}>\n`,
      ...parts,
      '</g>\n'
    ];
  }
});

fabric.CurvedText.fromObject = (object, callback) => fabric.Object._fromObject('CurvedText', object, callback, 'text');

const TEXT_COPY = [
  'fontFamily', 'fontSize', 'fill', 'stroke', 'strokeWidth', 'paintFirst', 'strokeLineJoin',
  'charSpacing', 'fontWeight', 'fontStyle', 'opacity', 'angle', 'name',
  'fillSpec', 'strokeSpec', 'gid', 'masks', 'isMask', 'maskId'
];

function convertText(o, curved) {
  const cv = app.cv;
  const props = {};
  TEXT_COPY.forEach(k => { props[k] = o[k]; });
  const s = o.scaleY || 1;
  props.fontSize = o.fontSize * s;
  props.strokeWidth = (o.strokeWidth || 0) * s;
  const c = curved ? new fabric.CurvedText(o.text, props) : new fabric.IText(o.text, { ...props, textAlign: 'center' });
  const p = o.getCenterPoint();
  c.set({ originX: 'center', originY: 'center', left: p.x, top: p.y });
  const idx = cv.getObjects().indexOf(o);
  cv.discardActiveObject();
  cv.remove(o);
  cv.insertAt(c, idx, false);
  c.setCoords();
  cv.setActiveObject(c);
  cv.requestRenderAll();
  queueCommit();
}

function normalizeCurved(t) {
  const sx = t.scaleX, sy = t.scaleY;
  if (sx === 1 && sy === 1) return;
  const s = Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy;
  const c = t.getCenterPoint();
  t.set({ fontSize: t.fontSize * s, strokeWidth: (t.strokeWidth || 0) * s, scaleX: 1, scaleY: 1 });
  t.setPositionByOrigin(c, 'center', 'center');
  t.setCoords();
}

function refreshCurves() {
  if (!app.cv) return;
  app.cv.getObjects().forEach(o => {
    if (o.type === 'curved-text') {
      o.initDimensions();
      o.setCoords();
    }
  });
  app.cv.requestRenderAll();
}


function syncExtraProps(o) {
  const curved = o.type === 'curved-text';
  if (isText(o)) {
    if (document.activeElement !== $('tText')) $('tText').value = o.text || '';
    $('cOn').checked = curved;
    $('curvePanel').hidden = !curved;
    $('tAlign').hidden = curved;
    if (curved) syncCurvePanel(o);
  }
  if (o.type === 'image') {
    const ol = o.outline || {};
    $('oOn').checked = !!ol.on;
    $('oW').value = fmt(ol.w == null ? 1 : ol.w);
    syncPaint('oC', ol.color || '#ffffff');
    $('oR').value = ol.round === false ? 'sharp' : 'round';
    $('iSmooth').checked = o.imageSmoothing !== false;
    $('oRow').hidden = !ol.on;
  }
}

function syncCurvePanel(o) {
  const g = geo(app.cur);
  const mode = o.mode || 'arc';
  const pinOk = g.clip && g.shape.t === 'ellipse';
  $('cMode').value = mode;
  $('cArc').value = fmt(o.arc);
  $('cStart').value = fmt(o.startAngle);
  $('cDir').value = o.dir;
  $('cFollow').checked = !!o.follow;
  $('cPad').value = fmt(o.pad);
  $('cBend').value = fmt((o.bend || 0) / K);
  $('cmRef').hidden = mode !== 'ellipse';
  $('cmArc').hidden = mode === 'points';
  $('cmDir').hidden = mode === 'points';
  $('cmPts').hidden = mode !== 'points';
  $('cFollowRow').hidden = mode !== 'arc' || !pinOk;
  $('cPadRow').hidden = !(mode === 'ellipse' || (mode === 'arc' && o.follow));
  const sel = $('cRef');
  if (document.activeElement !== sel) {
    sel.textContent = '';
    ellipseLayers().forEach(e => {
      const op = document.createElement('option');
      op.value = ensureLink(e);
      op.textContent = layerName(e);
      sel.appendChild(op);
    });
    if (o.refId && !ellipseLayers().some(e => e.linkId === o.refId)) {
      const op = document.createElement('option');
      op.value = o.refId;
      op.textContent = '(ellipse missing)';
      sel.appendChild(op);
    }
    sel.value = o.refId || '';
  }
  const c = o._curveCenter();
  const editable = mode === 'points' ? !!c : mode === 'arc' && !o.follow;
  $('cCx').disabled = !editable;
  $('cCy').disabled = !editable;
  if (c) {
    $('cCx').value = fmt(c.x / K - g.cw / 2);
    $('cCy').value = fmt(c.y / K - g.ch / 2);
  } else {
    $('cCx').value = '';
    $('cCy').value = '';
  }
  $('cHint').textContent = mode === 'points'
    ? 'Drag the two end points, the diamond for the bend, or the center cross. The text is spaced to fit between the points.'
    : mode === 'ellipse'
      ? 'Linked to the ellipse layer: the center follows it and cannot be edited. Use Unlink to edit the arc by hand.'
      : o.follow
        ? 'The center is the pin center. Turn off Follow pin edge to move it.'
        : 'Drag the center cross to change the arc. The text stays where it is.';
  drawGuides();
}

function setOutline(patch) {
  withSel(o => {
    o.outline = { on: false, w: 1, color: '#ffffff', round: true, ...(o.outline || {}), ...patch };
  }, { delay: 150, refresh: patch.color === undefined });
}

function arcParams(pm, C, total, dir) {
  const R = Math.max(Math.hypot(pm.x - C.x, pm.y - C.y), 1);
  const arc = clamp(total / R * 180 / Math.PI, 5, 360);
  const theta = Math.atan2(pm.x - C.x, -(pm.y - C.y)) * 180 / Math.PI;
  return { arc, start: (((theta - dir * arc / 2) % 360) + 360) % 360 };
}

function circumcenter(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-6) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  return {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d
  };
}

function setCurveLocks(o) {
  const free = o.mode === 'arc' && !o.follow;
  const pts = o.mode === 'points';
  o.set({
    lockMovementX: !free && !pts, lockMovementY: !free && !pts,
    lockRotation: !free, lockScalingX: !free, lockScalingY: !free,
    hasControls: free
  });
}

const ellipseLayers = () => userObjects().filter(o => o.type === 'ellipse' && !o.isMask);

function ensureLink(e) {
  if (!e.linkId) e.linkId = uid();
  return e.linkId;
}

/** Changes how a curved text is defined while keeping the glyphs where they currently are. */
function switchCurveMode(o, mode) {
  if (o.mode === mode) return true;
  normalizeCurved(o);
  const gm = o.sceneGeo();
  if (!gm) return false;
  const total = o._total;
  const mid = { x: (gm.p1.x + gm.p2.x) / 2, y: (gm.p1.y + gm.p2.y) / 2 };
  const chord = Math.hypot(gm.p2.x - gm.p1.x, gm.p2.y - gm.p1.y) || 1;
  const nrm = { x: (gm.p2.y - gm.p1.y) / chord, y: -(gm.p2.x - gm.p1.x) / chord };
  const readsClockwise = C => (gm.pm.x - C.x) * gm.tm.y - (gm.pm.y - C.y) * gm.tm.x >= 0;
  if (mode === 'points') {
    o.p1 = gm.p1;
    o.p2 = gm.p2;
    o.bend = (gm.pm.x - mid.x) * nrm.x + (gm.pm.y - mid.y) * nrm.y;
    o.follow = false;
    o.mode = 'points';
  } else if (mode === 'arc') {
    const C = circumcenter(gm.p1, gm.pm, gm.p2) || { x: gm.pm.x - nrm.x * total * 12, y: gm.pm.y - nrm.y * total * 12 };
    const dir = readsClockwise(C) ? 1 : -1;
    const p = arcParams(gm.pm, C, total, dir);
    o.mode = 'arc';
    o.follow = false;
    o.dir = dir === 1 ? 'out' : 'in';
    o.arc = p.arc;
    o.startAngle = p.start;
    o._target = new fabric.Point(C.x, C.y);
  } else {
    const list = ellipseLayers();
    if (!list.length) { toast('Add an ellipse layer first.', true); return false; }
    const cur = list.find(e => e.linkId && e.linkId === o.refId);
    const E = cur || list.reduce((best, e) => {
      const d = Math.hypot(e.getCenterPoint().x - gm.pm.x, e.getCenterPoint().y - gm.pm.y);
      return !best || d < best.d ? { e, d } : best;
    }, null).e;
    const m = E.calcTransformMatrix();
    const rx = Math.max(E.rx * Math.hypot(m[0], m[1]), 1), ry = Math.max(E.ry * Math.hypot(m[2], m[3]), 1);
    const ang = Math.atan2(m[1], m[0]);
    const dx = gm.pm.x - m[4], dy = gm.pm.y - m[5];
    const lx = dx * Math.cos(ang) + dy * Math.sin(ang), ly = -dx * Math.sin(ang) + dy * Math.cos(ang);
    const dir = readsClockwise({ x: m[4], y: m[5] }) ? 1 : -1;
    const perim = 2 * Math.PI * Math.sqrt((rx * rx + ry * ry) / 2);
    const arc = clamp(total / perim * 360, 5, 360);
    const phi = Math.atan2(lx, -ly) * 180 / Math.PI;
    const gap = Math.abs((Math.hypot(lx / rx, ly / ry) - 1) * (rx + ry) / 2) / K;
    o.mode = 'ellipse';
    o.follow = false;
    o.refId = ensureLink(E);
    o.dir = dir === 1 ? 'out' : 'in';
    o.pad = Math.round(clamp(gap, 0, 30) * 1000) / 1000;
    o.arc = arc;
    o.startAngle = (((phi - dir * arc / 2) % 360) + 360) % 360;
  }
  o.initDimensions();
  setCurveLocks(o);
  o.setCoords();
  return true;
}

function curveHandles(o) {
  const out = [];
  if (!o._pts) return out;
  if (o.mode === 'points' && o.p1 && o.p2) {
    const c = Math.hypot(o.p2.x - o.p1.x, o.p2.y - o.p1.y) || 1;
    const nx = (o.p2.y - o.p1.y) / c, ny = -(o.p2.x - o.p1.x) / c;
    out.push({ id: 'p1', p: o.p1, drag: true, kind: 'end' }, { id: 'p2', p: o.p2, drag: true, kind: 'end' });
    out.push({
      id: 'mid',
      p: { x: (o.p1.x + o.p2.x) / 2 + nx * o.bend, y: (o.p1.y + o.p2.y) / 2 + ny * o.bend },
      drag: true,
      kind: 'bend'
    });
  }
  const ctr = o._curveCenter();
  if (ctr) out.push({
    id: 'ctr', p: ctr, drag: o.mode === 'points' || (o.mode === 'arc' && !o.follow), kind: 'center'
  });
  return out;
}

function activeCurved() {
  const o = app.cv && app.cv.getActiveObject();
  return o && o.type === 'curved-text' && !o.locked ? o : null;
}

function drawCurveHandles(x, v) {
  const o = activeCurved();
  if (!o) return;
  const k = v.ppm;
  const toOv = p => ({ x: v.ox * k + p.x / K * k, y: v.oy * k + p.y / K * k });
  x.save();
  x.lineWidth = 1;
  x.setLineDash([4, 4]);
  x.strokeStyle = css('--accent');
  x.beginPath();
  o._pts.forEach((p, i) => {
    const q = toOv(o._toScene(p));
    if (i) x.lineTo(q.x, q.y); else x.moveTo(q.x, q.y);
  });
  x.stroke();
  const hs = curveHandles(o);
  const mid = hs.find(h => h.id === 'mid'), ctr = hs.find(h => h.id === 'ctr');
  if (ctr && mid) {
    const a = toOv(ctr.p), b = toOv(mid.p);
    x.globalAlpha = 0.5;
    x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.stroke();
    x.globalAlpha = 1;
  }
  x.setLineDash([]);
  hs.forEach(h => {
    const q = toOv(h.p);
    x.globalAlpha = h.drag ? 1 : 0.45;
    x.fillStyle = h.kind === 'bend' ? css('--accent') : '#ffffff';
    x.strokeStyle = css('--accent');
    x.lineWidth = 2;
    x.beginPath();
    if (h.kind === 'bend') {
      x.moveTo(q.x, q.y - 7); x.lineTo(q.x + 7, q.y); x.lineTo(q.x, q.y + 7); x.lineTo(q.x - 7, q.y); x.closePath();
    } else if (h.kind === 'center') {
      x.arc(q.x, q.y, 6, 0, Math.PI * 2);
      x.moveTo(q.x - 10, q.y); x.lineTo(q.x + 10, q.y);
      x.moveTo(q.x, q.y - 10); x.lineTo(q.x, q.y + 10);
    } else {
      x.arc(q.x, q.y, 6, 0, Math.PI * 2);
    }
    x.fill();
    x.stroke();
  });
  x.restore();
}

function applyCurveHandle(o, id, p) {
  if (id === 'p1' || id === 'p2') {
    o.set(id, { x: p.x, y: p.y });
  } else if (id === 'mid') {
    const c = Math.hypot(o.p2.x - o.p1.x, o.p2.y - o.p1.y) || 1;
    const nx = (o.p2.y - o.p1.y) / c, ny = -(o.p2.x - o.p1.x) / c;
    const s = (p.x - (o.p1.x + o.p2.x) / 2) * nx + (p.y - (o.p1.y + o.p2.y) / 2) * ny;
    o.set('bend', clamp(s, -4 * c, 4 * c));
  } else {
    o.setCurveCenter(new fabric.Point(p.x, p.y));
  }
  o.setCoords();
  app.cv.requestRenderAll();
  refreshProps();
}

function bindCurveUI() {
  const cv = app.cv, wrap = $('wrap');
  const toScene = e => {
    const r = wrap.getBoundingClientRect(), v = app.v;
    return {
      x: ((e.clientX - r.left - app.pan.x) / v.ppm - v.ox) * K,
      y: ((e.clientY - r.top - app.pan.y) / v.ppm - v.oy) * K
    };
  };
  let drag = null;
  wrap.addEventListener('mousedown', e => {
    const o = activeCurved();
    if (!o || e.button !== 0) return;
    const r = wrap.getBoundingClientRect(), v = app.v;
    const mx = e.clientX - r.left - app.pan.x, my = e.clientY - r.top - app.pan.y;
    const hit = curveHandles(o)
      .filter(h => h.drag)
      .find(h => Math.hypot(v.ox * v.ppm + h.p.x / K * v.ppm - mx, v.oy * v.ppm + h.p.y / K * v.ppm - my) <= 10);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    drag = { o, id: hit.id };
  }, true);
  window.addEventListener('mousemove', e => {
    if (drag) applyCurveHandle(drag.o, drag.id, toScene(e));
  });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    drag = null;
    queueCommit();
  });
  cv.on('after:render', () => { if (activeCurved()) drawGuides(); });
  cv.on('object:moving', e => {
    const t = e.target;
    if (t.type === 'curved-text') t.syncPoints();
  });
  cv.on('object:modified', e => {
    cv.getActiveObjects().forEach(o => { if (o.type === 'curved-text') o.syncPoints(); });
  });
  ['object:moving', 'object:scaling', 'object:rotating'].forEach(n => cv.on(n, e => {
    if (e.target.type === 'ellipse') refreshCurves();
  }));
}

function bindExtraUI() {
  bind('tText', 'input', () => withSel(o => o.set('text', $('tText').value), { refresh: false, delay: 300 }));
  bind('cOn', 'change', () => {
    const o = app.cv.getActiveObject();
    if (!o || !isText(o) || o.locked) return;
    convertText(o, $('cOn').checked);
  });
  const curve = patch => withSel(o => {
    if (o.type !== 'curved-text') return;
    o.set(patch());
    setCurveLocks(o);
  });
  bind('cMode', 'change', () => withSel(o => {
    if (o.type !== 'curved-text') return;
    if (!switchCurveMode(o, $('cMode').value)) $('cMode').value = o.mode;
  }));
  bind('cRef', 'change', () => curve(() => ({ refId: $('cRef').value })));
  bind('cUnlink', 'click', () => withSel(o => {
    if (o.type === 'curved-text') switchCurveMode(o, 'arc');
  }));
  bind('cBend', 'change', () => curve(() => ({ bend: num($('cBend'), 0) * K })));
  const center = () => withSel(o => {
    if (o.type !== 'curved-text') return;
    const g = geo(app.cur);
    o.setCurveCenter(new fabric.Point((num($('cCx'), 0) + g.cw / 2) * K, (num($('cCy'), 0) + g.ch / 2) * K));
  });
  bind('cCx', 'change', center);
  bind('cCy', 'change', center);
  bind('cArc', 'change', () => curve(() => ({ arc: clamp(num($('cArc'), 180), 5, 360) })));
  bind('cStart', 'change', () => curve(() => ({ startAngle: ((num($('cStart'), 0) % 360) + 360) % 360 })));
  bind('cDir', 'change', () => curve(() => ({ dir: $('cDir').value })));
  bind('cFollow', 'change', () => curve(() => ({ follow: $('cFollow').checked })));
  bind('cPad', 'change', () => curve(() => ({ pad: clamp(num($('cPad'), 0), 0, 30) })));
  bind('oOn', 'change', () => setOutline({ on: $('oOn').checked }));
  bind('oW', 'change', () => setOutline({ w: clamp(num($('oW'), 1), 0.1, 10) }));
  bind('oR', 'change', () => setOutline({ round: $('oR').value === 'round' }));
  bind('iSmooth', 'change', () => withSel(o => o.set('imageSmoothing', $('iSmooth').checked)));
}

function distanceField(alpha, w, h, round) {
  const n = w * h;
  if (!round) {
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) d[i] = alpha[i] > 16 ? 0 : 1e9;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 1);
        if (y > 0) {
          v = Math.min(v, d[i - w] + 1);
          if (x > 0) v = Math.min(v, d[i - w - 1] + 1);
          if (x < w - 1) v = Math.min(v, d[i - w + 1] + 1);
        }
        d[i] = v;
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        let v = d[i];
        if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
        if (y < h - 1) {
          v = Math.min(v, d[i + w] + 1);
          if (x < w - 1) v = Math.min(v, d[i + w + 1] + 1);
          if (x > 0) v = Math.min(v, d[i + w - 1] + 1);
        }
        d[i] = v;
      }
    }
    return d;
  }
  const INF = 1e20;
  const f = new Float64Array(Math.max(w, h));
  const out = new Float64Array(Math.max(w, h));
  const v = new Int32Array(Math.max(w, h));
  const z = new Float64Array(Math.max(w, h) + 1);
  const grid = new Float64Array(n);
  for (let i = 0; i < n; i++) grid[i] = alpha[i] > 16 ? 0 : INF;
  const pass = len => {
    let k = 0;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      out[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    pass(h);
    for (let y = 0; y < h; y++) grid[y * w + x] = out[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    pass(w);
    for (let x = 0; x < w; x++) grid[y * w + x] = out[x];
  }
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = Math.sqrt(grid[i]);
  return d;
}

/**
 * Builds a colored silhouette of an image's alpha channel grown by rDev device pixels, as a canvas
 * plus the local-space rectangle it covers.
 */
function buildOutline(o, dsx, dsy, rDev, cap) {
  const el = o._element;
  const W = o.width, H = o.height;
  if (!el || !W || !H || !(dsx > 0) || !(dsy > 0)) return null;
  const raw = Math.ceil(rDev) + 2;
  const big = Math.max(Math.ceil(W * dsx) + 2 * raw, Math.ceil(H * dsy) + 2 * raw);
  const lim = cap || 2400;
  if (cap && big > cap)
    throw new Error(`The outline of ${o.name || 'an image'} needs a ${big} px bitmap at this DPI, more than the ${cap} px this browser can compute. Lower the DPI.`);
  const f = big > lim ? lim / big : 1;
  const r = rDev * f;
  const pad = Math.ceil(r) + 2;
  const ppx = dsx * f, ppy = dsy * f;
  const cw = Math.ceil(W * ppx) + 2 * pad, ch = Math.ceil(H * ppy) + 2 * pad;
  const ol = o.outline;
  const key = [
    o.imgId || '', W, H, ppx.toFixed(3), ppy.toFixed(3), r.toFixed(2), ol.round !== false, JSON.stringify(ol.color)
  ].join('|');
  if (o._olCache && o._olCache.key === key) return o._olCache.res;
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(el, pad, pad, W * ppx, H * ppy);
  const img = x.getImageData(0, 0, cw, ch);
  const a = new Uint8Array(cw * ch);
  for (let i = 0; i < a.length; i++) a[i] = img.data[i * 4 + 3];
  const dist = distanceField(a, cw, ch, ol.round !== false);
  const pc = parseColor(typeof ol.color === 'string' ? ol.color : '#ffffff') || { rgb: '#ffffff', a: 1 };
  const n = parseInt(pc.rgb.slice(1), 16);
  const cr = n >> 16, cg = (n >> 8) & 255, cb = n & 255;
  for (let i = 0; i < a.length; i++) {
    const cov = clamp(r + 0.5 - dist[i], 0, 1) * pc.a;
    img.data[i * 4] = cr;
    img.data[i * 4 + 1] = cg;
    img.data[i * 4 + 2] = cb;
    img.data[i * 4 + 3] = Math.round(cov * 255);
  }
  x.putImageData(img, 0, 0);
  if (isGrad(ol.color)) {
    x.save();
    x.globalCompositeOperation = 'source-in';
    x.setTransform(ppx, 0, 0, ppy, pad, pad);
    x.fillStyle = canvasGradient(x, ol.color, W, H);
    x.fillRect(-pad / ppx, -pad / ppy, cw / ppx, ch / ppy);
    x.restore();
  }
  const res = { canvas: c, x: -W / 2 - pad / ppx, y: -H / 2 - pad / ppy, w: cw / ppx, h: ch / ppy, ppx, ppy };
  o._olCache = { key, res };
  return res;
}


/**
 * Export-only outline: computed directly in the output pixel grid of the tile being drawn, so it is
 * exact at any resolution and rotation.
 */
function drawOutlineDevice(o, ctx, rDev) {
  const el = o._element, W = o.width, H = o.height;
  const M = ctx.getTransform();
  const pad = Math.ceil(rDev) + 2;
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  const xs = [], ys = [];
  [[-W / 2, -H / 2], [W / 2, -H / 2], [-W / 2, H / 2], [W / 2, H / 2]].forEach(([px, py]) => {
    xs.push(M.a * px + M.c * py + M.e);
    ys.push(M.b * px + M.d * py + M.f);
  });
  if (
    Math.min(...xs) - pad > cw || Math.max(...xs) + pad < 0 ||
    Math.min(...ys) - pad > ch || Math.max(...ys) + pad < 0
  ) return;
  const c = document.createElement('canvas');
  c.width = cw + 2 * pad; c.height = ch + 2 * pad;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.setTransform(M.a, M.b, M.c, M.d, M.e + pad, M.f + pad);
  x.drawImage(el, -W / 2, -H / 2, W, H);
  x.setTransform(1, 0, 0, 1, 0, 0);
  const img = x.getImageData(0, 0, c.width, c.height);
  const a = new Uint8Array(c.width * c.height);
  for (let i = 0; i < a.length; i++) a[i] = img.data[i * 4 + 3];
  const ol = o.outline;
  const dist = distanceField(a, c.width, c.height, ol.round !== false);
  const pc = parseColor(typeof ol.color === 'string' ? ol.color : '#ffffff') || { rgb: '#ffffff', a: 1 };
  const n = parseInt(pc.rgb.slice(1), 16);
  for (let i = 0; i < a.length; i++) {
    img.data[i * 4] = n >> 16;
    img.data[i * 4 + 1] = (n >> 8) & 255;
    img.data[i * 4 + 2] = n & 255;
    img.data[i * 4 + 3] = Math.round(clamp(rDev + 0.5 - dist[i], 0, 1) * pc.a * 255);
  }
  x.putImageData(img, 0, 0);
  if (isGrad(ol.color)) {
    x.save();
    x.globalCompositeOperation = 'source-in';
    x.setTransform(M.a, M.b, M.c, M.d, M.e + pad, M.f + pad);
    x.translate(-W / 2, -H / 2);
    x.fillStyle = canvasGradient(x, ol.color, W, H);
    x.fillRect(-1e6, -1e6, 2e6, 2e6);
    x.restore();
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(c, -pad, -pad);
  ctx.restore();
}

const needsDirect = o => !!(o.outline && o.outline.on && o.outline.w > 0) || o.imageSmoothing === false;

const baseImageRender = fabric.Image.prototype._render;
fabric.Image.prototype._render = function (ctx) {
  const ol = this.outline;
  if (ol && ol.on && ol.w > 0 && this._element) {
    const m = ctx.getTransform();
    const dsx = Math.hypot(m.a, m.b), dsy = Math.hypot(m.c, m.d);
    const sm = this.calcTransformMatrix();
    const sceneScale = Math.hypot(sm[0], sm[1]) || 1;
    if (this.canvas && this.canvas.__tile) {
      drawOutlineDevice(this, ctx, ol.w * K * dsx / sceneScale);
    } else {
      const b = buildOutline(this, dsx, dsy, ol.w * K * dsx / sceneScale);
      if (b) ctx.drawImage(b.canvas, b.x, b.y, b.w, b.h);
    }
  }
  ctx.imageSmoothingEnabled = this.imageSmoothing !== false;
  ctx.imageSmoothingQuality = 'high';
  baseImageRender.call(this, ctx);
};

const baseShouldCache = fabric.Image.prototype.shouldCache;
fabric.Image.prototype.shouldCache = function () {
  if (needsDirect(this)) {
    this.ownCaching = false;
    return false;
  }
  return baseShouldCache.call(this);
};

function bakeOutlines(sc, mult) {
  sc.getObjects().filter(o =>
    o.type === 'image' && o.outline && o.outline.on && o.outline.w > 0 && !o.isMask
  ).forEach(o => {
    const m = o.calcTransformMatrix();
    const sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]);
    const b = buildOutline(o, sx * mult, sy * mult, o.outline.w * K * mult, 6000);
    if (!b) return;
    const p = fabric.util.transformPoint(new fabric.Point(b.x + b.w / 2, b.y + b.h / 2), m);
    const img = new fabric.Image(b.canvas, {
      originX: 'center', originY: 'center', left: p.x, top: p.y, angle: o.angle,
      flipX: o.flipX, flipY: o.flipY, opacity: o.opacity,
      scaleX: o.scaleX / b.ppx, scaleY: o.scaleY / b.ppy
    });
    img.gid = o.gid;
    img.masks = (o.masks || []).map(m => ({ ...m }));
    noCache(img);
    sc.insertAt(img, sc.getObjects().indexOf(o), false);
    o.outline = null;
  });
}
