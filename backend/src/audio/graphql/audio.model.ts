import { Field, ID, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  audioUploadStatus,
  type AudioUpload,
  type ImageLicense as LicenseValue,
} from '../../db/schema/index.js';
import { ImageLicense } from '../../images/graphql/image.model.js';

type AudioUploadStatus = AudioUpload['status'];

export const AudioStatus = Object.fromEntries(
  audioUploadStatus.enumValues.map((v) => [v.toUpperCase(), v]),
) as { [K in AudioUploadStatus as Uppercase<K>]: K };

registerEnumType(AudioStatus, {
  name: 'AudioStatus',
  description: 'Processing state of an imported audio file',
});

@ObjectType('Audio', { description: 'An imported mp3 file' })
export class AudioModel {
  @Field(() => ID)
  id: string;

  @Field({ description: 'Normalized source URL (unique)' })
  originalUrl: string;

  @Field()
  dateAdd: Date;

  @Field(() => AudioStatus)
  status: AudioUploadStatus;

  @Field(() => String, { nullable: true, description: 'Last processing error' })
  error: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Public mp3 URL (null until ready); cached for a year',
  })
  url: string | null;

  @Field(() => Int, { nullable: true })
  durationMs: number | null;

  @Field(() => Int, { nullable: true, description: 'Bits per second' })
  bitrate: number | null;

  @Field(() => Int, { nullable: true, description: 'Hz' })
  sampleRate: number | null;

  @Field(() => Int, { nullable: true })
  channels: number | null;

  @Field(() => Int, { nullable: true })
  sizeBytes: number | null;

  @Field(() => ImageLicense, {
    nullable: true,
    description: 'Null when not recorded (files added by hand)',
  })
  license: LicenseValue | null;

  @Field(() => String, {
    nullable: true,
    description: 'Who to credit, e.g. "Musopen"',
  })
  credit: string | null;

  @Field(() => String, {
    nullable: true,
    description: "The source's page for the recording",
  })
  sourcePageUrl: string | null;
}

@ObjectType()
export class ImportAudioResult {
  @Field(() => AudioModel)
  audio: AudioModel;

  @Field({ description: 'True if the URL was new' })
  created: boolean;

  @Field({ description: 'True if this call put an import job on the queue' })
  queued: boolean;
}
