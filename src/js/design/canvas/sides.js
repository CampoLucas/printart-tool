/** Adds an empty side at the end of the design's side list. Returns its id, or null at the limit. */
function insertSide(d, name) {
    const o = d.opts;
    if (o.sides.length >= MAX_SIDES) return null;

    let id;
    do id = 'side-' + uid(); while (o.sides.some(s => s.id === id));
    o.sides.push({ id, name: String(name || `Side ${o.sides.length + 1}`).slice(0, 40) });
    d.sides[id] = null;
    return id;
}

function renameSide(d, id, name) {
    const s = d.opts.sides.find(x => x.id === id);
    name = String(name || '').trim().slice(0, 40);
    if (!s || !name || s.name === name) return false;

    s.name = name;
    return true;
}

/** Removes a side that is not open, with its content. */
function deleteSide(d, id) {
    const o = d.opts;
    if (o.sides.length < 2 || o.side === id) return false;

    o.sides = o.sides.filter(s => s.id !== id);
    delete d.sides[id];
    return true;
}
