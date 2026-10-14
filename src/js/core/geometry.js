/** Creates a design record from a canvas preset (the default preset when the id is unknown). */
function newDesign(preset, name) {
    const p = presetById(preset) || presetById(DEFAULT_PRESET);
    const opts = presetOpts(p);

    return {
        id: uid(),
        name: name || `Design ${app.designs.length + 1}`,
        preset: p.id,
        updated: Date.now(),
        opts,
        sides: Object.fromEntries(opts.sides.map(s => [s.id, null])),
        maskLib: {}
    };
}

/**
 * Resolves physical sizes in mm, the margin around the trim box, guide distances and cut shape for
 * a design.
 */
function geo(d) {
    const o = d.opts;
    const shape = o.shape === 'ellipse'
        ? { t: 'ellipse' }
        : { t: 'rrect', r: o.shape === 'rrect' ? Math.min(o.radius, o.w / 2, o.h / 2) : 0 };
    const bleed = o.diecut ? 0 : o.bleed;
    const margin = o.diecut ? o.border : bleed;

    const g = {
        w: o.w, h: o.h, margin, cw: o.w + 2 * margin, ch: o.h + 2 * margin,
        safe: o.safe, shape, clip: o.clip, diecut: o.diecut, bleed
    };
    if (o.diecut) g.border = o.border;
    return g;
}

/**
 * Where a canvas's mockup sits, in mm relative to the canvas's top-left corner: { kind, x, y, w, h },
 * or null without a mockup (or an image mockup with no image yet).
 */
function mockupBox(o, g) {
    const m = o.mockup;
    if (m.kind === 'shirt') return { kind: 'shirt', x: -(760 - g.cw) / 2, y: -160, w: 760, h: 780 };
    if (m.kind === 'image' && m.img && m.w > 0) return { kind: 'image', x: -m.x, y: -m.y, w: m.w, h: m.w * m.ar };
    return null;
}

/** Box around the canvas and its mockup (mm): size tw × th, canvas at ox, oy inside it. */
function mockupFrame(box, g) {
    const x0 = Math.min(box.x, 0), y0 = Math.min(box.y, 0);
    const x1 = Math.max(box.x + box.w, g.cw), y1 = Math.max(box.y + box.h, g.ch);
    return { tw: x1 - x0, th: y1 - y0, ox: -x0, oy: -y0 };
}

function shapeD(x, y, w, h, s, k) {
    x *= k; y *= k; w *= k; h *= k;
    if (s.t === 'ellipse') {
        const rx = w / 2, ry = h / 2;
        return `M${x} ${y + ry}A${rx} ${ry} 0 1 1 ${x + w} ${y + ry}A${rx} ${ry} 0 1 1 ${x} ${y + ry}Z`;
    }

    const r = Math.min((s.r || 0) * k, w / 2, h / 2);
    if (r <= 0.01) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
}

function insetShape(s, i) {
    return s.t === 'ellipse' ? s : { t: 'rrect', r: Math.max(0, (s.r || 0) - i) };
}
