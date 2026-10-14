function sceneTree(c) {
    const G = groupsOf(c);
    const lists = { '': [] };
    const seen = new Set();

    c._objects.forEach(o => {
        if (o.name === '__bg' || isProxy(o)) return;
        const path = [];
        for (let g = o.gid, k = 0; g && G[g] && k < 50; g = G[g].gid, k++) path.unshift(G[g]);
        let key = '';
        path.forEach(n => {
            if (!seen.has(n.id)) {
                seen.add(n.id);
                (lists[key] || (lists[key] = [])).push(n);
                lists[n.id] = lists[n.id] || [];
            }
            key = n.id;
        });
        (lists[key] || (lists[key] = [])).push(o);
    });

    const rest = Object.values(G).filter(n => !seen.has(n.id))
        .sort((a, b) => ancestors(c, a).length - ancestors(c, b).length);
    rest.forEach(n => {
        const key = n.gid && G[n.gid] ? n.gid : '';
        (lists[key] || (lists[key] = [])).push(n);
        lists[n.id] = lists[n.id] || [];
    });

    return lists;
}

/**
 * Finds a circular mask dependency (A masks B while B depends on A, directly or through groups) and
 * returns the mask entry that closes the loop.
 */
function findCycle(c) {
    const lists = sceneTree(c), ix = sceneIndex(c);
    const state = new Map();
    const chain = [], edges = [];
    let bad = null;

    const deps = e => {
        const out = [];
        (e.masks || []).forEach(m => { const s = ix.src[m.ref]; if (s) out.push({ s, owner: e, entry: m }); });
        if (isNode(e)) (lists[e.id] || []).forEach(k => out.push({ s: k }));
        return out;
    };

    const visit = (e, edge) => {
        state.set(e, 1);
        chain.push(e);
        edges.push(edge);
        for (const d of deps(e)) {
            const st = state.get(d.s);
            if (st === 1) {
                const loop = edges.slice(chain.indexOf(d.s) + 1).concat(d).filter(x => x && x.entry);
                bad = loop[loop.length - 1] || null;
                return;
            }
            if (!st) visit(d.s, d);
            if (bad) return;
        }
        chain.pop();
        edges.pop();
        state.set(e, 2);
    };

    const all = c._objects.filter(o => o.name !== '__bg' && !isProxy(o)).concat(Object.values(groupsOf(c)));
    for (const e of all) {
        if (!state.get(e)) visit(e, null);
        if (bad) break;
    }

    return bad;
}

function cleanScene() {
    const c = app.cv, G = groupsOf(c), objs = c._objects;

    objs.forEach(o => { if (o.gid && !G[o.gid]) o.gid = null; });
    Object.values(G).forEach(n => { if (n.gid && (!G[n.gid] || n.gid === n.id)) n.gid = null; });
    Object.values(G).forEach(n => {
        const seen = new Set([n.id]);
        for (let g = n.gid; g; g = G[g] && G[g].gid) {
            if (seen.has(g)) { n.gid = null; break; }
            seen.add(g);
        }
    });

    const lists = sceneTree(c);
    const out = [];
    const walk = key => (lists[key] || []).forEach(e => (isNode(e) ? walk(e.id) : out.push(e)));
    walk('');
    const head = objs.filter(o => o.name === '__bg');
    const tail = objs.filter(o => isProxy(o));
    const next = head.concat(out, tail);
    if (next.length === objs.length && next.some((o, i) => o !== objs[i])) objs.splice(0, objs.length, ...next);

    const clean = e => {
        if (e.masks && e.masks.length) e.masks = e.masks.filter(m => m && m.content && Array.isArray(m.rel));
    };
    objs.forEach(clean);
    Object.values(G).forEach(clean);
}

function applyFlags() {
    const c = app.cv;
    if (!c) return;

    const act = c.getActiveObjects();
    c._objects.forEach(o => {
        if (o.name === '__bg' || isProxy(o)) return;

        const chain = ancestors(c, o);
        const locked = !!o.locked || chain.some(n => n.locked);
        const hidden = chain.some(n => n.visible === false);
        const role = !!o.isMask || chain.some(n => n.isMask);
        const xl = !!o.lockTransform || chain.some(n => n.lockTransform);
        const curved = o.type === 'curved-text';
        if (curved) setCurveLocks(o);

        const fixed = !!o.locked || xl;
        if (fixed || !curved) {
            o.set({
                lockMovementX: fixed, lockMovementY: fixed, lockRotation: fixed, lockScalingX: fixed, lockScalingY: fixed
            });
        }

        o.hasControls = !locked && !xl && (!curved || (o.mode === 'arc' && !o.follow));
        o.selectable = !locked && !hidden;
        o.evented = !locked && !hidden && (!role || act.includes(o));
    });
}

const setMaskFlags = applyFlags;
const cleanMasks = cleanScene;
