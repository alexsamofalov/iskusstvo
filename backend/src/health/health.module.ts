import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { ImagesModule } from '../images/images.module.js';
import { DependencyChecks } from './dependency-checks.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [TerminusModule.forRoot({ errorLogStyle: 'pretty' }), ImagesModule],
  providers: [DependencyChecks],
  controllers: [HealthController],
  exports: [DependencyChecks],
})
export class HealthModule {}
