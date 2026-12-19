import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AudioModule } from './audio/audio.module.js';
import { AudioService } from './audio/audio.service.js';
import { DocumentModule } from './documents/document.module.js';
import { DocumentService } from './documents/document.service.js';
import {
  AUDIO_USAGE,
  DOCUMENT_USAGE,
  runImportCommand,
  USAGE,
  type ImportCommandDeps,
} from './cli/import-command.js';
import { CoreModule } from './core.module.js';
import { ImagesModule } from './images/images.module.js';
import { ImagesService } from './images/images.service.js';

@Module({ imports: [CoreModule, ImagesModule, AudioModule, DocumentModule] })
class CliModule {}

const COMMANDS = ['images:import', 'audio:import', 'documents:import'];
const [command, ...args] = process.argv.slice(2);

if (!command || !COMMANDS.includes(command)) {
  console.error(command ? `Unknown command "${command}"\n` : '');
  console.error(`${USAGE}\n\n${AUDIO_USAGE}\n\n${DOCUMENT_USAGE}`);
  process.exit(2);
}

// One-shot process: it only writes outbox messages; the API/worker relays deliver them.
process.env.OUTBOX_RELAY_ENABLED ??= 'false';

const app = await NestFactory.createApplicationContext(CliModule, {
  logger: ['error', 'warn'],
});
try {
  let deps: ImportCommandDeps;
  if (command === 'audio:import') {
    const audio = app.get(AudioService);
    deps = {
      usage: AUDIO_USAGE,
      enqueueImport: async (url, options) => {
        const result = await audio.enqueueImport(url, options);
        return { ...result, item: result.audio };
      },
    };
  } else if (command === 'documents:import') {
    const documents = app.get(DocumentService);
    deps = {
      usage: DOCUMENT_USAGE,
      enqueueImport: async (url, options) => {
        const result = await documents.enqueueImport(url, options);
        return { ...result, item: result.document };
      },
    };
  } else {
    const images = app.get(ImagesService);
    deps = {
      enqueueImport: async (url, options) => {
        const result = await images.enqueueImport(url, options);
        return { ...result, item: result.image };
      },
    };
  }
  process.exitCode = await runImportCommand(args, deps);
} finally {
  await app.close();
}
