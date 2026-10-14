async function ensureFonts(list) {
    const fams = [...new Set(list.filter(Boolean))];
    try {
        await Promise.all(fams.map(f => document.fonts.load(`40px "${f}"`, 'Aa')));
    } catch (e) {}
    if (fabric.util.clearFabricFontCache) fabric.util.clearFabricFontCache();
}

function fontsIn(objs) {
    const out = [];
    const walk = o => {
        if (o.fontFamily) out.push(o.fontFamily);
        (o.objects || o._objects || []).forEach(walk);
    };
    objs.forEach(walk);
    return out;
}

function refreshTextLayout() {
    app.cv.getObjects().forEach(o => {
        if (isText(o)) {
            o.initDimensions();
            o.dirty = true;
            o.setCoords();
        }
    });
    app.cv.requestRenderAll();
}
