import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Storage } from '@nestjs/storage';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { AudioWorkerModule } from '../../src/audio/audio.module.js';
import { ADMIN_KEY_HEADER } from '../../src/common/admin-key.guard.js';
import { ImagesWorkerModule } from '../../src/images/images.module.js';
import { RAW_DISK } from '../../src/storage/storage.config.js';
import { silentMp3, silentMp3DurationMs } from '../helpers/mp3.js';
import {
  sendImage,
  startTestServer,
  type TestServer,
} from '../helpers/http-server.js';
import { resetState, toInternalS3Url, waitFor } from '../helpers/services.js';

const ADMIN_KEY = process.env.ADMIN_API_KEY!;

const IMPORT = /* GraphQL */ `
  mutation Import($url: String!, $retryFailed: Boolean) {
    importAudio(url: $url, retryFailed: $retryFailed) {
      created
      queued
      audio {
        id
        originalUrl
        status
      }
    }
  }
`;
const AUDIO = /* GraphQL */ `
  query Audio($id: ID!) {
    audio(id: $id) {
      id
      status
      error
      url
      durationMs
      bitrate
      sampleRate
      channels
      sizeBytes
    }
  }
`;

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}
type ImportData = {
  importAudio: {
    created: boolean;
    queued: boolean;
    audio: { id: string; originalUrl: string; status: string };
  };
};
type AudioData = {
  audio: {
    status: string;
    error: string | null;
    url: string | null;
    durationMs: number | null;
    bitrate: number | null;
    sampleRate: number | null;
    channels: number | null;
    sizeBytes: number | null;
  } | null;
};

describe('Audio import (GraphQL API + worker, real services)', () => {
  let app: INestApplication<App>;
  let source: TestServer;

  const gql = <T>(
    query: string,
    variables: Record<string, unknown> = {},
    headers: Record<string, string> = { [ADMIN_KEY_HEADER]: ADMIN_KEY },
  ): Promise<GqlResponse<T>> =>
    request(app.getHttpServer())
      .post('/graphql')
      .set(headers)
      .send({ query, variables })
      .then((res) => res.body as GqlResponse<T>);

  const waitForStatus = (id: string, status: 'READY' | 'FAILED') =>
    waitFor(
      async () => {
        const res = await gql<AudioData>(AUDIO, { id });
        return res.data?.audio?.status === status ? res.data.audio : undefined;
      },
      { what: `audio ${id} to become ${status}` },
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, ImagesWorkerModule, AudioWorkerModule],
    }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>();
    await app.init();
    source = await startTestServer();
  });

  afterAll(async () => {
    await source?.close();
    await app?.close();
  });

  beforeEach(async () => {
    await resetState(app);
    source.routes.clear();
  });

  it('requires the admin key', async () => {
    const res = await gql(IMPORT, { url: 'https://example.com/a.mp3' }, {});
    expect(res.errors?.[0].message).toBe('Missing or invalid admin key');
    expect(res.data).toBeNull();
  });

  it('imports an mp3 from the bucket’s raw/ area: worker → public, versioned mp3', async () => {
    const mp3 = silentMp3(80);
    await app
      .get(Storage)
      .disk(RAW_DISK)
      .put('uploads/e2e song.mp3', mp3, { contentType: 'audio/mpeg' });
    const base = `${process.env.S3_PUBLIC_ENDPOINT}/${process.env.S3_BUCKET}`;

    const res = await gql<ImportData>(IMPORT, {
      url: `${base}/raw/uploads/e2e%20song.mp3`,
    });
    expect(res.errors).toBeUndefined();
    const { id, originalUrl } = res.data!.importAudio.audio;
    expect(originalUrl).toBe(`${base}/raw/uploads/e2e%20song.mp3`);
    expect(res.data!.importAudio).toMatchObject({
      created: true,
      queued: true,
    });

    const ready = await waitForStatus(id, 'READY');
    expect(ready).toMatchObject({
      error: null,
      durationMs: silentMp3DurationMs(80),
      bitrate: 128_000,
      sampleRate: 44_100,
      channels: 1,
      sizeBytes: mp3.length,
    });
    expect(ready.url).toMatch(
      new RegExp(`/audio/${id}/track\\.[0-9a-f]{8}\\.mp3$`),
    );
    const file = await fetch(toInternalS3Url(ready.url!)); // anonymous, like a player
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('audio/mpeg');
    expect(Buffer.from(await file.arrayBuffer()).equals(mp3)).toBe(true);

    const again = await gql<ImportData>(IMPORT, { url: originalUrl });
    expect(again.data!.importAudio).toMatchObject({
      created: false,
      queued: false,
    });
  });

  it('downloads an mp3 from a URL, and fails a file that is not one', async () => {
    source.routes.set('/song.mp3', sendImage(silentMp3(20), 'audio/mpeg'));
    source.routes.set(
      '/fake.mp3',
      sendImage(Buffer.from('nope'), 'audio/mpeg'),
    );

    const good = await gql<ImportData>(IMPORT, {
      url: `${source.url}/song.mp3`,
    });
    expect(
      await waitForStatus(good.data!.importAudio.audio.id, 'READY'),
    ).toMatchObject({ durationMs: silentMp3DurationMs(20) });

    const bad = await gql<ImportData>(IMPORT, {
      url: `${source.url}/fake.mp3`,
    });
    const failed = await waitForStatus(
      bad.data!.importAudio.audio.id,
      'FAILED',
    );
    expect(failed).toMatchObject({ url: null });
    expect(failed.error).toMatch(/mp3/);
  });

  it('rejects bad URLs and answers null for unknown ids', async () => {
    const res = await gql(IMPORT, { url: 'ftp://example.com/a.mp3' });
    expect(res.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    const unknown = await gql<AudioData>(AUDIO, { id: 'nope' });
    expect(unknown.data!.audio).toBeNull();
  });
});
