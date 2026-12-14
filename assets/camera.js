import { createHandPresence, idle } from './hand-presence.js';

const asset = (name) => window.__MEDIAPIPE_ASSETS__?.[name] || './mediapipe/hands/' + name;
const bones = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];
let script;
function loadHands() {
  if (window.Hands) return Promise.resolve();
  return (script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = asset('hands.js');
    tag.onload = resolve;
    tag.onerror = () => {
      script = null;
      tag.remove();
      reject(new Error('Hands unavailable'));
    };
    document.head.append(tag);
  }));
}
export function requestCamera() {
  const request = navigator.mediaDevices?.getUserMedia?.({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
    audio: false,
  });
  return request || Promise.reject(new Error('Camera unavailable'));
}

export function createTracker(root, hand, onStatus) {
  const video = root.querySelector('video'),
    canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d'),
    cursor = root.querySelector('.hand-cursor');
  const gate = createHandPresence();
  const frame = root.querySelector('.hand-frame');
  let lastLandmarks = 0;
  function sizeFrame() {
    if (!video.srcObject || !video.videoWidth || !video.videoHeight) return;
    const width = video.videoWidth,
      height = video.videoHeight;
    frame.style.setProperty('--video-aspect', String(width / height));
    canvas.width = width;
    canvas.height = height;
    frame.hidden = false;
  }
  video.addEventListener('resize', sizeFrame);

  function showEdges(points) {
    const now = performance.now();
    const previous = frame.dataset.edge || '';
    let next = '';
    if (points) {
      lastLandmarks = now;
      // Use all 21 landmarks in the original input, after undoing any detector padding.
      // The mirrored preview puts x=1 on the left.
      let left = 1,
        right = 1,
        top = 1,
        bottom = 1;
      for (const p of points) {
        left = Math.min(left, 1 - p.x);
        right = Math.min(right, p.x);
        top = Math.min(top, p.y);
        bottom = Math.min(bottom, 1 - p.y);
      }
      // Separate enter and release thresholds prevent flicker at the boundary.
      const near = (edge, gap) => gap < (previous.includes(edge) ? 0.13 : 0.09);
      const sides = [];
      if (near('left', left)) sides.push('left');
      if (near('right', right)) sides.push('right');
      if (near('top', top)) sides.push('top');
      if (near('bottom', bottom)) sides.push('bottom');
      next = sides.join(' ');
    } else if (session && !document.hidden && now - lastLandmarks < 420) {
      // Leave the direction visible briefly if a fingertip goes out of frame.
      return;
    }
    if (previous !== next) frame.dataset.edge = next;
  }
  let session = null;
  // The lite palm detector sometimes misses a hand that fills the camera.
  // Try a wider field on a fresh frame, with no second inference in that frame.
  const padded = document.createElement('canvas'),
    pad = padded.getContext('2d', { alpha: false });
  const scale = 0.43;
  function inputFrame(s) {
    const w = video.videoWidth,
      h = video.videoHeight;
    s.wide = pad && (s.closeUp || (s.misses >= 3 && s.misses % 4 === 3));
    if (!s.wide) return video;
    if (padded.width !== w || padded.height !== h) {
      padded.width = w;
      padded.height = h;
    }
    pad.fillStyle = '#e8e8e8';
    pad.fillRect(0, 0, w, h);
    pad.drawImage(video, (w * (1 - scale)) / 2, (h * (1 - scale)) / 2, w * scale, h * scale);
    return padded;
  }
  function toVideo(point) {
    return { x: (point.x - 0.5) / scale + 0.5, y: (point.y - 0.5) / scale + 0.5, z: point.z / scale };
  }
  function display(value, points) {
    hand.current = value;
    cursor.hidden = !value.present || !['hover', 'pinch', 'open'].includes(value.gesture);
    if (!cursor.hidden) {
      cursor.style.left = value.x * 100 + '%';
      cursor.style.top = value.y * 100 + '%';
      cursor.dataset.pinch = String(value.gesture === 'pinch');
    }
    const drawable =
      points?.length === 21 && points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    showEdges(drawable ? points : null);
    if (!ctx) return;
    if (!drawable) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const w = video.videoWidth,
      h = video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = value.present ? '#b9e9d9' : '#aac5c3';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const [a, b] of bones) {
      ctx.moveTo(points[a].x * w, points[a].y * h);
      ctx.lineTo(points[b].x * w, points[b].y * h);
    }
    ctx.stroke();
    ctx.fillStyle = '#ffe2ac';
    for (const p of points) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function stop() {
    const s = session;
    session = null;
    if (s) {
      clearTimeout(s.timeout);
      clearInterval(s.watch);
      if (s.videoFrames) video.cancelVideoFrameCallback(s.frame);
      else cancelAnimationFrame(s.frame);
      s.stream?.getTracks().forEach((track) => track.stop());
      if (!s.busy) closeModel(s);
    }
    video.srcObject = null;
    frame.hidden = true;
    lastLandmarks = 0;
    display(gate.reset());
  }
  function closeModel(s) {
    const model = s.model;
    s.model = null;
    if (model) Promise.resolve(model.close()).catch(() => {});
  }
  function fail(s, reason) {
    if (session !== s) return;
    stop();
    onStatus(reason);
  }
  async function start(request) {
    stop();
    const s = (session = {
      videoFrames: !!video.requestVideoFrameCallback,
      lastFrame: -1,
      lastResult: 0,
      busy: false,
      misses: 0,
      closeUp: false,
    });
    onStatus('waiting');
    try {
      const stream = await (request || requestCamera());
      if (session !== s) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      s.stream = stream;
      stream.getVideoTracks()[0].addEventListener('ended', () => fail(s, 'ended'), { once: true });
      onStatus('loading');
      video.srcObject = stream;
      s.timeout = setTimeout(() => fail(s, 'error'), 90000);
      await Promise.all([loadHands(), video.play()]);
      if (session !== s) return;
      sizeFrame();
      for (let attempt = 0; attempt < 2; attempt++) {
        const model = (s.model = new window.Hands({ locateFile: asset }));
        model.setOptions({
          maxNumHands: 1,
          modelComplexity: 0,
          minDetectionConfidence: 0.78,
          minTrackingConfidence: 0.72,
        });
        model.onResults((result) => {
          if (session !== s || model !== s.model || document.hidden) return;
          let pts = result.multiHandLandmarks?.[0];
          if (s.wide && pts) pts = pts.map(toVideo);
          if (pts && pts[9].x >= 0 && pts[9].x <= 1 && pts[9].y >= 0 && pts[9].y <= 1) {
            s.misses = 0;
            s.closeUp = !!s.wide;
          } else {
            pts = null;
            s.misses++;
            if (s.misses >= 2) s.closeUp = false;
          }
          s.lastResult = performance.now();
          const value = gate.update(
            pts,
            video.videoWidth / Math.max(1, video.videoHeight),
            s.lastResult,
            result.multiHandWorldLandmarks?.[0],
            result.multiHandedness?.[0]?.score,
          );
          display(value, pts);
        });
        s.busy = true;
        try {
          await model.initialize();
          break;
        } catch (error) {
          closeModel(s);
          if (attempt || session !== s) throw error;
        } finally {
          s.busy = false;
          if (session !== s) closeModel(s);
        }
      }
      if (session !== s) return;
      clearTimeout(s.timeout);
      onStatus('ready');
      function schedule() {
        s.frame = s.videoFrames
          ? video.requestVideoFrameCallback(processFrame)
          : requestAnimationFrame(processFrame);
      }
      async function processFrame(now, meta) {
        if (session !== s) return;
        schedule();
        const stamp = meta?.mediaTime ?? video.currentTime;
        // Never queue inference. Only consume a new frame while the model is free.
        if (s.busy || document.hidden || video.readyState < 2 || stamp === s.lastFrame) return;
        s.lastFrame = stamp;
        s.busy = true;
        try {
          await s.model.send({ image: inputFrame(s) });
        } catch {
          fail(s, 'error');
        } finally {
          s.busy = false;
          if (session !== s) closeModel(s);
        }
      }
      s.watch = setInterval(() => {
        if (s.lastResult && performance.now() - s.lastResult > 200) {
          lastLandmarks = -Infinity;
          s.lastResult = 0;
          display(gate.reset());
        }
      }, 80);
      schedule();
    } catch (error) {
      fail(s, error?.name === 'NotAllowedError' ? 'denied' : 'error');
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) display(gate.reset());
  });
  return { start, stop };
}
