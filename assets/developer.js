import { startGift } from 'noel/app';
import { photos, songs } from '../song.js?v=studio1';
import { photoAsset, songAsset, release } from './media.js?v=1';
import { exportGift } from './export.js?v=1';
import { restoreGift } from './restore.js?v=1';

const $ = (id) => document.getElementById(id);
const dialog = $('studio');
const arrival = $('arrival');
const direct = new URLSearchParams(location.search).get('dev') === '1';
const scene = startGift({ photos, songs, template: true }, () => dialog.open);
const openButton = $('dev-open');
const entryButton = openButton.cloneNode(true);
entryButton.id = 'make-from-entry';
arrival.append(entryButton);
document.querySelector('nav').append(openButton);
const greeting = $('greeting-text'),
  message = $('star-text');
const status = $('export-status'),
  feedback = status.parentElement;
const download = $('repeat-download');
const player = $('player');
const audition = new Audio();
audition.volume = 0.32;
const defaults = (paths) =>
  Array.from({ length: 4 }, (_, i) => (paths[i] ? { url: paths[i], name: '默认素材' } : null));
let prints = defaults(photos),
  tracks = defaults(songs);
let resume = false,
  busy = false,
  exporting = null;
let listening = -1,
  dragging = -1,
  dirty = false;

function draft() {
  return { photos: prints, songs: tracks, greeting: greeting.value.trim(), message: message.value.trim() };
}
function openEditor(fromEntry = false) {
  if (arrival.open) {
    window.firstCamera.cancel();
    arrival.close('pointer');
  }
  $('guide').open = false;
  resume = fromEntry || !player.paused;
  player.pause();
  scene.suspendCamera();
  dialog.showModal();
  dialog.scrollTop = 0;
}
function closeEditor(preview) {
  if (busy) return;
  stopListening();
  const config = draft();
  const urls = (list) =>
    list.map((asset) => {
      if (!asset) return null;
      return asset.key ? list.find((item) => item?.key === asset.key).url : asset.url;
    });
  const template = !preview && ![...prints, ...tracks, config.greeting, config.message].some(Boolean);
  scene.applyContent({ ...config, photos: urls(prints), songs: urls(tracks), template });
  dialog.close();
  scene.restoreCamera();
  if (resume || preview) scene.resume();
  openButton.focus({ preventScroll: true });
}
openButton.onclick = () => openEditor();
entryButton.onclick = () => openEditor(true);
$('studio-close').onclick = () => closeEditor(false);
$('show-gift').onclick = () => closeEditor(true);
dialog.oncancel = (event) => {
  event.preventDefault();
  if (exporting) exporting.abort();
  else closeEditor(false);
};

function setNotice(text = '', error = false) {
  status.textContent = text;
  feedback.hidden = !text;
  feedback.classList.toggle('error', error);
  if (text) requestAnimationFrame(() => feedback.scrollIntoView({ block: 'nearest' }));
}
function clearDownload() {
  if (download.hasAttribute('href')) URL.revokeObjectURL(download.href);
  download.removeAttribute('href');
  download.hidden = true;
}
function changed() {
  dirty = true;
  clearDownload();
  setNotice();
  refresh();
}
function controls() {
  $('studio-fields').disabled = busy;
  for (const id of ['studio-close', 'show-gift', 'export-gift']) $(id).disabled = busy;
  $('clear-all').disabled = busy || ![...prints, ...tracks, greeting.value, message.value].some(Boolean);
  $('batch').disabled = prints.every(Boolean);
  $('stop-export').hidden = $('export-progress').hidden = !exporting;
  dialog.setAttribute('aria-busy', String(busy));
}
function lock(value) {
  busy = value;
  controls();
}
function title(button, text) {
  button.title = text;
  button.setAttribute('aria-label', text);
}
function refresh() {
  const n = prints.filter(Boolean).length;
  $('frame-count').textContent = '相框　' + n + ' / 4';
  const files = new Map();
  for (const item of [...prints, ...tracks]) if (item?.file) files.set(item.key, item.file.size);
  const bytes = [...files.values()].reduce((sum, size) => sum + size, 0);
  $('size-note').textContent =
    '导出为单个 HTML 文件，约 ' + (27.03 + (bytes * 4) / 3e6).toFixed(1) + ' MB，可离线打开。';
  slots.forEach((slot, i) => {
    const find = (name) => slot.querySelector('.' + name);
    const image = slot.querySelector('img');
    const print = prints[i],
      song = tracks[i],
      place = '相框 ' + (i + 1);
    slot.classList.toggle('has-photo', !!print);
    slot.classList.toggle('has-song', !!song);
    if (print) image.src = print.url;
    else image.removeAttribute('src');
    image.hidden = !print;
    find('empty-print').hidden = !!print;
    find('swap-print').hidden = find('remove-photo').hidden = !print;
    find('choose-photo').draggable = !!print;
    title(find('choose-photo'), place + (print ? '，点击更换，拖动可与其他相框交换' : '，添加照片'));
    title(find('remove-photo'), '移除' + place + (song ? '的照片和配乐' : '的照片'));
    const fit = find('fit-photo');
    fit.hidden = !print?.rectangular;
    title(fit, print?.crop ? '显示完整照片' : '居中裁切，铺满相框');
    fit.querySelector('use').setAttribute('href', print?.crop ? '#art-fit' : '#art-cut');
    const choose = find('choose-song'),
      listen = find('hear-song');
    choose.querySelector('span').textContent = song ? song.name : '添加音乐';
    title(choose, song ? song.name + '，点击更换配乐' : '给' + place + '添加音乐');
    listen.hidden = find('remove-song').hidden = !song;
    title(find('remove-song'), '移除' + place + '的配乐');
  });
  updateAudition();
  controls();
}
function updateAudition() {
  slots.forEach((slot, i) => {
    const listen = slot.querySelector('.hear-song');
    const playing = i === listening && !audition.paused;
    listen.querySelector('use').setAttribute('href', playing ? '#art-pause' : '#art-play');
    title(listen, (playing ? '暂停试听' : '试听') + '相框 ' + (i + 1) + ' 的配乐');
  });
}
function stopListening() {
  listening = -1;
  audition.pause();
  audition.removeAttribute('src');
  audition.load();
  updateAudition();
}
async function hear(i) {
  if (listening === i && !audition.paused) {
    audition.pause();
    return;
  }
  if (listening !== i) {
    listening = i;
    audition.src = tracks[i].url;
  }
  try {
    await audition.play();
  } catch (e) {
    if (e.name !== 'AbortError') setNotice('无法试听，请换一首歌曲。', true);
  }
}
for (const name of ['playing', 'pause', 'ended']) audition.addEventListener(name, updateAudition);

function assign(list, i, value) {
  release(list[i]);
  list[i] = value;
}
async function readFiles(action) {
  if (busy) return;
  lock(true);
  stopListening();
  setNotice('正在读取素材…');
  try {
    await action();
  } catch (e) {
    setNotice(e.message, true);
  } finally {
    lock(false);
  }
}
function addPhotos(files, first = -1) {
  if (!files.length) return;
  const empty = prints.flatMap((print, i) => (print || i === first ? [] : [i]));
  const positions = first < 0 ? empty : [first, ...empty];
  if (!positions.length) return setNotice('相框已满，点击照片可以单独更换。', true);
  readFiles(async () => {
    const errors = [];
    let placed = 0;
    for (const file of files) {
      if (placed === positions.length) {
        errors.push('相框已满，多出的照片未添加。');
        break;
      }
      try {
        const next = await photoAsset(file);
        assign(prints, positions[placed++], next);
        changed();
      } catch (e) {
        if (!errors.includes(e.message)) errors.push(e.message);
      }
    }
    if (errors.length) setNotice(errors.join(' '), true);
  });
}
function addSong(file, i) {
  if (!file) return;
  readFiles(async () => {
    const song = await songAsset(file);
    assign(tracks, i, song);
    changed();
  });
}
function choose(button, input, callback) {
  button.onclick = () => input.click();
  input.onchange = () => {
    const files = [...input.files];
    input.value = '';
    if (files.length) callback(files);
  };
}
function isAudio(file) {
  return file.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac|opus|flac|oga|webm)$/i.test(file.name);
}
function makeSlot(i) {
  const slot = $('frame-editor').content.firstElementChild.cloneNode(true);
  const find = (name) => slot.querySelector('.' + name);
  slot.setAttribute('aria-label', '相框 ' + (i + 1));
  find('slot-number').textContent = '0' + (i + 1);
  choose(find('choose-photo'), find('photo-file'), (files) => addPhotos(files, i));
  choose(find('choose-song'), find('song-file'), (files) => addSong(files[0], i));
  find('hear-song').onclick = () => hear(i);
  find('remove-song').onclick = () => {
    stopListening();
    assign(tracks, i, null);
    changed();
  };
  find('remove-photo').onclick = () => {
    if (tracks[i] && !confirm('同时移除相框 ' + (i + 1) + ' 的照片和配乐？')) return;
    stopListening();
    assign(prints, i, null);
    assign(tracks, i, null);
    changed();
  };
  find('fit-photo').onclick = () =>
    readFiles(async () => {
      const print = prints[i];
      const next = await photoAsset(print.original, !print.crop);
      assign(prints, i, next);
      changed();
    });
  find('choose-photo').ondragstart = (event) => {
    if (busy || !prints[i]) return event.preventDefault();
    dragging = i;
    event.dataTransfer.setData('text/plain', String(i + 1));
    event.dataTransfer.effectAllowed = 'move';
  };
  slot.ondragover = (event) => {
    event.preventDefault();
    if (!busy && (dragging >= 0 || event.dataTransfer.types.includes('Files'))) slot.classList.add('over');
  };
  slot.ondragleave = (event) => {
    if (!slot.contains(event.relatedTarget)) slot.classList.remove('over');
  };
  slot.ondrop = (event) => {
    event.preventDefault();
    slot.classList.remove('over');
    if (busy) return;
    if (dragging >= 0) {
      if (dragging !== i) {
        stopListening();
        for (const list of [tracks, prints]) [list[i], list[dragging]] = [list[dragging], list[i]];
        changed();
      }
      dragging = -1;
      return;
    }
    const files = [...event.dataTransfer.files];
    if (!files.length) return;
    if (files.length === 1 && isAudio(files[0])) addSong(files[0], i);
    else if (files.some(isAudio)) setNotice('请把歌曲单独拖到对应的照片上。', true);
    else addPhotos(files, i);
  };
  dialog.querySelector('.slots').append(slot);
  return slot;
}
const slots = Array.from({ length: 4 }, (_, i) => makeSlot(i));
document.addEventListener('dragend', () => {
  dragging = -1;
  for (const slot of slots) slot.classList.remove('over');
});
for (const event of ['dragover', 'drop'])
  document.addEventListener(event, (e) => {
    if (e.dataTransfer.types.includes('Files')) e.preventDefault();
  });
choose($('batch'), $('batch-files'), (files) => addPhotos(files));
choose($('restore'), $('restore-file'), (files) => {
  if (dirty && !confirm('打开礼物会替换尚未导出的照片、音乐和祝福。继续打开？')) return;
  readFiles(async () => {
    let saved;
    try {
      saved = await restoreGift(files[0]);
    } catch {
      throw new Error('无法读取这份礼物。请选择本页导出的完整 HTML 文件，原来的素材还在。');
    }
    [...prints, ...tracks].forEach(release);
    prints = saved.photos;
    tracks = saved.songs;
    greeting.value = saved.greeting;
    message.value = saved.message;
    changed();
    dirty = false;
    setNotice('已打开礼物。修改后可重新导出，原文件会保留。');
  });
});
greeting.oninput = message.oninput = changed;
$('clear-all').onclick = () => {
  if (!confirm('清空四个相框、配乐和两句祝福？')) return;
  stopListening();
  [...prints, ...tracks].forEach(release);
  prints = defaults(photos);
  tracks = defaults(songs);
  greeting.value = message.value = '';
  changed();
  dirty = false;
};
$('stop-export').onclick = () => exporting?.abort();
$('export-gift').onclick = async () => {
  if (busy) return;
  stopListening();
  clearDownload();
  exporting = new AbortController();
  const { signal } = exporting;
  lock(true);
  try {
    const file = await exportGift(draft(), signal, (amount, text) => {
      if (signal.aborted) return;
      $('export-progress').value = amount;
      setNotice(text + '　' + amount + '%');
    });
    signal.throwIfAborted();
    download.href = URL.createObjectURL(file);
    download.hidden = false;
    download.click();
    dirty = false;
    setNotice(
      '礼物已生成（' +
        (file.size / 1e6).toFixed(1) +
        ' MB）。把下载的 HTML 文件发给对方，保存到电脑后用浏览器打开。',
    );
  } catch (e) {
    if (signal.aborted) setNotice('已取消导出，素材已保留。');
    else {
      exporting.abort();
      setNotice(e.message, true);
    }
  } finally {
    exporting = null;
    lock(false);
  }
};
window.addEventListener('beforeunload', (event) => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = true;
});
window.addEventListener('pagehide', (e) => {
  stopListening();
  if (!e.persisted) {
    exporting?.abort();
    clearDownload();
    [...prints, ...tracks].forEach(release);
  }
});
refresh();
if (direct) openEditor(true);
