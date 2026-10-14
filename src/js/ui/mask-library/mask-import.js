/**
 * Asks which unknown linked masks of an opened design to keep linked. Resolves with the set of ids
 * to keep; "Import as regular masks" (or closing the dialog) keeps none.
 */
function askLinkedImport(list) {
    const dlg = $('lmImportDlg'), ul = $('lmImportList');
    ul.textContent = '';

    const boxes = list.map(m => {
        const li = document.createElement('li');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = true;
        cb.setAttribute('aria-label', 'Keep ' + m.name + ' linked');
        const pv = document.createElement('canvas');
        drawMaskPreview(pv, m.content);
        const nm = document.createElement('span');
        nm.className = 'nm';
        nm.textContent = m.name;
        const sc = document.createElement('span');
        sc.className = 'note';
        sc.textContent = m.scope === 'global' ? 'was in all designs' : 'was in the design';

        const lab = document.createElement('label');
        lab.className = 'check';
        lab.append(cb, pv, nm);
        li.append(lab, sc);
        ul.appendChild(li);
        return { id: m.id, cb };
    });

    return new Promise(res => {
        let done = false;
        const finish = keep => {
            if (done) return;
            done = true;
            $('lmImportLinked').onclick = $('lmImportRegular').onclick = dlg.onclose = null;
            if (dlg.open) dlg.close();
            res(keep);
        };
        $('lmImportLinked').onclick = () => finish(new Set(boxes.filter(b => b.cb.checked).map(b => b.id)));
        $('lmImportRegular').onclick = () => finish(new Set());
        dlg.onclose = () => finish(new Set());
        dlg.showModal();
    });
}
