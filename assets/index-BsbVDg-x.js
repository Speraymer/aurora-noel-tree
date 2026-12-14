// Original seeded random sequence for the tree and the night sky.
export function r(h) {
  return () => {
    ((h |= 0), (h = (h + 1831565813) | 0));
    let E = Math.imul(h ^ (h >>> 15), 1 | h);
    return ((E = (E + Math.imul(E ^ (E >>> 7), 61 | E)) ^ E), ((E ^ (E >>> 14)) >>> 0) / 4294967296);
  };
}
