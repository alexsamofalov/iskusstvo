import { parseBuffer } from 'music-metadata';
import { InvalidMediaError } from '../uploads/media-import.js';

/** Not an mp3, or one we can't read: another attempt can't help. */
export class InvalidAudioError extends InvalidMediaError {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAudioError';
  }
}

export interface Mp3Info {
  durationMs: number;
  /** Bits per second (the average, for a variable bitrate). */
  bitrate: number;
  sampleRate: number;
  channels: number;
}

/**
 * Checks that the bytes are an MPEG-1/2 Layer III stream (an mp3) and reads what a player
 * shows. Parsed from the bytes, never from the file name or the Content-Type.
 * @throws InvalidAudioError for anything else
 */
export async function probeMp3(body: Uint8Array): Promise<Mp3Info> {
  let format;
  try {
    // No type hint: the format is detected from the bytes alone.
    ({ format } = await parseBuffer(body, undefined, {
      duration: true,
      skipCovers: true,
    }));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new InvalidAudioError(`Not a readable mp3 file: ${reason}`);
  }
  if (format.container !== 'MPEG' || !format.codec?.includes('Layer 3'))
    throw new InvalidAudioError(
      `Not an mp3 file (${[format.container, format.codec].filter(Boolean).join(', ') || 'unknown format'})`,
    );
  const { duration, bitrate, sampleRate, numberOfChannels } = format;
  if (!duration || !bitrate || !sampleRate || !numberOfChannels)
    throw new InvalidAudioError('The mp3 file has no audio frames');
  return {
    durationMs: Math.round(duration * 1000),
    bitrate: Math.round(bitrate),
    sampleRate,
    channels: numberOfChannels,
  };
}
