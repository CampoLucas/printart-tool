/**
 * New design dialog state. mode: 'grid' (preset cards), 'design' (settings of the selected preset for
 * this design only), 'new' / 'edit' (a saved preset). mods holds per-preset changes for this design.
 */
const nd = { tab: 'merch', sel: DEFAULT_PRESET, mods: {}, mode: 'grid', opts: null, editId: null };

function openNewDesign() {
    if (app.levels.length) return;

    const cur = presetById(app.cur && app.cur.preset);
    nd.sel = cur ? cur.id : DEFAULT_PRESET;
    nd.tab = cur ? presetCat(cur) : 'merch';
    nd.mods = {};
    $('newName').value = `Design ${app.designs.length + 1}`;

    showNewGrid();
    $('newDlg').showModal();
}

/** Small picture of a canvas: its shape at its proportions, or its mockup with the print area. */
function presetThumb(o) {
    const g = geo({ opts: o }), box = mockupBox(o, g);
    if (box && box.kind === 'image') {
        const f = mockupFrame(box, g);
        return `<svg viewBox="0 0 ${f.tw} ${f.th}" aria-hidden="true">` +
            `<image href="${app.imgs[o.mockup.img] || ''}" x="${f.ox + box.x}" y="${f.oy + box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="none"/>` +
            `<rect class="parea" x="${f.ox}" y="${f.oy}" width="${g.cw}" height="${g.ch}" vector-effect="non-scaling-stroke"/></svg>`;
    }

    if (o.mockup.kind === 'shirt') {
        const w = o.w / 10, h = o.h / 10, x = (76 - w) / 2;
        return `<svg viewBox="-4 0 84 78" aria-hidden="true"><path class="pshirt" d="${SHIRT_FRONT}" fill="${o.mockup.color}"/>` +
            `<rect class="parea" x="${x}" y="16" width="${w}" height="${h}"/></svg>`;
    }

    const s = 40 / Math.max(o.w, o.h), w = o.w * s, h = o.h * s, x = (48 - w) / 2, y = (48 - h) / 2;
    const shape = o.shape === 'ellipse'
        ? `<ellipse class="pshape" cx="24" cy="24" rx="${w / 2}" ry="${h / 2}"/>`
        : `<rect class="pshape" x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.shape === 'rrect' ? Math.min(o.radius * s, w / 2, h / 2) : 0}"/>`;
    return `<svg viewBox="0 0 48 48" aria-hidden="true">${shape}</svg>`;
}

function renderNewTabs() {
    const bar = $('newTabs');
    bar.textContent = '';
    PRESET_TABS.forEach(([id, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(id === nd.tab));
        b.setAttribute('aria-pressed', String(id === nd.tab));
        b.onclick = () => {
            nd.tab = id;
            renderNewTabs();
            renderNewGrid();
        };
        bar.appendChild(b);
    });
}

function cardButton(name, title, fn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ib sm';
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = icon(name);
    b.onclick = e => {
        e.stopPropagation();
        fn();
    };
    b.ondblclick = e => e.stopPropagation();
    return b;
}

function presetCard(p) {
    const mod = nd.mods[p.id], o = mod || presetOpts(p);
    const card = document.createElement('div');
    card.className = 'pcard' + (p.id === nd.sel ? ' on' : '');
    card.dataset.id = p.id;
    card.tabIndex = 0;
    card.setAttribute('role', 'option');
    card.setAttribute('aria-selected', String(p.id === nd.sel));
    card.innerHTML = `<div class="pthumb">${presetThumb(o)}</div><div class="pname"></div><div class="psize"></div><div class="pbar"></div>`;
    card.querySelector('.pname').textContent = p.name;
    card.querySelector('.psize').textContent = sizeLabel(o) + (mod ? ' · Modified' : '');
    card.title = 'Double-click to create a design';

    const bar = card.querySelector('.pbar');
    if (!p.cat) {
        bar.append(
            cardButton('edit', 'Edit this preset', () => openPresetEditor(p)),
            cardButton('exp', 'Export this preset', () => exportPresetUI(p)),
            cardButton('trash', 'Delete this preset', () => removePresetUI(p))
        );
    }
    const gear = cardButton('gear', 'Settings for this design', () => {
        selectNewPreset(p.id);
        openCardSettings(p);
    });
    gear.classList.add('pgear');
    bar.appendChild(gear);

    card.onclick = () => selectNewPreset(p.id);
    card.ondblclick = () => {
        selectNewPreset(p.id);
        newPrimary();
    };
    card.onkeydown = e => {
        if (e.target !== card) return;
        if (e.key === 'Enter') {
            selectNewPreset(p.id);
            newPrimary();
        } else if (e.key === ' ') {
            e.preventDefault();
            selectNewPreset(p.id);
        }
    };
    return card;
}

function renderNewGrid() {
    const grid = $('newGrid');
    grid.textContent = '';
    $('newSavedBar').hidden = nd.tab !== 'saved';

    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'pcard pnew';
    add.innerHTML = `<div class="pthumb">${icon('plus')}</div><div class="pname">New preset</div><div class="psize">Your own size and settings</div>`;
    add.onclick = () => openPresetEditor(null);
    grid.appendChild(add);

    const list = nd.tab === 'saved' ? app.presets : BUILTIN_PRESETS.filter(p => p.cat === nd.tab);
    list.forEach(p => grid.appendChild(presetCard(p)));

    if (!list.length) {
        const note = document.createElement('p');
        note.className = 'note pempty';
        note.textContent = 'Presets you create are saved in this browser and appear here.';
        grid.appendChild(note);
    }
}

function selectNewPreset(id) {
    nd.sel = id;
    $('newGrid').querySelectorAll('.pcard[data-id]').forEach(c => {
        const on = c.dataset.id === id;
        c.classList.toggle('on', on);
        c.setAttribute('aria-selected', String(on));
    });
}

/** Exports one saved preset as <preset-name>.json. */
async function exportPresetUI(p) {
    const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'preset';
    const text = JSON.stringify(presetsFileData([p]), null, 2);
    await saveFile(slug + '.json', new Blob([text], { type: 'application/json' }));
}

/** Imports a presets file. Presets with an id that already exists are replaced only after asking. */
async function importPresetsUI(file) {
    let list;
    try {
        list = readPresetsFile(JSON.parse(await file.text()));
    } catch (e) {
        toast('That file is not a presets file.', true);
        return;
    }
    if (!list.length) {
        toast('That file has no presets.', true);
        return;
    }

    const dup = list.filter(p => app.presets.some(x => x.id === p.id));
    const replace = dup.length > 0 && await confirmDialog(
        `Replace ${dup.length} preset${dup.length === 1 ? '' : 's'}?`,
        `${dup.map(p => `"${p.name}"`).join(', ')} already ${dup.length === 1 ? 'exists' : 'exist'} here. ` +
        'Replace keeps the imported version; Cancel keeps yours and imports only the new ones.',
        'Replace'
    );
    const n = await importPresets(list, replace);

    nd.tab = 'saved';
    renderNewTabs();
    renderNewGrid();
    toast(n ? `Imported ${n} preset${n === 1 ? '' : 's'}.` : 'No presets were imported.');
}

function showNewGrid() {
    nd.mode = 'grid';
    $('newSavedBar').hidden = true;
    $('newSet').hidden = true;
    $('newGrid').hidden = false;
    $('newTabs').hidden = false;
    renderNewTabs();
    renderNewGrid();
    syncNewFooter();
}

function showNewSettings(title, note) {
    $('newSetTitle').textContent = title;
    $('newSetNote').textContent = note;
    $('newGrid').hidden = true;
    $('newTabs').hidden = true;
    $('newSavedBar').hidden = true;
    $('newSet').hidden = false;
    $('newReset').hidden = nd.mode !== 'design';
    $('newPresetNameRow').hidden = nd.mode === 'design';
    writeCanvasFields('nw', nd.opts);
    renderNewPreview(nd.opts);
    syncNewFooter();
}

function renderNewPreview(o) {
    const g = geo({ opts: o });
    const extra = g.diecut ? ` · ${fmtLen(g.border, o)} ${o.unit} border` : g.bleed > 0 ? ` · ${fmtLen(g.bleed, o)} ${o.unit} bleed` : '';
    $('newPreview').innerHTML = canvasPreview(o);
    $('newPreviewSize').textContent = sizeLabel(o) + extra + (o.sides.length > 1 ? ` · ${o.sides.length} sides` : '');
    $('newLegend').innerHTML = canvasLegend(o);
}

/** Live preview while a field is being typed in or dragged, before it is committed. */
function previewNewFields() {
    const o = JSON.parse(JSON.stringify(nd.opts));
    renderNewPreview(cleanOpts(readCanvasFields('nw', o)));
}

function syncNewFooter() {
    const preset = nd.mode === 'new' || nd.mode === 'edit';
    $('newNameL').hidden = preset;
    $('newBack').hidden = nd.mode === 'grid';
    $('newCreate').textContent = preset ? 'Save preset' : 'Create';
}

/** Settings of a preset for the new design only; the preset itself doesn't change. */
function openCardSettings(p) {
    nd.mode = 'design';
    nd.opts = JSON.parse(JSON.stringify(nd.mods[p.id] || presetOpts(p)));
    showNewSettings(`${p.name} settings`, 'Changes apply to this design only. The preset stays as it is.');
}

/** New preset (p null) or edit of a saved preset. */
function openPresetEditor(p) {
    nd.mode = p ? 'edit' : 'new';
    nd.editId = p ? p.id : null;
    nd.opts = presetOpts(p || presetById(nd.sel) || presetById('blank'));
    $('newPresetName').value = p ? p.name : 'My preset';
    showNewSettings(p ? 'Edit preset' : 'New preset', 'Saved in this browser. Designs made from a preset keep their own settings.');
    $('newPresetName').focus();
    $('newPresetName').select();
}

/** Leaves the settings view; design settings are kept as this design's changes to the preset. */
function leaveNewSettings() {
    if (nd.mode === 'design') {
        const p = presetById(nd.sel);
        const same = p && JSON.stringify(cleanOpts(nd.opts)) === JSON.stringify(presetOpts(p));
        if (same) delete nd.mods[nd.sel];
        else nd.mods[nd.sel] = cleanOpts(nd.opts);
    }
    showNewGrid();
}

async function removePresetUI(p) {
    const ok = await confirmDialog(
        `Delete the preset "${p.name}"?`,
        'It is removed from this browser. Designs made from it keep their settings.',
        'Delete'
    );
    if (!ok) return;

    await deletePreset(p.id);
    delete nd.mods[p.id];
    if (nd.sel === p.id) nd.sel = DEFAULT_PRESET;
    renderNewGrid();
}

/** Create (grid and design settings) or Save preset (new / edit). */
async function newPrimary() {
    if (nd.mode === 'new' || nd.mode === 'edit') {
        const name = $('newPresetName').value;
        const rec = nd.mode === 'new' ? await addPreset(name, nd.opts) : await updatePreset(nd.editId, name, nd.opts);
        if (rec) {
            nd.tab = 'saved';
            nd.sel = rec.id;
            delete nd.mods[rec.id];
        }
        showNewGrid();
        return;
    }

    if (nd.mode === 'design') leaveNewSettings();
    const p = presetById(nd.sel) || presetById(DEFAULT_PRESET);
    const opts = nd.mods[p.id] || presetOpts(p);
    const name = $('newName').value.trim().slice(0, 60) || undefined;

    $('newDlg').close();
    await withStageLoading(() => createDesign(opts, p.id, name));
}

function bindNewDesign() {
    buildCanvasFields($('nwFields'), 'nw', true);
    canvasFieldIds('nw').forEach(id => {
        bind(id, 'input', previewNewFields);
        bind(id, 'change', () => {
            nd.opts = cleanOpts(readCanvasFields('nw', nd.opts));
            writeCanvasFields('nw', nd.opts);
            renderNewPreview(nd.opts);
        });
    });

    bind('newBack', 'click', leaveNewSettings);
    bind('newReset', 'click', () => {
        nd.opts = presetOpts(presetById(nd.sel));
        writeCanvasFields('nw', nd.opts);
        renderNewPreview(nd.opts);
    });
    bind('newCancel', 'click', () => $('newDlg').close());
    bind('newCreate', 'click', newPrimary);
    bind('presetImport', 'click', () => $('presetFile').click());
    bind('presetFile', 'change', async e => {
        const f = e.target.files[0];
        e.target.value = '';
        if (f) await importPresetsUI(f);
    });
    bind('newName', 'keydown', e => { if (e.key === 'Enter') newPrimary(); });
    bind('newPresetName', 'keydown', e => { if (e.key === 'Enter') newPrimary(); });
}
