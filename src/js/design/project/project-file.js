function packSides(d) {
    return Object.fromEntries(Object.entries(d.sides).map(([k, s]) => [k, s ? JSON.parse(s) : null]));
}

function usedImages(designs, used = {}) {
    const take = i => { if (i && app.imgs[i]) used[i] = app.imgs[i]; };
    const content = c => walkContent(c, o => { if (o.type === 'image') take(o.imgId); take(o.fillSpec && o.fillSpec.imgId); });

    designs.forEach(d => {
        Object.values(d.sides).forEach(x => {
            if (!x) return;
            x.objects.forEach(o => { take(o.imgId); take(o.fillSpec && o.fillSpec.imgId); });
            forEachEntry(x, en => content(en.content));
        });
        Object.values(d.maskLib || {}).forEach(r => content(r.content));
        take(d.opts && d.opts.mockup && d.opts.mockup.img);
    });

    return used;
}

function bundle() {
    const designs = app.designs.map(d => ({
        id: d.id, name: d.name, preset: d.preset, updated: d.updated, opts: d.opts, sides: packSides(d),
        maskLib: d.maskLib || {}
    }));
    return { format: APP.id, version: 2, currentId: app.cur ? app.cur.id : null, designs, imgs: usedImages(designs) };
}

/** Adds a saved design to the list. Designs saved with the old products are converted first. */
function ingestDesign(x) {
    const old = x.product ? migrateProduct(x) : null;
    const d = newDesign(null, String(x.name || 'Design').slice(0, 60));
    d.id = x.id && !app.designs.some(e => e.id === x.id) ? String(x.id) : uid();
    d.preset = old ? old.preset : presetAlias(x.preset);
    d.opts = cleanOpts(old ? old.opts : x.opts);
    d.sides = Object.fromEntries(d.opts.sides.map(s => [s.id, null]));
    d.updated = Number(x.updated) || Date.now();
    d.maskLib = cleanLib(x.maskLib);

    Object.keys(d.sides).forEach(s => {
        const side = x.sides && x.sides[s];
        if (side && Array.isArray(side.objects)) {
            side.objects = side.objects.filter(o =>
                o.type !== 'image' ||
                (typeof o.src === 'string' && (o.src.startsWith('img:') || o.src.startsWith('data:image/')))
            );
            d.sides[s] = JSON.stringify(internSide(side));
        }
    });

    app.designs.push(d);
    return d;
}

function ingest(b) {
    if (!b || b.format !== APP.id || !Array.isArray(b.designs)) throw new Error('not a project');

    Object.keys(b.imgs || {}).forEach(id => {
        if (typeof b.imgs[id] === 'string' && b.imgs[id].startsWith('data:image/')) app.imgs[id] = b.imgs[id];
    });

    return b.designs.map(ingestDesign);
}

const IMG_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/webp': 'webp', 'image/gif': 'gif' };

function dataUrlBytes(url) {
    const i = url.indexOf(',');
    const head = url.slice(5, i), body = url.slice(i + 1);
    const mime = head.split(';')[0];
    if (!head.endsWith(';base64')) return { mime, bytes: new TextEncoder().encode(decodeURIComponent(body)) };

    const bin = atob(body), bytes = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    return { mime, bytes };
}

function bytesDataUrl(bytes, mime) {
    let bin = '';
    for (let j = 0; j < bytes.length; j += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(j, j + 0x8000));
    return `data:${mime};base64,${btoa(bin)}`;
}

/** Linked masks a design uses or keeps in its own library, with the scope each one has here. */
function designLinkedMasks(d, sides) {
    const ids = new Set(Object.keys(d.maskLib || {}));
    Object.values(sides).forEach(s => forEachEntry(s, en => { if (en.link) ids.add(en.link); }));

    const out = [];
    ids.forEach(id => {
        const loc = d.maskLib && d.maskLib[id], glob = app.maskLib.global[id];
        const rec = loc || glob;
        if (rec) out.push({ id, name: rec.name, scope: loc ? 'local' : 'global', content: rec.content, rel: rec.rel });
    });

    return out;
}

/**
 * Files of a single-design project zip: pretty `data.json` plus `images/<id>.<ext>`. Version 3 adds
 * the linked masks the design uses; version 4 replaces the product with canvas options and a preset,
 * and carries the design's custom preset (or null for a built-in one).
 */
function designFiles(d) {
    const sides = packSides(d);
    const design = { id: d.id, name: d.name, preset: d.preset, updated: d.updated, opts: d.opts, sides };
    const linkedMasks = designLinkedMasks(d, sides);

    const p = presetById(d.preset);
    const preset = p && !p.cat ? { id: p.id, name: p.name, opts: p.opts } : null;

    const files = {}, images = {};
    const used = usedImages([design]);
    linkedMasks.forEach(m => contentImages(m.content, used));
    if (preset) presetImages(preset, used);
    Object.entries(used).forEach(([id, url]) => {
        const { mime, bytes } = dataUrlBytes(url);
        const path = `images/${id}.${IMG_EXT[mime] || 'bin'}`;
        images[id] = path;
        files[path] = [bytes, { level: 0 }];
    });

    const data = { format: APP.id, version: 4, design, preset, linkedMasks, images };
    files['data.json'] = new TextEncoder().encode(JSON.stringify(data, null, 2));
    return files;
}

/** Reads a design zip: loads its images and returns its data.json (versions 2 to 4). */
function readDesignFile(files) {
    const data = JSON.parse(new TextDecoder().decode(files['data.json']));
    if (!data || data.format !== APP.id || !data.design) throw new Error('not a design');

    const mimes = Object.fromEntries(Object.entries(IMG_EXT).map(([m, e]) => [e, m]));
    Object.entries(data.images || {}).forEach(([id, path]) => {
        const mime = mimes[String(path).split('.').pop().toLowerCase()];
        if (mime && files[path]) app.imgs[id] = bytesDataUrl(files[path], mime);
    });

    data.linkedMasks = (Array.isArray(data.linkedMasks) ? data.linkedMasks : [])
        .map(m => { const r = cleanLibRec(m); return r && { ...r, scope: m.scope === 'global' ? 'global' : 'local' }; })
        .filter(Boolean);
    data.preset = cleanPreset(data.preset);

    return data;
}
