/**
 * The radial gradient being edited on the canvas: only while its gradient editor is open (and
 * visible) in the paint field of the selected item.
 */
function activeRadial() {
    const c = app.cv, ge = app.gradEdit;
    if (!ge || ge.ed.hidden || !ge.ed.offsetParent) return null;

    const o = c && c.getActiveObject();
    if (!o || o.type === 'activeSelection' || isProxy(o) || o.locked || isNode(selEntity())) return null;

    const s = o[ge.key + 'Spec'];
    return s && s.kind === 'radial' ? { o, key: ge.key, s } : null;
}

/** Center and radius points of the gradient in scene pixels. */
function radialPoints(g) {
    const { o, s } = g;
    const w = o.width || 1, h = o.height || 1;
    const m = o.calcTransformMatrix();
    const lx = s.cx / 100 * w - w / 2, ly = s.cy / 100 * h - h / 2;
    const r = Math.max(s.r / 100 * Math.max(w, h), 0.001);
    const tp = (x, y) => fabric.util.transformPoint(new fabric.Point(x, y), m);
    return { c: tp(lx, ly), e: tp(lx + r, ly) };
}

function drawGradientHandles(x, v) {
    const g = activeRadial();
    if (!g) return;

    const k = v.ppm;
    const toOv = p => ({ x: v.ox * k + p.x / K * k, y: v.oy * k + p.y / K * k });
    const pts = radialPoints(g);
    const c = toOv(pts.c), e = toOv(pts.e);

    x.save();
    x.strokeStyle = css('--accent');
    x.lineWidth = 1;
    x.setLineDash([4, 4]);
    x.beginPath();
    x.arc(c.x, c.y, Math.hypot(e.x - c.x, e.y - c.y), 0, Math.PI * 2);
    x.moveTo(c.x, c.y);
    x.lineTo(e.x, e.y);
    x.stroke();

    x.setLineDash([]);
    x.lineWidth = 2;
    x.fillStyle = '#ffffff';
    x.beginPath();
    x.arc(c.x, c.y, 6, 0, Math.PI * 2);
    x.moveTo(c.x - 11, c.y); x.lineTo(c.x + 11, c.y);
    x.moveTo(c.x, c.y - 11); x.lineTo(c.x, c.y + 11);
    x.fill();
    x.stroke();

    x.beginPath();
    x.arc(e.x, e.y, 5, 0, Math.PI * 2);
    x.fillStyle = css('--accent');
    x.fill();
    x.restore();
}

/** Writes a changed gradient back to the item and the paint fields. */
function updateRadial(g, patch) {
    const s = { ...cloneSpec(g.s), ...patch };
    setObjPaint(g.o, g.key, s);
    g.s = g.o[g.key + 'Spec'];
    g.o.dirty = true;
    app.cv.requestRenderAll();
    refreshProps();
}

const snapPct = v => [0, 50, 100].reduce((b, t) => (Math.abs(v - t) < Math.abs(v - b) ? t : b), v);

function bindGradientHandles() {
    const wrap = $('wrap');
    const scenePt = e => {
        const r = wrap.getBoundingClientRect(), v = app.v;
        return {
            x: ((e.clientX - r.left - app.pan.x) / v.ppm - v.ox) * K,
            y: ((e.clientY - r.top - app.pan.y) / v.ppm - v.oy) * K
        };
    };
    const hit = e => {
        const g = activeRadial();
        if (!g) return null;
        const p = scenePt(e), pts = radialPoints(g), tol = 10 / app.v.ppm * K;
        if (Math.hypot(p.x - pts.c.x, p.y - pts.c.y) <= tol) return { g, part: 'center' };
        if (Math.hypot(p.x - pts.e.x, p.y - pts.e.y) <= tol) return { g, part: 'radius' };
        return null;
    };

    let drag = null;
    wrap.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        const h = hit(e);
        if (!h) return;
        e.preventDefault();
        e.stopPropagation();
        drag = h;
    }, true);
    wrap.addEventListener('dblclick', e => {
        const h = hit(e);
        if (!h || h.part !== 'center') return;
        e.preventDefault();
        e.stopPropagation();
        updateRadial(h.g, { cx: 50, cy: 50 });
        queueCommit();
    }, true);

    window.addEventListener('mousemove', e => {
        if (!drag) return;

        const { g } = drag, o = g.o;
        const w = o.width || 1, h = o.height || 1;
        const p = fabric.util.transformPoint(new fabric.Point(scenePt(e).x, scenePt(e).y), minv(o.calcTransformMatrix()));
        if (drag.part === 'center') {
            let cx = (p.x + w / 2) / w * 100, cy = (p.y + h / 2) / h * 100;
            if (e.shiftKey) { cx = snapPct(cx); cy = snapPct(cy); }
            updateRadial(g, { cx: Math.round(cx * 10) / 10, cy: Math.round(cy * 10) / 10 });
        } else {
            const lx = g.s.cx / 100 * w - w / 2, ly = g.s.cy / 100 * h - h / 2;
            const r = Math.hypot(p.x - lx, p.y - ly) / Math.max(w, h) * 100;
            updateRadial(g, { r: Math.max(0.1, Math.round(r * 10) / 10) });
        }
    });
    window.addEventListener('mouseup', () => {
        if (!drag) return;
        drag = null;
        queueCommit();
    });

    app.cv.on('after:render', () => { if (activeRadial()) drawGuides(); });
}
