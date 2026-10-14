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
        img.masks = rebaseMasks(sc, o.masks, leafFrame(o), leafFrame(img));
        noCache(img);

        sc.insertAt(img, sc.getObjects().indexOf(o), false);
        o.outline = null;
    });
}
