function setLock(o, b) {
    o.locked = b;
    o.set({
        selectable: !b, evented: !b, hasControls: !b,
        lockMovementX: b, lockMovementY: b, lockRotation: b, lockScalingX: b, lockScalingY: b
    });
    setMaskFlags();
}

/** Turns Lock transform on or off for every selected unit (items and groups). */
function setTransformLock(on, units) {
    const list = (units || selUnits()).filter(u => !entLocked(u));
    if (!list.length) return;

    list.forEach(u => { u.lockTransform = !!on; });
    applyFlags();
    normalizeSelection();

    app.cv.requestRenderAll();
    queueCommit();
    refreshProps();
}
