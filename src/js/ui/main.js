async function init() {
    if (!window.fabric) {
        setLoading(false);
        toast('The editor library did not load. Check your connection and reload.', true);
        return;
    }

    try {
        await start();
    } catch (e) {
        toast('Something went wrong while starting. Reload the page; your autosaved work is kept.', true);
        if (window.console) console.error(e);
    } finally {
        setLoading(false);
    }
}

async function start() {
    installScaleHandles();
    fabric.Object.prototype.set({
        transparentCorners: false,
        cornerStyle: 'circle',
        cornerSize: 10,
        cornerColor: '#ffffff',
        cornerStrokeColor: '#4c8dff',
        borderColor: '#4c8dff',
        padding: 2
    });
    app.cv = new fabric.Canvas('c', {
        preserveObjectStacking: true,
        stopContextMenu: true,
        fireRightClick: false,
        skipOffscreen: false
    });

    bindUI();
    bindNewDesign();
    bindDesignSettings();
    bindExtraUI();
    bindOrnamentUI();
    bindMaskUI();
    bindMaskBgUI();
    bindMaskLibUI();
    bindCurveUI();
    bindGradientHandles();
    bindPen();
    bindPencil();
    bindNodeEdit();
    bindResize();
    bindMenuBar();

    document.title = APP.name;
    $('brand').textContent = APP.name;
    $('projFile').accept = [...APP.exts, '.json'].join(',');
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    bind('projFile', 'change', async e => {
        const f = e.target.files[0];
        e.target.value = '';
        if (f) await openProject(f);
    });
    bind('expBleed', 'change', refreshExpInfo);
    bind('cutLine', 'click', exportCutLine);
    document.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => openExport(b.dataset.x)));
    bindExportDialog();

    await ensureFonts(['Bebas Neue']);
    await loadGlobalMasks();
    await loadPresets();
    let first = await loadLocal();
    if (!first) {
        first = newDesign(DEFAULT_PRESET, 'Design 1');
        app.designs.push(first);
    }

    await openDesign(first);
    renderDesigns();
    refreshExpInfo();
}

init();
