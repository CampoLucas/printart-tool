function syncBg() {
    const b = getBg();
    if (!b) return;

    const g = geo(app.cur);
    const die = g.diecut;
    b.set({
        left: die ? g.margin * K : 0,
        top: die ? g.margin * K : 0,
        width: die ? g.w * K : g.cw * K,
        height: die ? g.h * K : g.ch * K,
        originX: 'left', originY: 'top', scaleX: 1, scaleY: 1, angle: 0
    });

    b.setCoords();
    app.cv.sendToBack(b);
}

function setBg(on, color) {
    const cv = app.cv;
    let b = getBg();

    if (!on) {
        if (b) cv.remove(b);
        return;
    }

    if (!b) {
        b = new fabric.Rect({
            name: '__bg', selectable: false, evented: false, hoverCursor: 'default',
            strokeWidth: 0, lockMovementX: true, lockMovementY: true
        });
        cv.add(b);
    }

    setObjPaint(b, 'fill', color);
    syncBg();
}
