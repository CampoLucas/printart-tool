const imgEls = {};

function loadImgEl(id) {
    const url = app.imgs[id];
    if (!url) return Promise.resolve(null);

    const hit = imgEls[id];
    if (hit && hit.url === url) return hit.p;

    const ent = { url, el: null };
    ent.p = new Promise(res => {
        const el = new Image();
        el.onload = () => { ent.el = el; res(el); };
        el.onerror = () => res(null);
        el.src = url;
    });
    imgEls[id] = ent;

    return ent.p;
}

function readyImg(id) {
    const h = imgEls[id];
    return h && h.el && h.url === app.imgs[id] ? h.el : null;
}

function preloadFills(c) {
    return Promise.all(c.getObjects().filter(imgFill).map(o => loadImgEl(o.fillSpec.imgId)));
}

/**
 * Maps the fill image (centered, in its own pixels) into the shape's local space, from the fit mode
 * plus the user's offset, scale and rotation.
 */
function imageMatrix(spec, o, el) {
    const w = o.width, h = o.height, iw = el.naturalWidth, ih = el.naturalHeight;
    const fit = Math.min(w / iw, h / ih);

    let bx, by;
    if (spec.fit === 'stretch') { bx = w / iw; by = h / ih; }
    else if (spec.fit === 'fit') bx = by = fit;
    else if (spec.fit === 'tile') bx = by = fit / 2;
    else bx = by = Math.max(w / iw, h / ih);

    const rot = (spec.rot || 0) * Math.PI / 180;
    const sx = bx * (spec.sx == null ? 1 : spec.sx), sy = by * (spec.sy == null ? 1 : spec.sy);
    const cos = Math.cos(rot), sin = Math.sin(rot);

    return [cos * sx, sin * sx, -sin * sy, cos * sy, spec.cx || 0, spec.cy || 0];
}

/**
 * Draws a shape or text whose fill is an image: the shape gives the clip, the image is placed
 * inside it, then alpha, opacity and shadow apply to the result and the outline goes on top.
 */
function renderImageFill(o, ctx, vt, lvl) {
    const spec = o.fillSpec;
    const el = readyImg(spec.imgId);
    if (!el) loadImgEl(spec.imgId).then(() => { if (o.canvas) o.canvas.requestRenderAll(); });

    const keep = { fill: o.fill, stroke: o.stroke, opacity: o.opacity, shadow: o.shadow, cache: o.objectCaching };
    try {
        o.objectCaching = false;
        o.shadow = null;

        if (el) {
            o.fill = '#000000';
            o.stroke = null;
            o.opacity = 1;
            const S = scr(lvl, 0, vt);
            baseObjRender.call(o, S);

            S.save();
            S.globalCompositeOperation = 'source-in';
            S.transform(...o.calcOwnMatrix());
            const m = imageMatrix(spec, o, el);
            if (spec.fit === 'tile') {
                const pat = S.createPattern(el, 'repeat');
                pat.setTransform(new DOMMatrix(m).translateSelf(-el.naturalWidth / 2, -el.naturalHeight / 2));
                S.fillStyle = pat;
                const pad = (keep.stroke ? o.strokeWidth || 0 : 0) + 4;
                S.fillRect(-o.width / 2 - pad, -o.height / 2 - pad, o.width + pad * 2, o.height + pad * 2);
            } else {
                S.transform(...m);
                S.drawImage(el, -el.naturalWidth / 2, -el.naturalHeight / 2);
            }
            S.restore();

            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha *= (keep.opacity == null ? 1 : keep.opacity) * (spec.alpha == null ? 1 : spec.alpha);
            if (o.globalCompositeOperation) ctx.globalCompositeOperation = o.globalCompositeOperation;
            const sh = keep.shadow;
            if (sh && sh.color) {
                const k = Math.hypot(vt.a, vt.b), sc = o.getObjectScaling();
                ctx.shadowColor = sh.color;
                ctx.shadowBlur = sh.blur * k * (sc.scaleX + sc.scaleY) / 2;
                ctx.shadowOffsetX = sh.offsetX * k * sc.scaleX;
                ctx.shadowOffsetY = sh.offsetY * k * sc.scaleY;
            }
            ctx.drawImage(S.canvas, 0, 0);
            ctx.restore();
        }

        if (keep.stroke && o.strokeWidth > 0) {
            o.fill = null;
            o.stroke = keep.stroke;
            o.opacity = keep.opacity;
            baseObjRender.call(o, ctx);
        }
    } finally {
        o.fill = keep.fill;
        o.stroke = keep.stroke;
        o.opacity = keep.opacity;
        o.shadow = keep.shadow;
        o.objectCaching = keep.cache;
    }
}

function resetImagePlacement(spec) {
    Object.assign(spec, { cx: 0, cy: 0, sx: 1, sy: 1, rot: 0 });
    return spec;
}
