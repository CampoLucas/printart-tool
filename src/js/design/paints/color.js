const HEX6 = /^#[0-9a-f]{6}$/i;
const isGrad = p => !!p && typeof p === 'object' && p.kind !== 'image';
const isImg = p => !!p && typeof p === 'object' && p.kind === 'image';
const cloneSpec = p => (typeof p === 'string' ? p : JSON.parse(JSON.stringify(p)));

const hex2 = v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
const round3 = v => Math.round(v * 1000) / 1000;

function rgbaOf(c, a) {
    const n = parseInt(HEX6.test(c) ? c.slice(1) : '000000', 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${round3(a)})`;
}

function parseColor(c) {
    if (typeof c !== 'string') return null;

    const s = c.trim();
    let m = s.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (m) {
        let x = m[1];
        if (x.length <= 4) x = x.split('').map(d => d + d).join('');
        return { rgb: '#' + x.slice(0, 6).toLowerCase(), a: x.length === 8 ? round3(parseInt(x.slice(6), 16) / 255) : 1 };
    }

    m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
    if (!m) return null;

    let a = 1;
    if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { rgb: '#' + hex2(+m[1]) + hex2(+m[2]) + hex2(+m[3]), a: clamp(a, 0, 1) };
}

const parseHexInput = s => (/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(String(s).trim())
    ? parseColor(s)
    : null);
const hexOf = (rgb, a) => (a >= 1 ? rgb : rgb + hex2(a * 255));
const solidStr = (rgb, a) => (a >= 1 ? rgb : rgbaOf(rgb, a));
