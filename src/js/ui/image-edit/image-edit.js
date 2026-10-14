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
