function setLock(o, b) {
  o.locked = b;
  o.set({
    selectable: !b, evented: !b, hasControls: !b,
    lockMovementX: b, lockMovementY: b, lockRotation: b, lockScalingX: b, lockScalingY: b
  });
  setMaskFlags();
}

function snapMove(o) {
  const cv = app.cv, g = geo(app.cur);
  const guides = $('snapObj').checked, grid = $('snapGrid').checked;
  app.snap = { x: [], y: [] };
  if (!guides && !grid) return;
  const thr = 7 / cv.getZoom();
  const r = o.getBoundingRect(true, true);
  const xs = [r.left, r.left + r.width / 2, r.left + r.width];
  const ys = [r.top, r.top + r.height / 2, r.top + r.height];
  const tx = [], ty = [];
  if (guides) {
    const l = g.margin * K, t = g.margin * K, rt = (g.margin + g.w) * K, b = (g.margin + g.h) * K;
    tx.push(l, (l + rt) / 2, rt);
    ty.push(t, (t + b) / 2, b);
    const mine = new Set(o.type === 'activeSelection' ? o.getObjects() : [o]);
    cv.getObjects().forEach(p => {
      if (p.name === '__bg' || p.visible === false || mine.has(p)) return;
      const q = p.getBoundingRect(true, true);
      tx.push(q.left, q.left + q.width / 2, q.left + q.width);
      ty.push(q.top, q.top + q.height / 2, q.top + q.height);
    });
  }
  const nearest = (vals, targets, limit) => {
    let best = null;
    vals.forEach(v => targets.forEach(t => {
      const d = t - v;
      if (Math.abs(d) <= limit && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t };
    }));
    return best;
  };
  const step = Math.max(0.5, num($('gridSize'), 5)) * K;
  const onGrid = (vals, origin) => {
    let best = null;
    vals.forEach(v => {
      const t = origin + Math.round((v - origin) / step) * step;
      const d = t - v;
      if (!best || Math.abs(d) < Math.abs(best.d)) best = { d, t };
    });
    return best;
  };
  let bx = guides ? nearest(xs, tx, thr) : null;
  let by = guides ? nearest(ys, ty, thr) : null;
  let lineX = !!bx, lineY = !!by;
  if (!bx && grid) bx = onGrid(xs, g.cw / 2 * K);
  if (!by && grid) by = onGrid(ys, g.ch / 2 * K);
  if (bx) { o.left += bx.d; if (lineX) app.snap.x.push(bx.t); }
  if (by) { o.top += by.d; if (lineY) app.snap.y.push(by.t); }
  if (bx || by) o.setCoords();
}

function drawGrid(x, g, v) {
  const step = Math.max(0.5, num($('gridSize'), 5));
  const k = v.ppm, X = v.ox * k, Y = v.oy * k, W = g.cw * k, H = g.ch * k;
  const px = step * k;
  if (px < 4) return;
  const cx = X + W / 2, cy = Y + H / 2;
  const nx = Math.floor(g.cw / 2 / step), ny = Math.floor(g.ch / 2 / step);
  const i0 = Math.max(-nx, Math.floor((-app.pan.x - cx) / px)),
    i1 = Math.min(nx, Math.ceil((v.w - app.pan.x - cx) / px));
  const j0 = Math.max(-ny, Math.floor((-app.pan.y - cy) / px)),
    j1 = Math.min(ny, Math.ceil((v.h - app.pan.y - cy) / px));
  x.save();
  x.beginPath();
  x.rect(X, Y, W, H);
  x.clip();
  x.strokeStyle = css('--muted');
  x.lineWidth = 1;
  const alpha = n => (n === 0 ? 0.75 : n % 5 === 0 ? 0.4 : 0.2);
  for (let i = i0; i <= i1; i++) {
    const lx = Math.round(cx + i * px) + 0.5;
    x.globalAlpha = alpha(i);
    x.beginPath();
    x.moveTo(lx, Y);
    x.lineTo(lx, Y + H);
    x.stroke();
  }
  for (let j = j0; j <= j1; j++) {
    const ly = Math.round(cy + j * px) + 0.5;
    x.globalAlpha = alpha(j);
    x.beginPath();
    x.moveTo(X, ly);
    x.lineTo(X + W, ly);
    x.stroke();
  }
  x.restore();
}

function drawSnap(x, g, v) {
  const s = app.snap;
  if (!s || (!s.x.length && !s.y.length)) return;
  const k = v.ppm, X = v.ox * k, Y = v.oy * k, W = g.cw * k, H = g.ch * k;
  x.save();
  x.strokeStyle = css('--accent');
  x.lineWidth = 1;
  x.setLineDash([]);
  s.x.forEach(c => {
    const lx = Math.round(X + c / K * k) + 0.5;
    x.beginPath();
    x.moveTo(lx, Y - 10);
    x.lineTo(lx, Y + H + 10);
    x.stroke();
  });
  s.y.forEach(c => {
    const ly = Math.round(Y + c / K * k) + 0.5;
    x.beginPath();
    x.moveTo(X - 10, ly);
    x.lineTo(X + W + 10, ly);
    x.stroke();
  });
  x.restore();
}

function zoomTo(ppm, cx, cy) {
  const v = app.v;
  const next = clamp(ppm, v.fit * 0.2, 60);
  if (cx == null) cx = v.w / 2;
  if (cy == null) cy = v.h / 2;
  const mx = (cx - app.pan.x) / v.ppm, my = (cy - app.pan.y) / v.ppm;
  app.ppm = next;
  app.pan = { x: cx - mx * next, y: cy - my * next };
  applyView();
}

function fitView() {
  app.ppm = null;
  applyView();
}
