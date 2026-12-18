import { Controller, Get } from '@nestjs/common';
import { OutboxRelay } from '@nestjs/outbox';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { DependencyChecks, type DependencyName } from './dependency-checks.js';

/**
 * Kubernetes-style probes:
 * - live:  the process is up and serving (never checks dependencies: a DB outage must not
 *          make the orchestrator restart every API pod)
 * - ready: send traffic here? Only when Postgres, Redis and S3 answer.
 */
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicator: HealthIndicatorService,
    private readonly deps: DependencyChecks,
    private readonly relay: OutboxRelay,
  ) {}

  @Get()
  @HealthCheck()
  root() {
    return this.live();
  }

  @Get('live')
  @HealthCheck()
  live() {
    return this.health.check([]);
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.health.check([
      () => this.dependency('postgres'),
      () => this.dependency('redis'),
      () => this.dependency('s3'),
      () => this.outbox(),
    ]);
  }

  private async dependency(name: DependencyName) {
    const session = this.indicator.check(name);
    try {
      await this.deps.run(name);
      return session.up();
    } catch (error) {
      return session.down({ message: (error as Error).message });
    }
  }

  /** Informational: undelivered/dead messages are worth seeing, but no reason to stop traffic. */
  private async outbox() {
    const session = this.indicator.check('outbox');
    try {
      const { pending, deadLetters, lagMs } = await this.relay.stats();
      return session.up({ pending, deadLetters, lagMs });
    } catch (error) {
      return session.down({ message: (error as Error).message });
    }
  }
}
