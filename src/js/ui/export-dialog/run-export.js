async function saveFile(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(`Saved ${name}`);
}

async function doExport(kind) {
    const btns = document.querySelectorAll('[data-x], #cutLine');
    btns.forEach(b => { b.disabled = true; });
    const opts = exportOpts();
    app.notes = [];

    try {
        const st = await sizeStatus(kind, opts);
        if (st.blocked) {
            toast(st.msg, true);
            return;
        }

        toast(`Rendering ${kind.toUpperCase()}…`);
        let blob;
        if (kind === 'png') {
            if (st.mode === 'tiles') {
                blob = await renderPngTiled(opts);
            } else {
                const { canvas } = await renderRaster(opts);
                blob = new Blob(
                    [pngWithDpi(new Uint8Array(await (await toBlob(canvas, 'image/png')).arrayBuffer()), opts.dpi, opts.dpiY)],
                    { type: 'image/png' }
                );
                canvas.width = 0;
            }
        } else if (kind === 'jpg') {
            const { canvas } = await renderRaster(opts);
            const x = canvas.getContext('2d');
            x.globalCompositeOperation = 'destination-over';
            x.fillStyle = opts.jbg || '#ffffff';
            x.fillRect(0, 0, canvas.width, canvas.height);
            blob = new Blob(
                [jpgWithDpi(new Uint8Array(await (await toBlob(canvas, 'image/jpeg', opts.quality)).arrayBuffer()), opts.dpi, opts.dpiY)],
                { type: 'image/jpeg' }
            );
            canvas.width = 0;
        } else if (kind === 'svg') {
            blob = await renderSvg(opts);
        } else {
            blob = await renderPdf(opts);
        }

        await saveFile(fileName(kind), blob);
        if (app.notes.length) toast(`Saved ${fileName(kind)}. ${app.notes.join(' ')}`);
    } catch (e) {
        const why = e && e.message && e.message !== 'canvas' && !/encode failed/.test(e.message)
            ? `: ${e.message}`
            : '. The browser ran out of memory or canvas space. Lower the size.';
        toast(`Export failed${why}`, true);
    } finally {
        freeScratch();
        btns.forEach(b => { b.disabled = false; });
        syncOptUI();
    }
}

async function exportCutLine() {
    await saveFile(fileName('svg').replace('.svg', '-cutline.svg'), new Blob([cutLineSvg()], { type: 'image/svg+xml' }));
}
