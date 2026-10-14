async function cloneForExport(o) {
    const c = await new Promise(res => o.clone(res, EXTRA_PROPS));
    noCache(c);
    if (c.type === 'curved-text') {
        c._glyphs = o._glyphs;
        c._off = o._off;
        c.width = o.width;
        c.height = o.height;
        c.set({ left: o.left, top: o.top, angle: o.angle, scaleX: o.scaleX, scaleY: o.scaleY });
        c.initDimensions = () => {};
    }
    return c;
}

const r3 = v => Math.round(v * 1000) / 1000;

async function toneShape(o, tone) {
    const c = await cloneForExport(o);
    c.set({ shadow: null, visible: true });
    c.masks = [];
    c.gid = null;
    c.isMask = false;

    ['fill', 'stroke'].forEach(k => {
        const spec = o[k + 'Spec'];
        if (spec && spec.kind !== 'image') {
            setObjPaint(c, k, { ...cloneSpec(spec), stops: spec.stops.map(t => ({ ...t, c: tone })) });
            return;
        }
        const pc = typeof o[k] === 'string' ? parseColor(o[k]) : null;
        if (pc) c.set(k, solidStr(tone, pc.a));
    });

    return c;
}

/**
 * Turns masks, group opacity and image fills into SVG. Where it can, masks stay vector (clip paths,
 * or SVG masks built from white and black shapes). Anything that cannot be expressed becomes a
 * bitmap at the export DPI, and a note says so.
 */
async function svgEffects(sc, region, opts, forPdf, notes) {
    const dpi = opts.dpi;
    const defs = [];
    const plan = new Map();
    let n = 0;
    const box = `maskUnits="userSpaceOnUse" x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}"`;
    const visibleLeaves = s => leavesOf(sc, s).filter(l => l.visible !== false && !flowOf(sc, l, s).hidden);

    const exprLeaf = l => isShape(l) && !imgFill(l) && !activeMasks(sc, l).length;
    const expr = s => {
        if (!isNode(s)) return exprLeaf(s);
        if (activeMasks(sc, s).length) return false;
        return visibleLeaves(s).every(l => {
            if (l.isMask) return true;
            const f = flowOf(sc, l, s);
            return !f.node && exprLeaf(l);
        });
    };
    const opaque = l => {
        const pc = typeof l.fill === 'string' ? parseColor(l.fill) : null;
        return !l.fillSpec && !!pc && pc.a === 1 &&
            (l.opacity == null || l.opacity === 1) &&
            !(l.stroke && l.strokeWidth > 0);
    };
    const simple = s => expr(s) && (isNode(s)
        ? (s.opacity == null || s.opacity >= 1) && visibleLeaves(s).every(l => l.isMask || opaque(l))
        : opaque(s));
    const shapesOf = s => (isNode(s) ? visibleLeaves(s).filter(l => !l.isMask) : [s]);

    const raster = async (e, mode) => {
        sc.__solo = e;
        sc.__soloMode = mode;
        try {
            return artRaster(sc, region, dpi).toDataURL('image/png');
        } finally {
            sc.__solo = null;
            sc.__soloMode = null;
        }
    };

    /** One SVG luminance mask per entry (background value first, then the shape); several masks nest, so they multiply. */
    const vectorMasks = async ms => {
        const ids = [];
        for (const { en, s } of ms) {
            const id = `mk${++n}`;
            const bg = maskBg(s);
            const under = !(bg > 0) ? ''
                : en.alpha
                    ? `<rect x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}" fill="#ffffff" fill-opacity="${r3(bg)}"/>`
                    : `<rect x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}" fill="${grayOf(bg)}"/>`;
            const shape = en.alpha ? await toneShape(s, '#ffffff') : await cloneForExport(s);
            defs.push(`<mask id="${id}" ${box}>${under}${shape.toSVG()}</mask>`);
            ids.push(id);
        }
        return ids;
    };

    const rasterMask = async e => {
        const id = `mk${++n}`;
        defs.push(`<mask id="${id}" ${box}><image x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}" preserveAspectRatio="none" xlink:href="${await raster(e, 'mask')}"/></mask>`);
        return id;
    };

    const imageFillMarkup = async o => {
        const spec = o.fillSpec;
        const el = await loadImgEl(spec.imgId);
        if (!el || !isShape(o) || spec.fit === 'tile') return null;

        const clip = await toneShape(o, '#000000');
        clip.set({ stroke: null, strokeWidth: 0, fill: '#000000', opacity: 1, fillSpec: null, strokeSpec: null });
        const id = `ifc${++n}`;
        defs.push(`<clipPath id="${id}">${clip.toClipPathSVG()}</clipPath>`);

        const m = o.calcTransformMatrix();
        const pm = fabric.util.multiplyTransformMatrices(m, imageMatrix(spec, o, el));
        const op = r3((o.opacity == null ? 1 : o.opacity) * (spec.alpha == null ? 1 : spec.alpha));
        let out = `<g clip-path="url(#${id})" opacity="${op}"><image x="${-el.naturalWidth / 2}" y="${-el.naturalHeight / 2}" width="${el.naturalWidth}" height="${el.naturalHeight}" preserveAspectRatio="none" transform="matrix(${pm.map(v => Math.round(v * 1e6) / 1e6).join(' ')})" xlink:href="${app.imgs[spec.imgId]}"/></g>`;
        if (o.stroke && o.strokeWidth > 0) {
            const st = await cloneForExport(o);
            st.set({ fill: null, fillSpec: null, masks: [], gid: null, isMask: false });
            out += st.toSVG();
        }

        return out;
    };

    const flatMarkup = async e => `<image x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}" preserveAspectRatio="none" xlink:href="${await raster(e, null)}"/>`;

    const ents = sc.getObjects().filter(o => o.name !== '__bg').concat(Object.values(groupsOf(sc)));
    for (const e of ents) {
        if (e.isMask) continue;

        const ms = activeMasks(sc, e);
        const node = isNode(e);
        const op = node && e.opacity != null && e.opacity < 1 ? `<g opacity="${r3(e.opacity)}">` : '';
        let p = null;

        if (!node && imgFill(e)) {
            const m = await imageFillMarkup(e);
            if (m == null) {
                plan.set(e, { flat: await flatMarkup(e) });
                notes.push(`${entName(e)}: its image fill is ${isShape(e) ? 'tiled' : 'on text'}, so it was drawn as a bitmap at ${dpi} DPI. Image fills that are not tiled on a shape stay vector.`);
                continue;
            }
            p = { inner: m };
        }

        if (ms.length) {
            const why = [];
            if (ms.some(({ s }) => s.__scene)) why.push('a mask made of several items, groups or masks of its own');
            if (ms.some(({ en }) => en.inv)) why.push('an inverted mask');
            if (ms.some(({ en, s }) => en.alpha && !s.__scene && !exprLeaf(s))) why.push('an alpha mask made of an image or text');
            const chained = e.maskOp === 'chain' && ms.length > 1;
            if (chained) why.push('the Chain mask operation');
            const white = s => typeof s.fill === 'string' && (parseColor(s.fill) || {}).rgb === '#ffffff';
            const clipOk = !chained && ms.every(({ en, s }) => !en.inv && !s.__scene && !maskBg(s) && simple(s) && (en.alpha || white(s)));
            const pdfMasks = forPdf && app.exp.pdfMasks;

            if (clipOk) {
                let open = op;
                for (const { s } of ms) {
                    const id = `cp${++n}`;
                    let body = '';
                    for (const l of shapesOf(s)) {
                        const c = await cloneForExport(l);
                        c.set({ masks: [], gid: null, isMask: false, absolutePositioned: false });
                        body += c.toClipPathSVG();
                    }
                    defs.push(`<clipPath id="${id}">${body}</clipPath>`);
                    open += `<g clip-path="url(#${id})">`;
                }
                p = { ...(p || {}), open, close: '</g>'.repeat(ms.length) + (op ? '</g>' : '') };
            } else if (forPdf && !pdfMasks) {
                notes.push(`${entName(e)}: drawn as a bitmap in the PDF at ${dpi} DPI. PDF only keeps plain white solid-shape masks as vector, and this item uses ${why.length ? why.join(' and ') : 'gray values, a background value or several shapes'}. The SVG export keeps these masks as vectors where it can.`);
                p = { flat: await flatMarkup(e) };
            } else {
                let ids;
                if (!why.length) {
                    ids = await vectorMasks(ms);
                    if (forPdf) notes.push(`${entName(e)}: its mask is written as a PDF soft mask (experimental). Check it in your PDF viewer.`);
                } else {
                    ids = [await rasterMask(e)];
                    notes.push(`${entName(e)}: its mask is a bitmap in the ${forPdf ? 'PDF' : 'SVG'} at ${dpi} DPI, because it uses ${why.join(' and ')}, which cannot be kept as a vector mask.`);
                }
                p = {
                    ...(p || {}),
                    open: op + ids.map(id => `<g mask="url(#${id})">`).join(''),
                    close: '</g>'.repeat(ids.length) + (op ? '</g>' : '')
                };
            }
        } else if (op && !p) {
            p = { open: op, close: '</g>' };
        }

        if (p) plan.set(e, p);
    }

    const leafStr = o => {
        if (o.visible === false) return '';
        const p = plan.get(o);
        if (p && p.flat) return p.flat;
        const base = p && p.inner != null ? p.inner : Object.getPrototypeOf(o).toSVG.call(o);
        return p && p.open ? p.open + base + p.close : base;
    };
    const nodeStr = nd => {
        const p = plan.get(nd);
        if (p && p.flat) return p.flat;
        const inner = leavesOf(sc, nd).map(l => flowStr(l, nd)).join('');
        return p && p.open ? p.open + inner + p.close : inner;
    };
    const flowStr = (o, root) => {
        const f = flowOf(sc, o, root);
        if (f.hidden) return '';
        if (f.node) return leavesOf(sc, f.node)[0] === o ? nodeStr(f.node) : '';
        if (o.isMask) return '';
        return leafStr(o);
    };

    sc.getObjects().forEach(o => {
        if (o.name === '__bg') return;
        o.toSVG = function () { return flowStr(o, null); };
    });

    return defs.join('');
}
