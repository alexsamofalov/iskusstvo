/**
 * Bar heights (percent) for a decorative waveform, seeded by the track so each one keeps its
 * shape. Real peaks would need the audio itself, which the storage serves without CORS.
 */
export function waveform(seed: string, bars = 60): number[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const random = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  return Array.from({ length: bars }, (_, i) => {
    // A swell through the middle, tapering at the end, with noise on top.
    const envelope = 0.55 + 0.35 * Math.sin((i / bars) * Math.PI) - (i > bars * 0.8 ? 0.3 : 0);
    return Math.round(Math.max(12, Math.min(100, (envelope + (random() - 0.5) * 0.5) * 100)));
  });
}
