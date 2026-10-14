function paintLeaf(o, ctx, vt, lvl) {
    if (imgFill(o)) renderImageFill(o, ctx, vt, lvl);
    else baseObjRender.call(o, ctx);
}

function drawEntity(c, s, ctx, vt, lvl) {
    if (s.__scene) drawScene(s, ctx, vt, lvl);
    else if (isNode(s)) drawNode(c, s, ctx, vt, lvl, true);
    else drawLeaf(c, s, ctx, vt, lvl);
}

/** Draws a mask's own scene (items, groups and their masks) placed by its matrix W. */
function drawScene(h, ctx, vt, lvl) {
    if (lvl > 12) return;

    const sub = h.__scene;
    const w = new DOMMatrix(vt).multiply(new DOMMatrix(h.W));
    ctx.save();
    ctx.setTransform(w);
    sub.__inRender = true;
    sub.__ix = null;

    try {
        sub._objects.forEach(o => renderIn(sub, o, ctx, w, null, lvl + 1));
    } finally {
        sub.__inRender = false;
        sub.__ix = null;
        ctx.restore();
    }
}

let lumaFilter = null;
function lumaFilterOk() {
    if (lumaFilter != null) return lumaFilter;

    try {
        const a = document.createElement('canvas');
        a.width = a.height = 1;
        const x = a.getContext('2d');
        x.fillStyle = '#000';
        x.fillRect(0, 0, 1, 1);

        const b = document.createElement('canvas');
        b.width = b.height = 1;
        const y = b.getContext('2d', { willReadFrequently: true });
        y.filter = 'url(#lumaAlpha)';
        y.drawImage(a, 0, 0);
        lumaFilter = y.filter !== 'none' && y.getImageData(0, 0, 1, 1).data[3] < 20;
    } catch (e) {
        lumaFilter = false;
    }

    return lumaFilter;
}

const grayOf = v => { const n = Math.round(clamp(v, 0, 1) * 255); return `rgb(${n},${n},${n})`; };

/**
 * Turns a drawn mask into its mask value from its brightness. White shows the content, black hides
 * it, grays are in between. Areas without shapes take the mask's background value bg (0 to 1).
 */
function lumaAlpha(lvl, src, bg) {
    const T = scr(lvl, 4);
    T.fillStyle = grayOf(bg || 0);
    T.fillRect(0, 0, RS.w, RS.h);
    T.drawImage(src, 0, 0);

    if (lumaFilterOk()) {
        const U = scr(lvl, 5);
        U.filter = 'url(#lumaAlpha)';
        U.drawImage(T.canvas, 0, 0);
        U.filter = 'none';
        return U.canvas;
    }

    const img = T.getImageData(0, 0, RS.w, RS.h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
        d[i + 3] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        d[i] = d[i + 1] = d[i + 2] = 255;
    }
    T.putImageData(img, 0, 0);

    return T.canvas;
}

/** Mask value from transparency only (e.g. an image's outline); bg is the value of the empty areas. */
function alphaOnly(lvl, src, bg) {
    if (!bg) return src;

    const T = scr(lvl, 4);
    T.fillStyle = `rgba(255,255,255,${clamp(bg, 0, 1)})`;
    T.fillRect(0, 0, RS.w, RS.h);
    T.drawImage(src, 0, 0);

    return T.canvas;
}

const maskBg = s => (s.__scene ? s.__scene.__bg : s.__maskBg) || 0;

/** Value of one mask as the alpha of a canvas, after its own Use alpha and Invert. */
function maskValue(c, en, s, vt, lvl) {
    const M = scr(lvl, 2, vt);
    drawEntity(c, s, M, vt, lvl + 1);
    M.setTransform(1, 0, 0, 1, 0, 0);

    const from = en.alpha ? alphaOnly(lvl, M.canvas, maskBg(s)) : lumaAlpha(lvl, M.canvas, maskBg(s));
    if (!en.inv) return from;

    const T = scr(lvl, 3);
    T.fillStyle = '#ffffff';
    T.fillRect(0, 0, RS.w, RS.h);
    T.globalCompositeOperation = 'destination-out';
    T.drawImage(from, 0, 0);
    T.globalCompositeOperation = 'source-over';
    return T.canvas;
}

/** Draws 1 - value of src into the context x (both as alpha). */
function invertInto(x, src) {
    x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, RS.w, RS.h);
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, RS.w, RS.h);
    x.globalCompositeOperation = 'destination-out';
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = 'source-over';
}

/**
 * Cuts the content canvas A by its masks. Multiply: the values multiply (A × B × C). Chain: from the
 * bottom of the list up, each mask decides where the one above it acts: below × (1 - mask) is hidden,
 * so the result is 1 - below × (1 - mask).
 */
function applyMasks(c, A, ms, vt, lvl, chain) {
    const R = scr(lvl, 1);

    if (chain) {
        for (let i = ms.length - 1; i >= 0; i--) {
            const v = maskValue(c, ms[i].en, ms[i].s, vt, lvl);
            if (i === ms.length - 1) {
                R.drawImage(v, 0, 0);
                continue;
            }

            const U = scr(lvl, 6);
            invertInto(U, v);
            U.globalCompositeOperation = 'destination-in';
            U.drawImage(R.canvas, 0, 0);
            U.globalCompositeOperation = 'source-over';
            invertInto(R, U.canvas);
        }
    } else {
        ms.forEach(({ en, s }, i) => {
            const v = maskValue(c, en, s, vt, lvl);
            if (i > 0) R.globalCompositeOperation = 'destination-in';
            R.drawImage(v, 0, 0);
            R.globalCompositeOperation = 'source-over';
        });
    }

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
    applyMasks(c, A, ms, vt, lvl, o.maskOp === 'chain');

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
    if (ms.length) applyMasks(c, A, ms, vt, lvl, n.maskOp === 'chain');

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
 * Draws one item in the context of the group it is being rendered for. A group with an effect
 * (opacity, masks, or being a mask) is drawn once, as a whole, when its first item comes up.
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
        applyMasks(c, A, activeMasks(c, s), vt, 0, s.maskOp === 'chain');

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
