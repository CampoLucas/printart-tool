const readFile = (f, as) => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    as === 'text' ? r.readAsText(f) : r.readAsDataURL(f);
});

function loadImageEl(url) {
    return new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = rej;
        im.src = url;
    });
}

async function addFile(f) {
    const g = geo(app.cur);
    const fit = Math.min(g.w, g.h) * 0.6 * K;
    const isSvg = f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
    const label = f.name.replace(/\.[^.]+$/, '') || 'Image';

    if (isSvg) {
        const text = await readFile(f, 'text');
        const grp = await new Promise((res, rej) => {
            fabric.loadSVGFromString(text, (objs, opts) => {
                if (!objs || !objs.length) return rej(new Error('empty'));
                res(fabric.util.groupSVGElements(objs, opts));
            });
        });
        const sc = fit / Math.max(grp.width, grp.height);
        grp.set({ scaleX: sc, scaleY: sc });
        addObject(grp, label);
        return;
    }

    const url = await readFile(f, 'url');
    const id = uid();
    app.imgs[id] = url;

    const img = await new Promise(res => fabric.Image.fromURL(url, res));
    img.imgId = id;
    const sc = Math.min(fit / Math.max(img.width, img.height), 1);
    img.set({ scaleX: sc, scaleY: sc });

    addObject(img, label);
}

/**
 * Swaps the picture of an image item. The new picture keeps its proportions and fits inside the old
 * box around the same center; plain masks keep their place on the canvas.
 */
async function replaceImage(o, f) {
    if (!/^image\/(png|jpeg)$/.test(f.type) && !/\.(png|jpe?g)$/i.test(f.name)) {
        toast(`${f.name} is not a PNG or JPG file.`, true);
        return false;
    }

    const c = app.cv;
    const url = await readFile(f, 'url');
    const el = await loadImageEl(url).catch(() => null);
    if (!el) {
        toast(`Could not read ${f.name} as an image.`, true);
        return false;
    }

    let id = Object.keys(app.imgs).find(i => app.imgs[i] === url);
    if (!id) { id = uid(); app.imgs[id] = url; }

    const keep = (o.masks || []).filter(en => en.rel && !en.src && !en.link && !en.lockTransform)
        .map(en => ({ en, world: mmul(frameOf(c, o), en.rel) }));
    const ow = o.getScaledWidth(), oh = o.getScaledHeight();
    const center = o.getCenterPoint();

    o.setElement(el);
    o.imgId = id;
    const sc = Math.min(ow / el.naturalWidth, oh / el.naturalHeight);
    o.set({ scaleX: sc, scaleY: sc });
    o.setPositionByOrigin(center, 'center', 'center');
    o.setCoords();
    o.dirty = true;

    keep.forEach(({ en, world }) => { en.rel = mmul(minv(frameOf(c, o)), world); });

    c.requestRenderAll();
    queueCommit();
    return true;
}

async function addFiles(files) {
    for (const f of files) {
        if (!/^image\/(png|jpeg|svg\+xml)$/.test(f.type) && !/\.(png|jpe?g|svg)$/i.test(f.name)) {
            toast(`${f.name} is not a PNG, JPG or SVG file.`, true);
            continue;
        }
        try { await addFile(f); } catch (e) { toast(`Could not import ${f.name}.`, true); }
    }
}
