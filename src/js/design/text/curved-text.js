const CURVE_KEYS = ['arc', 'startAngle', 'dir', 'follow', 'pad', 'mode', 'p1', 'p2', 'bend', 'refId'];

/**
 * Text laid out glyph by glyph along a circle or ellipse. Arc, start angle, side and pin-edge
 * padding are plain properties, so it serializes and stays editable.
 */
fabric.CurvedText = fabric.util.createClass(fabric.Text, {
    type: 'curved-text',
    originX: 'center',
    originY: 'center',
    arc: 180,
    startAngle: 270,
    dir: 'out',
    follow: false,
    pad: 2,
    mode: 'arc',
    p1: null,
    p2: null,
    bend: 0,
    refId: null,
    cacheProperties: fabric.Text.prototype.cacheProperties.concat(CURVE_KEYS),

    _set(key, value) {
        this.callSuper('_set', key, value);
        if (!this.__skipDimension && CURVE_KEYS.includes(key)) {
            this.initDimensions();
            this.setCoords();
        }
    },

    _curveCenter() {
        if (!this._off || !this._ctr) return null;
        return fabric.util.transformPoint(
            new fabric.Point(this._ctr.x - this._off.x, this._ctr.y - this._off.y),
            this.calcTransformMatrix()
        );
    },

    _toScene(p) {
        return fabric.util.transformPoint(
            new fabric.Point(p.x - this._off.x, p.y - this._off.y),
            this.calcTransformMatrix()
        );
    },

    _refEllipse() {
        const cv = this.canvas || (this.group && this.group.canvas);
        if (!cv || !this.refId) return null;
        return cv.getObjects().find(o => o.type === 'ellipse' && o.linkId === this.refId) || null;
    },

    sceneGeo() {
        const g = this._geo;
        if (!g) return null;

        const m = this.calcTransformMatrix();
        return {
            p1: this._toScene(g.p1),
            pm: this._toScene(g.pm),
            p2: this._toScene(g.p2),
            tm: fabric.util.transformPoint(new fabric.Point(g.tm.x, g.tm.y), m, true)
        };
    },

    initDimensions() {
        if (this.__skipDimension) return;

        const mode = this.mode || 'arc';
        const ref = mode === 'ellipse' ? this._refEllipse() : null;
        if (mode === 'ellipse' && !ref && this.canvas && this._glyphs) return;

        const before = mode === 'arc' ? this._curveCenter() : null;
        const chars = Array.from(String(this.text == null ? '' : this.text).replace(/\s*\n\s*/g, ' '));
        const size = this.fontSize;
        const mctx = fabric.util.createCanvasElement().getContext('2d');
        mctx.font = this._getFontDeclaration();
        const spacing = (this.charSpacing || 0) / 1000 * size;
        const adv = chars.map(c => mctx.measureText(c).width + spacing);
        const total = Math.max(adv.reduce((a, b) => a + b, 0), 1);
        const dir = this.dir === 'in' ? -1 : 1;
        const g = app && app.cur ? geo(app.cur) : null;
        const follow = mode === 'arc' && !!(this.follow && g && g.clip);
        const arc = clamp(Number(this.arc) || 180, 5, 360);
        const N = 720;

        const ring = (rx, ry, off) => {
            const out = [];
            for (let i = 0; i <= N; i++) {
                const t = i / N * Math.PI * 2;
                const sx = Math.sin(t), cy = Math.cos(t);
                let x = rx * sx, y = -ry * cy;
                if (off) {
                    const nx = sx / rx, ny = -cy / ry, nl = Math.hypot(nx, ny) || 1;
                    x += nx / nl * off;
                    y += ny / nl * off;
                }
                out.push({ x, y });
            }
            return out;
        };

        let pts, closed = true, ctr = { x: 0, y: 0 }, absolute = false, ellipseAxes = null;
        if (mode === 'points') {
            closed = false;
            absolute = true;
            const p1 = this.p1 || { x: 0, y: 0 }, p2 = this.p2 || { x: 100, y: 0 };
            const dx = p2.x - p1.x, dy = p2.y - p1.y, c = Math.hypot(dx, dy) || 1;
            const nx = dy / c, ny = -dx / c;
            const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
            const sg = this.bend || 0;
            pts = [];
            if (Math.abs(sg) < 0.5) {
                for (let i = 0; i <= N; i++) pts.push({ x: p1.x + dx * i / N, y: p1.y + dy * i / N });
                ctr = null;
            } else {
                const R = (c * c / 4 + sg * sg) / (2 * Math.abs(sg));
                const sgn = Math.sign(sg);
                const C = { x: mx + nx * (sg - sgn * R), y: my + ny * (sg - sgn * R) };
                const a1 = Math.atan2(p1.y - C.y, p1.x - C.x);
                const half = Math.atan2(c / 2, R - Math.abs(sg));
                const aM = Math.atan2(my + ny * sg - C.y, mx + nx * sg - C.x);
                let dm = aM - a1;
                while (dm > Math.PI) dm -= Math.PI * 2;
                while (dm < -Math.PI) dm += Math.PI * 2;
                const sw = dm < 0 ? -1 : 1;
                for (let i = 0; i <= N; i++) {
                    const a = a1 + sw * 2 * half * i / N;
                    pts.push({ x: C.x + R * Math.cos(a), y: C.y + R * Math.sin(a) });
                }
                ctr = C;
            }
        } else if (mode === 'ellipse' && ref) {
            absolute = true;
            const m = ref.calcTransformMatrix();
            const rx = Math.max(ref.rx * Math.hypot(m[0], m[1]), 1), ry = Math.max(ref.ry * Math.hypot(m[2], m[3]), 1);
            const ang = Math.atan2(m[1], m[0]);
            const sw = (ref.strokeWidth || 0) *
                (ref.strokeUniform ? 1 : (Math.hypot(m[0], m[1]) + Math.hypot(m[2], m[3])) / 2);
            const off = dir * (this.pad * K + sw / 2);
            const ca = Math.cos(ang), sa = Math.sin(ang);
            pts = ring(rx, ry, off).map(p => ({ x: m[4] + p.x * ca - p.y * sa, y: m[5] + p.x * sa + p.y * ca }));
            ctr = { x: m[4], y: m[5] };
            ellipseAxes = { rx, ry };
        } else if (follow) {
            const inset = this.pad * K + (dir === 1 ? size * 0.72 : size * 0.2);
            pts = ring(Math.max(g.w / 2 * K - inset, size * 0.3), Math.max(g.h / 2 * K - inset, size * 0.3), 0);
        } else {
            const r = total / (Math.PI * 2 * arc / 360);
            pts = ring(r, r, 0);
        }

        const lens = [0];
        for (let i = 1; i < pts.length; i++)
            lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
        const perim = Math.max(lens[lens.length - 1], 1e-6);
        const posAt = s => {
            s = closed ? ((s % perim) + perim) % perim : clamp(s, 0, perim);
            let lo = 0, hi = lens.length - 1;
            while (hi - lo > 1) {
                const mid = (lo + hi) >> 1;
                if (lens[mid] <= s) lo = mid; else hi = mid;
            }
            const a = pts[lo], b = pts[hi];
            const seg = Math.max(lens[hi] - lens[lo], 1e-9);
            const f = (s - lens[lo]) / seg;
            return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, tx: (b.x - a.x) / seg, ty: (b.y - a.y) / seg };
        };

        let s0 = 0, at = 0, extra = 0;
        if (closed) {
            const phi = (Number(this.startAngle) || 0) * Math.PI / 180;
            const axes = ellipseAxes || (follow
                ? { rx: Math.abs(pts[N / 4].x - ctr.x), ry: Math.abs(pts[0].y - ctr.y) }
                : { rx: 1, ry: 1 });
            let t0 = Math.atan2(axes.ry * Math.sin(phi), axes.rx * Math.cos(phi));
            if (t0 < 0) t0 += Math.PI * 2;
            const i0 = Math.min(Math.floor(t0 / (Math.PI * 2) * N), N - 1);
            s0 = lens[i0] + (t0 / (Math.PI * 2) * N - i0) * (lens[i0 + 1] - lens[i0]);
            at = (perim * arc / 360 - total) / 2;
        } else if (chars.length > 1) {
            extra = (perim - total) / (chars.length - 1);
        }

        const glyphs = [];
        let cum = 0;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const asc = size * 0.85, desc = size * 0.25;
        chars.forEach((c, i) => {
            const a = adv[i];
            const s = closed ? s0 + dir * (at + cum + a / 2) : chars.length === 1 ? perim / 2 : cum + a / 2 + extra * i;
            cum += a;
            const p = posAt(s);
            const rot = Math.atan2(dir * p.ty, dir * p.tx);
            const cs = Math.cos(rot), sn = Math.sin(rot);
            [[-a / 2, -asc], [a / 2, -asc], [a / 2, desc], [-a / 2, desc]].forEach(([u, v]) => {
                const X = p.x + u * cs - v * sn, Y = p.y + u * sn + v * cs;
                minX = Math.min(minX, X); maxX = Math.max(maxX, X);
                minY = Math.min(minY, Y); maxY = Math.max(maxY, Y);
            });
            glyphs.push({ c, x: p.x, y: p.y, rot, a });
        });
        if (!glyphs.length) { minX = maxX = minY = maxY = 0; }

        const m = (this.strokeWidth || 0) / 2 + 2;
        this._glyphs = glyphs;
        this._pts = pts;
        this._ctr = ctr;
        this._total = total;
        this._off = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
        this.width = maxX - minX + 2 * m;
        this.height = maxY - minY + 2 * m;

        if (glyphs.length) {
            const sStart = closed ? s0 + dir * at : 0;
            const sEnd = closed ? s0 + dir * (at + total) : perim;
            const sMid = closed ? s0 + dir * (at + total / 2) : perim / 2;
            const pm = posAt(sMid);
            this._geo = {
                p1: posAt(sStart),
                p2: posAt(sEnd),
                pm: { x: pm.x, y: pm.y },
                tm: { x: dir * pm.tx, y: dir * pm.ty }
            };
        }

        if (absolute) {
            this.angle = 0;
            this.scaleX = this.scaleY = 1;
            this.flipX = this.flipY = false;
            this.left = this._off.x;
            this.top = this._off.y;
            this._cen = { x: this.left, y: this.top };
        } else {
            const target = follow ? new fabric.Point(g.cw / 2 * K, g.ch / 2 * K) : this._target || before;
            if (target) {
                const now = this._curveCenter();
                this.left += target.x - now.x;
                this.top += target.y - now.y;
            }
        }

        this._target = null;
        this.dirty = true;
    },

    setCurveCenter(C) {
        if (this.mode === 'points') {
            const p1 = this.p1, p2 = this.p2;
            const c = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
            const nx = (p2.y - p1.y) / c, ny = -(p2.x - p1.x) / c;
            const u = (C.x - (p1.x + p2.x) / 2) * nx + (C.y - (p1.y + p2.y) / 2) * ny;
            const sgn = Math.sign(this.bend) || 1;
            this.set('bend', clamp(sgn * (Math.hypot(c / 2, u) + sgn * u), -4 * c, 4 * c));
            return;
        }
        if (this.mode === 'ellipse' || this.follow || !this._geo) return;

        const p = arcParams(this.sceneGeo().pm, C, this._total, this.dir === 'in' ? -1 : 1);
        this._target = new fabric.Point(C.x, C.y);
        this.arc = p.arc;
        this.set('startAngle', p.start);
    },

    syncPoints() {
        if (this.mode !== 'points' || !this._cen) return;

        const c = this.getCenterPoint();
        const dx = c.x - this._cen.x, dy = c.y - this._cen.y;
        if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;

        this.p1 = { x: this.p1.x + dx, y: this.p1.y + dy };
        this.p2 = { x: this.p2.x + dx, y: this.p2.y + dy };
        this.initDimensions();
        this.setCoords();
    },

    _render(ctx) {
        if (!this._glyphs) return;

        ctx.font = this._getFontDeclaration();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineJoin = this.strokeLineJoin || 'round';
        ctx.lineWidth = this.strokeWidth || 0;
        ctx.fillStyle = this.fill;
        ctx.strokeStyle = this.stroke;
        const stroke = this.stroke && this.strokeWidth > 0;
        const W = this.width, H = this.height;

        this._glyphs.forEach(g => {
            const gx = g.x - this._off.x, gy = g.y - this._off.y;
            const cs = Math.cos(g.rot), sn = Math.sin(g.rot);
            const toGlyph = (x, y) => {
                const X = x - W / 2 - gx, Y = y - H / 2 - gy;
                return [X * cs + Y * sn, -X * sn + Y * cs];
            };
            ctx.save();
            ctx.translate(gx, gy);
            ctx.rotate(g.rot);
            if (this.fillSpec && this.fillSpec.kind !== 'image')
                ctx.fillStyle = canvasGradient(ctx, this.fillSpec, W, H, toGlyph);
            if (this.strokeSpec) ctx.strokeStyle = canvasGradient(ctx, this.strokeSpec, W, H, toGlyph);
            if (stroke && this.paintFirst === 'stroke') ctx.strokeText(g.c, 0, 0);
            if (this.fill) ctx.fillText(g.c, 0, 0);
            if (stroke && this.paintFirst !== 'stroke') ctx.strokeText(g.c, 0, 0);
            ctx.restore();
        });
    },

    toObject(props) {
        return fabric.util.object.extend(this.callSuper('toObject', props), {
            arc: this.arc, startAngle: this.startAngle, dir: this.dir, follow: this.follow, pad: this.pad,
            mode: this.mode, p1: this.p1, p2: this.p2, bend: this.bend, refId: this.refId
        });
    },

    toSVG(reviver) {
        return this._createBaseSVGMarkup(this._toSVG(), { reviver, noStyle: true });
    },

    _toSVG() {
        const r = v => Math.round(v * 1000) / 1000;
        const esc = c => c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const font = `font-family="'${String(this.fontFamily).replace(/["']/g, '')}'" font-size="${r(this.fontSize)}" font-weight="${this.fontWeight}" font-style="${this.fontStyle}" text-anchor="middle"`;
        const W = this.width, H = this.height;
        let gid = 0;

        const pass = kind => this._glyphs.filter(g => g.c.trim()).map(g => {
            const gx = g.x - this._off.x, gy = g.y - this._off.y, deg = r(g.rot * 180 / Math.PI);
            const spec = kind === 'fill' ? this.fillSpec : this.strokeSpec;
            const solid = kind === 'fill' ? this.fill : this.stroke;
            let defs = '', paint = solid;
            if (spec && spec.kind !== 'image') {
                const id = `cg${this.__svgUid || (this.__svgUid = Math.random().toString(36).slice(2, 7))}_${kind}${++gid}`;
                defs = svgGradient(id, { ...spec }, W, H, `rotate(${-deg}) translate(${r(-gx)} ${r(-gy)})`)
                    .replace(/(x1|x2|cx|fx)="([-\d.]+)"/g, (m, a, v) => `${a}="${r(v - W / 2)}"`)
                    .replace(/(y1|y2|cy|fy)="([-\d.]+)"/g, (m, a, v) => `${a}="${r(v - H / 2)}"`);
                paint = `url(#${id})`;
            }
            const pc = spec && spec.kind !== 'image' ? null : parseColor(solid);
            if (pc) paint = pc.rgb;
            const op = pc && pc.a < 1 ? ` ${kind}-opacity="${r(pc.a)}"` : '';
            const attrs = kind === 'fill'
                ? `fill="${paint}"${op} stroke="none"`
                : `fill="none" stroke="${paint}"${op} stroke-width="${r(this.strokeWidth)}" stroke-linejoin="${this.strokeLineJoin || 'round'}"`;
            return `${defs}<text ${font} ${attrs} transform="translate(${r(gx)} ${r(gy)}) rotate(${deg})">${esc(g.c)}</text>\n`;
        });

        const stroke = this.stroke && this.strokeWidth > 0;
        let parts = pass('fill');
        if (stroke) parts = this.paintFirst === 'stroke' ? [...pass('stroke'), ...parts] : [...parts, ...pass('stroke')];

        return [
            `<g opacity="${this.opacity}"${this.visible === false ? ' visibility="hidden"' : ''}>\n`,
            ...parts,
            '</g>\n'
        ];
    }
});

fabric.CurvedText.fromObject = (object, callback) => fabric.Object._fromObject('CurvedText', object, callback, 'text');

const TEXT_COPY = [
    'fontFamily', 'fontSize', 'fill', 'stroke', 'strokeWidth', 'paintFirst', 'strokeLineJoin',
    'charSpacing', 'fontWeight', 'fontStyle', 'opacity', 'angle', 'name',
    'fillSpec', 'strokeSpec', 'gid', 'masks', 'isMask', 'maskId'
];
