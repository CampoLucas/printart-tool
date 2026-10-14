/** Asks for confirmation in a dialog. Resolves true when the user clicks the confirm button. */
function confirmDialog(title, text, okLabel) {
    const dlg = $('confirmDlg');
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text || '';
    $('confirmOk').textContent = okLabel || 'OK';
    dlg.returnValue = '';

    return new Promise(res => {
        dlg.onclose = () => {
            dlg.onclose = null;
            res(dlg.returnValue === 'ok');
        };
        dlg.showModal();
    });
}
