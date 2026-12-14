import { createSceneAudio } from 'noel/audio';
import { createTracker } from 'noel/camera';
import { createWorld } from 'noel/scene';

export function startGift(initial = {}, editing = () => false) {
  const byId = (id) => document.getElementById(id);
  const ids = ['frame-1', 'frame-2', 'frame-3', 'vinyl'];
  let songs = [],
    starMessage,
    originalWish;
  const songFor = (id) => songs[ids.indexOf(id)];
  const paths = {
    music: 'M9 17V6l11-2v11 M9 17c0 3-6 4-6 1s6-4 6-1 M20 15c0 3-6 4-6 1s6-4 6-1',
    pause: 'M8 5v14 M16 5v14',
    camera:
      'M7 12V6a1.4 1.4 0 012.8 0v5-7a1.4 1.4 0 012.8 0v7-6a1.4 1.4 0 012.8 0v7-4a1.4 1.4 0 012.8 0v7c0 4-2.5 6.5-6.1 6.5-2 0-3.4-.7-4.7-2.4L3.8 14c-1.1-1.6.8-3.2 2-1.8L7 13.4z',
  };
  function icon(id, type) {
    byId(id).innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      paths[type] +
      '"/></svg>';
  }
  for (const id of ['music', 'camera']) icon(id, id);
  function label(button, text) {
    button.title = text;
    button.setAttribute('aria-label', text);
  }
  let noticeTimer;
  function notice(text) {
    clearTimeout(noticeTimer);
    byId('notice').textContent = text;
    if (text) noticeTimer = setTimeout(() => (byId('notice').textContent = ''), 4200);
  }
  const player = byId('player'),
    music = byId('music');
  const ambient = player.getAttribute('src');
  const noHand = { present: false, gesture: 'idle', x: 0.5, y: 0.5 };
  const hand = { current: noHand },
    energy = { current: 0 };
  let ctx,
    analyser,
    bands,
    sampling = 0,
    track = ambient;
  function sample() {
    analyser.getByteFrequencyData(bands);
    let total = 0;
    for (const level of bands) total += level;
    energy.current = Math.min(1, total / (bands.length * 72));
    sampling = requestAnimationFrame(sample);
  }
  function reflect() {
    const playing = !player.paused && !player.ended;
    icon('music', playing ? 'pause' : 'music');
    label(music, playing ? '暂停音乐' : '播放音乐');
    music.setAttribute('aria-pressed', String(playing));
    if (!playing) {
      cancelAnimationFrame(sampling);
      sampling = 0;
      energy.current = 0;
    } else if (analyser && !sampling) sample();
  }
  async function toggleTrack(src) {
    if (track === src && !player.paused) {
      player.pause();
      sceneAudio?.cue('pause');
      return;
    }
    if (track !== src) {
      player.pause();
      track = src;
      player.volume = src === ambient ? 0.487 : 0.26;
      player.src = src;
      player.loop = src === ambient;
    }
    try {
      unlockAudio();
      await player.play();
      sceneAudio?.cue('play');
    } catch (e) {
      if (e.name !== 'AbortError') {
        notice('这首歌暂时无法播放');
        if (track === src && src !== ambient) {
          track = ambient;
          player.volume = 0.487;
          player.src = ambient;
          player.loop = true;
          reflect();
        }
      }
    }
  }
  let sceneAudio;
  function unlockAudio() {
    if (!window.AudioContext) return;
    try {
      if (!ctx) {
        ctx = new AudioContext();
        sceneAudio = createSceneAudio(ctx);
        if (location.protocol !== 'file:') {
          analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          bands = new Uint8Array(analyser.frequencyBinCount);
          analyser.connect(ctx.destination);
          ctx.createMediaElementSource(player).connect(analyser);
        }
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch {}
  }
  window.addEventListener('noel-audio-unlock', unlockAudio, { once: true });
  player.volume = 0.487;
  for (const e of ['playing', 'pause', 'ended', 'error']) player.addEventListener(e, reflect);
  music.onclick = () => toggleTrack(track);
  const guide = byId('guide');
  guide.addEventListener('toggle', () => sceneAudio?.cue(guide.open ? 'guideOn' : 'guideOff'));
  document.addEventListener('pointerdown', (e) => {
    if (guide.open && !guide.contains(e.target)) guide.open = false;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && guide.open) {
      guide.open = false;
      guide.querySelector('summary').focus();
    }
  });
  if (matchMedia('(pointer:coarse)').matches) {
    const labels = byId('hint').querySelectorAll('span');
    labels[1].lastChild.textContent = '双指缩放';
    labels[2].lastChild.textContent = '长按绽放';
  }
  function updateCountdown() {
    const now = new Date();
    const today = now.getMonth() === 11 && now.getDate() === 25;
    byId('count-label').textContent = today ? '今天是圣诞节' : '距离圣诞节';
    byId('count').hidden = today;
    if (today) return;
    const christmas = new Date(
      now.getFullYear() + (now.getMonth() === 11 && now.getDate() > 25 ? 1 : 0),
      11,
      25,
    );
    const minutes = Math.ceil((christmas - now) / 60000);
    byId('count').textContent =
      Math.floor(minutes / 1440) +
      ' 天　' +
      Math.floor((minutes % 1440) / 60) +
      ' 时　' +
      (minutes % 60) +
      ' 分';
  }
  updateCountdown();
  setInterval(updateCountdown, 1000);
  const camera = byId('camera');
  const preview = byId('preview');
  const tracking = byId('tracking');
  function showPreview(open) {
    tracking.classList.toggle('expanded', open);
    preview.setAttribute('aria-expanded', String(open));
    preview.textContent = open ? '收起画面' : '展开画面';
  }
  preview.onclick = () => {
    const open = !tracking.classList.contains('expanded');
    showPreview(open);
    sceneAudio?.cue(open ? 'show' : 'hide');
  };
  let cameraOn = false,
    cameraReady = false,
    world,
    entered = false;
  const gestureNames = {
    idle: '请将一只手放入镜头',
    fist: '握拳左右移动，转动圣诞树',
    zoom: '双指上移拉近，下移拉远',
    hover: '指尖对准相框，稍停放大',
    viewing: '相框已放大，移开指尖收回',
    open: '星光绽放，指向相框可放大',
    pinch: '捏合指尖，靠近粉色光点',
    holding: '已抓住光粉，松手放回',
  };
  const gestureLabel = byId('gesture-label');
  function onGesture(value) {
    const text = gestureNames[value] || gestureNames.idle;
    if (cameraReady && gestureLabel.textContent !== text) gestureLabel.textContent = text;
  }
  const tracker = createTracker(tracking, hand, (value) => {
    if (!cameraOn) return;
    if (value === 'waiting' || value === 'loading') {
      gestureLabel.textContent = value === 'waiting' ? '请允许使用摄像头' : '正在准备手势识别…';
      label(camera, '关闭摄像头');
      return;
    }
    if (value === 'ready') {
      cameraReady = true;
      onGesture('idle');
      label(camera, '关闭手势');
      return;
    }
    setCamera(false);
    notice(
      value === 'denied' ? '摄像头未授权，可以用鼠标或触屏操作' : '摄像头暂时不可用，可以用鼠标或触屏操作',
    );
  });
  function setCamera(enabled, request) {
    if (enabled === cameraOn) return;
    sceneAudio?.cue(enabled ? 'cameraOn' : 'cameraOff');
    gestureLabel.hidden = !enabled;
    showPreview(false);
    preview.hidden = !enabled;
    cameraOn = enabled;
    cameraReady = false;
    document.body.classList.toggle('gestures', enabled);
    camera.setAttribute('aria-pressed', String(enabled));
    label(camera, enabled ? '关闭手势' : '开启手势');
    if (enabled) tracker.start(request);
    else {
      tracker.stop();
      byId('record-hint').hidden = true;
    }
  }
  camera.onclick = () => setCamera(!cameraOn);
  const recordHint = byId('record-hint');
  function onRecordHint(x, y, half, id, handMode) {
    recordHint.hidden = x === null;
    if (recordHint.hidden) return;
    recordHint.style.left = 'clamp(75px,' + x * 100 + '%,calc(100% - 75px))';
    const below = y + half + 14 / innerHeight;
    const top = below * innerHeight < innerHeight - 124 ? below : y - half - 72 / innerHeight;
    recordHint.style.top = 'clamp(19px,' + top * 100 + '%,calc(100% - 118px))';
    const caption =
      (handMode ? '握拳' : '点击') + (track === songFor(id) && !player.paused ? '暂停' : '播放');
    if (recordHint.textContent !== caption) recordHint.textContent = caption;
  }
  let wishTimer;
  const wish = document.querySelector('.wish'),
    defaultWish = wish.textContent;
  function lightStar() {
    sceneAudio?.cue('focus', [0, 1.1, -1.5]);
    clearTimeout(wishTimer);
    wish.classList.add('lit');
    wish.textContent = starMessage;
    wishTimer = setTimeout(() => {
      wish.classList.remove('lit');
      wish.textContent = originalWish;
    }, 6500);
  }
  byId('star-button').onclick = byId('light-star').onclick = () => {
    guide.open = false;
    world?.shine();
  };
  function prepareScene() {
    const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
    try {
      world = createWorld(byId('world'), {
        lite: reduced,
        config: {
          spin: !reduced,
          particles: reduced ? 2500 : 7200,
          boxes: 36,
          bells: 78,
          primary: '#ffe1a3',
          accent: '#c66768',
          box1: '#873847',
          box2: '#40675e',
          bellColor: '#e3b56c',
        },
        hand: {
          get current() {
            return entered && !guide.open && !editing() ? hand.current : noHand;
          },
        },
        editing,
        audio: energy,
        onStar: lightStar,
        onSoundFrame: (state) => {
          if (entered && !editing()) sceneAudio?.frame(state);
        },
        onGesture,
        hasSong: (id) => Boolean(songFor(id)),
        onRecordHint,
        onStatus: (status) => document.body.classList.toggle('viewing', status === 'hover'),
        onPhoto: (id) => {
          if (songFor(id) && !editing()) toggleTrack(songFor(id));
        },
      });
    } catch (e) {
      window.firstCamera.cancel();
      camera.hidden = true;
      console.error(e);
    }
  }
  function enterScene() {
    entered = true;
    byId('notice').textContent = '';
    if (!player.paused) {
      unlockAudio();
      sceneAudio?.cue('enter');
    }
    const initial = window.firstCamera;
    if (!world) {
      byId('notice').textContent = '三维场景未能加载，请开启浏览器图形加速后刷新页面。';
      initial.cancel();
    } else if (window.entryChoice === 'camera') {
      const retry = byId('arrival').classList.contains('denied');
      const request = retry
        ? undefined
        : initial.promise.then((stream) => {
            if (!stream) throw new DOMException('Camera unavailable', 'NotAllowedError');
            return stream;
          });
      setCamera(true, request);
    } else initial.cancel();
    reflect();
  }
  // Music can also be placed in an empty slot, just like the original record.
  function recordCover() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const pen = canvas.getContext('2d');
    const cover = pen.createLinearGradient(0, 0, 512, 512);
    cover.addColorStop(0, '#426079');
    cover.addColorStop(1, '#112133');
    pen.fillStyle = cover;
    pen.fillRect(0, 0, 512, 512);
    for (let r = 211; r > 68; r -= 5) {
      pen.fillStyle = '#0e141f';
      pen.strokeStyle = r === 211 ? '#e4ba7f' : '#27313d';
      pen.beginPath();
      pen.arc(256, 256, r, 0, 2 * Math.PI);
      pen.fill();
      pen.stroke();
    }
    pen.fillStyle = '#dbb075';
    pen.beginPath();
    pen.arc(256, 256, 67, 0, 2 * Math.PI);
    pen.fill();
    pen.fillStyle = '#182b3b';
    pen.beginPath();
    pen.arc(256, 256, 12, 0, 2 * Math.PI);
    pen.fill();
    return canvas.toDataURL('image/png');
  }

  function applyContent({ photos = [], songs: next = [], greeting, message, template = false }) {
    songs = next;
    if (track !== ambient && !songs.includes(track)) {
      player.pause();
      track = ambient;
      player.src = ambient;
      player.loop = true;
      player.volume = 0.487;
      reflect();
    }
    byId('song-hint').hidden = !songs.some(Boolean);
    clearTimeout(wishTimer);
    wish.classList.remove('lit');
    originalWish = greeting || defaultWish;
    wish.textContent = originalWish;
    starMessage = message || '圣诞快乐！';
    if (!world) return;
    world.photos([]);
    const frames = ids.map((id, i) => ({
      id,
      url: photos[i] || (songs[i] ? recordCover() : null),
      musical: Boolean(songs[i]),
    }));
    world.photos(frames.filter((frame) => template || frame.url));
  }
  prepareScene();
  applyContent(initial);
  if (window.entryChoice) enterScene();
  else window.addEventListener('noel-enter', enterScene, { once: true });
  window.addEventListener('pagehide', (e) => {
    setCamera(false);
    if (!e.persisted) world?.dispose();
  });

  let cameraBeforeEditing = false;
  return {
    applyContent,
    suspendCamera() {
      cameraBeforeEditing = cameraOn;
      if (cameraOn) setCamera(false);
    },
    restoreCamera() {
      if (cameraBeforeEditing) setCamera(true);
      cameraBeforeEditing = false;
    },
    resume() {
      if (player.paused) toggleTrack(track);
    },
  };
}
