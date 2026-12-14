// All distances use palm size as the unit. Use model space if the whole
// 3D skeleton is valid, otherwise correct for the input video's aspect ratio.
export const idle = Object.freeze({ present: false, gesture: 'idle', x: 0.5, y: 0.5 });
const fingers = [5, 9, 13, 17];
const xy = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const clamp = (v) => Math.max(0, Math.min(1, v));

function pose(points, aspect, world, active) {
  const use3D = world?.length === 21 && world.every((p) => xy(p) && Number.isFinite(p.z));
  const p = use3D ? world : points;
  const ratio = use3D ? 1 : aspect;
  const dist = (a, b) => Math.hypot((p[a].x - p[b].x) * ratio, p[a].y - p[b].y, use3D ? p[a].z - p[b].z : 0);
  const palm = Math.max(dist(0, 9), dist(5, 17) * 0.96);
  if (palm < (use3D ? 0.032 : 0.048)) return null;
  let straight = 0,
    bent = 0,
    closed = 0;
  for (let i = 0; i < 4; i++) {
    const b = fingers[i],
      j = b + 1,
      t = b + 3;
    const first = dist(b, j),
      last = dist(j, t),
      span = dist(b, t);
    if (first < palm * 0.042 || last < palm * 0.025) return null;
    // Cosine of the turn at the middle joint, independent of hand roll.
    const alignment = (span * span - first * first - last * last) / (2 * first * last);
    const reach = span / first,
      away = dist(t, 0) / Math.max(0.0001, dist(j, 0));
    if (reach > 1.38 && away > 1.06 && alignment > 0.25) straight |= 1 << i;
    if (
      (reach < 1.85 && (away < 1.07 || alignment < 0.35)) ||
      (reach < 2.3 && away < 0.9 && alignment < 0.25)
    )
      bent |= 1 << i;
    if (alignment < 0.42 && span < palm * 0.58 && away < 1.025) closed++;
  }
  const pinch = dist(4, 8) / palm;
  const thumbFolded = dist(4, 9) < palm * 0.78 && dist(4, 9) < dist(3, 9) + palm * 0.08;
  if (closed === 4 && thumbFolded) return 'fist';
  if (straight === 3 && (bent & 12) === 12 && pinch > 0.24) return 'zoom';
  // A closed fist can also bring thumb and index together.
  if (
    closed < 4 &&
    pinch < (active === 'pinch' ? 0.49 : 0.315) &&
    (dist(8, 5) > 0.33 * palm || (straight & 14) !== 0) &&
    dist(8, 0) > 0.78 * palm
  )
    return 'pinch';
  if (straight === 15 && pinch > 0.38) return 'open';
  if (straight === 1 && (bent & 6) === 6 && pinch > 0.34) return 'hover';
  return null;
}

export function createHandPresence() {
  let output = idle,
    previous = null,
    seen = -Infinity,
    missing = 0;
  let candidate = null,
    count = 0,
    since = 0,
    uncertain = 0;
  function reset() {
    previous = null;
    seen = -Infinity;
    missing = count = uncertain = 0;
    candidate = null;
    return (output = idle);
  }
  function hold() {
    // Freeze the last position. A held frame must never advance a dwell timer.
    return output.present ? { ...output, frozen: true } : idle;
  }
  function update(p, aspect, now, world, score) {
    if (now - seen > 215 || (output.present && now - output.time > 180)) reset();
    const valid =
      p?.length === 21 &&
      p.every(xy) &&
      (score == null || score >= 0.65) &&
      p[9].x >= 0 &&
      p[9].x <= 1 &&
      p[9].y >= 0 &&
      p[9].y <= 1 &&
      Math.hypot((p[5].x - p[17].x) * aspect, p[5].y - p[17].y) > 0.04;
    if (!valid) {
      count = 0;
      candidate = null;
      if ((++missing >= 2 && now - seen >= 60) || now - seen > 130) return reset();
      return hold();
    }
    const px = 1 - (p[5].x + p[9].x + p[17].x) / 3,
      py = (p[5].y + p[9].y + p[17].y) / 3;
    if (previous && Math.hypot((px - previous.x) * aspect, py - previous.y) > 0.32) reset();
    const first = !previous,
      dt = Math.max(1, Math.min(100, now - seen));
    previous = { x: px, y: py };
    missing = 0;
    seen = now;
    const next = pose(p, aspect, world, output.gesture);
    if (candidate !== next || !count) {
      candidate = next;
      count = 0;
      since = now;
    }
    count++;
    if (!next) {
      if (++uncertain >= 3 && now - since >= 72) output = idle;
      return hold();
    }
    uncertain = 0;
    const change = next !== output.gesture;
    // Confirm a new pose exactly once, on independent camera frames.
    if (change && (count < 2 || now - since < (output.present ? 30 : 55))) return hold();
    const pinch = next === 'pinch';
    const x = clamp(1 - (pinch ? (p[4].x + p[8].x) / 2 : p[8].x));
    const y = clamp(pinch ? (p[4].y + p[8].y) / 2 : p[8].y);
    const delta = Math.hypot(x - output.x, y - output.y);
    const alpha = first || change ? 1 : 1 - Math.exp(-dt / (14 + 65 * Math.exp(-delta * 54)));
    const palmAlpha = change ? 1 : 1 - Math.exp(-dt / 24);
    output = {
      present: true,
      gesture: next,
      time: now,
      count,
      x: output.x + (x - output.x) * alpha,
      y: output.y + (y - output.y) * alpha,
      palmX: change ? px : output.palmX + (px - output.palmX) * palmAlpha,
      palmY: change ? py : output.palmY + (py - output.palmY) * palmAlpha,
    };
    return output;
  }
  return { update, reset };
}
