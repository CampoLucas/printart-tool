/*
 * Metallic look for laurels and sparkles: every leaf half or ray facet gets a flat shade of the base
 * color, lighter when it faces the light and darker when it faces away.
 */

const METAL_KEYS = ['metal', 'metalStrength', 'metalLight'];

const metalOn = o => !!o.metal && !(o.fillSpec && o.fillSpec.kind === 'image');

function mixHex(a, b, t) {
    const pa = rgbOf(a), pb = rgbOf(b);
    return hexRgb(pa.map((v, i) => v + (pb[i] - v) * t));
}

/** Base color: the solid fill, or the middle color of a gradient fill. */
function metalBase(o) {
    if (o.fillSpec && o.fillSpec.kind !== 'image') {
        const c = stopColorAt(o.fillSpec, 50);
        return { rgb: c.c, a: c.a };
    }
    return parseColor(o.fill) || { rgb: '#c9a227', a: 1 };
}

/** Light direction in the item's own space, so the light stays put when the item is rotated or flipped. */
function metalLightDir(o) {
    const a = ((o.metalLight || 0) - (o.angle || 0)) * Math.PI / 180;
    return { x: Math.sin(a) * (o.flipX ? -1 : 1), y: -Math.cos(a) * (o.flipY ? -1 : 1) };
}

/** Shade of one part; n is its outward normal, or null for a part that stays slightly dark. */
function metalShade(base, n, strength, light) {
    const k = n ? n.x * light.x + n.y * light.y : -0.3;
    return k >= 0
        ? mixHex(base, '#ffffff', k * strength * 0.65)
        : mixHex(base, '#000000', -k * strength * 0.55);
}

function tracePathCmds(ctx, cmds, ox, oy) {
    cmds.forEach(c => {
        if (c[0] === 'M') ctx.moveTo(c[1] + ox, c[2] + oy);
        else if (c[0] === 'L') ctx.lineTo(c[1] + ox, c[2] + oy);
        else if (c[0] === 'C') ctx.bezierCurveTo(c[1] + ox, c[2] + oy, c[3] + ox, c[4] + oy, c[5] + ox, c[6] + oy);
        else if (c[0] === 'Z') ctx.closePath();
    });
}

function svgPathD(cmds, ox, oy) {
    const r = v => Math.round(v * 1000) / 1000;
    return cmds.map(c => {
        if (c[0] === 'Z') return 'Z';
        const v = c.slice(1).map((x, i) => r(x + (i % 2 ? oy : ox)));
        return c[0] + v.join(' ');
    }).join('');
}
