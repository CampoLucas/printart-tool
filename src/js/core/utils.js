const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => Math.random().toString(36).slice(2, 9);
const num = (el, d) => { const v = parseFloat(el.value); return Number.isFinite(v) ? v : d; };
const fmt = v => String(Math.round(v * 1000) / 1000);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const pt2px = pt => pt * K / (72 / 25.4);
const px2pt = px => px / K * (72 / 25.4);

function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function luma(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** Grows the opaque pixels of a canvas outward by r pixels and flattens them to one color. */
function dilate(src, r, color, n) {
    const w = src.width, h = src.height;

    const sil = document.createElement('canvas');
    sil.width = w; sil.height = h;
    const s = sil.getContext('2d');
    s.drawImage(src, 0, 0);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = color;
    s.fillRect(0, 0, w, h);

    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const o = out.getContext('2d');
    for (const k of [1, 0.5]) {
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            o.drawImage(sil, Math.cos(a) * r * k, Math.sin(a) * r * k);
        }
    }
    o.drawImage(sil, 0, 0);

    return out;
}
