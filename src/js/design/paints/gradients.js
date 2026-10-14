function defaultGrad(kind, color) {
    const pc = parseColor(color) || { rgb: '#000000', a: 1 };
    const end = luma(pc.rgb) > 0.6 ? '#000000' : '#ffffff';
    return {
        kind, angle: 0, cx: 50, cy: 50, r: 50, ease: 'linear',
        stops: [{ o: 0, c: pc.rgb, a: pc.a }, { o: 100, c: end, a: pc.a }]
    };
}

const EASES = {
    linear: t => t,
    in: t => t * t,
    out: t => 1 - (1 - t) * (1 - t),
    inout: t => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t))
};
const easeFn = s => EASES[s.ease] || EASES.linear;

const GRAD_SPACES = ['rgb', 'hsv', 'hsl'];
const GRAD_EASES = ['linear', 'inout', 'in', 'out', 'bspline', 'cardinal', 'constant'];
const GRAD_HUES = ['near', 'far', 'cw', 'ccw'];

function curvePath(ease) {
    if (ease === 'constant') return 'M2 38H20V2H38';

    const f = EASES[ease] || (ease === 'bspline' || ease === 'cardinal' ? EASES.inout : EASES.linear);
    let d = '';
    for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        d += `${i ? 'L' : 'M'}${(2 + t * 36).toFixed(2)} ${(38 - f(t) * 36).toFixed(2)}`;
    }

    return d;
}

const sortedStops = s => s.stops.slice().sort((a, b) => a.o - b.o);

const rgbOf = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hexRgb = v => '#' + v.map(x => hex2(x)).join('');

function mixStop(a, b, t) {
    const pa = rgbOf(a.c), pb = rgbOf(b.c);
    return { c: hexRgb(pa.map((v, i) => v * (1 - t) + pb[i] * t)), a: round3(a.a + (b.a - a.a) * t) };
}

/** Blend settings for the segment that starts at stop a: the stop's own values, else the gradient's. */
function segMode(s, a) {
    return {
        space: GRAD_SPACES.includes(a.space) ? a.space : GRAD_SPACES.includes(s.space) ? s.space : 'rgb',
        ease: GRAD_EASES.includes(a.ease) ? a.ease : GRAD_EASES.includes(s.ease) ? s.ease : 'linear',
        hue: GRAD_HUES.includes(a.hue) ? a.hue : GRAD_HUES.includes(s.hue) ? s.hue : 'near'
    };
}

function rgbToHsv([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx];
}

function hsvToRgb([h, s, v]) {
    const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5) * 255, f(3) * 255, f(1) * 255];
}

function rgbToHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [((h * 60) + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}

function hslToRgb([h, s, l]) {
    const a = s * Math.min(l, 1 - l);
    const f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** Hue step from h1 to h2 going the chosen way around the color wheel. */
function hueDelta(h1, h2, dir) {
    let d = ((h2 - h1) % 360 + 360) % 360;
    if (dir === 'cw') return d;
    if (dir === 'ccw') return d - 360;
    if (dir === 'far') return d <= 180 ? d - 360 : d;
    return d > 180 ? d - 360 : d;
}

/** Color of one segment at t (0…1). Splines look at the stops on both sides. */
function segColor(st, i, t, m) {
    const a = st[i], b = st[i + 1];

    if (m.space !== 'rgb') {
        const to = m.space === 'hsv' ? rgbToHsv : rgbToHsl, back = m.space === 'hsv' ? hsvToRgb : hslToRgb;
        const p = to(rgbOf(a.c)), q = to(rgbOf(b.c));
        if (!p[1]) p[0] = q[0];
        if (!q[1]) q[0] = p[0];
        const h = p[0] + hueDelta(p[0], q[0], m.hue) * t;
        return { c: hexRgb(back([(h % 360 + 360) % 360, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t])), a: round3(a.a + (b.a - a.a) * t) };
    }

    if (m.ease === 'constant') return { c: a.c, a: a.a };

    if (m.ease === 'bspline' || m.ease === 'cardinal') {
        const P = [st[Math.max(i - 1, 0)], a, b, st[Math.min(i + 2, st.length - 1)]];
        const ch = P.map(x => [...rgbOf(x.c), x.a * 255]);
        const t2 = t * t, t3 = t2 * t;
        const w = m.ease === 'bspline'
            ? [(1 - t) ** 3 / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6]
            : [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
        const v = [0, 1, 2, 3].map(k => clamp(ch.reduce((sum, c, j) => sum + c[k] * w[j], 0), 0, 255));
        return { c: hexRgb(v.slice(0, 3)), a: round3(v[3] / 255) };
    }

    return mixStop(a, b, (EASES[m.ease] || EASES.linear)(t));
}

/**
 * Adds intermediate stops so a plain linear blend between them follows each segment's color mode
 * and interpolation. Constant segments get a hard step at the next stop.
 */
function expandedStops(s) {
    const st = sortedStops(s);
    const out = [];
    const N = 16;

    st.forEach((a, i) => {
        const b = st[i + 1];
        const m = b && b.o > a.o ? segMode(s, a) : null;
        const spline = m && m.space === 'rgb' && m.ease === 'bspline';
        out.push(spline ? { o: a.o, ...segColor(st, i, 0, m) } : { o: a.o, c: a.c, a: a.a });

        if (!m) return;
        if (m.space === 'rgb' && m.ease === 'linear') return;
        if (m.space === 'rgb' && m.ease === 'constant') {
            out.push({ o: b.o, c: a.c, a: a.a });
            return;
        }

        for (let k = 1; k < N; k++) {
            const t = k / N;
            out.push({ o: a.o + (b.o - a.o) * t, ...segColor(st, i, t, m) });
        }
        if (spline) out.push({ o: b.o, ...segColor(st, i, 1, m) });
    });

    return out;
}

function gradGeom(s, w, h) {
    if (s.kind === 'radial') return {
        cx: s.cx / 100 * w,
        cy: s.cy / 100 * h,
        r: Math.max(s.r / 100 * Math.max(w, h), 0.001)
    };

    const a = (s.angle || 0) * Math.PI / 180;
    const dx = Math.cos(a), dy = Math.sin(a);
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    return { x1: w / 2 - dx * half, y1: h / 2 - dy * half, x2: w / 2 + dx * half, y2: h / 2 + dy * half };
}

function fabricGradient(s, w, h) {
    const g = gradGeom(s, w, h);
    const colorStops = expandedStops(s).map(t => ({ offset: clamp(t.o, 0, 100) / 100, color: t.c, opacity: t.a }));
    const coords = s.kind === 'radial'
        ? { x1: g.cx, y1: g.cy, r1: 0, x2: g.cx, y2: g.cy, r2: g.r }
        : { x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2 };

    return new fabric.Gradient({
        type: s.kind === 'radial' ? 'radial' : 'linear',
        gradientUnits: 'pixels',
        coords,
        colorStops
    });
}

function canvasGradient(ctx, s, w, h, map) {
    const g = gradGeom(s, w, h);
    const m = map || ((x, y) => [x, y]);

    let cg;
    if (s.kind === 'radial') {
        const [x, y] = m(g.cx, g.cy);
        cg = ctx.createRadialGradient(x, y, 0, x, y, g.r);
    } else {
        const [x1, y1] = m(g.x1, g.y1), [x2, y2] = m(g.x2, g.y2);
        cg = ctx.createLinearGradient(x1, y1, x2, y2);
    }
    expandedStops(s).forEach(t => cg.addColorStop(clamp(t.o, 0, 100) / 100, rgbaOf(t.c, t.a)));

    return cg;
}

function stopColorAt(s, pos) {
    const st = sortedStops(s);
    if (pos <= st[0].o) return { c: st[0].c, a: st[0].a };
    if (pos >= st[st.length - 1].o) return { c: st[st.length - 1].c, a: st[st.length - 1].a };

    for (let i = 1; i < st.length; i++) {
        if (pos > st[i].o) continue;
        const a = st[i - 1], b = st[i];
        return segColor(st, i - 1, b.o === a.o ? 0 : (pos - a.o) / (b.o - a.o), segMode(s, a));
    }

    return { c: st[0].c, a: 1 };
}

function cssGrad(s, flat) {
    const stops = expandedStops(s).map(t => `${rgbaOf(t.c, t.a)} ${round3(t.o)}%`).join(',');
    const checker = 'conic-gradient(#c9c9c9 25%, #fff 0 50%, #c9c9c9 0 75%, #fff 0) 0 0 / 8px 8px';
    if (s.kind === 'radial' && !flat)
        return `radial-gradient(circle closest-side at ${s.cx}% ${s.cy}%, ${stops}), ${checker}`;
    return `linear-gradient(${flat ? 90 : (s.angle || 0) + 90}deg, ${stops}), ${checker}`;
}

function svgGradient(id, s, w, h, extra) {
    const g = gradGeom(s, w, h);
    const r = v => Math.round(v * 1000) / 1000;
    const stops = expandedStops(s)
        .map(t => `<stop offset="${r(clamp(t.o, 0, 100))}%" stop-color="${t.c}" stop-opacity="${r(t.a)}"/>`)
        .join('');
    const tf = extra ? ` gradientTransform="${extra}"` : '';

    if (s.kind === 'radial')
        return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse"${tf} cx="${r(g.cx)}" cy="${r(g.cy)}" r="${r(g.r)}" fx="${r(g.cx)}" fy="${r(g.cy)}">${stops}</radialGradient>`;
    return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse"${tf} x1="${r(g.x1)}" y1="${r(g.y1)}" x2="${r(g.x2)}" y2="${r(g.y2)}">${stops}</linearGradient>`;
}
