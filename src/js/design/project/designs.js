async function removeDesign(d) {
    const i = app.designs.indexOf(d);
    app.designs.splice(i, 1);
    if (!app.designs.length) app.designs.push(newDesign(d.preset));

    if (d === app.cur) await openDesign(app.designs[Math.min(i, app.designs.length - 1)]);
    else renderDesigns();
    scheduleSave();
}

async function openDesign(d) {
    if (app.levels.length) await exitAllMasks();
    flushCommit();

    app.cur = d;
    app.ppm = null;
    syncOptUI();
    applyView();
    await restore(d.sides[sideKey()]);
    resetHistory();

    applyView();
    renderDesigns();
    refreshExpInfo();
    scheduleSave();
}

/** New empty design with the given canvas options; preset is the id it came from (or null). */
async function createDesign(opts, preset, name) {
    const d = newDesign(preset, name);
    d.preset = preset || null;
    d.opts = cleanOpts(JSON.parse(JSON.stringify(opts)));
    d.opts.side = d.opts.sides[0].id;
    d.sides = Object.fromEntries(d.opts.sides.map(s => [s.id, null]));
    app.designs.push(d);
    await openDesign(d);
}

async function duplicateDesign() {
    flushCommit();

    const src = app.cur;
    const d = newDesign(src.preset, (src.name + ' copy').slice(0, 60));
    d.opts = JSON.parse(JSON.stringify(src.opts));
    d.sides = { ...src.sides };
    d.maskLib = JSON.parse(JSON.stringify(src.maskLib || {}));
    app.designs.push(d);

    await openDesign(d);
}
