import {
  Field,
  Float,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  imageSource,
  imageUploadStatus,
  type ImageUploadStatus,
} from '../../db/schema.js';

type ImageSourceValue = (typeof imageSource.enumValues)[number];

export const ImageStatus = Object.fromEntries(
  imageUploadStatus.enumValues.map((v) => [v.toUpperCase(), v]),
) as { [K in ImageUploadStatus as Uppercase<K>]: K };

registerEnumType(ImageStatus, {
  name: 'ImageStatus',
  description: 'Processing state of an imported image',
});

export const ImageSource = Object.fromEntries(
  imageSource.enumValues.map((v) => [v.toUpperCase(), v]),
) as { [K in ImageSourceValue as Uppercase<K>]: K };

registerEnumType(ImageSource, {
  name: 'ImageSource',
  description: 'Where the original comes from',
  valuesMap: {
    URL: { description: 'Downloaded from originalUrl' },
    UPLOAD: { description: 'Uploaded by a client (createImageUpload)' },
  },
});

@ObjectType({
  description:
    'Public URLs of the generated variants (null until the image is ready)',
})
export class ImageUrls {
  @Field({ nullable: true, description: 'AVIF, fits inside 2560×2560' })
  image?: string;

  @Field({
    nullable: true,
    description: 'JPEG 1200×630 for Open Graph / social cards',
  })
  social?: string;

  @Field({ nullable: true, description: 'AVIF, 800px wide' })
  desktopThumb?: string;

  @Field({ nullable: true, description: 'AVIF, 480px wide' })
  mobileThumb?: string;
}

@ObjectType('Image')
export class ImageModel {
  @Field(() => ID)
  id: string;

  @Field(() => ImageSource)
  source: ImageSourceValue;

  @Field(() => String, {
    nullable: true,
    description: 'Normalized source URL (unique); null for uploads',
  })
  originalUrl: string | null;

  @Field()
  dateAdd: Date;

  @Field(() => ImageStatus)
  status: ImageUploadStatus;

  @Field(() => String, { nullable: true, description: 'Last processing error' })
  error: string | null;

  @Field(() => Int, { nullable: true })
  width: number | null;

  @Field(() => Int, { nullable: true })
  height: number | null;

  @Field(() => Float, { nullable: true, description: 'width / height' })
  ratio: number | null;

  @Field(() => String, {
    nullable: true,
    description: 'Dominant color, #rrggbb: paint it while the image loads',
  })
  dominantColor: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'ThumbHash (base64): decode client-side into a blurred preview (thumbhash npm package)',
  })
  placeholder: string | null;

  /** Resolved by a field resolver (only when the query asks for it). */
  duplicateOfId: string | null;

  @Field(() => ImageUrls)
  urls: ImageUrls;
}

@ObjectType()
export class ImageEdge {
  @Field({
    description: 'Opaque cursor: pass it as `after` to continue from here',
  })
  cursor: string;

  @Field(() => ImageModel)
  node: ImageModel;
}

@ObjectType()
export class PageInfo {
  @Field()
  hasNextPage: boolean;

  @Field(() => String, { nullable: true })
  endCursor: string | null;
}

@ObjectType({ description: 'Newest first, cursor-based (Relay connection)' })
export class ImageConnection {
  @Field(() => [ImageEdge])
  edges: ImageEdge[];

  @Field(() => PageInfo)
  pageInfo: PageInfo;

  // totalCount is a field resolver: the COUNT(*) only runs when a query selects it.
}

@ObjectType()
export class ImportImageResult {
  @Field(() => ImageModel)
  image: ImageModel;

  @Field({ description: 'True if the URL was new' })
  created: boolean;

  @Field({ description: 'True if this call put an import job on the queue' })
  queued: boolean;
}

@InputType()
export class CreateImageUploadInput {
  @Field({
    description:
      'MIME type of the file: image/jpeg, png, webp, avif, gif or tiff',
  })
  contentType: string;

  @Field(() => Int, { description: 'Exact size of the file, in bytes' })
  size: number;
}

@ObjectType()
export class HttpHeader {
  @Field()
  name: string;

  @Field()
  value: string;
}

@ObjectType({
  description:
    'Where to send the file: `method url` with exactly these headers and the file as the body, ' +
    'before expiresAt. Then call completeImageUpload.',
})
export class ImageUploadTarget {
  @Field()
  url: string;

  @Field()
  method: string;

  @Field(() => [HttpHeader])
  headers: HttpHeader[];

  @Field()
  expiresAt: Date;
}

@ObjectType()
export class CreateImageUploadResult {
  @Field(() => ImageModel, { description: 'Status AWAITING_UPLOAD' })
  image: ImageModel;

  @Field(() => ImageUploadTarget)
  upload: ImageUploadTarget;
}

@ObjectType()
export class CompleteImageUploadResult {
  @Field(() => ImageModel)
  image: ImageModel;

  @Field({ description: 'True if this call put an import job on the queue' })
  queued: boolean;
}
