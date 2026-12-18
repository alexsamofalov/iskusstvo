import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { runImportCommand, USAGE } from './cli/import-command.js';
import { CoreModule } from './core.module.js';
import { ImagesModule } from './images/images.module.js';
import { ImagesService } from './images/images.service.js';

@Module({ imports: [CoreModule, ImagesModule] })
class CliModule {}

const [command, ...args] = process.argv.slice(2);

if (command !== 'images:import') {
  console.error(command ? `Unknown command "${command}"\n` : '');
  console.error(USAGE);
  process.exit(2);
}

// One-shot process: it only writes outbox messages; the API/worker relays deliver them.
process.env.OUTBOX_RELAY_ENABLED ??= 'false';

const app = await NestFactory.createApplicationContext(CliModule, {
  logger: ['error', 'warn'],
});
try {
  process.exitCode = await runImportCommand(args, app.get(ImagesService));
} finally {
  await app.close();
}
