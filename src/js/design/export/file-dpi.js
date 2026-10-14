const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32(b) {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function pngWithDpi(bytes, dpi, dpiY) {
    const ppm = Math.round(dpi / 0.0254), ppmY = Math.round((dpiY || dpi) / 0.0254);

    const chunk = new Uint8Array(21);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9);
    chunk.set([0x70, 0x48, 0x59, 0x73], 4);
    dv.setUint32(8, ppm);
    dv.setUint32(12, ppmY);
    chunk[16] = 1;
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));

    const out = new Uint8Array(bytes.length + 21);
    out.set(bytes.subarray(0, 33));
    out.set(chunk, 33);
    out.set(bytes.subarray(33), 54);

    return out;
}

function jpgWithDpi(bytes, dpi, dpiY) {
    const dx = clamp(Math.round(dpi), 1, 65535), dy = clamp(Math.round(dpiY || dpi), 1, 65535);
    if (bytes[2] === 0xff && bytes[3] === 0xe0 && bytes[6] === 0x4a) {
        bytes[13] = 1;
        bytes[14] = dx >> 8; bytes[15] = dx & 255;
        bytes[16] = dy >> 8; bytes[17] = dy & 255;
    }
    return bytes;
}
