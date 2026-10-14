let msgTimer = 0;
function toast(text, err) {
    const m = $('msg');
    m.textContent = text;
    m.classList.toggle('err', !!err);
    m.onclick = () => { m.textContent = ''; };
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => { m.textContent = ''; }, Math.max(err ? 10000 : 4000, text.length * 70));
}
