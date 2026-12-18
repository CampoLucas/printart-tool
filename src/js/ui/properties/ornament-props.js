const LAUREL_FIELDS = [
    ['lrLeaves', 'leaves', 1, 40, true],
    ['lrStart', 'arcStart', 0, 360],
    ['lrEnd', 'arcEnd', 0, 360],
    ['lrBend', 'stemBend', -200, 300],
    ['lrSize', 'leafSize', 2, 100],
    ['lrWidth', 'leafWidth', 5, 100],
    ['lrGrowth', 'leafGrowth', -30, 30],
    ['lrAngle', 'leafAngle', 0, 85],
    ['lrStem', 'stemWidth', 0, 20]
];

const SPARKLE_FIELDS = [
    ['spRays', 'rays', 3, 16, true],
    ['spThin', 'rayThin', 1, 90],
    ['spCurve', 'rayCurve', 0, 100],
    ['spShort', 'rayShort', 5, 100]
];

const GLOW_FIELDS = [
    ['glSize', 'glowSize', 1, 100],
    ['glCore', 'glowCore', 0, 95],
    ['glSoft', 'glowSoft', 0, 100],
    ['glStrength', 'glowStrength', 0, 100],
    ['glRays', 'glowRays', 0, 64, true],
    ['glRayLen', 'glowRayLen', 0, 100],
    ['glRayWidth', 'glowRayWidth', 0.5, 60],
    ['glRayAngle', 'glowRayAngle', 0, 360]
];

/** Settings rows of laurels, sparkles and their metallic look, inside the shape panel. */
function syncOrnamentProps(o) {
    const metal = o.type === 'laurel' || o.type === 'sparkle';
    $('lrRows').hidden = o.type !== 'laurel';
    $('spRows').hidden = o.type !== 'sparkle';
    $('mtRows').hidden = !metal;
    if (!metal) return;

    const fields = o.type === 'laurel' ? LAUREL_FIELDS : SPARKLE_FIELDS;
    fields.forEach(([id, key]) => { $(id).value = fmt(o[key]); });
    if (o.type === 'laurel') $('lrBranches').value = String(o.branches === 1 ? 1 : 2);
    $('mtOn').checked = !!o.metal;
    $('mtOpts').hidden = !o.metal;
    $('mtStrength').value = fmt(o.metalStrength);
    $('mtLight').value = fmt(o.metalLight);
}

function syncGlowProps(o) {
    syncPaint('glColor', paintOf(o, 'fill', '#ffd75e'));
    GLOW_FIELDS.forEach(([id, key]) => { $(id).value = fmt(o[key]); });
}

function bindOrnamentUI() {
    const field = (types, after) => ([id, key, lo, hi, whole]) => bind(id, 'change', () => withSel(o => {
        if (!types.includes(o.type)) return;
        const v = clamp(num($(id), o[key]), lo, hi);
        o[key] = whole ? Math.round(v) : v;
        after(o);
    }));
    const redraw = o => { o.dirty = true; };

    LAUREL_FIELDS.forEach(field(['laurel'], rebuildOrnament));
    SPARKLE_FIELDS.forEach(field(['sparkle'], rebuildOrnament));
    GLOW_FIELDS.forEach(field(['glow'], redraw));
    bind('lrBranches', 'change', () => withSel(o => {
        if (o.type !== 'laurel') return;
        o.branches = +$('lrBranches').value === 1 ? 1 : 2;
        rebuildOrnament(o);
    }));

    const metal = ['laurel', 'sparkle'];
    bind('mtOn', 'change', () => withSel(o => {
        if (metal.includes(o.type)) o.metal = $('mtOn').checked;
    }));
    field(metal, redraw)(['mtStrength', 'metalStrength', 0, 100]);
    field(metal, redraw)(['mtLight', 'metalLight', 0, 360]);
}
