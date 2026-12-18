function refreshProps() {
    const cv = app.cv;
    const o = cv.getActiveObject();
    const panel = $('selPanel');
    if (app.levels.length) syncMaskBgUI();
    panel.hidden = !o || isProxy(o);
    $('canvasView').hidden = !!o;
    syncGroupButtons();
    if (panel.hidden) return;

    const ent = selEntity();
    const multi = !ent;
    const node = isNode(ent) ? ent : null;
    const leaf = multi || node ? null : ent;
    const locked = !multi && entLocked(ent);
    const g = geo(app.cur);

    $('selName').textContent = multi
        ? `${cv.getActiveObjects().length} items`
        : node ? `${node.name} (group)` : itemName(leaf);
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
        $('glowPanel').hidden = true;
        return;
    }

    const units = selUnits();
    const xl = units.length > 0 && units.every(xformLocked);
    const anyXl = units.some(xformLocked);
    $('pXlock').checked = xl;
    $('pXlock').indeterminate = anyXl && !xl;
    ['pX', 'pY', 'pW', 'pH', 'pRot', 'pOp', 'fH', 'fV'].forEach(id => { $(id).disabled = multi; });
    ['pX', 'pY', 'pW', 'pH', 'pRot', 'fH', 'fV', 'aL', 'aC', 'aR', 'aT', 'aM', 'aB'].forEach(id => {
        if (anyXl) $(id).disabled = true;
    });

    $('txtPanel').hidden = !leaf || !isText(leaf);
    $('shapePanel').hidden = !leaf || !isShape(leaf);
    $('imgPanel').hidden = !leaf || leaf.type !== 'image';
    $('glowPanel').hidden = !isGlow(leaf);
    if (multi) return;

    const r = o.getBoundingRect(true, true);
    setLen($('pX'), (r.left + r.width / 2) / K - g.cw / 2);
    setLen($('pY'), (r.top + r.height / 2) / K - g.ch / 2);
    setLen($('pW'), o.getScaledWidth() / K);
    setLen($('pH'), o.getScaledHeight() / K);
    $('pRot').value = fmt(((o.angle % 360) + 360) % 360);
    const op = node ? node.opacity : o.opacity;
    $('pOp').value = Math.round((op == null ? 1 : op) * 100);
    if (!leaf) return;

    if (isText(leaf)) {
        $('tFont').value = leaf.fontFamily;
        $('tSize').value = fmt(px2pt(leaf.fontSize * (leaf.scaleY || 1)));
        syncPaint('tFill', paintOf(leaf, 'fill', '#000000'));
        syncPaint('tStroke', paintOf(leaf, 'stroke', '#ffffff'));
        setLen($('tStrokeW'), (leaf.strokeWidth || 0) / K);
        document.querySelectorAll('#tAlign button').forEach(b =>
            b.setAttribute('aria-pressed', String(b.dataset.a === (leaf.textAlign || 'left')))
        );
    }
    if (isShape(leaf)) {
        syncPaint('sFill', paintOf(leaf, 'fill', '#000000'));
        syncPaint('sStroke', paintOf(leaf, 'stroke', '#17181b'));
        setLen($('sStrokeW'), (leaf.strokeWidth || 0) / K);
        syncShapeSettings(leaf);
    }
    if (isGlow(leaf)) syncGlowProps(leaf);

    syncExtraProps(leaf);
}

/** Shape settings: corner radius (rectangle), sides (polygon), points and inner radius (star). */
function syncShapeSettings(o) {
    const kind = o.type === 'polygon' ? o.shapeKind : null;
    $('sRadRow').hidden = o.type !== 'rect';
    $('sSidesRow').hidden = kind !== 'polygon';
    $('sStarRow').hidden = kind !== 'star';
    $('sEditPts').hidden = o.type !== 'vector-path';
    $('sToPath').hidden = !canConvertToPath(o);
    $('sPathRow').hidden = $('sEditPts').hidden && $('sToPath').hidden;
    syncOrnamentProps(o);

    if (o.type === 'rect') setLen($('sRadius'), rectRadius(o));
    if (kind === 'polygon') $('sSides').value = o.sides;
    if (kind === 'star') {
        $('sStarPts').value = o.starPoints;
        $('sStarIn').value = o.starInner;
    }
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

    const frames = trackFrames(app.cv, o);
    fn(o, ent);
    frames();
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
