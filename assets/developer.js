// This optional preview operates only on local File objects. No upload or storage.
export function openStudio(apply) {
  const button = document.createElement('button');
  button.id = 'dev-open';
  button.textContent = '开发者模式';
  button.setAttribute('aria-haspopup', 'dialog');
  document.querySelector('nav').append(button);
  const dialog = document.createElement('dialog');
  dialog.id = 'studio';
  dialog.setAttribute('aria-labelledby', 'studio-title');
  dialog.innerHTML = `
    <form method="dialog">
      <h2 id="studio-title">预览模板</h2>
      <p>所选文件仅在本页使用。刷新后恢复默认模板。</p>
      <div class="slots"></div>
      <label>唱片音乐<input type="file" accept="audio/*"></label>
      <label>星光祝福<input type="text" maxlength="32" placeholder="点亮树顶星时显示"></label>
      <div class="dev-actions">
        <button type="reset">恢复默认</button>
        <button value="cancel" formnovalidate>取消</button>
        <button value="apply">预览</button>
      </div>
    </form>`;
  document.body.append(dialog);
  for (const name of ['相框一', '相框二', '相框三', '唱片相框']) {
    const slot = document.createElement('label');
    slot.textContent = name;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    slot.append(input);
    dialog.querySelector('.slots').append(slot);
  }
  const form = dialog.querySelector('form');
  const inputs = [...form.querySelectorAll('input[type=file]')];
  const message = form.querySelector('input[type=text]');
  let urls = [];
  function preview(reset) {
    const old = urls;
    urls = reset ? [] : inputs.map((el) => (el.files[0] ? URL.createObjectURL(el.files[0]) : null));
    apply(urls.slice(0, 4), urls[4], reset ? '' : message.value.trim());
    for (const url of old) if (url) URL.revokeObjectURL(url);
  }
  button.onclick = () => dialog.showModal();
  form.addEventListener('submit', (e) => {
    if (e.submitter?.value === 'apply') preview(false);
  });
  form.addEventListener('reset', () => {
    preview(true);
    dialog.close();
  });
}
