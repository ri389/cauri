import type { FastifyBaseLogger } from 'fastify';

/** Sends a text message. A real provider plugs in here (see docs/decisions.md, D-034). */
export interface SmsSender {
  send(to: string, text: string): Promise<void>;
}

/**
 * Stand-in until an SMS provider is chosen: writes the message to the API log.
 * Outside development the text (which holds a code) is not logged, only the
 * fact that nothing was delivered.
 */
export class LogSmsSender implements SmsSender {
  constructor(
    private readonly logger: FastifyBaseLogger,
    private readonly showText: boolean,
  ) {}

  send(to: string, text: string): Promise<void> {
    if (this.showText) {
      this.logger.warn({ to, text }, 'SMS (not sent: no provider configured)');
    } else {
      this.logger.warn('SMS not sent: no provider configured');
    }
    return Promise.resolve();
  }
}
