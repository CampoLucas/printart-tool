/**
 * Drawn shape: a Fabric path built from editable sub-paths (see design/vector/nodes.js). `subpaths` is
 * what is saved; the path commands are rebuilt from it.
 */
fabric.VectorPath = fabric.util.createClass(fabric.Path, {
    type: 'vector-path',

    initialize(path, options) {
        options = options || {};
        const subs = cleanSubpaths(options.subpaths);
        this.callSuper('initialize', subs.length ? subpathsToPath(subs) : path, options);
        this.subpaths = subs;
    },

    toObject(props) {
        return this.callSuper('toObject', ['subpaths'].concat(props || []));
    },

    /** Replaces the sub-paths. Points that didn't change stay where they are on the canvas. */
    setSubpaths(subs) {
        reshapeInPlace(this, () => {
            this.subpaths = cleanSubpaths(subs);
            this.path = subpathsToPath(this.subpaths);
        });
    }
});

/**
 * Changes the points of a path or polygon item (change() edits them) and recomputes its box, keeping
 * every point's position on the canvas: the scene position of the point-space origin is restored.
 */
function reshapeInPlace(o, change) {
    const M = o.calcTransformMatrix(), lin = [M[0], M[1], M[2], M[3], 0, 0];
    const at = (m, x, y) => fabric.util.transformPoint(new fabric.Point(x, y), m);
    const origin = at(M, -o.pathOffset.x, -o.pathOffset.y);

    change();
    fabric.Polyline.prototype._setPositionDimensions.call(o, { left: o.left, top: o.top });

    const off = at(lin, -o.pathOffset.x, -o.pathOffset.y);
    o.setPositionByOrigin(new fabric.Point(origin.x - off.x, origin.y - off.y), 'center', 'center');
    o.setCoords();
    o.dirty = true;
}

fabric.VectorPath.fromObject = (object, callback) => fabric.Object._fromObject('VectorPath', object, callback, 'path');
