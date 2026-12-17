/**
 * The transactional emails, in Cauri's look: each one has a subject, a plain
 * text part (read by simple mail apps, and by the tests) and an HTML part.
 *
 * The HTML is built for mail apps, not browsers: tables for the layout, every
 * style inline, no image (the logo is drawn in HTML), web fonts with a fallback.
 * Every value that comes from a person (names, addresses) is escaped.
 */

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const COLORS = {
  canvas: '#f4f6f5',
  card: '#ffffff',
  line: '#e1e6e4',
  ink: '#15201c',
  inkSoft: '#34413b',
  muted: '#56635d',
  brand: '#0e4d64',
  brandSoft: '#e1eef3',
  brandLine: '#bfd8e1',
  shell: '#f3e6c8',
  waitSoft: '#fcefd2',
  waitLine: '#f0d79c',
  waitDeep: '#5c3a00',
} as const;

const FONT = "'Poppins', 'Segoe UI', Helvetica, Arial, sans-serif";
const TAGLINE = 'Vos tontines, claires pour tout le monde.';

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** A first name, or nothing: "Bonjour Awa," or "Bonjour,". */
const greeting = (firstName: string | null | undefined) => {
  const name = firstName?.trim();
  return name ? `Bonjour ${name},` : 'Bonjour,';
};

/** The cowrie of the logo, drawn with two cells: no image to block or to host. */
const logoMark = `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate">
  <tr>
    <td width="20" height="28" align="center" valign="middle" bgcolor="${COLORS.shell}"
      style="width:20px;height:28px;background:${COLORS.shell};border:2px solid ${COLORS.brand};border-radius:50%;line-height:0;font-size:0">
      <div style="display:inline-block;width:2px;height:18px;background:${COLORS.brand};border-radius:1px"></div>
    </td>
  </tr>
</table>`;

interface LayoutParts {
  /** Shown by mail apps next to the subject, hidden in the email. */
  preheader: string;
  /** Small label above the title. */
  eyebrow: string;
  title: string;
  /** Already escaped HTML. */
  body: string;
  /** Already escaped HTML; shown in the footer, under the card. */
  reason: string;
  appUrl: string;
}

const paragraph = (html: string) =>
  `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:24px;color:${COLORS.inkSoft}">${html}</p>`;

const button = (label: string, href: string) => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px">
  <tr>
    <td align="center" bgcolor="${COLORS.brand}" style="border-radius:12px;background:${COLORS.brand}">
      <a href="${escapeHtml(href)}" target="_blank"
        style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px">${escapeHtml(label)}</a>
    </td>
  </tr>
</table>`;

const codeBox = (code: string, validity: string) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px">
  <tr>
    <td align="center" bgcolor="${COLORS.brandSoft}"
      style="padding:22px 16px 18px;background:${COLORS.brandSoft};border:1px solid ${COLORS.brandLine};border-radius:14px">
      <div style="font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:${COLORS.brand}">Votre code</div>
      <div style="margin:6px 0 4px;font-family:${FONT};font-size:36px;line-height:44px;font-weight:700;letter-spacing:10px;color:${COLORS.brand};padding-left:10px">${escapeHtml(code)}</div>
      <div style="font-family:${FONT};font-size:14px;line-height:20px;color:${COLORS.muted}">${escapeHtml(validity)}</div>
    </td>
  </tr>
</table>`;

const warning = (html: string) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px">
  <tr>
    <td bgcolor="${COLORS.waitSoft}"
      style="padding:14px 16px;background:${COLORS.waitSoft};border:1px solid ${COLORS.waitLine};border-radius:12px;font-family:${FONT};font-size:14px;line-height:21px;color:${COLORS.waitDeep}">${html}</td>
  </tr>
</table>`;

function layout(parts: LayoutParts): string {
  const site = escapeHtml(parts.appUrl);
  return `<!DOCTYPE html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(parts.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
  body { margin:0; padding:0; width:100% !important; -webkit-text-size-adjust:100%; }
  a { color:${COLORS.brand}; }
  @media (max-width:600px) {
    .card-pad { padding:28px 22px !important; }
    .outer-pad { padding:24px 12px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${COLORS.canvas}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all">${escapeHtml(parts.preheader)}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.canvas}" style="background:${COLORS.canvas}">
  <tr>
    <td class="outer-pad" align="center" style="padding:40px 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
        <tr>
          <td style="padding:0 4px 20px">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td valign="middle" style="padding-right:10px">${logoMark}</td>
                <td valign="middle" style="font-family:${FONT};font-size:22px;line-height:28px;font-weight:800;letter-spacing:-0.3px;color:${COLORS.ink}">Cauri</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td bgcolor="${COLORS.card}" style="background:${COLORS.card};border:1px solid ${COLORS.line};border-radius:18px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td height="6" bgcolor="${COLORS.brand}" style="height:6px;background:${COLORS.brand};border-radius:18px 18px 0 0;font-size:0;line-height:0">&nbsp;</td>
              </tr>
              <tr>
                <td class="card-pad" style="padding:34px 36px 30px">
                  <div style="margin:0 0 8px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:${COLORS.brand}">${escapeHtml(parts.eyebrow)}</div>
                  <h1 style="margin:0 0 20px;font-family:${FONT};font-size:24px;line-height:32px;font-weight:700;color:${COLORS.ink}">${escapeHtml(parts.title)}</h1>
                  ${parts.body}
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:24px 20px 0;font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.muted}">
            <p style="margin:0 0 8px">${parts.reason}</p>
            <p style="margin:0"><a href="${site}" target="_blank" style="color:${COLORS.brand};font-weight:600;text-decoration:none">Cauri</a> · ${escapeHtml(TAGLINE)}</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

const NEVER_SHARE =
  '<strong>Ne communiquez ce code à personne.</strong> L’équipe Cauri ne vous le demandera jamais, ni par téléphone, ni par SMS, ni sur WhatsApp.';
const NEVER_SHARE_TEXT =
  'Ne communiquez ce code à personne : l’équipe Cauri ne vous le demandera jamais, ni par téléphone, ni par SMS, ni sur WhatsApp.';

const withSite = (appUrl: string, path: string) => `${appUrl.replace(/\/+$/, '')}${path}`;

/** The code to choose a new password, sent after "Mot de passe oublié". */
export function passwordResetEmail(input: {
  firstName: string | null;
  code: string;
  /** The account's address: the link opens the code step for it. */
  email: string;
  validMinutes: number;
  appUrl: string;
}): EmailContent {
  const link = withSite(
    input.appUrl,
    `/mot-de-passe-oublie?compte=${encodeURIComponent(input.email)}`,
  );
  const validity = `Valable ${input.validMinutes} minutes`;
  return {
    subject: `${input.code} est votre code pour changer de mot de passe`,
    text: [
      greeting(input.firstName),
      `Vous avez demandé à changer le mot de passe de votre compte Cauri. Votre code : ${input.code}`,
      `${validity}. Saisissez-le sur la page « Mot de passe oublié » : ${link}`,
      NEVER_SHARE_TEXT,
      'Vous n’êtes pas à l’origine de cette demande ? Ignorez cet e-mail : votre mot de passe ne change pas.',
      `Cauri · ${TAGLINE}`,
    ].join('\n\n'),
    html: layout({
      preheader: `Votre code ${input.code} est valable ${input.validMinutes} minutes.`,
      eyebrow: 'Mot de passe oublié',
      title: 'Choisissez un nouveau mot de passe',
      body: [
        paragraph(escapeHtml(greeting(input.firstName))),
        paragraph(
          'Vous avez demandé à changer le mot de passe de votre compte Cauri. Saisissez ce code sur la page où vous l’avez demandé :',
        ),
        codeBox(input.code, validity),
        button('Saisir mon code', link),
        warning(NEVER_SHARE),
      ].join(''),
      reason:
        'Vous n’êtes pas à l’origine de cette demande ? Ignorez cet e-mail : votre mot de passe ne change pas.',
      appUrl: input.appUrl,
    }),
  };
}

/** The code that finishes a sign-up: the account is created once it is typed. */
export function signupEmail(input: {
  firstName: string;
  code: string;
  validMinutes: number;
  appUrl: string;
}): EmailContent {
  const validity = `Valable ${input.validMinutes} minutes`;
  return {
    subject: `${input.code} est votre code pour créer votre compte Cauri`,
    text: [
      greeting(input.firstName),
      `Bienvenue sur Cauri ! Pour terminer la création de votre compte, saisissez ce code sur la page d’inscription : ${input.code}`,
      `${validity}.`,
      NEVER_SHARE_TEXT,
      'Vous n’êtes pas à l’origine de cette inscription ? Ignorez cet e-mail : aucun compte ne sera créé.',
      `Cauri · ${TAGLINE}`,
    ].join('\n\n'),
    html: layout({
      preheader: `Votre code ${input.code} est valable ${input.validMinutes} minutes.`,
      eyebrow: 'Création de compte',
      title: 'Bienvenue sur Cauri',
      body: [
        paragraph(escapeHtml(greeting(input.firstName))),
        paragraph(
          'Plus qu’une étape : pour confirmer votre adresse e-mail et créer votre compte, saisissez ce code sur la page d’inscription restée ouverte :',
        ),
        codeBox(input.code, validity),
        paragraph(
          'Avec Cauri, chaque cotisation et chaque versement de vos tontines est enregistré : tout le monde voit la même chose.',
        ),
        warning(NEVER_SHARE),
      ].join(''),
      reason:
        'Vous n’êtes pas à l’origine de cette inscription ? Ignorez cet e-mail : aucun compte ne sera créé.',
      appUrl: input.appUrl,
    }),
  };
}

/** The code that proves the person reads the address they give. */
export function emailConfirmationEmail(input: {
  firstName: string | null;
  code: string;
  email: string;
  validMinutes: number;
  appUrl: string;
}): EmailContent {
  const validity = `Valable ${input.validMinutes} minutes`;
  return {
    subject: `${input.code} est votre code pour confirmer votre adresse`,
    text: [
      greeting(input.firstName),
      `Pour ajouter ${input.email} à votre compte Cauri, saisissez ce code dans votre profil : ${input.code}`,
      `${validity}.`,
      NEVER_SHARE_TEXT,
      'Vous n’êtes pas à l’origine de cette demande ? Ignorez cet e-mail : cette adresse ne sera pas ajoutée.',
      `Cauri · ${TAGLINE}`,
    ].join('\n\n'),
    html: layout({
      preheader: `Votre code ${input.code} est valable ${input.validMinutes} minutes.`,
      eyebrow: 'Votre adresse e-mail',
      title: 'Confirmez votre adresse',
      body: [
        paragraph(escapeHtml(greeting(input.firstName))),
        paragraph(
          `Pour ajouter <strong style="color:${COLORS.ink};word-break:break-all">${escapeHtml(input.email)}</strong> à votre compte Cauri, saisissez ce code dans la fenêtre restée ouverte sur votre profil :`,
        ),
        codeBox(input.code, validity),
        paragraph(
          'Cette adresse servira à vous envoyer un code si vous oubliez votre mot de passe.',
        ),
        warning(NEVER_SHARE),
      ].join(''),
      reason:
        'Vous n’êtes pas à l’origine de cette demande ? Ignorez cet e-mail : cette adresse ne sera pas ajoutée.',
      appUrl: input.appUrl,
    }),
  };
}

/** Sent to the old address once a new one is confirmed: a stolen account shows here. */
export function emailChangedEmail(input: {
  firstName: string | null;
  newEmail: string;
  appUrl: string;
}): EmailContent {
  const link = withSite(input.appUrl, '/profil');
  return {
    subject: 'L’adresse e-mail de votre compte Cauri a été changée',
    text: [
      greeting(input.firstName),
      `L’adresse e-mail de votre compte Cauri vient d’être remplacée par ${input.newEmail}. Les prochains e-mails de Cauri lui seront envoyés.`,
      `C’est bien vous ? Vous n’avez rien à faire.`,
      `Ce n’est pas vous ? Changez votre mot de passe tout de suite depuis votre profil : ${link}`,
      `Cauri · ${TAGLINE}`,
    ].join('\n\n'),
    html: layout({
      preheader: `Votre compte utilise maintenant ${input.newEmail}.`,
      eyebrow: 'Sécurité du compte',
      title: 'Votre adresse e-mail a été changée',
      body: [
        paragraph(escapeHtml(greeting(input.firstName))),
        paragraph(
          `L’adresse e-mail de votre compte Cauri vient d’être remplacée par <strong style="color:${COLORS.ink};word-break:break-all">${escapeHtml(input.newEmail)}</strong>. Les prochains e-mails de Cauri lui seront envoyés.`,
        ),
        paragraph('C’est bien vous ? Vous n’avez rien à faire.'),
        warning(
          '<strong>Ce n’est pas vous ?</strong> Quelqu’un a peut-être accès à votre compte. Changez votre mot de passe tout de suite depuis votre profil.',
        ),
        `<div style="height:16px;line-height:16px;font-size:0">&nbsp;</div>`,
        button('Ouvrir mon profil', link),
      ].join(''),
      reason: 'Cet e-mail est envoyé à votre ancienne adresse, pour votre sécurité.',
      appUrl: input.appUrl,
    }),
  };
}
