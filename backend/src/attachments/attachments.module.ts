import { Module } from '@nestjs/common';
import { ImagesModule } from '../images/images.module.js';
import { ImageAttachmentsResolver } from './image-attachments.resolver.js';
import { ImageAttachmentsService } from './image-attachments.service.js';

/** Attaching images to artists, tracks and albums by hand. */
@Module({
  imports: [ImagesModule],
  providers: [ImageAttachmentsService],
  exports: [ImageAttachmentsService],
})
export class AttachmentsModule {}

/** The admin mutation, for the API only. */
@Module({
  imports: [AttachmentsModule],
  providers: [ImageAttachmentsResolver],
})
export class AttachmentsGraphqlModule {}
