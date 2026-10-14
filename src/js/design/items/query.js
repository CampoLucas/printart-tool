const isText = o => o && (o.type === 'i-text' || o.type === 'text' || o.type === 'textbox' || o.type === 'curved-text');
const isShape = o => o && ['rect', 'ellipse', 'triangle', 'polygon', 'vector-path'].includes(o.type);
const userObjects = () => app.cv.getObjects().filter(o => o.name !== '__bg' && !o.__proxy);
const getBg = () => app.cv.getObjects().find(o => o.name === '__bg');

function itemName(o) {
    if (isText(o) && !(o.customName && o.name)) return `"${(o.text || '').replace(/\s+/g, ' ').slice(0, 22)}"`;
    return o.name || o.type;
}

function itemTag(o) {
    if (isText(o)) return 'TXT';
    if (o.isMask) return 'MASK';
    if (o.type === 'image') return 'IMG';
    if (o.type === 'group') return 'SVG';
    if (o.type === 'vector-path') return 'PTH';
    return 'SHP';
}
