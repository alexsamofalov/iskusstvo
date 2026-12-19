/** MPEG-1 Layer III, no CRC, 128 kbit/s, 44.1 kHz, mono: one frame is 417 bytes, 1152 samples. */
const FRAME_HEADER = [0xff, 0xfb, 0x90, 0xc0];
const FRAME_BYTES = Math.floor((144 * 128_000) / 44_100);

/**
 * A valid, silent mp3 of `frames` frames (about 26 ms each), built in memory so tests need no
 * binary fixture: a frame header followed by zeroed side info and data decodes as silence.
 */
export function silentMp3(frames = 40): Buffer {
  const frame = Buffer.alloc(FRAME_BYTES);
  frame.set(FRAME_HEADER);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}

/** Duration of `silentMp3(frames)` in ms, as a player reports it. */
export const silentMp3DurationMs = (frames = 40) =>
  Math.round(((frames * 1152) / 44_100) * 1000);
