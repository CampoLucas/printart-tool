function layout() {
    const d = app.cur, g = geo(d);
    const wrap = $('wrap');
    const W = wrap.clientWidth, H = wrap.clientHeight;
    const aw = Math.max(240, W - 32), ah = Math.max(240, H - 32);
    const box = mockupBox(d.opts, g);
    const mock = !!box && app.guides.mock;

    let tw, th, ox, oy;
    if (mock) {
        ({ tw, th, ox, oy } = mockupFrame(box, g));
    } else {
        const pad = box ? 20 : 6;
        tw = g.cw + 2 * pad; th = g.ch + 2 * pad + 8;
        ox = pad; oy = pad;
    }

    const fit = Math.min(aw / tw, ah / th);
    const ppm = app.ppm ? clamp(app.ppm, fit * 0.2, 60) : fit;
    if (!app.ppm || !app.pan) app.pan = { x: (W - tw * ppm) / 2, y: (H - th * ppm) / 2 };
    app.v = { ppm, fit, ox, oy, tw, th, w: W, h: H, dpr: window.devicePixelRatio || 1, mock, box: mock ? box : null };
}

function applyView() {
    if (!app.cur || !app.cv) return;
    layout();

    const v = app.v, g = geo(app.cur), cv = app.cv;
    const resized = cv.width !== v.w || cv.height !== v.h;
    for (const id of ['back', 'guides']) {
        const el = $(id);
        const w = Math.round(v.w * v.dpr), h = Math.round(v.h * v.dpr);
        if (el.width !== w) el.width = w;
        if (el.height !== h) el.height = h;
        el.style.width = v.w + 'px';
        el.style.height = v.h + 'px';
    }

    if (resized) cv.setDimensions({ width: v.w, height: v.h });
    const z = v.ppm / K;
    cv.setViewportTransform([z, 0, 0, z, app.pan.x + v.ox * v.ppm, app.pan.y + v.oy * v.ppm]);
    Object.assign(cv.wrapperEl.style, { position: 'absolute', left: '0px', top: '0px' });
    cv.calcOffset();

    if (resized) cv.renderAll(); else cv.requestRenderAll();
    drawBack();
    drawGuides();
    if (document.activeElement !== $('zPct')) $('zPct').value = fmt(v.ppm / (96 / 25.4) * 100);
    $('sizeInfo').textContent = sizeText(g);
}

function sizeText(g) {
    const o = curUnit(), u = o.unit, l = v => fmtLen(v, o);
    if (g.diecut) return `Cut size ${l(g.cw)} × ${l(g.ch)} ${u} (${l(g.w)} × ${l(g.h)} + ${l(g.border)} border)`;
    if (!(g.bleed > 0)) return `Print area ${l(g.w)} × ${l(g.h)} ${u}`;
    return `${l(g.w)} × ${l(g.h)} ${u}, bleed ${l(g.bleed)} ${u}`;
}

function checker(x, X, Y, W, H) {
    const s = 10, v = app.v;
    const x0 = Math.max(X, -app.pan.x), x1 = Math.min(X + W, v.w - app.pan.x);
    const y0 = Math.max(Y, -app.pan.y), y1 = Math.min(Y + H, v.h - app.pan.y);
    if (x1 <= x0 || y1 <= y0) return;

    x.save();
    x.beginPath();
    x.rect(x0, y0, x1 - x0, y1 - y0);
    x.clip();
    x.fillStyle = css('--check1');
    x.fillRect(x0, y0, x1 - x0, y1 - y0);
    x.fillStyle = css('--check2');
    for (let i = Math.floor((x0 - X) / s); X + i * s < x1; i++) {
        for (let j = Math.floor((y0 - Y) / s); Y + j * s < y1; j++) {
            if ((i + j) % 2) x.fillRect(X + i * s, Y + j * s, s, s);
        }
    }
    x.restore();
}

let backTimer = 0;
function scheduleBack() {
    clearTimeout(backTimer);
    backTimer = setTimeout(drawBack, 60);
}

function drawBack() {
    const d = app.cur;
    if (!d || !app.v) return;

    const g = geo(d), v = app.v, x = $('back').getContext('2d');
    x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    x.clearRect(0, 0, v.w, v.h);
    x.translate(app.pan.x, app.pan.y);

    const L = typeof topLevel === 'function' ? topLevel() : null;
    if (v.mock && !L) {
        const b = v.box, bx = (v.ox + b.x) * v.ppm, by = (v.oy + b.y) * v.ppm;
        if (b.kind === 'shirt') {
            x.translate(bx, by);
            drawShirt(x, d, v);
        } else {
            const im = mockupImage(d.opts.mockup.img);
            if (im) x.drawImage(im, bx, by, b.w * v.ppm, b.h * v.ppm);
        }
        return;
    }

    const X = v.ox * v.ppm, Y = v.oy * v.ppm, W = g.cw * v.ppm, H = g.ch * v.ppm;
    checker(x, X, Y, W, H);

    if (L) {
        x.save();
        if (L.hideBg) {
            x.globalAlpha = 0.35;
            x.drawImage(L.backdrop, X, Y, W, H);
        } else {
            x.fillStyle = grayOf(L.bg || 0);
            x.fillRect(X, Y, W, H);
        }
        x.restore();
        return;
    }

    if (g.diecut) {
        const src = app.cv.toCanvasElement(1);
        const halo = dilate(src, g.border * v.ppm, '#ffffff', 48);
        x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
        x.drawImage(halo, 0, 0, v.w, v.h);
    }
}

const mockupImages = {};

/** Loaded image element of an image mockup, or null while it loads (the backdrop redraws when it is ready). */
function mockupImage(id) {
    let im = mockupImages[id];
    if (!im && app.imgs[id]) {
        im = mockupImages[id] = new Image();
        im.onload = () => drawBack();
        im.src = app.imgs[id];
    }
    return im && im.complete && im.naturalWidth ? im : null;
}

/** Shirt mockup: the back outline on a side whose id or name says "back", the front outline otherwise. */
function drawShirt(x, d, v) {
    const color = d.opts.mockup.color;
    const back = /back/i.test(d.opts.side + ' ' + sideName(d));
    const p = new Path2D(back ? SHIRT_BACK : SHIRT_FRONT);
    const dark = luma(color) < 0.45;

    x.save();
    x.scale(v.ppm * 10, v.ppm * 10);
    x.fillStyle = color;
    x.fill(p);
    x.lineJoin = 'round';
    x.lineWidth = 0.3;
    x.strokeStyle = dark ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.3)';
    x.stroke(p);
    x.lineWidth = 0.2;
    x.stroke(new Path2D('M15 28Q13.5 18 12 10M61 28Q62.5 18 64 10'));
    x.lineWidth = 1.1;
    x.strokeStyle = shade(color, dark ? 0.16 : -0.16);
    x.stroke(new Path2D(back ? 'M30 4Q38 7.5 46 4' : 'M30 4Q38 13 46 4'));
    x.restore();
}

function drawGuides() {
    const d = app.cur;
    if (!d || !app.v) return;

    const g = geo(d), v = app.v, c = $('guides'), x = c.getContext('2d'), k = v.ppm;
    x.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    x.clearRect(0, 0, v.w, v.h);
    x.translate(app.pan.x, app.pan.y);
    const X = v.ox * k, Y = v.oy * k, W = g.cw * k, H = g.ch * k;
    const m = g.margin;

    if (app.settings.grid) drawGrid(x, g, v);
    if (g.clip && app.guides.bleed) {
        const veil = new Path2D(`M${X} ${Y}h${W}v${H}h${-W}z` + shapeD(v.ox + m, v.oy + m, g.w, g.h, g.shape, k));
        x.fillStyle = 'rgba(10,12,16,.42)';
        x.fill(veil, 'evenodd');
    }

    x.lineWidth = 1.25;
    if (app.guides.bleed) {
        if (g.bleed > 0) {
            x.setLineDash([5, 4]);
            x.strokeStyle = css('--bleedc');
            x.strokeRect(X + .5, Y + .5, W - 1, H - 1);
            x.setLineDash([]);
            x.strokeStyle = css('--trim');
            x.stroke(new Path2D(shapeD(v.ox + m, v.oy + m, g.w, g.h, g.shape, k)));
        } else if (g.diecut) {
            x.setLineDash([5, 4]);
            x.strokeStyle = css('--trim');
            x.strokeRect(X + m * k, Y + m * k, g.w * k, g.h * k);
            x.setLineDash([]);
        } else {
            x.strokeStyle = css('--trim');
            x.strokeRect(X + .5, Y + .5, W - 1, H - 1);
        }
    }

    if (app.guides.safe) {
        const s = g.safe;
        x.setLineDash([2, 3]);
        x.strokeStyle = css('--safe');
        x.stroke(new Path2D(shapeD(v.ox + m + s, v.oy + m + s, g.w - 2 * s, g.h - 2 * s, insetShape(g.shape, s), k)));
        x.setLineDash([]);
    }

    const box = app.levels.length ? levelItemBox() : null;
    if (box) {
        x.save();
        x.setLineDash([6, 4]);
        x.lineWidth = 1.5;
        x.strokeStyle = css('--accent');
        x.beginPath();
        box.pts.forEach((p, i) => {
            const px = (v.ox + p.x / K) * k, py = (v.oy + p.y / K) * k;
            if (i) x.lineTo(px, py); else x.moveTo(px, py);
        });
        x.closePath();
        x.stroke();
        x.restore();
    }

    drawSnap(x, g, v);
    drawCurveHandles(x, v);
    drawGradientHandles(x, v);
    drawPenPreview(x, v);
    drawPencilPreview(x, v);
    drawNodeEdit(x, v);

    x.fillStyle = css('--muted');
    x.font = '11px ' + css('--mono');
    x.textAlign = 'center';
    if (!v.mock) x.fillText(sizeLabel(d.opts), X + W / 2, Y + H + 16);
}
