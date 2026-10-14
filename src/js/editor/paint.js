const HEX6 = /^#[0-9a-f]{6}$/i;
const isGrad = p => !!p && typeof p === 'object' && p.kind !== 'image';
const isImg = p => !!p && typeof p === 'object' && p.kind === 'image';
const cloneSpec = p => (typeof p === 'string' ? p : JSON.parse(JSON.stringify(p)));

const hex2 = v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
const round3 = v => Math.round(v * 1000) / 1000;

function rgbaOf(c, a) {
  const n = parseInt(HEX6.test(c) ? c.slice(1) : '000000', 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${round3(a)})`;
}

function parseColor(c) {
  if (typeof c !== 'string') return null;
  const s = c.trim();
  let m = s.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (m) {
    let x = m[1];
    if (x.length <= 4) x = x.split('').map(d => d + d).join('');
    return { rgb: '#' + x.slice(0, 6).toLowerCase(), a: x.length === 8 ? round3(parseInt(x.slice(6), 16) / 255) : 1 };
  }
  m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
  if (!m) return null;
  let a = 1;
  if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return { rgb: '#' + hex2(+m[1]) + hex2(+m[2]) + hex2(+m[3]), a: clamp(a, 0, 1) };
}

const parseHexInput = s => (/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(String(s).trim())
  ? parseColor(s)
  : null);
const hexOf = (rgb, a) => (a >= 1 ? rgb : rgb + hex2(a * 255));
const solidStr = (rgb, a) => (a >= 1 ? rgb : rgbaOf(rgb, a));

function defaultGrad(kind, color) {
  const pc = parseColor(color) || { rgb: '#000000', a: 1 };
  const end = luma(pc.rgb) > 0.6 ? '#000000' : '#ffffff';
  return {
    kind, angle: 0, cx: 50, cy: 50, r: 50, ease: 'linear',
    stops: [{ o: 0, c: pc.rgb, a: pc.a }, { o: 100, c: end, a: pc.a }]
  };
}

const EASES = {
  linear: t => t,
  in: t => t * t,
  out: t => 1 - (1 - t) * (1 - t),
  inout: t => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t))
};
const easeFn = s => EASES[s.ease] || EASES.linear;

function curvePath(ease) {
  const f = EASES[ease] || EASES.linear;
  let d = '';
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    d += `${i ? 'L' : 'M'}${(2 + t * 36).toFixed(2)} ${(38 - f(t) * 36).toFixed(2)}`;
  }
  return d;
}

const sortedStops = s => s.stops.slice().sort((a, b) => a.o - b.o);

function mixStop(a, b, t) {
  const pa = parseInt(a.c.slice(1), 16), pb = parseInt(b.c.slice(1), 16);
  const mix = sh => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return { c: '#' + [16, 8, 0].map(sh => hex2(mix(sh))).join(''), a: round3(a.a + (b.a - a.a) * t) };
}

/** Adds intermediate stops so a plain linear blend between them follows the chosen easing curve. */
function expandedStops(s) {
  const st = sortedStops(s);
  const f = easeFn(s);
  if (f === EASES.linear) return st;
  const out = [];
  const N = 12;
  st.forEach((a, i) => {
    out.push(a);
    const b = st[i + 1];
    if (!b || b.o <= a.o) return;
    for (let k = 1; k < N; k++) {
      const t = k / N;
      out.push({ o: a.o + (b.o - a.o) * t, ...mixStop(a, b, f(t)) });
    }
  });
  return out;
}

function gradGeom(s, w, h) {
  if (s.kind === 'radial') return {
    cx: s.cx / 100 * w,
    cy: s.cy / 100 * h,
    r: Math.max(s.r / 100 * Math.max(w, h), 0.001)
  };
  const a = (s.angle || 0) * Math.PI / 180;
  const dx = Math.cos(a), dy = Math.sin(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return { x1: w / 2 - dx * half, y1: h / 2 - dy * half, x2: w / 2 + dx * half, y2: h / 2 + dy * half };
}

function fabricGradient(s, w, h) {
  const g = gradGeom(s, w, h);
  const colorStops = expandedStops(s).map(t => ({ offset: clamp(t.o, 0, 100) / 100, color: t.c, opacity: t.a }));
  const coords = s.kind === 'radial'
    ? { x1: g.cx, y1: g.cy, r1: 0, x2: g.cx, y2: g.cy, r2: g.r }
    : { x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2 };
  return new fabric.Gradient({
    type: s.kind === 'radial' ? 'radial' : 'linear',
    gradientUnits: 'pixels',
    coords,
    colorStops
  });
}

function canvasGradient(ctx, s, w, h, map) {
  const g = gradGeom(s, w, h);
  const m = map || ((x, y) => [x, y]);
  let cg;
  if (s.kind === 'radial') {
    const [x, y] = m(g.cx, g.cy);
    cg = ctx.createRadialGradient(x, y, 0, x, y, g.r);
  } else {
    const [x1, y1] = m(g.x1, g.y1), [x2, y2] = m(g.x2, g.y2);
    cg = ctx.createLinearGradient(x1, y1, x2, y2);
  }
  expandedStops(s).forEach(t => cg.addColorStop(clamp(t.o, 0, 100) / 100, rgbaOf(t.c, t.a)));
  return cg;
}

function ensurePaints(o) {
  syncImgControl(o);
  for (const k of ['fill', 'stroke']) {
    const s = o[k + 'Spec'];
    if (!s) continue;
    if (s.kind === 'image') {
      if (o[k] !== '#000000') o.set(k, '#000000');
      continue;
    }
    const key = o.width + 'x' + o.height + '|' + JSON.stringify(s);
    if (o['_' + k + 'Key'] === key) continue;
    o['_' + k + 'Key'] = key;
    o.set(k, fabricGradient(s, o.width, o.height));
    o.dirty = true;
  }
}

function setObjPaint(o, key, p) {
  o['_' + key + 'Key'] = null;
  if (typeof p === 'string') {
    o.set(key, p);
    o[key + 'Spec'] = null;
    syncImgControl(o);
  } else {
    o[key + 'Spec'] = cloneSpec(p);
    ensurePaints(o);
  }
}

function paintOf(o, key, fb) {
  if (o[key + 'Spec']) return cloneSpec(o[key + 'Spec']);
  const pc = parseColor(o[key]);
  return pc ? solidStr(pc.rgb, pc.a) : fb;
}

function stopColorAt(s, pos) {
  const st = sortedStops(s);
  if (pos <= st[0].o) return { c: st[0].c, a: st[0].a };
  if (pos >= st[st.length - 1].o) return { c: st[st.length - 1].c, a: st[st.length - 1].a };
  for (let i = 1; i < st.length; i++) {
    if (pos > st[i].o) continue;
    const a = st[i - 1], b = st[i];
    return mixStop(a, b, easeFn(s)(b.o === a.o ? 0 : (pos - a.o) / (b.o - a.o)));
  }
  return { c: st[0].c, a: 1 };
}

function cssGrad(s, flat) {
  const stops = expandedStops(s).map(t => `${rgbaOf(t.c, t.a)} ${round3(t.o)}%`).join(',');
  const checker = 'conic-gradient(#c9c9c9 25%, #fff 0 50%, #c9c9c9 0 75%, #fff 0) 0 0 / 8px 8px';
  if (s.kind === 'radial' && !flat)
    return `radial-gradient(circle closest-side at ${s.cx}% ${s.cy}%, ${stops}), ${checker}`;
  return `linear-gradient(${flat ? 90 : (s.angle || 0) + 90}deg, ${stops}), ${checker}`;
}

function svgGradient(id, s, w, h, extra) {
  const g = gradGeom(s, w, h);
  const r = v => Math.round(v * 1000) / 1000;
  const stops = expandedStops(s)
    .map(t => `<stop offset="${r(clamp(t.o, 0, 100))}%" stop-color="${t.c}" stop-opacity="${r(t.a)}"/>`)
    .join('');
  const tf = extra ? ` gradientTransform="${extra}"` : '';
  if (s.kind === 'radial')
    return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse"${tf} cx="${r(g.cx)}" cy="${r(g.cy)}" r="${r(g.r)}" fx="${r(g.cx)}" fy="${r(g.cy)}">${stops}</radialGradient>`;
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse"${tf} x1="${r(g.x1)}" y1="${r(g.y1)}" x2="${r(g.x2)}" y2="${r(g.y2)}">${stops}</linearGradient>`;
}

const PAINT_CFG = {
  tFill: {
    fb: '#000000', image: true,
    apply: p => withSel(o => setObjPaint(o, 'fill', p), { refresh: false, delay: 400 })
  },
  tStroke: {
    fb: '#ffffff',
    apply: p => withSel(o => setObjPaint(o, 'stroke', p), { refresh: false, delay: 400 })
  },
  sFill: {
    fb: '#000000', image: true,
    apply: p => withSel(o => setObjPaint(o, 'fill', p), { refresh: false, delay: 400 })
  },
  sStroke: {
    fb: '#17181b',
    apply: p => withSel(o => setObjPaint(o, 'stroke', p), { refresh: false, delay: 400 })
  },
  oC: { fb: '#ffffff', apply: p => setOutline({ color: p }) },
  bgColor: {
    fb: '#ffffff',
    apply: p => {
      $('bgOn').checked = true;
      setBg(true, p);
      app.cv.requestRenderAll();
      queueCommit(400);
    }
  }
};

const paintFields = {};

function mkEl(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/**
 * Turns a plain color input into a paint field: Solid, Linear or Radial, with alpha, hex entry and
 * a stop editor for gradients.
 */
function paintField(id) {
  if (paintFields[id]) return paintFields[id];
  const cfg = PAINT_CFG[id];
  const inp = $(id);
  const old = inp.closest('label');
  const row = old.closest('.row');
  const st = { paint: inp.value || cfg.fb, sel: 0, open: false, drag: false, plain: null, lastImg: null };
  const box = mkEl('div', 'pfl');
  if (old.firstChild && old.firstChild.nodeType === 3 && old.firstChild.textContent.trim()) {
    const t = mkEl('span');
    t.textContent = old.firstChild.textContent.trim();
    box.appendChild(t);
  }
  old.replaceWith(box);
  const wrap = mkEl('div', 'pf');
  const kind = mkEl('select', 'pk', '<option value="solid">Solid</option><option value="linear">Linear</option><option value="radial">Radial</option>');
  kind.setAttribute('aria-label', 'Paint type');
  const bar = mkEl('button', 'gbar');
  bar.type = 'button';
  bar.title = 'Edit gradient';
  wrap.append(kind, inp, bar);
  box.appendChild(wrap);
  const pa = mkEl('div', 'pa', `
    <input type="text" class="hx" spellcheck="false" maxlength="9" aria-label="Hex color">
    <label class="al" title="Alpha, 0 to 1">&alpha;<input type="number" class="an" min="0" max="1" step="0.05"></label>
    <input type="range" class="ar" min="0" max="1" step="0.01" aria-label="Alpha">`);
  box.appendChild(pa);
  const hx = pa.querySelector('.hx'), an = pa.querySelector('.an'), ar = pa.querySelector('.ar');
  const ed = mkEl('div', 'gedit', `
    <div class="gtrack" title="Click to add a stop"><div class="gprev"></div></div>
    <div class="row">
      <label>Position %<input type="number" data-k="o" min="0" max="100" step="1"></label>
      <label>Color<input type="color" data-k="c"></label>
      <label style="flex:1.6 1 96px">Hex<input type="text" data-k="hex" spellcheck="false" maxlength="9"></label>
    </div>
    <div class="row">
      <label class="grow">Alpha<input type="number" data-k="a" min="0" max="1" step="0.05"></label>
      <input type="range" data-k="ar" min="0" max="1" step="0.01" class="grow" aria-label="Stop alpha">
      <button type="button" class="btn sm" data-k="del">Remove stop</button>
    </div>
    <div class="row">
      <label class="grow">Blend<select data-k="ease"><option value="linear">Linear</option><option value="in">Ease in</option><option value="out">Ease out</option><option value="inout">Ease in-out</option></select></label>
      <svg class="gcurve" viewBox="0 0 40 40" width="40" height="40" aria-label="Blend curve"><rect x="0.5" y="0.5" width="39" height="39" fill="none" stroke="currentColor" opacity=".25"/><path d="" fill="none" stroke="currentColor" stroke-width="2"/></svg>
    </div>
    <div class="row gl">
      <label>Angle (&deg;)<input type="number" data-k="angle" step="1"></label>
    </div>
    <div class="row gr">
      <label>Center X %<input type="number" data-k="cx" step="1"></label>
      <label>Center Y %<input type="number" data-k="cy" step="1"></label>
      <label>Radius %<input type="number" data-k="r" min="0.1" step="1"></label>
    </div>`);
  ed.hidden = true;
  box.after(ed);
  let img = null;
  if (cfg.image) {
    kind.insertAdjacentHTML('beforeend', '<option value="image">Image</option>');
    img = mkEl('div', 'gedit pimg', `
      <div class="row"><button type="button" class="btn sm" data-i="pick">Choose image…</button><span class="grow pname"></span></div>
      <div class="row">
        <label class="grow">Fit<select data-i="fit"><option value="fill">Fill</option><option value="fit">Fit</option><option value="stretch">Stretch</option><option value="tile">Tile</option></select></label>
        <label class="grow">Alpha<input type="number" data-i="alpha" min="0" max="1" step="0.05"></label>
      </div>
      <div class="row"><button type="button" class="btn sm" data-i="edit">Edit image</button><button type="button" class="btn sm" data-i="reset">Reset</button></div>
      <input type="file" accept="image/*" hidden>`);
    img.hidden = true;
    ed.after(img);
    prepareNumbers(img);
  }
  prepareNumbers(box);
  prepareNumbers(ed);
  const track = ed.querySelector('.gtrack');
  const prev = ed.querySelector('.gprev');
  const q = k => ed.querySelector(`[data-k="${k}"]`);

  const push = () => cfg.apply(cloneSpec(st.paint));

  const solidUI = (skip) => {
    const c = parseColor(st.paint) || parseColor(cfg.fb);
    inp.value = c.rgb;
    if (skip !== 'hx') hx.value = hexOf(c.rgb, c.a);
    an.value = fmt(c.a);
    ar.value = c.a;
  };

  const fillFields = (skip) => {
    const s = st.paint, t = s.stops[st.sel];
    q('o').value = fmt(t.o);
    q('c').value = t.c;
    if (skip !== 'hex') q('hex').value = hexOf(t.c, t.a);
    q('a').value = fmt(t.a);
    q('ar').value = t.a;
    q('del').disabled = s.stops.length <= 2;
    q('ease').value = s.ease || 'linear';
    ed.querySelector('.gcurve path').setAttribute('d', curvePath(s.ease));
    ed.querySelector('.gl').hidden = s.kind !== 'linear';
    ed.querySelector('.gr').hidden = s.kind !== 'radial';
    q('angle').value = fmt(s.angle || 0);
    q('cx').value = fmt(s.cx);
    q('cy').value = fmt(s.cy);
    q('r').value = fmt(s.r);
  };

  const paintBars = () => {
    prev.style.background = cssGrad(st.paint, true);
    bar.style.background = cssGrad(st.paint, false);
  };

  const markers = () => {
    track.querySelectorAll('.gm').forEach(m => m.remove());
    st.paint.stops.forEach((t, i) => {
      const m = mkEl('button', 'gm' + (i === st.sel ? ' sel' : ''));
      m.type = 'button';
      m.dataset.i = i;
      m.style.left = clamp(t.o, 0, 100) + '%';
      m.style.setProperty('--c', t.c);
      m.setAttribute('aria-label', `Color stop ${i + 1}`);
      track.appendChild(m);
    });
  };

  const im = img && {
    pick: img.querySelector('[data-i="pick"]'),
    fit: img.querySelector('[data-i="fit"]'),
    alpha: img.querySelector('[data-i="alpha"]'),
    edit: img.querySelector('[data-i="edit"]'),
    reset: img.querySelector('[data-i="reset"]'),
    name: img.querySelector('.pname'),
    file: img.querySelector('input[type="file"]')
  };

  const render = () => {
    const g = isGrad(st.paint), isI = isImg(st.paint);
    if (!isI) st.plain = cloneSpec(st.paint);
    kind.value = isI ? 'image' : g ? st.paint.kind : 'solid';
    inp.hidden = g || isI;
    bar.hidden = !g;
    pa.hidden = g || isI;
    if (img) {
      img.hidden = !isI;
      if (isI) {
        im.fit.value = st.paint.fit || 'fill';
        im.alpha.value = fmt(st.paint.alpha == null ? 1 : st.paint.alpha);
        im.name.textContent = st.paint.label || 'Image';
      }
    }
    if (!g) {
      if (!isI) solidUI();
      ed.hidden = true;
      return;
    }
    st.sel = clamp(st.sel, 0, st.paint.stops.length - 1);
    paintBars();
    ed.hidden = !st.open;
    if (!st.open) return;
    markers();
    fillFields();
  };

  const setSolid = (rgb, a, skip) => {
    st.paint = solidStr(rgb, a);
    solidUI(skip);
    push();
  };

  kind.addEventListener('change', () => {
    const k = kind.value;
    if (isImg(st.paint)) {
      st.lastImg = cloneSpec(st.paint);
      st.paint = cloneSpec(st.plain || cfg.fb);
    }
    if (k === 'image') {
      if (st.lastImg) {
        st.paint = cloneSpec(st.lastImg);
        render();
        push();
      } else {
        render();
        im.file.click();
      }
      return;
    }
    if (k === 'solid') {
      if (isGrad(st.paint)) st.paint = solidStr(st.paint.stops[0].c, st.paint.stops[0].a);
      st.open = false;
    } else if (!isGrad(st.paint)) {
      st.paint = defaultGrad(k, st.paint);
      st.sel = 0;
      st.open = true;
    } else {
      st.paint.kind = k;
      st.open = true;
    }
    render();
    push();
  });
  inp.addEventListener('input', () => setSolid(inp.value, parseColor(st.paint).a));
  hx.addEventListener('input', () => {
    const c = parseHexInput(hx.value);
    if (c) setSolid(c.rgb, c.a, 'hx');
  });
  hx.addEventListener('change', () => solidUI());
  an.addEventListener('input', () => {
    const v = parseFloat(an.value);
    if (Number.isFinite(v)) setSolid(parseColor(st.paint).rgb, clamp(v, 0, 1));
  });
  ar.addEventListener('input', () => setSolid(parseColor(st.paint).rgb, clamp(parseFloat(ar.value), 0, 1)));
  bar.addEventListener('click', () => { st.open = !st.open; render(); });

  if (img) {
    im.pick.addEventListener('click', () => im.file.click());
    im.file.addEventListener('change', async () => {
      const f = im.file.files[0];
      im.file.value = '';
      if (!f) return;
      const url = await readFile(f, 'url');
      let id = Object.keys(app.imgs).find(i => app.imgs[i] === url);
      if (!id) { id = uid(); app.imgs[id] = url; }
      if (!(await loadImgEl(id))) { toast('That file could not be read as an image.', true); return; }
      const old = isImg(st.paint) ? st.paint : st.lastImg;
      st.paint = {
        kind: 'image', imgId: id,
        fit: old ? old.fit : 'fill', alpha: old ? old.alpha : 1,
        cx: 0, cy: 0, sx: 1, sy: 1, rot: 0,
        label: f.name.slice(0, 40)
      };
      render();
      push();
    });
    im.fit.addEventListener('change', () => {
      st.paint.fit = im.fit.value;
      resetImagePlacement(st.paint);
      push();
    });
    im.alpha.addEventListener('input', () => {
      const v = parseFloat(im.alpha.value);
      if (!Number.isFinite(v)) return;
      st.paint.alpha = clamp(v, 0, 1);
      push();
    });
    im.reset.addEventListener('click', () => {
      resetImagePlacement(st.paint);
      push();
    });
    im.edit.addEventListener('click', () => {
      const o = app.cv.getActiveObject();
      if (o && imgFill(o)) enterImageEdit(o);
    });
  }

  const posFromEvent = e => {
    const r = track.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width * 100, 0, 100);
  };
  track.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !isGrad(st.paint)) return;
    const m = e.target.closest('.gm');
    if (m) {
      st.sel = +m.dataset.i;
      st.drag = true;
      track.setPointerCapture(e.pointerId);
      track.querySelectorAll('.gm').forEach(x => x.classList.toggle('sel', x === m));
      fillFields();
      e.preventDefault();
      return;
    }
    const pos = Math.round(posFromEvent(e) * 10) / 10;
    const c = stopColorAt(st.paint, pos);
    st.paint.stops.push({ o: pos, c: c.c, a: c.a });
    st.sel = st.paint.stops.length - 1;
    markers();
    fillFields();
    paintBars();
    push();
  });
  track.addEventListener('pointermove', e => {
    if (!st.drag) return;
    const t = st.paint.stops[st.sel];
    t.o = Math.round(posFromEvent(e) * 10) / 10;
    const m = track.querySelector('.gm.sel');
    if (m) m.style.left = t.o + '%';
    q('o').value = fmt(t.o);
    paintBars();
    push();
  });
  const endDrag = () => { st.drag = false; };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener('keydown', e => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && st.paint.stops.length > 2) removeStop();
  });

  const removeStop = () => {
    if (st.paint.stops.length <= 2) return;
    st.paint.stops.splice(st.sel, 1);
    st.sel = 0;
    render();
    push();
  };
  q('del').addEventListener('click', removeStop);
  q('hex').addEventListener('change', () => fillFields());

  ed.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.k;
    if (!k || k === 'del' || !isGrad(st.paint)) return;
    const t = st.paint.stops[st.sel];
    const mk = track.querySelector('.gm.sel');
    if (k === 'c' || k === 'ease') {
      if (k === 'c') t.c = e.target.value;
      else st.paint.ease = e.target.value;
    } else if (k === 'hex') {
      const c = parseHexInput(e.target.value);
      if (!c) return;
      t.c = c.rgb;
      t.a = c.a;
    } else {
      const v = parseFloat(e.target.value);
      if (!Number.isFinite(v)) return;
      if (k === 'o') t.o = clamp(v, 0, 100);
      else if (k === 'a' || k === 'ar') t.a = clamp(v, 0, 1);
      else if (k === 'r') st.paint.r = Math.max(v, 0.1);
      else st.paint[k] = v;
    }
    if (mk) {
      mk.style.left = clamp(t.o, 0, 100) + '%';
      mk.style.setProperty('--c', t.c);
    }
    fillFields(k === 'hex' ? 'hex' : undefined);
    paintBars();
    push();
  });

  const api = {
    value: () => cloneSpec(st.paint),
    setValue(p) {
      const next = cloneSpec(p == null ? cfg.fb : p);
      if (st.drag || JSON.stringify(next) === JSON.stringify(st.paint)) return;
      st.paint = next;
      render();
    }
  };
  paintFields[id] = api;
  render();
  return api;
}

function syncPaint(id, p) {
  paintField(id).setValue(p);
}
