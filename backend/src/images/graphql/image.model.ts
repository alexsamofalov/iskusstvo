import {
  Field,
  Float,
  ID,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  imageUploadStatus,
  type ImageLicense as ImageLicenseValue,
  type ImageUploadStatus,
} from '../../db/schema/index.js';

export const ImageStatus = Object.fromEntries(
  imageUploadStatus.enumValues.map((v) => [v.toUpperCase(), v]),
) as { [K in ImageUploadStatus as Uppercase<K>]: K };

registerEnumType(ImageStatus, {
  name: 'ImageStatus',
  description: 'Processing state of an imported image',
});

export const ImageLicense = { PD: 'pd', CC0: 'cc0' } as const satisfies Record<
  string,
  ImageLicenseValue
>;

registerEnumType(ImageLicense, {
  name: 'ImageLicense',
  description: 'Reuse terms of the source image',
  valuesMap: {
    PD: { description: 'Public domain' },
    CC0: { description: 'Dedicated to the public domain (CC0 1.0)' },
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

  @Field({ description: 'Normalized source URL (unique)' })
  originalUrl: string;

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

  @Field(() => ImageLicense, {
    nullable: true,
    description: 'Null when not recorded (images added by hand)',
  })
  license: ImageLicenseValue | null;

  @Field(() => String, {
    nullable: true,
    description: 'Who to credit, e.g. "The Metropolitan Museum of Art"',
  })
  credit: string | null;

  @Field(() => String, {
    nullable: true,
    description: "The source's page for the image",
  })
  sourcePageUrl: string | null;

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
