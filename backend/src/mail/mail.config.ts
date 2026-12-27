import { ConfigService } from '@nestjs/config';
import {
  LogMailTransport,
  type MailModuleAsyncOptions,
  type MailModuleOptions,
  ResendTransport,
  SmtpTransport,
} from '@nestjs/mail';
import type { Env } from '../config/env.js';

/** The transport MAIL_TRANSPORT names: Mailpit (SMTP) locally, Resend in production. */
export function createMailOptions(
  config: ConfigService<Env, true>,
): MailModuleOptions {
  const from = config.get('MAIL_FROM', { infer: true });
  switch (config.get('MAIL_TRANSPORT', { infer: true })) {
    case 'resend':
      return {
        from,
        transport: new ResendTransport({
          apiKey: config.get('RESEND_API_KEY', { infer: true })!,
        }),
      };
    case 'log':
      return { from, transport: new LogMailTransport() };
    default:
      return {
        from,
        transport: new SmtpTransport({
          url: config.get('SMTP_URL', { infer: true }),
          startTls: config.get('SMTP_STARTTLS', { infer: true }),
        }),
      };
  }
}

export const mailModuleOptions: MailModuleAsyncOptions = {
  inject: [ConfigService],
  useFactory: createMailOptions,
};
