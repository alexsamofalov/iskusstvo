import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { runImportCommand, USAGE } from './cli/import-command.js';
import { runUploadCommand, UPLOAD_USAGE } from './cli/upload-command.js';
import { CoreModule } from './core.module.js';
import { ImagesModule } from './images/images.module.js';
import { ImagesService } from './images/images.service.js';

@Module({ imports: [CoreModule, ImagesModule] })
class CliModule {}

const COMMANDS = {
  'images:import': (args: string[], images: ImagesService) =>
    runImportCommand(args, images),
  'images:upload': (args: string[], images: ImagesService) =>
    runUploadCommand(args, images),
};

const [command, ...args] = process.argv.slice(2);
const run = COMMANDS[command as keyof typeof COMMANDS] as
  (typeof COMMANDS)[keyof typeof COMMANDS] | undefined;

if (!run) {
  console.error(command ? `Unknown command "${command}"\n` : '');
  console.error(`${USAGE}\n\n${UPLOAD_USAGE}`);
  process.exit(2);
}

// One-shot process: it only writes outbox messages; the API/worker relays deliver them.
process.env.OUTBOX_RELAY_ENABLED ??= 'false';

const app = await NestFactory.createApplicationContext(CliModule, {
  logger: ['error', 'warn'],
});
try {
  process.exitCode = await run(args, app.get(ImagesService));
} finally {
  await app.close();
}
