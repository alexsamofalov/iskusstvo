import { silentMp3, silentMp3DurationMs } from '../../test/helpers/mp3.js';
import { InvalidAudioError, probeMp3 } from './audio-probe.js';

/** A minimal PCM WAV header plus a little silence. */
function wav(): Buffer {
  const data = Buffer.alloc(4410);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(44_100, 24);
  header.writeUInt32LE(88_200, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010806000000',
  'hex',
);

describe('probeMp3', () => {
  it('reads the duration, bitrate, sample rate and channels of an mp3', async () => {
    expect(await probeMp3(silentMp3(40))).toEqual({
      durationMs: silentMp3DurationMs(40),
      bitrate: 128_000,
      sampleRate: 44_100,
      channels: 1,
    });
  });

  it.each([
    ['a WAV file', wav()],
    ['a PNG image', PNG],
    ['random bytes', Buffer.from('definitely not audio')],
    ['nothing', Buffer.alloc(0)],
  ])('refuses %s', async (_name, body) => {
    await expect(probeMp3(body)).rejects.toBeInstanceOf(InvalidAudioError);
  });
});
