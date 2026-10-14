/**
 * Builds the SVG markup. Shapes and (optionally) text stay vector; outlines, die-cut borders and
 * image-mode text are bitmaps at the chosen DPI.
 */
async function buildSvg(opts, textAsImage, forPdf) {
    const g = geo(app.cur);
    const sc = await prepareClone();
    const region = exportRegion(opts, opts.dpi);
    const mult = opts.dpi / 300;

    let under = '';
    if (g.diecut) {
        const halo = dilate(artRaster(sc, region, opts.dpi), g.border * opts.dpi / 25.4, '#ffffff', 96);
        under = `<image x="${region.x}" y="${region.y}" width="${region.w}" height="${region.h}" xlink:href="${halo.toDataURL('image/png')}"/>`;
    }
    bakeOutlines(sc, mult);

    if (textAsImage) {
        for (const t of sc.getObjects().filter(o => isText(o) && !o.isMask)) {
            const r = t.getBoundingRect(true, true);
            const url = t.toDataURL({ multiplier: mult, enableRetinaScaling: false });
            const img = await new Promise(res => fabric.Image.fromURL(url, res));
            img.gid = t.gid;
            noCache(img);
            img.set({
                originX: 'left', originY: 'top',
                left: r.left, top: r.top,
                scaleX: r.width / img.width, scaleY: r.height / img.height
            });
            img.masks = rebaseMasks(sc, t.masks, leafFrame(t), leafFrame(img));
            sc.insertAt(img, sc.getObjects().indexOf(t), false);
            sc.remove(t);
        }
    }

    if (forPdf) {
        for (const o of sc.getObjects().filter(k => k.strokeSpec && k.strokeWidth > 0 && !k.isMask)) {
            const t = new fabric.StaticCanvas(null, {
                width: sc.width,
                height: sc.height,
                enableRetinaScaling: false,
                renderOnAddRemove: false
            });
            const c = await cloneForExport(o);
            c.set({ masks: [], gid: null, isMask: false, fill: null, fillSpec: null });
            t.add(c);
            const flat = artRaster(t, region, opts.dpi);
            t.dispose();

            const img = new fabric.Image(flat, {
                originX: 'center', originY: 'center',
                left: region.x + region.w / 2, top: region.y + region.h / 2,
                scaleX: region.w / flat.width, scaleY: region.h / flat.height,
                objectCaching: false
            });
            img.gid = o.gid;
            img.masks = rebaseMasks(sc, o.masks, leafFrame(o), leafFrame(img));
            noCache(img);

            const at = sc.getObjects().indexOf(o);
            sc.insertAt(img, o.paintFirst === 'stroke' ? at : at + 1, false);
            o.set({ stroke: null, strokeSpec: null, strokeWidth: 0 });
        }
    }

    await materializeMasks(sc);
    const maskDefs = await svgEffects(sc, region, opts, forPdf, app.notes);
    let svg = sc.toSVG({
        width: `${fmt(region.w / K)}mm`,
        height: `${fmt(region.h / K)}mm`,
        viewBox: { x: region.x, y: region.y, width: region.w, height: region.h }
    });

    let open = under;
    let close = '';
    let defs = maskDefs;
    if (g.clip && !region.full) {
        defs += `<clipPath id="cutshape"><path d="${shapeD(g.margin, g.margin, g.w, g.h, g.shape, K)}"/></clipPath>`;
        open += '<g clip-path="url(#cutshape)">';
        close = '</g>';
    }
    svg = svg.replace('</defs>', defs + '</defs>' + open);
    const end = svg.lastIndexOf('</svg>');
    svg = svg.slice(0, end) + close + svg.slice(end);

    sc.dispose();
    return { svg, region };
}

async function renderSvg(opts) {
    const { svg } = await buildSvg(opts, opts.text === 'image');
    return new Blob([svg], { type: 'image/svg+xml' });
}

/** PDF page in mm. Tries a vector PDF through svg2pdf and falls back to one raster page. */
async function renderPdf(opts) {
    const { jsPDF } = window.jspdf;
    const region = exportRegion(opts, opts.dpi);
    const w = region.mm.w, h = region.mm.h;
    const make = () => new jsPDF({
        unit: 'mm',
        format: [w, h],
        orientation: w > h ? 'landscape' : 'portrait',
        compress: true
    });
    const toPdf = window.svg2pdf && (window.svg2pdf.svg2pdf || window.svg2pdf);

    let doc = make();
    let vector = false;
    if (typeof toPdf === 'function') {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:-99999px;top:0;width:1px;height:1px;overflow:hidden';
        try {
            const { svg } = await buildSvg(opts, true, true);
            host.innerHTML = svg.slice(svg.indexOf('<svg'));
            document.body.appendChild(host);
            await toPdf(host.firstElementChild, doc, { x: 0, y: 0, width: w, height: h });
            vector = true;
        } catch (e) {
            doc = make();
        } finally {
            host.remove();
        }
    }

    if (!vector) {
        const { canvas } = await renderRaster(opts);
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, w, h, undefined, 'FAST');
    }

    doc.setProperties({
        title: `${APP.name} ${app.cur.name}`,
        subject: `${fmt(w)} x ${fmt(h)} mm, ${vector ? 'vector artwork' : opts.dpi + ' DPI artwork'}`
    });
    return doc.output('blob');
}
