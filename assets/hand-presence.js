export function createHandPresence(classifierFactory, idle, onArmed) {
  let classify = classifierFactory();
  let armed = false;
  let lastSeen = -Infinity;
  let output = idle;
  let candidate = "";
  let since = 0;
  let count = 0;
  let previousPalm = null;
  let firstSeen = 0;
  let samples = 0;
  let missing = false;

  function reset() {
    classify = classifierFactory();
    lastSeen = -Infinity;
    output = idle;
    candidate = "";
    count = 0;
    previousPalm = null;
    samples = 0;
    missing = false;
    if (armed) onArmed(false);
    armed = false;
  }

  function update(points, aspect, now, world, handednessScore) {
    if (now - lastSeen > (missing ? 180 : 450) && lastSeen !== -Infinity) reset();
    const valid = points?.length === 21 &&
      points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)) &&
      (handednessScore == null || handednessScore >= 0.65) &&
      points[9].x >= 0 && points[9].x <= 1 && points[9].y >= 0 && points[9].y <= 1 &&
      Math.hypot((points[5].x - points[17].x) * aspect, points[5].y - points[17].y) > 0.04;
    if (!valid) {
      missing = true;
      if (!armed || now - lastSeen >= 180) reset();
      return output;
    }
    const palm = points[9];
    if (previousPalm && Math.hypot((palm.x - previousPalm.x) * aspect, palm.y - previousPalm.y) > 0.32) reset();
    previousPalm = {x: palm.x, y: palm.y};
    if (samples === 0) firstSeen = now;
    samples++;
    missing = false;
    lastSeen = now;
    const hand = classify(points, aspect, now, world);
    if (candidate !== hand.gesture) {
      candidate = hand.gesture;
      since = now;
      count = 0;
    }
    count++;
    if (!armed) {
      if (samples < 4 || now - firstSeen < 220) return idle;
      armed = true;
      onArmed(true);
    }
    const burst = candidate === "open" || candidate === "pinch";
    output = burst && (count < 3 || now - since < 140)
      ? { ...hand, gesture: "hover" } : hand;
    return output;
  }
  return { update, reset };
}
