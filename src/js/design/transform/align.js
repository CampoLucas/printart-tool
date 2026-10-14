function alignSel(kind) {
    const c = app.cv;
    const act = c.getActiveObjects().filter(o => !isLockedEff(o) && !xformLocked(o) && o.name !== '__bg' && !isProxy(o));
    if (!act.length) return;

    const units = [...new Set(act.map(unitOf))];
    c.discardActiveObject();

    const g = geo(app.cur);
    const boxes = units.map(u => {
        const ls = entLeaves(c, u).filter(o => act.includes(o));
        const rs = ls.map(o => { o.setCoords(); return o.getBoundingRect(true, true); });
        return {
            ls,
            l: Math.min(...rs.map(r => r.left)), t: Math.min(...rs.map(r => r.top)),
            r: Math.max(...rs.map(r => r.left + r.width)), b: Math.max(...rs.map(r => r.top + r.height))
        };
    });

    let ref = { l: g.margin * K, t: g.margin * K, r: (g.margin + g.w) * K, b: (g.margin + g.h) * K };
    const item = app.settings.alignTo === 'item' && levelItemBox();
    if (item) ref = { l: item.l, t: item.t, r: item.r, b: item.b };
    else if (app.settings.alignTo === 'sel' && boxes.length > 1) {
        ref = {
            l: Math.min(...boxes.map(b => b.l)),
            t: Math.min(...boxes.map(b => b.t)),
            r: Math.max(...boxes.map(b => b.r)),
            b: Math.max(...boxes.map(b => b.b))
        };
    }

    boxes.forEach(b => {
        let dx = 0, dy = 0;
        if (kind === 'left') dx = ref.l - b.l;
        else if (kind === 'right') dx = ref.r - b.r;
        else if (kind === 'center') dx = (ref.l + ref.r) / 2 - (b.l + b.r) / 2;
        else if (kind === 'top') dy = ref.t - b.t;
        else if (kind === 'bottom') dy = ref.b - b.b;
        else dy = (ref.t + ref.b) / 2 - (b.t + b.b) / 2;
        shiftFrames(c, b.ls, dx, dy);
        b.ls.forEach(o => { o.left += dx; o.top += dy; o.setCoords(); });
    });

    selectLeaves(act);
    c.requestRenderAll();
    queueCommit();
    refreshProps();
}
