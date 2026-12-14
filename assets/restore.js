import { photoAsset, songAsset, release } from './media.js?v=1';

function check(condition) {
  if (!condition) throw new Error('无法读取这份礼物。请使用本页导出的完整 HTML 文件。');
}

// Treat a gift as untrusted bytes. The small footer points directly to the
// user's data. Never open the HTML, parse it as a document or run its scripts.
export async function restoreGift(file) {
  const tail = await file.slice(-512).text();
  const footer = tail.match(/<!-- noel-data (\[\[[\d,\[\]]+\]\]) -->\s*$/);
  check(footer);
  const blocks = JSON.parse(footer[1]);
  check(Array.isArray(blocks) && blocks.length >= 1 && blocks.length <= 9);
  async function read(index, maxBytes) {
    const block = blocks[index];
    check(Array.isArray(block) && block.length === 2 && block.every(Number.isSafeInteger));
    const [start, size] = block;
    check(start >= 0 && size > 0 && size <= maxBytes && start + size <= file.size);
    return file.slice(start, start + size).text();
  }

  const meta = JSON.parse(await read(0, 2048));
  check(meta?.version === 1 && meta.count === blocks.length - 1);
  for (const text of [meta.greeting, meta.message]) check(typeof text === 'string' && text.length <= 42);
  const valid = (n) => n === null || (Number.isInteger(n) && n >= 0 && n < meta.count);
  for (const ids of [meta.photos, meta.songs])
    check(Array.isArray(ids) && ids.length === 4 && ids.every(valid));

  const media = new Map();
  async function getFile(n, image, slot) {
    if (!media.has(n)) {
      const url = await read(n + 1, (image ? 86 : 134) * 1024 * 1024);
      const prefix = url.match(
        /^data:(image\/(?:webp|png|jpeg)|audio\/(?:mpeg|mp4|aac|wav|ogg|flac|webm));base64,/,
      );
      check(prefix);
      // Only decode an allowlisted data URI, never an external URL.
      const blob = await (await fetch(url)).blob();
      check(blob.type === prefix[1]);
      media.set(n, blob);
    }
    const blob = media.get(n);
    check(blob.type.startsWith(image ? 'image/' : 'audio/'));
    return new File([blob], (image ? '照片 ' : '配乐 ') + (slot + 1), { type: blob.type });
  }

  const photos = [],
    songs = [];
  try {
    for (let i = 0; i < 4; i++) {
      const photo = meta.photos[i],
        song = meta.songs[i];
      photos.push(photo === null ? null : await photoAsset(await getFile(photo, true, i), false, true));
      songs.push(song === null ? null : await songAsset(await getFile(song, false, i)));
    }
    return { photos, songs, greeting: meta.greeting, message: meta.message };
  } catch (error) {
    [...photos, ...songs].forEach(release);
    throw error;
  }
}
