const LIM = { side: 32767, hardArea: 268435456, okArea: 16777216, badArea: Infinity };
const TILED = { area: 4e8, side: 65535 };
const mpText = a => `${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)} MP`;

function tryAlloc(w, h) {
    if (w > LIM.side || h > LIM.side || w * h > LIM.hardArea) return false;

    const c = document.createElement('canvas');
    try {
        c.width = w; c.height = h;
        const x = c.getContext('2d');
        if (!x) return false;
        x.fillStyle = '#000';
        x.fillRect(w - 1, h - 1, 1, 1);
        return x.getImageData(w - 1, h - 1, 1, 1).data[3] === 255;
    } catch (e) {
        return false;
    } finally {
        c.width = c.height = 0;
    }
}

function canvasFits(w, h) {
    const a = w * h;
    if (w > LIM.side || h > LIM.side || a > LIM.hardArea) return false;
    if (a <= LIM.okArea) return true;
    if (a >= LIM.badArea) return false;

    if (tryAlloc(w, h)) {
        LIM.okArea = Math.max(LIM.okArea, a);
        return true;
    }

    LIM.badArea = Math.min(LIM.badArea, a);
    return false;
}

/** Finds how large one canvas can be in this browser by trying a few real allocations. */
function findMaxArea() {
    for (const rung of [33554432, 67108864, 134217728, 268435456]) {
        if (rung <= LIM.okArea) continue;
        if (rung >= LIM.badArea) break;
        const s = Math.floor(Math.sqrt(rung));
        if (tryAlloc(s, s)) LIM.okArea = rung;
        else { LIM.badArea = rung; break; }
    }
    return LIM.okArea;
}

function fitSize(pw, ph, area, side) {
    const k = Math.min(Math.sqrt(area / (pw * ph)), side / Math.max(pw, ph));
    return { w: Math.max(1, Math.floor(pw * k)), h: Math.max(1, Math.floor(ph * k)) };
}

const hasOutlineImage = () => userObjects().some(o =>
    o.type === 'image' && o.outline && o.outline.on && o.outline.w > 0
);

/** Decides how an export of this size can be produced: one canvas, tiles, or not at all. */
async function sizeStatus(kind, opts) {
    const vector = kind === 'svg' || kind === 'pdf';
    const r = vector ? exportRegion(opts, opts.dpi) : exportRegion(opts);
    const { pw, ph } = r;
    const area = pw * ph, side = Math.max(pw, ph);
    const st = { pw, ph, r, blocked: false, mode: 'single', notes: [], msg: '' };
    const block = m => { st.blocked = true; st.msg = m; st.notes.push(m); };
    const fits = canvasFits(pw, ph);

    if (vector) {
        if (!fits) {
            const maxA = findMaxArea();
            const k = Math.sqrt(maxA / area) * 0.98;
            block(`At ${fmt(opts.dpi)} DPI the embedded bitmaps need a ${pw} × ${ph} px canvas. This browser can render about ${mpText(maxA)} in one piece. Lower the DPI to ${Math.floor(opts.dpi * k)} or less.`);
        } else if (hasOutlineImage() && side > 6000) {
            block(`Image outlines are computed as bitmaps of up to 6000 px on the long side. At ${fmt(opts.dpi)} DPI this design needs ${side} px. Lower the DPI to ${Math.floor(opts.dpi * 6000 / side)} or less.`);
        }
        return st;
    }

    if (kind === 'png') {
        const tilesOk = typeof CompressionStream === 'function';
        if (!fits || area > 67108864) {
            const maxA = fits ? LIM.okArea : findMaxArea();
            const t = fitSize(pw, ph, TILED.area, TILED.side);
            const m = fitSize(pw, ph, maxA, LIM.side);
            if (!tilesOk) {
                block(`This size is too large for one canvas (about ${mpText(maxA)}, ${m.w} × ${m.h} px at this shape) and this browser cannot write a tiled PNG. Lower the size.`);
            } else if (area > TILED.area || side > TILED.side) {
                block(`This size is too large even for tiled rendering. The maximum is ${mpText(TILED.area)} (${t.w} × ${t.h} px at this shape). Lower the size.`);
            } else {
                st.mode = 'tiles';
                st.notes.push(`${fits ? 'This is a very large image' : `A single canvas here holds about ${mpText(maxA)} (${m.w} × ${m.h} px at this shape)`}, so it is rendered in ${TILE} px tiles and streamed into the PNG. Nothing is reduced. It takes longer.`);
            }
        }
        return st;
    }

    if (!fits) {
        const maxA = findMaxArea();
        const m = fitSize(pw, ph, maxA, LIM.side);
        block(`JPG needs the whole image in one canvas. This browser can render up to about ${mpText(maxA)} (${m.w} × ${m.h} px at this shape). Lower the size to that or less, or export PNG, which can be tiled.`);
    }

    return st;
}

function imageRows(opts, vector) {
    const r = vector ? exportRegion(opts, opts.dpi) : exportRegion(opts);
    const sx = r.pw / r.w, sy = r.ph / r.h;

    return userObjects().filter(o => o.type === 'image' && o.visible !== false).map(o => {
        const needW = Math.ceil(Math.abs(o.scaleX) * o.width * sx), needH = Math.ceil(Math.abs(o.scaleY) * o.height * sy);
        const low = o.width < needW * 0.98 || o.height < needH * 0.98;
        const eff = Math.round(300 / Math.max(Math.abs(o.scaleX), Math.abs(o.scaleY), 1e-6));
        return { name: o.name || 'Image', w: o.width, h: o.height, needW, needH, low, eff };
    }).concat(userObjects().filter(o => imgFill(o) && o.visible !== false).map(o => {
        const el = readyImg(o.fillSpec.imgId);
        if (!el) return null;
        const m = fabric.util.multiplyTransformMatrices(o.calcTransformMatrix(), imageMatrix(o.fillSpec, o, el));
        const kx = Math.hypot(m[0], m[1]), ky = Math.hypot(m[2], m[3]);
        const needW = Math.ceil(el.naturalWidth * kx * sx), needH = Math.ceil(el.naturalHeight * ky * sy);
        const low = el.naturalWidth < needW * 0.98 || el.naturalHeight < needH * 0.98;
        return {
            name: (o.name || 'Shape') + ' (image fill)',
            w: el.naturalWidth,
            h: el.naturalHeight,
            needW, needH, low,
            eff: Math.round(300 / Math.max(kx, ky, 1e-6))
        };
    }).filter(Boolean));
}

function lowResWarnings(opts, vector) {
    return imageRows(opts, vector)
        .filter(r => r.low)
        .map(r => `${r.name} has ${r.w} × ${r.h} px but this size needs ${r.needW} × ${r.needH} px (it prints at about ${r.eff} DPI). It will be enlarged and look soft.`);
}

function pngSize(url) {
    return new Promise(res => {
        const im = new Image();
        im.onload = () => res([im.naturalWidth, im.naturalHeight]);
        im.onerror = () => res(null);
        im.src = url;
    });
}

const fmtBytes = b => (b >= 1e9
    ? `${(b / 1e9).toFixed(2)} GB`
    : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/**
 * Renders two small copies of the artwork through the real export path, so file sizes can be
 * estimated from how they compress.
 */
async function buildExportSample() {
    const opts = exportOpts();
    const sc = await prepareClone();
    try {
        const region = exportRegion(opts, 300);
        const samples = [];
        for (const side of [300, 900]) {
            const s = side / Math.max(region.w, region.h);
            const pw = Math.max(1, Math.round(region.w * s)), ph = Math.max(1, Math.round(region.h * s));
            const J = {
                sc, g: geo(app.cur), region: { ...region, pw, ph }, opts,
                pw, ph, sx: pw / region.w, sy: ph / region.h
            };
            const c = renderOutTile(J, 0, 0, pw, ph);
            samples.push({ canvas: c, px: pw * ph, png: (await toBlob(c, 'image/png')).size, jpg: {} });
        }
        app.expSample = { samples };
    } finally {
        sc.dispose();
    }
}

async function estimateBytes(kind, st, opts) {
    const S = app.expSample;

    if (kind === 'png' || kind === 'jpg') {
        if (!S) return null;

        const sizes = [];
        for (const s of S.samples) {
            if (kind === 'png') {
                sizes.push(s.png);
                continue;
            }
            const key = `${opts.quality}|${opts.jbg}`;
            if (s.jpg[key] == null) {
                const f = document.createElement('canvas');
                f.width = s.canvas.width; f.height = s.canvas.height;
                const x = f.getContext('2d');
                x.fillStyle = opts.jbg || '#fff';
                x.fillRect(0, 0, f.width, f.height);
                x.drawImage(s.canvas, 0, 0);
                s.jpg[key] = (await toBlob(f, 'image/jpeg', opts.quality)).size;
            }
            sizes.push(s.jpg[key]);
        }

        const [a, b] = S.samples;
        const e = clamp(Math.log(sizes[1] / sizes[0]) / Math.log(b.px / a.px), 0.3, 1);
        return Math.max(2000, sizes[1] * Math.pow(st.pw * st.ph / b.px, e));
    }

    const imgs = userObjects()
        .filter(o => o.type === 'image' && o.imgId)
        .reduce((n, o) => n + (app.imgs[o.imgId] || '').length * 0.75, 0);
    const extra = geo(app.cur).diecut || hasOutlineImage() ? st.pw * st.ph * 0.2 : 0;

    return 30000 + imgs * (kind === 'svg' ? 1.34 : 1) + extra;
}
