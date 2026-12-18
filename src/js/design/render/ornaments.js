/*
 * Laurel wreaths and sparkles: Fabric paths whose commands are rebuilt from their settings
 * (design/vector/laurel.js, design/vector/sparkle.js). With metal on, each part is drawn in its own
 * shade (design/paints/metal.js); otherwise they draw like any path.
 */

const ORNAMENTS = {
    laurel: { keys: LAUREL_KEYS, build: laurelGeometry },
    sparkle: { keys: SPARKLE_KEYS, build: sparkleGeometry }
};

function ornamentClass(type, defaults) {
    const keys = ORNAMENTS[type].keys.concat(METAL_KEYS);

    return fabric.util.createClass(fabric.Path, {
        type,
        ...defaults,
        metal: false,
        metalStrength: 70,
        metalLight: 315,
        cacheProperties: fabric.Path.prototype.cacheProperties.concat(keys, ['angle', 'flipX', 'flipY']),

        initialize(path, options) {
            options = options || {};
            const cfg = {};
            keys.forEach(k => { cfg[k] = options[k] != null ? options[k] : this[k]; });
            const g = ORNAMENTS[type].build(cfg);
            this.callSuper('initialize', g.path, options);
            this._parts = g.parts;
        },

        _render(ctx) {
            if (!metalOn(this)) {
                this.callSuper('_render', ctx);
                return;
            }

            const base = metalBase(this), s = this.metalStrength / 100, light = metalLightDir(this);
            const ox = -this.pathOffset.x, oy = -this.pathOffset.y;
            const stroke = () => {
                if (!this.stroke || !this.strokeWidth) return;
                this._renderPathCommands(ctx);
                this._renderStroke(ctx);
            };

            if (this.paintFirst === 'stroke') stroke();
            ctx.save();
            ctx.globalAlpha *= base.a;
            ctx.fillStyle = base.rgb;
            this._renderPathCommands(ctx);
            ctx.fill();
            this._parts.forEach(p => {
                ctx.beginPath();
                tracePathCmds(ctx, p.d, ox, oy);
                ctx.fillStyle = metalShade(base.rgb, p.n, s, light);
                ctx.fill();
            });
            ctx.restore();
            if (this.paintFirst !== 'stroke') stroke();
        },

        toObject(props) {
            return this.callSuper('toObject', keys.concat(props || []));
        },

        toSVG(reviver) {
            if (!metalOn(this)) return this.callSuper('toSVG', reviver);

            const base = metalBase(this), s = this.metalStrength / 100, light = metalLightDir(this);
            const ox = -this.pathOffset.x, oy = -this.pathOffset.y;
            const op = base.a < 1 ? ` fill-opacity="${round3(base.a)}"` : '';
            const parts = [`<path d="${svgPathD(this.path, ox, oy)}" fill="${base.rgb}"${op}/>\n`]
                .concat(this._parts.map(p => `<path d="${svgPathD(p.d, ox, oy)}" fill="${metalShade(base.rgb, p.n, s, light)}"${op}/>\n`));
            const fills = this._createBaseSVGMarkup([
                `<g opacity="${this.opacity}"${this.visible === false ? ' visibility="hidden"' : ''}>\n`,
                ...parts,
                '</g>\n'
            ], { reviver, noStyle: true });

            if (!this.stroke || !this.strokeWidth) return fills;

            const keep = this.fill;
            this.fill = null;
            const line = this.callSuper('toSVG', reviver);
            this.fill = keep;
            return this.paintFirst === 'stroke' ? line + fills : fills + line;
        }
    });
}

fabric.Laurel = ornamentClass('laurel', {
    baseR: 100, branches: 2, arcStart: 180, arcEnd: 25, stemBend: 100, leaves: 8,
    leafSize: 30, leafWidth: 40, leafGrowth: -4, leafAngle: 35, stemWidth: 3
});
fabric.Laurel.fromObject = (object, callback) => fabric.Object._fromObject('Laurel', object, callback, 'path');

fabric.Sparkle = ornamentClass('sparkle', {
    baseR: 100, rays: 4, rayThin: 18, rayCurve: 70, rayShort: 100
});
fabric.Sparkle.fromObject = (object, callback) => fabric.Object._fromObject('Sparkle', object, callback, 'path');

/** Rebuilds a laurel or sparkle from its settings, keeping its center and transform. */
function rebuildOrnament(o) {
    const def = ORNAMENTS[o.type];
    if (!def) return;

    reshapeInPlace(o, () => {
        const g = def.build(o);
        o.path = g.path;
        o._parts = g.parts;
    });
}
