const MiB = 1024 * 1024;

async function asset(file, name, details) {
  // A stable key lets the preview and file use the same song for duplicate binds.
  let key = file;
  if (crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    key = file.type + ':' + Array.from(new Uint8Array(hash)).join('-');
  }
  return { file, name, key, url: URL.createObjectURL(file), ...details };
}

export function release(item) {
  if (item?.file) URL.revokeObjectURL(item.url);
}

// Make a square print for the original frame geometry. The default keeps all
// edges of the photo, using a blurred extension in the two empty margins.
// Only this rendered print is embedded, without original filenames or EXIF.
export async function photoAsset(file, crop = false, restored = false) {
  if (!file.size || file.size > 64 * MiB) throw new Error('请选择一张小于 64 MB 的有效图片。');
  const error = '无法读取照片，请选择 JPG、PNG、WebP 等常用图片。';
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bitmap) throw new Error(error);
  const { width, height } = bitmap;
  // The editor already rendered this square print. Reusing it avoids a new
  // lossy compression pass every time someone changes only a greeting.
  if (restored && file.type === 'image/webp' && width === height && width <= 1280) {
    bitmap.close();
    if ((await file.slice(8, 12).text()) !== 'WEBP') throw new Error(error);
    return asset(file, file.name);
  }
  const size = Math.min(1280, Math.max(512, width, height));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d', { alpha: false });
  try {
    g.imageSmoothingQuality = 'high';
    const draw = (scale) => {
      const w = width * scale,
        h = height * scale;
      g.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
    };
    g.fillStyle = '#192938';
    g.fillRect(0, 0, size, size);
    const cover = size / Math.min(width, height);
    if (width !== height && !crop) {
      g.save();
      g.filter = 'blur(' + Math.round(size * 0.035) + 'px) brightness(0.65)';
      draw(cover * 1.22);
      g.restore();
      draw(size / Math.max(width, height));
    } else draw(cover);
  } finally {
    bitmap.close();
  }
  const print = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.94));
  if (!print) throw new Error(error);
  return asset(print, file.name, { original: file, rectangular: width !== height, crop });
}

export async function songAsset(file) {
  if (!file.size || file.size > 100 * MiB) throw new Error('请选择一首小于 100 MB 的有效歌曲。');
  const extension = file.name.split('.').pop().toLowerCase();
  const formats = {
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    flac: 'audio/flac',
    webm: 'audio/webm',
  };
  const mime = Object.hasOwn(formats, extension)
    ? formats[extension]
    : Object.values(formats).find((type) => type === file.type);
  const error = '这首歌无法播放，请换一份可正常播放的 MP3、M4A 或 WAV 文件。';
  if (!mime) throw new Error(error);
  const item = await asset(file.slice(0, file.size, mime), file.name);
  const player = new Audio();
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(error)), 15000);
      player.oncanplay = player.onerror = (event) => {
        clearTimeout(timer);
        if (event.type === 'error' || !(player.duration > 0 && Number.isFinite(player.duration))) {
          reject(new Error(error));
        } else {
          item.duration = player.duration;
          resolve();
        }
      };
      player.preload = 'auto';
      player.src = item.url;
    });
    return item;
  } catch (e) {
    release(item);
    throw e;
  } finally {
    player.oncanplay = player.onerror = null;
    player.removeAttribute('src');
    player.load();
  }
}
