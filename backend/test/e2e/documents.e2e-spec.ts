import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Storage } from '@nestjs/storage';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { ADMIN_KEY_HEADER } from '../../src/common/admin-key.guard.js';
import { DocumentWorkerModule } from '../../src/documents/document.module.js';
import { ImagesWorkerModule } from '../../src/images/images.module.js';
import { RAW_DISK } from '../../src/storage/storage.config.js';
import { makeEpub, makePdf } from '../helpers/documents.js';
import {
  sendImage,
  startTestServer,
  type TestServer,
} from '../helpers/http-server.js';
import { resetState, toInternalS3Url, waitFor } from '../helpers/services.js';

const ADMIN_KEY = process.env.ADMIN_API_KEY!;

const IMPORT = /* GraphQL */ `
  mutation Import($url: String!, $retryFailed: Boolean) {
    importDocument(url: $url, retryFailed: $retryFailed) {
      created
      queued
      document {
        id
        originalUrl
        status
      }
    }
  }
`;
const DOCUMENT = /* GraphQL */ `
  query Document($id: ID!) {
    document(id: $id) {
      id
      status
      error
      url
      format
      pageCount
      sizeBytes
    }
  }
`;

interface GqlResponse<T> {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
}
type ImportData = {
  importDocument: {
    created: boolean;
    queued: boolean;
    document: { id: string; originalUrl: string; status: string };
  };
};
type DocumentData = {
  document: {
    status: string;
    error: string | null;
    url: string | null;
    format: string | null;
    pageCount: number | null;
    sizeBytes: number | null;
  } | null;
};

describe('Book file import (GraphQL API + worker, real services)', () => {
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
        const res = await gql<DocumentData>(DOCUMENT, { id });
        return res.data?.document?.status === status
          ? res.data.document
          : undefined;
      },
      { what: `document ${id} to become ${status}` },
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, ImagesWorkerModule, DocumentWorkerModule],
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
    const res = await gql(IMPORT, { url: 'https://example.com/a.pdf' }, {});
    expect(res.errors?.[0].message).toBe('Missing or invalid admin key');
    expect(res.data).toBeNull();
  });

  it('imports a pdf from the bucket’s raw/ area: worker → public, versioned pdf', async () => {
    const pdf = makePdf(5);
    await app
      .get(Storage)
      .disk(RAW_DISK)
      .put('uploads/e2e book.pdf', pdf, { contentType: 'application/pdf' });
    const base = `${process.env.S3_PUBLIC_ENDPOINT}/${process.env.S3_BUCKET}`;

    const res = await gql<ImportData>(IMPORT, {
      url: `${base}/raw/uploads/e2e%20book.pdf`,
    });
    expect(res.errors).toBeUndefined();
    const { id, originalUrl } = res.data!.importDocument.document;
    expect(res.data!.importDocument).toMatchObject({
      created: true,
      queued: true,
    });

    const ready = await waitForStatus(id, 'READY');
    expect(ready).toMatchObject({
      error: null,
      format: 'PDF',
      pageCount: 5,
      sizeBytes: pdf.length,
    });
    expect(ready.url).toMatch(
      new RegExp(`/books/${id}/book\\.[0-9a-f]{8}\\.pdf$`),
    );
    const file = await fetch(toInternalS3Url(ready.url!)); // anonymous, like a reader
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await file.arrayBuffer()).equals(pdf)).toBe(true);

    const again = await gql<ImportData>(IMPORT, { url: originalUrl });
    expect(again.data!.importDocument).toMatchObject({
      created: false,
      queued: false,
    });
  });

  it('downloads an epub from a URL, and fails a file that is neither', async () => {
    source.routes.set(
      '/book.epub',
      sendImage(makeEpub(), 'application/epub+zip'),
    );
    source.routes.set(
      '/fake.pdf',
      sendImage(Buffer.from('nope'), 'application/pdf'),
    );

    const good = await gql<ImportData>(IMPORT, {
      url: `${source.url}/book.epub`,
    });
    const ready = await waitForStatus(
      good.data!.importDocument.document.id,
      'READY',
    );
    expect(ready).toMatchObject({ format: 'EPUB', pageCount: null });
    expect(ready.url).toMatch(/\.epub$/);

    const bad = await gql<ImportData>(IMPORT, {
      url: `${source.url}/fake.pdf`,
    });
    const failed = await waitForStatus(
      bad.data!.importDocument.document.id,
      'FAILED',
    );
    expect(failed).toMatchObject({ url: null });
    expect(failed.error).toMatch(/pdf or epub/);
  });

  it('rejects bad URLs and answers null for unknown ids', async () => {
    const res = await gql(IMPORT, { url: 'ftp://example.com/a.pdf' });
    expect(res.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
    const unknown = await gql<DocumentData>(DOCUMENT, { id: 'nope' });
    expect(unknown.data!.document).toBeNull();
  });
});
