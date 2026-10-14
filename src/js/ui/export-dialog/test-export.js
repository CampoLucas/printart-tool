/**
 * Renders the chosen export for real and reports the true output size, any item drawn from a
 * cache, and any image whose source has fewer pixels than the export needs.
 */
async function testExport() {
    const kind = $('xFmt').value;
    const vector = kind === 'svg' || kind === 'pdf';
    const opts = exportOpts();
    const out = $('xTestOut');
    const lines = [];
    const show = () => {
        out.textContent = '';
        lines.forEach(([t, c]) => {
            const li = document.createElement('li');
            li.textContent = t;
            if (c) li.className = c;
            out.appendChild(li);
        });
    };

    $('xTest').disabled = true;
    lines.push(['Testing the export…', 'note']);
    show();

    const cached = new Set();
    const base = fabric.Object.prototype.drawCacheOnCanvas;
    fabric.Object.prototype.drawCacheOnCanvas = function (ctx) {
        if (fabric.__exportDraw) cached.add(this.name || this.type);
        return base.call(this, ctx);
    };
    lines.length = 0;

    try {
        const st = await sizeStatus(kind, opts);
        if (st.blocked) {
            lines.push([st.msg, 'bad']);
            return;
        }

        let size, note = '';
        if (vector) {
            app.notes = [];
            const { svg, region } = await buildSvg(opts, kind === 'pdf' || opts.text === 'image', kind === 'pdf');
            app.notes.forEach(t => lines.push([t, 'note']));
            const urls = [...svg.matchAll(/xlink:href="(data:image\/[^"]+)"/g)].map(m => m[1]);
            const dims = (await Promise.all(urls.map(pngSize))).filter(Boolean);
            size = [region.pw, region.ph];
            note = dims.length
                ? `Embedded bitmaps: ${dims.length}, largest ${Math.max(...dims.map(d => d[0]))} × ${Math.max(...dims.map(d => d[1]))} px.`
                : 'No embedded bitmaps. Everything is vector.';
        } else if (st.mode === 'single' && st.pw * st.ph <= 25e6) {
            const { canvas } = await renderRaster(opts);
            const blob = await toBlob(canvas, kind === 'png' ? 'image/png' : 'image/jpeg', opts.quality);
            const bmp = await createImageBitmap(blob);
            size = [bmp.width, bmp.height];
            bmp.close();
            canvas.width = 0;
        } else {
            const sc = await prepareClone();
            try {
                const J = exportJob(sc, opts);
                const tw = Math.min(TILE, J.pw), th = Math.min(TILE, J.ph);
                renderOutTile(J, 0, 0, tw, th);
                size = [J.pw, J.ph];
                note = `This size is too large to render in full here, so one ${tw} × ${th} px tile was drawn for the check.`;
            } finally {
                sc.dispose();
            }
        }

        const want = vector ? exportRegion(opts, opts.dpi) : exportRegion(opts);
        const match = size[0] === want.pw && size[1] === want.ph;
        lines.push([
            `Real output size: ${size[0]} × ${size[1]} px${match ? '' : ` (expected ${want.pw} × ${want.ph})`}.`,
            match ? 'ok' : 'bad'
        ]);
        if (note) lines.push([note, 'note']);
        lines.push(cached.size
            ? [`Drawn from a cached bitmap, not vector data: ${[...cached].join(', ')}.`, 'bad']
            : ['No item was drawn from a cache. Text, shapes, masks and outlines were drawn at the export resolution.', 'ok']);

        const rows = imageRows(opts, vector);
        rows.forEach(r => lines.push([
            r.low
                ? `${r.name}: source ${r.w} × ${r.h} px, needs ${r.needW} × ${r.needH} px. Drawn from a lower-resolution source, so it is enlarged and soft.`
                : `${r.name}: source ${r.w} × ${r.h} px, needs ${r.needW} × ${r.needH} px. Full resolution.`,
            r.low ? 'bad' : 'ok'
        ]));
        if (!rows.length) lines.push(['No bitmap items in this design.', 'note']);
    } catch (e) {
        lines.push([`The test failed: ${e && e.message ? e.message : 'the browser ran out of memory. Lower the size.'}`, 'bad']);
    } finally {
        fabric.Object.prototype.drawCacheOnCanvas = base;
        $('xTest').disabled = false;
        show();
    }
}
