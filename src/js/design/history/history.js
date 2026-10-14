let commitTimer = 0;
function queueCommit(delay) {
    if (app.busy) return;
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, delay || 80);
}

function flushCommit() {
    if (commitTimer) { clearTimeout(commitTimer); commitTimer = 0; commit(); }
}

function commit() {
    commitTimer = 0;
    if (app.busy || !app.cur) return;

    const b = getBg();
    if (b) app.cv.sendToBack(b);
    cleanMasks();
    syncReferences(app.cv);
    refreshCurves();

    const s = levelString();
    if (app.hist[app.hi] !== s) {
        app.hist = app.hist.slice(0, app.hi + 1);
        app.hist.push(s);
        if (app.hist.length > 80) app.hist.shift();
        app.hi = app.hist.length - 1;
    }
    storeLevel(s);
    app.cur.updated = Date.now();

    refreshItemList();
    refreshProps();
    syncBgUI();
    updateUndo();
    if (geo(app.cur).diecut) scheduleBack();
    scheduleSave();
}

function sideKey() {
    return app.cur.opts.side;
}

function sideName(d) {
    const s = d.opts.sides.find(x => x.id === d.opts.side);
    return s ? s.name : '';
}

/** Ids of the design's sides that are not open. */
function otherSides(d) {
    return d.opts.sides.map(s => s.id).filter(id => id !== d.opts.side);
}

async function restore(str) {
    app.imgEdit = null;
    syncImageBar();
    app.busy = true;

    const cv = app.cv;
    cv.discardActiveObject();
    const data = str ? resolveSnap(str) : migrateSnap({ objects: [] });
    const { groups, design, ...scene } = data;
    await new Promise(res => cv.loadFromJSON(scene, res));
    loadGroups(cv, data);

    if (app.levels.length) {
        applyLevelTransform(cv, topLevel().W);
        topLevel().bg = clamp(Number(data.bg) || 0, 0, 1);
    }

    cv.__mh = new Map();
    await migrateMaskItems(cv);
    syncLinked(cv);
    await materializeMasks(cv);
    await preloadFills(cv);
    if (app.enter && !cv.groups[app.enter]) app.enter = null;
    await ensureFonts(fontsIn(cv.getObjects()));

    refreshTextLayout();
    syncBg();
    applyFlags();
    updateEnterBar();
    app.busy = false;

    cv.requestRenderAll();
    refreshItemList();
    refreshProps();
    syncBgUI();
    drawBack();
}

/**
 * Undo/redo on the main canvas also puts back the design options and the other sides saved with the
 * history entry. Returns true when the options changed.
 */
function applyDesignState(s) {
    if (app.levels.length || !s) return false;

    let j = null;
    try { j = JSON.parse(s).design; } catch (e) {}
    if (!j || !j.opts) return false;

    const d = app.cur;
    const changed = JSON.stringify(j.opts) !== JSON.stringify(d.opts);
    if (changed) d.opts = JSON.parse(JSON.stringify(j.opts));
    if (j.others) {
        const keep = { [d.opts.side]: d.sides[d.opts.side] || null };
        d.sides = { ...Object.fromEntries(d.opts.sides.map(x => [x.id, null])), ...j.others, ...keep };
    }

    return changed;
}

async function stepHistory(i) {
    app.hi = i;
    const changed = applyDesignState(app.hist[i]);
    await restore(app.hist[i]);
    storeLevel(app.hist[i]);

    if (changed) {
        syncOptUI();
        app.ppm = null;
        applyView();
        refreshExpInfo();
    }
    updateUndo();
    scheduleSave();
}

async function undo() {
    flushCommit();
    if (app.hi <= 0) return;
    await stepHistory(app.hi - 1);
}

async function redo() {
    flushCommit();
    if (app.hi >= app.hist.length - 1) return;
    await stepHistory(app.hi + 1);
}

function resetHistory() {
    app.hist = [levelString()];
    app.hi = 0;
    updateUndo();
}
