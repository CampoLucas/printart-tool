async function saveDesign() {
    flushCommit();
    if (!window.fflate) {
        toast('The zip library did not load. Check your connection and reload.', true);
        return;
    }

    const slug = app.cur.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'design';
    const zip = fflate.zipSync(designFiles(app.cur));
    await saveFile(slug + APP.exts[0], new Blob([zip], { type: 'application/zip' }));
}

/**
 * Opens a design zip (or a legacy JSON project). If the design uses linked masks this browser does
 * not have, the user chooses which ones stay linked.
 */
async function openProject(file) {
    let buf, data = null, list, added = '';
    try {
        buf = new Uint8Array(await file.arrayBuffer());
        if (buf[0] === 0x50 && buf[1] === 0x4b) {
            if (!window.fflate) throw new Error('no zip library');
            data = readDesignFile(fflate.unzipSync(buf));
        }
    } catch (e) {
        toast(`That file is not a ${APP.name} design.`, true);
        return;
    }

    try {
        if (data) {
            const lm = data.linkedMasks;
            const unknown = lm.filter(m => !libKnown(m.id));
            const keep = new Set(lm.filter(m => libKnown(m.id)).map(m => m.id));
            if (unknown.length) (await askLinkedImport(unknown)).forEach(id => keep.add(id));
            const d = ingestDesign(data.design);
            applyLinkedImport(d, lm, keep);
            list = [d];
            if (data.preset && !presetById(data.preset.id) && await importPresets([data.preset], false)) {
                added = ` Its preset "${data.preset.name}" was added to your saved presets.`;
            }
        } else {
            list = ingest(JSON.parse(new TextDecoder().decode(buf)));
        }
        if (!list.length) throw new Error('empty');

        await withStageLoading(() => openDesign(list[0]));
        toast(`Opened ${list.length} design${list.length === 1 ? '' : 's'} from ${file.name}.${added}`);
    } catch (e) {
        toast(`That file is not a ${APP.name} design.`, true);
    }
}
