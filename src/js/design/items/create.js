const PALETTE = ['#ff5a1f', '#2f5de0', '#f4c20d', '#1fb28a', '#8a4de0', '#f4f4f1', '#17181b'];
let palIdx = 0;

function centerPlace(o) {
    const g = geo(app.cur);
    o.set({ left: g.cw / 2 * K, top: g.ch / 2 * K, originX: 'center', originY: 'center' });
}

/** Adds an item and selects it. Unless placed (already where it belongs), it goes to the center. */
function addObject(o, name, placed) {
    o.name = name;

    const box = app.levels.length && !placed ? levelItemBox() : null;
    if (!placed) centerPlace(o);
    if (box) {
        o.set({ left: (box.l + box.r) / 2, top: (box.t + box.b) / 2 });
        if (o.type !== 'image' && o.type !== 'group' && typeof o.fill === 'string') o.set('fill', '#ffffff');
    }
    if (app.enter && groupsOf(app.cv)[app.enter]) o.gid = app.enter;

    app.cv.add(o);
    app.cv.setActiveObject(o);
    app.cv.requestRenderAll();
    queueCommit();
}

function baseMM() {
    const g = geo(app.cur);
    return Math.min(g.w, g.h);
}

async function addText() {
    await ensureFonts(['Bebas Neue']);

    const m = app.cur.opts.mockup;
    const dark = m.kind === 'shirt' && luma(m.color) < 0.45;
    const t = new fabric.IText('Text', {
        fontFamily: 'Bebas Neue',
        fontSize: baseMM() * 0.22 * K,
        fill: dark ? '#f4f4f1' : '#17181b',
        stroke: '#ffffff',
        strokeWidth: 0,
        paintFirst: 'stroke',
        strokeLineJoin: 'round',
        textAlign: 'center'
    });

    addObject(t, 'Text');
}

function addShape(kind) {
    const s = baseMM() * 0.4 * K;
    const fill = PALETTE[palIdx++ % PALETTE.length];
    const common = { fill, stroke: '#17181b', strokeWidth: 0, strokeLineJoin: 'round', strokeUniform: true };

    let o;
    if (kind === 'rect') o = new fabric.Rect({ ...common, width: s, height: s });
    else if (kind === 'ellipse') o = new fabric.Ellipse({ ...common, rx: s / 2, ry: s / 2 });
    else if (kind === 'tri') o = new fabric.Triangle({ ...common, width: s, height: s * 0.9 });
    else if (kind === 'laurel') o = new fabric.Laurel(null, { ...common, fill: '#c9a227', baseR: s * 0.85 });
    else if (kind === 'sparkle') o = new fabric.Sparkle(null, { ...common, fill: '#ffd75e', baseR: s / 2 });
    else {
        const params = kind === 'polygon' ? { shapeKind: 'polygon', sides: 6 } : { shapeKind: 'star', starPoints: 5, starInner: 44 };
        o = new fabric.Polygon(shapePoints(params.shapeKind, s / 2, params), { ...common, ...params });
    }

    const names = { rect: 'Rectangle', ellipse: 'Ellipse', tri: 'Triangle', polygon: 'Polygon', star: 'Star', laurel: 'Laurel wreath', sparkle: 'Sparkle' };
    addObject(o, names[kind]);
}

function addGlow() {
    const s = baseMM() * 0.6 * K;
    const o = new fabric.Glow({ width: s, height: s, fill: '#ffd75e' });

    addObject(o, 'Glow');
}

/**
 * Adds a drawn shape where it was drawn. Closed shapes get the next palette fill; open lines get no
 * fill and a 1 pt outline. Inside a mask both are white.
 */
function addPath(subs) {
    const closed = subs.some(s => s.closed), mask = app.levels.length > 0;
    const ink = mask ? '#ffffff' : '#17181b';
    const o = new fabric.VectorPath(null, {
        subpaths: subs,
        fill: closed ? (mask ? '#ffffff' : PALETTE[palIdx++ % PALETTE.length]) : 'rgba(0,0,0,0)',
        stroke: ink,
        strokeWidth: closed ? 0 : 25.4 / 72 * K,
        strokeLineJoin: 'round',
        strokeLineCap: 'round',
        strokeUniform: true
    });
    o.set({ originX: 'center', originY: 'center', left: o.pathOffset.x, top: o.pathOffset.y });
    o.setCoords();

    addObject(o, closed ? 'Shape' : 'Line', true);
}
