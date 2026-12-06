/** Générateur pseudo-aléatoire déterministe (mulberry32) : même graine = même partie. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const melange = (seed: number, ...n: number[]) =>
  n.reduce((h, x) => Math.imul(h ^ (x + 0x9e3779b9), 2654435761) >>> 0, seed >>> 0);
