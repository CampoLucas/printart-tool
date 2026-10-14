function ensurePaints(o) {
    syncImgControl(o);

    for (const k of ['fill', 'stroke']) {
        const s = o[k + 'Spec'];
        if (!s) continue;
        if (s.kind === 'image') {
            if (o[k] !== '#000000') o.set(k, '#000000');
            continue;
        }

        const key = o.width + 'x' + o.height + '|' + JSON.stringify(s);
        if (o['_' + k + 'Key'] === key) continue;

        o['_' + k + 'Key'] = key;
        o.set(k, fabricGradient(s, o.width, o.height));
        o.dirty = true;
    }
}

function setObjPaint(o, key, p) {
    o['_' + key + 'Key'] = null;
    if (typeof p === 'string') {
        o.set(key, p);
        o[key + 'Spec'] = null;
        syncImgControl(o);
    } else {
        o[key + 'Spec'] = cloneSpec(p);
        ensurePaints(o);
    }
}

function paintOf(o, key, fb) {
    if (o[key + 'Spec']) return cloneSpec(o[key + 'Spec']);
    const pc = parseColor(o[key]);
    return pc ? solidStr(pc.rgb, pc.a) : fb;
}
