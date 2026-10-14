/**
 * Canvas options of a design. Lengths are in mm; `unit` and `dpi` only change how they are shown.
 * An image mockup is `img` (an app.imgs id) drawn `w` mm wide (`ar` = height / width), with the
 * canvas's top-left corner at `x`, `y` mm from the image's top-left corner.
 */
function defaultOpts() {
    return {
        unit: 'mm', dpi: 300,
        w: 50, h: 50, shape: 'rect', radius: 0, clip: false,
        bleed: 2, safe: 3, diecut: false, border: 1.5,
        sides: [{ id: 'front', name: 'Front' }], side: 'front',
        mockup: { kind: 'none', color: '#17181b', img: '', w: 0, x: 0, y: 0, ar: 1 }
    };
}

function cleanSides(list) {
    const out = [], seen = new Set();
    (Array.isArray(list) ? list : []).forEach(s => {
        if (!s || typeof s.id !== 'string' || !s.id || seen.has(s.id) || out.length >= MAX_SIDES) return;
        seen.add(s.id);
        out.push({ id: s.id.slice(0, 24), name: String(s.name || s.id).slice(0, 40) });
    });
    return out.length ? out : defaultOpts().sides;
}

/** A clean copy of canvas options: unknown keys are dropped, missing or invalid values get the default. */
function cleanOpts(src) {
    const o = defaultOpts(), s = src && typeof src === 'object' ? src : {};
    const fin = (v, a, b, def) => (Number.isFinite(v) ? clamp(v, a, b) : def);
    const one = (v, list, def) => (list.includes(v) ? v : def);
    const bool = (v, def) => (typeof v === 'boolean' ? v : def);
    const [lo, hi] = TRIM_LIMITS;

    o.unit = one(s.unit, UNIT_IDS, o.unit);
    o.dpi = fin(s.dpi, 10, 2400, o.dpi);
    o.w = fin(s.w, lo, hi, o.w);
    o.h = fin(s.h, lo, hi, o.h);
    o.shape = one(s.shape, ['rect', 'rrect', 'ellipse'], o.shape);
    o.radius = fin(s.radius, 0, Math.min(o.w, o.h) / 2, o.radius);
    o.clip = bool(s.clip, o.clip);
    o.bleed = fin(s.bleed, 0, 10, o.bleed);
    o.safe = fin(s.safe, 0, Math.min(o.w, o.h) / 2, o.safe);
    o.diecut = bool(s.diecut, o.diecut);
    o.border = fin(s.border, 0.5, 5, o.border);

    o.sides = cleanSides(s.sides);
    o.side = o.sides.some(x => x.id === s.side) ? s.side : o.sides[0].id;

    const m = s.mockup && typeof s.mockup === 'object' ? s.mockup : {};
    o.mockup.kind = one(m.kind, ['none', 'shirt', 'image'], 'none');
    if (/^#[0-9a-f]{6}$/i.test(m.color)) o.mockup.color = m.color;
    o.mockup.img = typeof m.img === 'string' ? m.img : '';
    o.mockup.w = fin(m.w, 0, 10000, 0);
    o.mockup.x = fin(m.x, -10000, 10000, 0);
    o.mockup.y = fin(m.y, -10000, 10000, 0);
    o.mockup.ar = fin(m.ar, 0.01, 100, 1);

    return o;
}

function sanitizeOpts(d) {
    d.opts = cleanOpts(d.opts);
}

/**
 * Converts a design saved with the old sticker / pin / t-shirt products into canvas options. Returns
 * { opts, preset }; preset is the built-in preset of that product.
 */
function migrateProduct(x) {
    const o = x.opts || {};
    const n = (v, def) => (Number.isFinite(+v) && v !== '' && v !== null ? +v : def);
    const bleed = n(o.bleed, x.product === 'pin' ? 1.5 : 2);

    if (x.product === 'tshirt') {
        const t = o.tshirt || {};
        return {
            preset: 'tshirt',
            opts: {
                unit: 'cm', w: n(t.w, 28) * 10, h: n(t.h, 35) * 10, bleed: 0, safe: 10,
                sides: [{ id: 'front', name: 'Front' }, { id: 'back', name: 'Back' }], side: t.side,
                mockup: { kind: 'shirt', color: t.color }
            }
        };
    }

    if (x.product === 'pin') {
        const p = o.pin || {};
        const free = p.shape === 'custom' || p.shape === 'oval';
        const size = [25, 32, 38].includes(n(p.size, 0)) ? n(p.size, 0) : 32;
        const w = free ? n(p.w, 30) : size, h = free ? n(p.h, 40) : size;
        const round = p.shape === 'round' || p.shape === 'oval';
        const radius = p.shape === 'custom' ? n(p.rad, 4) : p.shape === 'square' ? Math.round(w * 0.1 * 2) / 2 : 0;
        return {
            preset: 'pin',
            opts: { w, h, shape: round ? 'ellipse' : 'rrect', radius, clip: true, bleed, safe: 2 }
        };
    }

    const s = o.sticker || {};
    const custom = !['50', '75'].includes(String(s.size));
    const w = custom ? n(s.w, 60) : +s.size, h = custom ? n(s.h, 40) : +s.size;
    return { preset: 'sticker', opts: { w, h, bleed, safe: 3, diecut: !!s.diecut, border: n(s.border, 1.5) } };
}
