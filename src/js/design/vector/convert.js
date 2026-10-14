/** Bézier handle length for a quarter circle, as a share of the radius. */
const ARC_K = 0.5523;

const canConvertToPath = o => !!o && ['rect', 'ellipse', 'triangle', 'polygon'].includes(o.type) && !entLocked(o);

/** Sub-paths of a preset shape in its own centered coordinates (before scale and rotation). */
function shapeSubpaths(o) {
    const w = o.width, h = o.height, closed = true;
    const node = (x, y, h2) => ({ ...vnode(x, y), ...h2 });

    if (o.type === 'rect') {
        const rx = Math.min(o.rx || 0, w / 2), ry = Math.min(o.ry || 0, h / 2);
        const l = -w / 2, r = w / 2, t = -h / 2, b = h / 2;
        if (!(rx > 0 && ry > 0)) return [{ closed, nodes: [vnode(l, t), vnode(r, t), vnode(r, b), vnode(l, b)] }];

        const kx = rx * ARC_K, ky = ry * ARC_K;
        return [{ closed, nodes: [
            node(l + rx, t, { ix: l + rx - kx }),
            node(r - rx, t, { ox: r - rx + kx }),
            node(r, t + ry, { iy: t + ry - ky }),
            node(r, b - ry, { oy: b - ry + ky }),
            node(r - rx, b, { ix: r - rx + kx }),
            node(l + rx, b, { ox: l + rx - kx }),
            node(l, b - ry, { iy: b - ry + ky }),
            node(l, t + ry, { oy: t + ry - ky })
        ] }];
    }

    if (o.type === 'ellipse') {
        const rx = o.rx, ry = o.ry, kx = rx * ARC_K, ky = ry * ARC_K;
        return [{ closed, nodes: [
            node(0, -ry, { ix: -kx, ox: kx, s: true }),
            node(rx, 0, { iy: -ky, oy: ky, s: true }),
            node(0, ry, { ix: kx, ox: -kx, s: true }),
            node(-rx, 0, { iy: ky, oy: -ky, s: true })
        ] }];
    }

    if (o.type === 'triangle') return [{ closed, nodes: [vnode(-w / 2, h / 2), vnode(0, -h / 2), vnode(w / 2, h / 2)] }];

    if (o.type === 'polygon') {
        return [{ closed, nodes: o.points.map(p => vnode(p.x - o.pathOffset.x, p.y - o.pathOffset.y)) }];
    }
    return null;
}

/**
 * Replaces a preset shape with a drawn shape (vector-path) of the same look, place, transform, paints,
 * masks and name, at the same position in the stacking order. Returns the new item.
 */
function convertToPath(o) {
    const subs = canConvertToPath(o) && shapeSubpaths(o);
    if (!subs) return null;

    const props = o.toObject(EXTRA_PROPS);
    ['type', 'width', 'height', 'rx', 'ry', 'points', 'path', 'left', 'top', 'originX', 'originY',
        'shapeKind', 'sides', 'starPoints', 'starInner'].forEach(k => delete props[k]);
    const p = new fabric.VectorPath(null, { ...props, subpaths: subs, originX: 'center', originY: 'center' });
    p.setPositionByOrigin(o.getCenterPoint(), 'center', 'center');
    p.setCoords();

    const c = app.cv, i = c.getObjects().indexOf(o);
    c.remove(o);
    c.insertAt(p, i);
    return p;
}

function convertSelectedToPath() {
    const p = convertToPath(app.cv.getActiveObject());
    if (!p) return;

    app.cv.setActiveObject(p);
    app.cv.requestRenderAll();
    queueCommit();
}
