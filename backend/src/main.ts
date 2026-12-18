import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, ObserveInstrument } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
  });
  // Behind Traefik: take the client IP from X-Forwarded-For, but only from proxies on
  // private networks (the compose/k8s network), so clients can't spoof it.
  app.set('trust proxy', 'loopback, uniquelocal');
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
