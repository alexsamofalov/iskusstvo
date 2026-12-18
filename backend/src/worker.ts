import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { configureSharp } from './images/image-pipeline.js';
import { WorkerModule } from './worker.module.js';

// Separate process from the API: in Kubernetes its own Deployment, scaled independently.
configureSharp(); // before any image work: no libvips cache in a one-shot job worker
const app = await NestFactory.createApplicationContext(WorkerModule);
app.enableShutdownHooks(); // SIGTERM → workers finish/release jobs, connections close
Logger.log('Worker started', 'Worker');
