const DEFAULT_PRESET = 'sticker';

const PRESET_TABS = [['merch', 'Merch'], ['print', 'Print'], ['web', 'Web'], ['saved', 'Saved']];

const inch = (w, h, name, id) => ({
    id, cat: 'print', name, opts: { unit: 'in', w: w * 25.4, h: h * 25.4, bleed: 0, safe: 5 }
});
const metric = (w, h, name, id) => ({
    id, cat: 'print', name, opts: { unit: 'mm', w, h, bleed: 0, safe: 5 }
});
const screen = (w, h, name, id) => ({
    id, cat: 'web', name, opts: { unit: 'px', dpi: 72, w: w / 72 * 25.4, h: h / 72 * 25.4, bleed: 0, safe: 0 }
});

/**
 * Canvas presets that ship with the app, by tab. Their options are partial: missing values take the
 * defaults. A preset is a starting point; a design keeps its own copy of the settings.
 */
const BUILTIN_PRESETS = [
    { id: 'blank', cat: 'merch', name: 'Blank', opts: { w: 100, h: 100, bleed: 0, safe: 5 } },
    { id: 'sticker', cat: 'merch', name: 'Sticker', opts: { w: 50, h: 50, bleed: 2, safe: 3 } },
    {
        id: 'pin', cat: 'merch', name: 'Pin',
        opts: { w: 32, h: 32, shape: 'ellipse', clip: true, bleed: 1.5, safe: 2 }
    },
    {
        id: 'tshirt', cat: 'merch', name: 'T-shirt',
        opts: {
            unit: 'cm', w: 280, h: 350, bleed: 0, safe: 10,
            sides: [{ id: 'front', name: 'Front' }, { id: 'back', name: 'Back' }],
            mockup: { kind: 'shirt', color: '#17181b' }
        }
    },
    metric(210, 297, 'A4', 'a4'),
    metric(148, 210, 'A5', 'a5'),
    metric(297, 420, 'A3', 'a3'),
    inch(8.5, 11, 'Letter', 'letter'),
    inch(8.5, 14, 'Legal', 'legal'),
    inch(11, 17, 'Tabloid', 'tabloid'),
    inch(4, 6, 'Postcard', 'postcard'),
    inch(3.5, 2, 'Business card', 'card'),
    screen(1920, 1080, 'Web 1920 × 1080', 'web-hd'),
    screen(1080, 1080, 'Square post', 'web-square'),
    screen(1080, 1920, 'Story', 'web-story')
];

/** Preset ids used before the presets were merged (sticker-50, pin-round-32…) point to the merged preset. */
function presetAlias(id) {
    if (typeof id !== 'string') return null;
    if (id.startsWith('sticker')) return 'sticker';
    if (id.startsWith('pin')) return 'pin';
    return id;
}

function presetById(id) {
    return BUILTIN_PRESETS.find(p => p.id === id) || app.presets.find(p => p.id === id) || null;
}

/** Tab of a preset: its category, or "saved" for the user's own presets. */
function presetCat(p) {
    return p.cat || 'saved';
}

/** A custom preset record: { id, name, opts } with clean options, or null. */
function cleanPreset(r) {
    if (!r || typeof r.id !== 'string' || !r.id || BUILTIN_PRESETS.some(p => p.id === r.id)) return null;
    return { id: r.id, name: String(r.name || 'Preset').slice(0, 60), opts: cleanOpts(r.opts) };
}

function presetRecord(id, name, opts) {
    const o = cleanOpts(JSON.parse(JSON.stringify(opts)));
    o.side = o.sides[0].id;
    return { id, name: String(name || '').trim().slice(0, 60) || 'My preset', opts: o };
}

/** Images a preset needs (its mockup image), as { id: data URL }. */
function presetImages(rec, out = {}) {
    const id = rec.opts.mockup.img;
    if (id && app.imgs[id]) out[id] = app.imgs[id];
    return out;
}

/** Puts images from a saved file or record into app.imgs (only data URLs of images). */
function restoreImages(imgs) {
    Object.entries(imgs || {}).forEach(([id, url]) => {
        if (!app.imgs[id] && typeof url === 'string' && url.startsWith('data:image/')) app.imgs[id] = url;
    });
}

async function storePreset(rec) {
    try {
        await idb('readwrite', s => s.put({ ...rec, imgs: presetImages(rec) }), 'presets');
    } catch (e) {
        toast('Could not save the preset in this browser.', true);
    }
}

/** Saves a new custom preset (in this browser). Returns the record. */
async function addPreset(name, opts) {
    const rec = presetRecord('preset-' + uid(), name, opts);
    app.presets.push(rec);
    app.presets.sort((a, b) => a.name.localeCompare(b.name));
    await storePreset(rec);
    return rec;
}

/** Changes a custom preset. Designs made from it keep their own settings. */
async function updatePreset(id, name, opts) {
    const i = app.presets.findIndex(p => p.id === id);
    if (i < 0) return null;

    const rec = presetRecord(id, name, opts);
    app.presets[i] = rec;
    app.presets.sort((a, b) => a.name.localeCompare(b.name));
    await storePreset(rec);
    return rec;
}

async function deletePreset(id) {
    app.presets = app.presets.filter(p => p.id !== id);
    try { await idb('readwrite', s => s.delete(id), 'presets'); } catch (e) {}
}

async function loadPresets() {
    try {
        const list = await idb('readonly', s => s.getAll(), 'presets');
        (list || []).forEach(r => restoreImages(r.imgs));
        app.presets = (list || []).map(cleanPreset).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
    } catch (e) {}
}

/** Presets file: { format, version, presets: [{ id, name, opts }], images: { id: data URL } }. */
function presetsFileData(list) {
    const images = {};
    list.forEach(p => presetImages(p, images));
    return {
        format: APP.id + '-presets',
        version: 1,
        presets: list.map(p => ({ id: p.id, name: p.name, opts: p.opts })),
        images
    };
}

/** Clean preset records from a presets file, with their images loaded. Throws when it isn't one. */
function readPresetsFile(data) {
    if (!data || data.format !== APP.id + '-presets' || !Array.isArray(data.presets)) throw new Error('not presets');
    restoreImages(data.images);
    return data.presets.map(cleanPreset).filter(Boolean);
}

/** Adds preset records to this browser; records whose id exists replace it only with replace. */
async function importPresets(list, replace) {
    let n = 0;
    for (const rec of list) {
        const i = app.presets.findIndex(p => p.id === rec.id);
        if (i >= 0 && !replace) continue;
        if (i >= 0) app.presets[i] = rec;
        else app.presets.push(rec);
        await storePreset(rec);
        n++;
    }
    app.presets.sort((a, b) => a.name.localeCompare(b.name));
    return n;
}

/** Full canvas options of a preset (a fresh copy). */
function presetOpts(p) {
    return cleanOpts(JSON.parse(JSON.stringify(p ? p.opts : {})));
}
