/*
 * Glow: a soft light that fades out from the center, with optional rays. Its color is the item's
 * fill; it fills its own box (stretching the box stretches the glow).
 */

const GLOW_KEYS = [
    'glowSize', 'glowCore', 'glowSoft', 'glowStrength',
    'glowRays', 'glowRayLen', 'glowRayWidth', 'glowRayAngle'
];

let glowSvgN = 0;

/** Opacity stops (0…1) of the halo, from the core size and softness. */
function glowStops(o) {
    const core = clamp(o.glowCore, 0, 95) / 100, p = 0.5 + clamp(o.glowSoft, 0, 100) / 100 * 3.5;
    const out = [{ o: 0, a: 1 }];
    if (core > 0) out.push({ o: core, a: 1 });
    for (let i = 1; i <= 16; i++) {
        const u = i / 16;
        out.push({ o: core + (1 - core) * u, a: Math.pow(1 - u, p) });
    }
    return out;
}

const RAY_STOPS = [0, 0.25, 0.5, 0.75, 1].map(u => ({ o: u, a: Math.pow(1 - u, 1.5) }));

/** Ray outlines in the unit circle: thin spikes from the center to the ray length. */
function glowRayCmds(o) {
    const n = clamp(Math.round(o.glowRays), 0, 64), L = clamp(o.glowRayLen, 0, 100) / 100;
    const hw = L * Math.tan(clamp(o.glowRayWidth, 0.5, 60) / 2 * Math.PI / 180);
    const out = [];
    for (let i = 0; i < n; i++) {
        const a = (o.glowRayAngle + i * 360 / n) * Math.PI / 180;
        const dx = Math.sin(a), dy = -Math.cos(a);
        out.push(['M', -dy * hw, dx * hw], ['L', dx * L, dy * L], ['L', dy * hw, -dx * hw], ['Z']);
    }
    return out;
}

function glowColor(o) {
    return parseColor(typeof o.fill === 'string' ? o.fill : '') || { rgb: '#ffffff', a: 1 };
}

fabric.Glow = fabric.util.createClass(fabric.Object, {
    type: 'glow',
    glowSize: 100,
    glowCore: 8,
    glowSoft: 50,
    glowStrength: 100,
    glowRays: 0,
    glowRayLen: 100,
    glowRayWidth: 6,
    glowRayAngle: 0,
    strokeWidth: 0,
    cacheProperties: fabric.Object.prototype.cacheProperties.concat(GLOW_KEYS),

    _render(ctx) {
        const c = glowColor(this), peak = c.a * clamp(this.glowStrength, 0, 100) / 100;
        const R = clamp(this.glowSize, 1, 100) / 100, L = clamp(this.glowRayLen, 0, 100) / 100;

        ctx.save();
        ctx.scale(this.width / 2, this.height / 2);
        const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
        glowStops(this).forEach(s => halo.addColorStop(s.o, rgbaOf(c.rgb, s.a * peak)));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, Math.PI * 2);
        ctx.fill();

        const rays = glowRayCmds(this);
        if (rays.length && L > 0) {
            const g = ctx.createRadialGradient(0, 0, 0, 0, 0, L);
            RAY_STOPS.forEach(s => g.addColorStop(s.o, rgbaOf(c.rgb, s.a * peak)));
            ctx.fillStyle = g;
            ctx.beginPath();
            tracePathCmds(ctx, rays, 0, 0);
            ctx.fill();
        }
        ctx.restore();
    },

    toObject(props) {
        return this.callSuper('toObject', GLOW_KEYS.concat(props || []));
    },

    toSVG(reviver) {
        const r = v => Math.round(v * 1000) / 1000;
        const c = glowColor(this), peak = c.a * clamp(this.glowStrength, 0, 100) / 100;
        const R = clamp(this.glowSize, 1, 100) / 100, L = clamp(this.glowRayLen, 0, 100) / 100;
        const id = `glow${++glowSvgN}`;
        const stops = list => list
            .map(s => `<stop offset="${r(s.o * 100)}%" stop-color="${c.rgb}" stop-opacity="${r(s.a * peak)}"/>`)
            .join('');
        const out = [
            `<g opacity="${this.opacity}"${this.visible === false ? ' visibility="hidden"' : ''} transform="scale(${r(this.width / 2)} ${r(this.height / 2)})">\n`,
            `<radialGradient id="${id}h" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${r(R)}">${stops(glowStops(this))}</radialGradient>\n`,
            `<circle cx="0" cy="0" r="${r(R)}" fill="url(#${id}h)"/>\n`
        ];

        const rays = glowRayCmds(this);
        if (rays.length && L > 0) {
            out.push(
                `<radialGradient id="${id}r" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${r(L)}">${stops(RAY_STOPS)}</radialGradient>\n`,
                `<path d="${svgPathD(rays, 0, 0)}" fill="url(#${id}r)"/>\n`
            );
        }
        out.push('</g>\n');

        return this._createBaseSVGMarkup(out, { reviver, noStyle: true });
    }
});

fabric.Glow.fromObject = (object, callback) => fabric.Object._fromObject('Glow', object, callback);
