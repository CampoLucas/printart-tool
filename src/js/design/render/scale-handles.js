function beginKeyScale(t, ctl) {
    const a = fabric.util.degreesToRadians(t.angle || 0);
    return {
        c: t.getCenterPoint(),
        cos: Math.cos(a),
        sin: Math.sin(a),
        W: t.getScaledWidth(),
        H: t.getScaledHeight(),
        sx: t.scaleX,
        sy: t.scaleY,
        sw: t.strokeUniform ? t.strokeWidth || 0 : 0,
        hx: Math.round(ctl.x * 2),
        hy: Math.round(ctl.y * 2)
    };
}

/**
 * Scales an object from any of its eight handles: free stretch, Shift keeps the ratio, Alt scales
 * from the center with the ratio kept. Works on rotated objects.
 */
function keyScaleHandler(e, tr, x, y) {
    const t = tr.target;
    const s = tr.keyScale || (tr.keyScale = beginKeyScale(t, t.controls[tr.corner]));
    const center = !!e.altKey;
    const prop = center || !!e.shiftKey;
    const half = center ? 0.5 : 1;

    const dx = x - s.c.x, dy = y - s.c.y;
    const lx = dx * s.cos + dy * s.sin;
    const ly = -dx * s.sin + dy * s.cos;
    const ax = center ? 0 : -s.hx * s.W / 2;
    const ay = center ? 0 : -s.hy * s.H / 2;
    const vx = (lx - ax) * s.hx, vy = (ly - ay) * s.hy;

    let fx = s.hx ? vx / (s.W * half) : 1;
    let fy = s.hy ? vy / (s.H * half) : 1;
    if (prop) {
        const f = s.hx && s.hy ? (vx * s.W + vy * s.H) / (half * (s.W * s.W + s.H * s.H)) : s.hx ? fx : fy;
        fx = fy = f;
    }

    const grow = (f, size, sw, sc) => {
        const d = size - sw;
        return d > 0 ? sc * Math.max(f * size - sw, 1) / d : sc;
    };
    const nsx = prop || s.hx ? grow(Math.max(fx, 0.01), s.W, s.sw, s.sx) : s.sx;
    const nsy = prop || s.hy ? grow(Math.max(fy, 0.01), s.H, s.sw, s.sy) : s.sy;
    t.set({ scaleX: nsx, scaleY: nsy });

    const ax2 = center ? 0 : -s.hx * t.getScaledWidth() / 2;
    const ay2 = center ? 0 : -s.hy * t.getScaledHeight() / 2;
    const wx = s.c.x + ax * s.cos - ay * s.sin;
    const wy = s.c.y + ax * s.sin + ay * s.cos;
    t.setPositionByOrigin(
        new fabric.Point(wx - (ax2 * s.cos - ay2 * s.sin), wy - (ax2 * s.sin + ay2 * s.cos)),
        'center',
        'center'
    );

    return true;
}

function installScaleHandles() {
    const cu = fabric.controlsUtils;
    const handler = cu.wrapWithFireEvent('scaling', keyScaleHandler);
    const sets = [fabric.Object.prototype.controls, fabric.Textbox && fabric.Textbox.prototype.controls];
    sets.filter(Boolean).forEach(ctrls => {
        ['tl', 'tr', 'bl', 'br', 'ml', 'mr', 'mt', 'mb'].forEach(k => {
            if (!ctrls[k]) return;
            ctrls[k].actionHandler = handler;
            ctrls[k].cursorStyleHandler = cu.scaleCursorStyleHandler;
            ctrls[k].getActionName = (ev, c) => c.actionName;
        });
    });
}
