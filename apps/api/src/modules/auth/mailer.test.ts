import { describe, expect, it, vi } from 'vitest';
import { BrevoMailer, MailerError, textToHtml } from './mailer.js';

const config = { apiKey: 'xkeysib-test', fromEmail: 'noreply@cauri.bj', fromName: 'Cauri' };
const email = { to: 'awa@exemple.bj', subject: 'Votre code', text: 'Bonjour,\n\nCode : 123456' };

describe('BrevoMailer', () => {
  it('posts the email to Brevo with the key in its header', async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('{"messageId":"x"}', { status: 201 })),
    );
    await new BrevoMailer(config, fetchFn).send(email);

    expect(fetchFn).toHaveBeenCalledOnce();
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ 'api-key': 'xkeysib-test' });
    expect(JSON.parse(init?.body as string)).toMatchObject({
      sender: { email: 'noreply@cauri.bj', name: 'Cauri' },
      to: [{ email: 'awa@exemple.bj' }],
      subject: 'Votre code',
      textContent: email.text,
    });
  });

  it('fails when Brevo refuses the email', async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('{"code":"unauthorized"}', { status: 401 })),
    );
    await expect(new BrevoMailer(config, fetchFn).send(email)).rejects.toThrow(MailerError);
  });
});

describe('textToHtml', () => {
  it('turns paragraphs and line breaks into HTML, escaping the text', () => {
    const html = textToHtml('Bonjour <Awa>,\n\nLigne 1\nLigne 2');
    expect(html).toContain('<p>Bonjour &lt;Awa&gt;,</p>');
    expect(html).toContain('<p>Ligne 1<br>Ligne 2</p>');
  });
});
