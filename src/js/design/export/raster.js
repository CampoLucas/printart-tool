app.notes = [];
app.exp = { dpi: 300, dpiY: 300, link: true, q: 95, text: 'live', kind: 'png', jbg: '#ffffff', pdfMasks: false };

const toBlob = (c, type, q) => new Promise((res, rej) =>
    c.toBlob(b => (b ? res(b) : rej(new Error('encode failed'))), type, q)
);

function exportRegion(opts, dpi) {
    const g = geo(app.cur);
    const full = g.diecut || (opts.bleed && g.bleed > 0);
    const mm = full ? { x: 0, y: 0, w: g.cw, h: g.ch } : { x: g.margin, y: g.margin, w: g.w, h: g.h };
    const dx = dpi || opts.dpi || 300;
    const dy = dpi ? dpi : (opts.dpiY || dx);

    return {
        full, mm,
        x: mm.x * K, y: mm.y * K, w: mm.w * K, h: mm.h * K,
        pw: Math.max(1, Math.round(mm.w / 25.4 * dx)),
        ph: Math.max(1, Math.round(mm.h / 25.4 * dy))
    };
}

function exportOpts() {
    const g = geo(app.cur), x = app.exp;
    return {
        bleed: app.settings.exportBleed && g.bleed > 0,
        dpi: x.dpi,
        dpiY: x.dpiY || x.dpi,
        quality: x.q / 100,
        text: x.text,
        jbg: x.jbg
    };
}

async function prepareClone() {
    flushCommit();

    const g = geo(app.cur);
    const sc = new fabric.StaticCanvas(null, {
        width: Math.round(g.cw * K),
        height: Math.round(g.ch * K),
        enableRetinaScaling: false,
        renderOnAddRemove: false
    });

    const snap = resolveSnap(app.levels.length ? app.levels[0].snap : snapshot());
    await ensureFonts(fontsIn(snap.objects));
    const { groups, ...scene } = snap;
    await new Promise(res => sc.loadFromJSON(scene, res));
    loadGroups(sc, snap);

    sc.__mh = new Map();
    await materializeMasks(sc);
    await preloadFills(sc);

    sc.getObjects().forEach(o => {
        if (isText(o)) { o.initDimensions(); o.dirty = true; }
        ensurePaints(o);
        noCache(o);
        if (ancestors(sc, o).some(n => n.visible === false)) o.visible = false;
    });

    return sc;
}

const TILE = 2048;

/**
 * Export objects are always drawn directly at the output scale, never from a cached bitmap made at
 * another scale.
 */
function noCache(o) {
    o.objectCaching = false;
    o.ownCaching = false;
    o.needsItsOwnCache = () => false;
    if (o.clipPath) noCache(o.clipPath);
    if (o._objects) o._objects.forEach(noCache);
    return o;
}

/**
 * Draws the scene into a canvas that covers output pixels (tx, ty, tw, th), with scale sx, sy
 * output pixels per scene pixel.
 */
function renderRegion(sc, region, sx, sy, tx, ty, tw, th) {
    const c = document.createElement('canvas');
    c.width = tw; c.height = th;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.imageSmoothingQuality = 'high';

    const keep = {
        vt: sc.viewportTransform, w: sc.width, h: sc.height,
        r: sc.enableRetinaScaling, so: sc.skipOffscreen, ct: sc.contextTop
    };
    sc.__tile = true;
    sc.__maskDone = false;
    fabric.__exportDraw = true;
    sc.skipOffscreen = false;
    sc.contextTop = null;
    sc.enableRetinaScaling = false;
    sc.viewportTransform = [sx, 0, 0, sy, -region.x * sx - tx, -region.y * sy - ty];
    sc.width = tw; sc.height = th;
    sc.calcViewportBoundaries();

    try {
        sc.renderCanvas(ctx, sc._objects);
    } finally {
        sc.__tile = false;
        fabric.__exportDraw = false;
        sc.viewportTransform = keep.vt; sc.width = keep.w; sc.height = keep.h;
        sc.enableRetinaScaling = keep.r; sc.skipOffscreen = keep.so; sc.contextTop = keep.ct;
        sc.calcViewportBoundaries();
    }

    return c;
}

function artRaster(sc, region, dpi) {
    const sx = region.pw / region.w, sy = region.ph / region.h;
    if (region.pw <= TILE && region.ph <= TILE) return renderRegion(sc, region, sx, sy, 0, 0, region.pw, region.ph);

    const big = document.createElement('canvas');
    big.width = region.pw; big.height = region.ph;
    const bx = big.getContext('2d');
    for (let ty = 0; ty < region.ph; ty += TILE) {
        for (let tx = 0; tx < region.pw; tx += TILE) {
            bx.drawImage(
                renderRegion(sc, region, sx, sy, tx, ty, Math.min(TILE, region.pw - tx), Math.min(TILE, region.ph - ty)),
                tx,
                ty
            );
        }
    }

    return big;
}

function withHalo(art, r) {
    const halo = dilate(art, r, '#ffffff', clamp(Math.round(r * 6), 48, 128));
    const out = document.createElement('canvas');
    out.width = art.width; out.height = art.height;
    const x = out.getContext('2d');
    x.drawImage(halo, 0, 0);
    x.drawImage(art, 0, 0);
    return out;
}

function exportJob(sc, opts) {
    const g = geo(app.cur);
    const region = exportRegion(opts);
    return { sc, g, region, opts, pw: region.pw, ph: region.ph, sx: region.pw / region.w, sy: region.ph / region.h };
}

/**
 * One finished output tile: artwork, die-cut border and pin clip, all computed at the output
 * resolution.
 */
function renderOutTile(J, tx, ty, tw, th) {
    const { sc, g, region, sx, sy } = J;
    const rpx = g.diecut ? g.border * K * (sx + sy) / 2 : 0;
    const M = g.diecut ? Math.ceil(rpx) + 2 : 0;
    let out = renderRegion(sc, region, sx, sy, tx - M, ty - M, tw + 2 * M, th + 2 * M);

    if (g.diecut) {
        const x = out.getContext('2d');
        x.globalCompositeOperation = 'destination-in';
        x.fillStyle = '#000';
        x.fillRect(M - tx, M - ty, J.pw, J.ph);
        x.globalCompositeOperation = 'source-over';
        const halo = withHalo(out, rpx);
        out = document.createElement('canvas');
        out.width = tw; out.height = th;
        out.getContext('2d').drawImage(halo, M, M, tw, th, 0, 0, tw, th);
    }

    if (g.clip && !region.full) {
        const x = out.getContext('2d');
        x.save();
        x.setTransform(J.pw / region.mm.w, 0, 0, J.ph / region.mm.h, -tx, -ty);
        x.globalCompositeOperation = 'destination-in';
        x.fill(new Path2D(shapeD(0, 0, g.w, g.h, g.shape, 1)));
        x.restore();
    }

    return out;
}

const tick = () => new Promise(r => setTimeout(r, 0));

async function eachTile(J, fn, label) {
    const cols = Math.ceil(J.pw / TILE), rows = Math.ceil(J.ph / TILE);
    let n = 0;
    for (let ty = 0; ty < J.ph; ty += TILE) {
        for (let tx = 0; tx < J.pw; tx += TILE) {
            if (cols * rows > 1) toast(`${label || 'Rendering'} tile ${++n} of ${cols * rows}…`);
            await fn(tx, ty, Math.min(TILE, J.pw - tx), Math.min(TILE, J.ph - ty));
            await tick();
        }
    }
}

/**
 * Renders the artwork tile by tile straight at the target pixel size into one canvas, so nothing is
 * upscaled afterwards.
 */
async function renderRaster(opts) {
    const sc = await prepareClone();
    try {
        const J = exportJob(sc, opts);
        const big = document.createElement('canvas');
        big.width = J.pw; big.height = J.ph;
        const bx = big.getContext('2d');
        if (!bx) throw new Error('canvas');

        await eachTile(J, (tx, ty, tw, th) => { bx.drawImage(renderOutTile(J, tx, ty, tw, th), tx, ty); });
        return { canvas: big, region: J.region };
    } finally {
        sc.dispose();
    }
}

/**
 * Streams a PNG of any size: tiles are rendered one strip at a time, filtered and deflated, never
 * held as one canvas.
 */
async function renderPngTiled(opts) {
    const sc = await prepareClone();
    try {
        const J = exportJob(sc, opts);
        const { pw, ph } = J;
        const T = clamp(Math.floor(2.4e8 / (pw * 4)), 128, TILE);
        const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])];

        const chunk = (type, data) => {
            const out = new Uint8Array(12 + data.length);
            const dv = new DataView(out.buffer);
            dv.setUint32(0, data.length);
            for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
            out.set(data, 8);
            dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
            return out;
        };

        const ihdr = new Uint8Array(13);
        const hv = new DataView(ihdr.buffer);
        hv.setUint32(0, pw); hv.setUint32(4, ph);
        ihdr.set([8, 6, 0, 0, 0], 8);
        parts.push(chunk('IHDR', ihdr));

        const phys = new Uint8Array(9);
        const pv = new DataView(phys.buffer);
        pv.setUint32(0, Math.round(opts.dpi / 0.0254)); pv.setUint32(4, Math.round((opts.dpiY || opts.dpi) / 0.0254));
        phys[8] = 1;
        parts.push(chunk('pHYs', phys));

        const cs = new CompressionStream('deflate');
        const writer = cs.writable.getWriter();
        let pend = [], pendLen = 0;
        const flush = () => {
            if (!pendLen) return;
            const buf = new Uint8Array(pendLen);
            let o = 0;
            pend.forEach(b => { buf.set(b, o); o += b.length; });
            parts.push(chunk('IDAT', buf));
            pend = []; pendLen = 0;
        };
        const pump = (async () => {
            const rd = cs.readable.getReader();
            for (;;) {
                const { value, done } = await rd.read();
                if (done) break;
                pend.push(value); pendLen += value.length;
                if (pendLen >= 1 << 20) flush();
            }
            flush();
        })();

        let prev = new Uint8Array(pw * 4);
        const stripN = Math.ceil(ph / T);
        for (let ty = 0, s = 0; ty < ph; ty += T, s++) {
            const th = Math.min(T, ph - ty);
            toast(`Rendering strip ${s + 1} of ${stripN}…`);

            const rgba = new Uint8Array(pw * th * 4);
            for (let tx = 0; tx < pw; tx += TILE) {
                const tw = Math.min(TILE, pw - tx);
                const t = renderOutTile(J, tx, ty, tw, th);
                const d = t.getContext('2d').getImageData(0, 0, tw, th).data;
                for (let r = 0; r < th; r++) rgba.set(d.subarray(r * tw * 4, (r + 1) * tw * 4), (r * pw + tx) * 4);
                t.width = 0;
                await tick();
            }

            const rowB = pw * 4;
            const out = new Uint8Array(th * (rowB + 1));
            for (let r = 0; r < th; r++) {
                const o = r * (rowB + 1), cur = r * rowB;
                out[o] = 2;
                for (let i = 0; i < rowB; i++) out[o + 1 + i] = (rgba[cur + i] - (r ? rgba[cur - rowB + i] : prev[i])) & 255;
            }
            prev = rgba.slice((th - 1) * rowB, th * rowB);
            await writer.write(out);
        }

        await writer.close();
        await pump;
        parts.push(chunk('IEND', new Uint8Array(0)));

        return new Blob(parts, { type: 'image/png' });
    } finally {
        sc.dispose();
    }
}
