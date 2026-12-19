import { Field, ID, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  documentFormat,
  documentUploadStatus,
  type DocumentFormat,
  type DocumentUpload,
} from '../../db/schema/index.js';

type DocumentUploadStatus = DocumentUpload['status'];

export const DocumentStatus = Object.fromEntries(
  documentUploadStatus.enumValues.map((v) => [v.toUpperCase(), v]),
) as { [K in DocumentUploadStatus as Uppercase<K>]: K };

registerEnumType(DocumentStatus, {
  name: 'DocumentStatus',
  description: 'Processing state of an imported book file',
});

export const DocumentFormatEnum = Object.fromEntries(
  documentFormat.enumValues.map((v) => [v.toUpperCase(), v]),
) as { [K in DocumentFormat as Uppercase<K>]: K };

registerEnumType(DocumentFormatEnum, {
  name: 'DocumentFormat',
  description: 'File format of a book, detected from its bytes',
});

@ObjectType('Document', { description: 'An imported book file (pdf or epub)' })
export class DocumentModel {
  @Field(() => ID)
  id: string;

  @Field({ description: 'Normalized source URL (unique)' })
  originalUrl: string;

  @Field()
  dateAdd: Date;

  @Field(() => DocumentStatus)
  status: DocumentUploadStatus;

  @Field(() => String, { nullable: true, description: 'Last processing error' })
  error: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Public file URL (null until ready); cached for a year',
  })
  url: string | null;

  @Field(() => DocumentFormatEnum, { nullable: true })
  format: DocumentFormat | null;

  @Field(() => Int, {
    nullable: true,
    description: 'Pages of a pdf; null for an epub (it reflows)',
  })
  pageCount: number | null;

  @Field(() => Int, { nullable: true })
  sizeBytes: number | null;
}

@ObjectType()
export class ImportDocumentResult {
  @Field(() => DocumentModel)
  document: DocumentModel;

  @Field({ description: 'True if the URL was new' })
  created: boolean;

  @Field({ description: 'True if this call put an import job on the queue' })
  queued: boolean;
}
