const RS = { w: 1, h: 1 };
const scratchPool = [];

function scr(lvl, slot, vt) {
    const row = scratchPool[lvl] || (scratchPool[lvl] = []);
    const c = row[slot] || (row[slot] = document.createElement('canvas'));
    if (c.width !== RS.w || c.height !== RS.h) { c.width = RS.w; c.height = RS.h; }

    const x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
    x.clearRect(0, 0, RS.w, RS.h);
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    if (vt) x.setTransform(vt);

    return x;
}

function freeScratch() {
    scratchPool.forEach(r => r.forEach(c => { c.width = c.height = 0; }));
    scratchPool.length = 0;
}
