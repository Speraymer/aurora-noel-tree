// Make a gift from the published template and an explicit set of media.
// Never serialize the live page (extensions, unsaved fields, camera elements, etc.).
const root = new URL('../', import.meta.url);
const hands = {
  'hands.js': 45581,
  'hands.binarypb': 550,
  'hands_solution_packed_assets_loader.js': 8327,
  'hands_solution_packed_assets.data': 4326731,
  'hand_landmark_lite.tflite': 2071408,
  'hands_solution_simd_wasm_bin.js': 276479,
  'hands_solution_simd_wasm_bin.wasm': 6026259,
  'hands_solution_wasm_bin.js': 276474,
  'hands_solution_wasm_bin.wasm': 5917209,
};
const encode = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');

function asDataURL(file, type) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('无法读取素材，请重新选择文件。'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file.slice(0, file.size, type));
  });
}

async function resource(path, signal, size) {
  const url = new URL(path, root);
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) {
    throw new Error('请使用本站目录内的素材，或从电脑选择文件。');
  }
  // Retry a failed static GET once. Never retry an aborted export.
  for (let attempt = 0; attempt < 2; attempt++) {
    signal.throwIfAborted();
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
        mode: 'same-origin',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: attempt ? 'reload' : 'default',
      });
      if (!response.ok) throw new Error();
      const file = await response.blob();
      if (
        !file.size ||
        (size && file.size !== size) ||
        (!path.startsWith('index.html') && file.type.startsWith('text/html'))
      )
        throw new Error();
      return file;
    } catch {
      signal.throwIfAborted();
      if (attempt) throw new Error('没能下载完整的场景资源。请检查网络后重试，已选素材还在。');
    }
  }
}

function replaceOnce(source, part, replacement) {
  if (!part || source.indexOf(part) < 0 || source.indexOf(part) !== source.lastIndexOf(part)) {
    throw new Error('页面资源不完整，请稍后重试。');
  }
  return source.replace(part, () => replacement);
}

async function shell(signal) {
  const template = await (await resource('index.html?studio=1', signal)).text();
  const [page, code] = template.split('<!-- application -->');
  if (!code || !page.includes('<!-- /maker-only -->')) throw new Error('模板暂时无法读取，请稍后重试。');
  const { imports } = JSON.parse(code.match(/<script type="importmap" id="modules">([^<]+)<\/script>/)[1]);
  const scriptParts = Object.entries(imports).map(async ([id, path]) => {
    const file = await resource(path, signal);
    imports[id] = await asDataURL(file, 'text/javascript');
  });
  const cssLink = page.match(/<link rel="stylesheet" href="(gift\.css[^"]*)">/);
  const bgm = 'audio/silent-night-music-box.mp3';
  const data = async (path, mime) => asDataURL(await resource(path, signal), mime);
  const [style, regular, italic, icon, music, lake, credits] = await Promise.all([
    resource(cssLink[1], signal).then((r) => r.text()),
    data('fonts/cormorant.woff2', 'font/woff2'),
    data('fonts/cormorant-italic.woff2', 'font/woff2'),
    data('favicon.png', 'image/png'),
    data(bgm, 'audio/mpeg'),
    data('assets/winter-lake.webp', 'image/webp'),
    resource('来源.txt', signal).then((r) => r.text()),
    Promise.all(scriptParts),
  ]);
  let css = replaceOnce(style, 'fonts/cormorant.woff2', regular);
  css = replaceOnce(css, 'fonts/cormorant-italic.woff2', italic);
  let html = page.replace(/<!-- maker-only -->[\s\S]*?<!-- \/maker-only -->\s*/, '');
  html = replaceOnce(html, cssLink[0], '<style>' + css + '</style>');
  html = replaceOnce(html, 'favicon.png', icon);
  html = replaceOnce(html, bgm, music);
  return [
    html,
    '<script type="importmap">',
    encode({ imports }),
    '</script>',
    '<script>window.noelFiles=',
    encode({ 'assets/winter-lake.webp': lake }),
    ';</script>',
    '<!-- ',
    credits.replaceAll('--', '—'),
    ' -->\n',
  ];
}

// The same native ES modules run on the website and from file://. Only their
// import map changes. The creator, file controls and export code aren't shipped.
const bootstrap = [
  '<script type="module">',
  "import { startGift } from 'noel/app';",
  'const read = id => { const el = document.getElementById(id); const data = el.textContent; el.remove(); return data; };',
  "window.__MEDIAPIPE_ASSETS__ = JSON.parse(read('hands-data'));",
  "const gift = JSON.parse(read('gift-data'));",
  "const media = Array.from({length:gift.count}, (_, n) => read('media-' + n));",
  'const content = keys => keys.map(k => media[k] || null);',
  'startGift({ photos:content(gift.photos), songs:content(gift.songs), greeting:gift.greeting, message:gift.message });',
  '</script></body></html>\n',
].join('\n');

export async function exportGift(draft, signal, progress) {
  progress(2, '正在整理照片和音乐');
  const files = [],
    unique = new Map();
  const manifest = { version: 1, photos: [], songs: [], greeting: draft.greeting, message: draft.message };
  for (const key of ['photos', 'songs']) {
    for (const asset of draft[key]) {
      signal.throwIfAborted();
      if (!asset) {
        manifest[key].push(null);
        continue;
      }
      const file = asset.file || (await resource(asset.url, signal));
      const hash = asset.key || asset.url;
      if (!unique.has(hash)) {
        unique.set(hash, files.length);
        files.push(file);
      }
      manifest[key].push(unique.get(hash));
    }
  }
  manifest.count = files.length;
  progress(9, '正在打包圣诞树和背景音乐');
  const parts = await shell(signal);
  const model = {};
  let done = 0;
  const resources = Object.entries(hands);
  progress(20, '正在打包离线手势识别');
  await Promise.all(
    resources.map(async ([name, size]) => {
      const file = await resource('mediapipe/hands/' + name, signal, size);
      const type = name.endsWith('.js')
        ? 'text/javascript'
        : name.endsWith('.wasm')
          ? 'application/wasm'
          : 'application/octet-stream';
      model[name] = await asDataURL(file, type);
      progress(20 + Math.round((52 * ++done) / resources.length), '正在打包离线手势识别');
    }),
  );
  parts.push('<script type="application/json" id="hands-data">', encode(model), '</script>\n');
  const output = [new Blob(parts)];
  const index = [];
  let offset = output[0].size;
  function addData(id, type, data) {
    const start = new Blob(['<script type="' + type + '" id="' + id + '">']);
    const bytes = new Blob([data]);
    const end = '</script>\n';
    index.push([offset + start.size, bytes.size]);
    output.push(start, bytes, end);
    offset += start.size + bytes.size + end.length;
  }
  addData('gift-data', 'application/json', encode(manifest));
  for (const [i, file] of files.entries()) {
    signal.throwIfAborted();
    progress(73 + Math.round((24 * i) / files.length), '正在写入照片和音乐');
    // One data block per distinct file, even when several photos share a song.
    const url = await asDataURL(file, file.type);
    if (!/^data:(?:image|audio)\/[a-z0-9.+-]+;base64,/i.test(url))
      throw new Error('素材格式不受支持，请换一个文件。');
    addData('media-' + i, 'application/octet-stream', url);
  }
  signal.throwIfAborted();
  progress(99, '正在生成礼物文件');
  output.push(bootstrap, '<!-- noel-data ', encode(index), ' -->\n');
  return new Blob(output, { type: 'text/html;charset=utf-8' });
}
