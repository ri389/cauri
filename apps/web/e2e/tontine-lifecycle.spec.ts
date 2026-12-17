import { expect, test, type Browser, type Page } from '@playwright/test';

const PASSWORD = 'E2e-password-cauri';

/** A 40×30 PNG, enough to go through the whole photo pipeline. */
const SAMPLE_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAPUlEQVRIie3VQQ0AMAwCwOlDL6KQMRnb45L+mzSUO2uezLG4Tj3hineqApnKDCSKxWCxWBwWg8VicV+xeAEycOaZ3dP4lgAAAABJRU5ErkJggg==';

/** A fresh Benin mobile number per run, so the test can be replayed. */
function randomPhone(): string {
  const digits = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
  return `0196${digits}`;
}

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4580';

/**
 * An address on a reserved domain: the API never sends to it and, in
 * development, keeps the email for {@link emailedCode}.
 */
const addressFor = (phone: string) => `e2e-${phone}@cauri.test`;

/** The code in the last email the API "sent" to this reserved address. */
async function emailedCode(page: Page, to: string): Promise<string> {
  let code = '';
  await expect
    .poll(async () => {
      const response = await page.request.get(
        `${API_URL}/api/v1/dev/emails/latest?to=${encodeURIComponent(to)}`,
      );
      if (!response.ok()) return '';
      const { text } = (await response.json()) as { text: string };
      code = /\b(\d{6})\b/.exec(text)?.[1] ?? '';
      return code;
    })
    .toMatch(/^\d{6}$/);
  return code;
}

/** The details of the sign-up form; `name` is "first name(s) last name". */
async function fillSignUp(page: Page, name: string, phone: string) {
  const cut = name.lastIndexOf(' ');
  await page.getByLabel('Nom', { exact: true }).fill(name.slice(cut + 1));
  await page.getByLabel('Prénom(s)').fill(name.slice(0, cut));
  await page.getByLabel('Numéro de téléphone').fill(phone);
  await page.getByLabel('Adresse e-mail').fill(addressFor(phone));
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirmer le mot de passe').fill(PASSWORD);
}

/** The whole sign-up: details, then the code emailed to the address. */
async function register(page: Page, name: string, phone: string) {
  await fillSignUp(page, name, phone);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await enterCode(page, addressFor(phone));
}

async function enterCode(page: Page, to: string) {
  await expect(page.getByLabel('Code reçu par e-mail')).toBeVisible();
  await page.getByLabel('Code reçu par e-mail').fill(await emailedCode(page, to));
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
}

async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  // Confirmations are the site's own dialogs: a browser alert is a bug.
  page.on('dialog', () => {
    throw new Error('Unexpected browser dialog');
  });
  return page;
}

async function expectToast(page: Page, text: string | RegExp) {
  await expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();
}

test('a tontine from creation to the first payout', async ({ browser }) => {
  test.setTimeout(120_000);
  const organizer = await newPage(browser);
  const member = await newPage(browser);
  const tontineName = `Tontine e2e ${Date.now().toString(36)}`;

  // The organizer signs up and creates a tontine.
  await organizer.goto('/connexion?mode=inscription');
  await register(organizer, 'Aïcha Organisatrice', randomPhone());
  await expect(organizer.getByRole('heading', { name: 'Bonjour, Aïcha' })).toBeVisible();

  await organizer.getByRole('link', { name: 'Créer une tontine' }).first().click();
  // Sent empty: a popup lists every field to fix, wherever the person scrolled.
  await organizer.getByRole('button', { name: 'Créer la tontine' }).click();
  const popup = organizer.getByRole('dialog', { name: 'Quelques informations à corriger' });
  await expect(popup.getByRole('listitem')).toHaveText([
    /^Nom de la tontine/,
    /^Montant par tour/,
    /^Date de début/,
  ]);
  await organizer.screenshot({ path: 'test-results/creation-erreurs.png' });
  await popup.getByRole('button', { name: 'Corriger' }).click();
  await expect(organizer.getByLabel('Nom de la tontine')).toBeFocused();
  await organizer.getByLabel('Nom de la tontine').fill(tontineName);
  await organizer.getByLabel('Montant par tour').fill('10000');
  await expect(organizer.getByLabel('Montant par tour')).toHaveValue('10 000');
  // The start date comes from the styled calendar: a week from today, by keyboard.
  const startDate = organizer.getByRole('button', { name: /Date de début/ });
  await expect(startDate).toHaveText('Choisir une date');
  await startDate.click();
  const calendar = organizer.getByRole('dialog', { name: /Date de début/ });
  await expect(calendar).toBeVisible();
  await expect(calendar.locator('[aria-current=date]')).toBeFocused();
  await expect(calendar.getByRole('button', { name: 'Mois précédent' })).toBeDisabled();
  await organizer.keyboard.press('ArrowDown');
  await organizer.keyboard.press('Enter');
  await expect(calendar).toBeHidden();
  await expect(organizer.locator('input[name=startDate]')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await expect(startDate).not.toHaveText('Choisir une date');
  // Any frequency: here, one round every 10 days.
  await organizer.getByText('Personnalisée', { exact: true }).click();
  await organizer.getByLabel('Tous les').fill('10');
  // The unit list is a styled dropdown, used here with the keyboard.
  const unit = organizer.getByRole('combobox', { name: 'Unité' });
  await expect(unit).toHaveText('semaines');
  await unit.focus();
  await organizer.keyboard.press('ArrowDown');
  await expect(organizer.getByRole('listbox', { name: 'Unité' })).toBeVisible();
  await organizer.keyboard.press('Home');
  await organizer.keyboard.press('Enter');
  await expect(unit).toHaveText('jours');
  await expect(organizer.getByRole('listbox', { name: 'Unité' })).toBeHidden();
  await organizer.getByText('Manuel', { exact: true }).click();
  await organizer.screenshot({ path: 'test-results/creation.png', fullPage: true });
  await organizer.getByRole('button', { name: 'Créer la tontine' }).click();
  await expect(organizer.getByRole('heading', { name: tontineName })).toBeVisible();
  await expect(organizer.getByText(/tous les 10 jours/).first()).toBeVisible();

  // The invitation link is ready to share.
  const link = await organizer.getByText(/\/rejoindre\//).textContent();
  expect(link).toBeTruthy();
  const invitePath = new URL((link as string).trim()).pathname;

  // A member opens the link, creates an account and joins.
  await member.goto(invitePath);
  await expect(member.getByRole('heading', { name: tontineName })).toBeVisible();
  await member.getByRole('link', { name: 'Créer mon compte pour rejoindre' }).click();
  await register(member, 'Bio Membre', randomPhone());
  await member.getByRole('button', { name: 'Rejoindre la tontine' }).click();
  await expect(member.getByText('La tontine n’a pas encore démarré')).toBeVisible();

  // The organizer validates the list and starts the tontine.
  await organizer.reload();
  await expect(organizer.getByText('Bio Membre')).toBeVisible();
  await organizer.getByRole('button', { name: 'Valider la liste des membres' }).click();
  await expectToast(organizer, 'Liste des membres validée');
  await organizer.getByRole('button', { name: 'Enregistrer cet ordre' }).click();
  await expectToast(organizer, 'Ordre de passage enregistré');
  await organizer.getByRole('button', { name: 'Démarrer la tontine' }).click();
  // The site asks first; "Retour" leaves everything as it was.
  const confirmStart = organizer.getByRole('dialog', { name: 'Démarrer la tontine ?' });
  await expect(confirmStart).toContainText('seront définitifs');
  await confirmStart.getByRole('button', { name: 'Retour' }).click();
  await expect(confirmStart).toBeHidden();
  await organizer.getByRole('button', { name: 'Démarrer la tontine' }).click();
  await organizer.screenshot({ path: 'test-results/confirmation.png' });
  await confirmStart.getByRole('button', { name: 'Démarrer la tontine' }).click();
  await expectToast(organizer, 'La tontine a démarré');
  await expect(organizer.getByRole('heading', { name: 'Tour 1 sur 2' })).toBeVisible();

  // The member declares a Mobile Money payment.
  await member.reload();
  await member.getByRole('link', { name: 'J’ai payé le tour 1' }).click();
  await member.getByLabel('Référence de la transaction').fill('MP-E2E-0001');
  await member.getByRole('button', { name: /^Déclarer 10\s000/ }).click();
  await expectToast(member, 'Paiement déclaré');
  await expect(member.getByText('attend la confirmation')).toBeVisible();

  // The organizer confirms it, then records their own payment in cash.
  await organizer.reload();
  await organizer.getByRole('link', { name: /Paiements à valider/ }).click();
  await expect(organizer.getByText('MP-E2E-0001')).toBeVisible();
  await organizer.getByRole('button', { name: 'Confirmer' }).click();
  await expectToast(organizer, 'Paiement de Bio Membre confirmé');
  await organizer.getByRole('combobox', { name: 'Membre et tour' }).click();
  await organizer.getByRole('option', { name: /Aïcha Organisatrice/ }).click();
  await expect(organizer.getByRole('combobox', { name: 'Membre et tour' })).toHaveText(
    'Aïcha Organisatrice',
  );
  await organizer.screenshot({ path: 'test-results/valider.png' });
  await organizer.getByRole('button', { name: 'Enregistrer un paiement en espèces' }).click();
  await expectToast(organizer, 'Paiement de Aïcha Organisatrice enregistré');

  // Everyone has paid: the pot can be paid out.
  await organizer.getByRole('link', { name: 'Tableau de bord' }).click();
  await organizer.getByText(/^Verser 20\s000/).click();
  await organizer.getByText('Espèces').click();
  await organizer.getByRole('button', { name: /Confirmer le versement/ }).click();
  await expectToast(organizer, /versé \(tour 1\)/);

  // The journal recorded every step, and its chain is intact.
  await organizer.getByRole('link', { name: 'Journal' }).click();
  await expect(organizer.getByText('Journal intègre ✓')).toBeVisible();
  await expect(organizer.getByText(/a versé .* à/).first()).toBeVisible();
});

test('the login page rejects a wrong password', async ({ page }) => {
  await page.goto('/connexion');
  await page.getByLabel('Numéro ou adresse e-mail').fill(randomPhone());
  const password = page.getByLabel('Mot de passe', { exact: true });
  await password.fill('not-the-password');
  // The eye button shows what was typed, then hides it again.
  await page.getByRole('button', { name: 'Afficher le mot de passe' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Masquer le mot de passe' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  // A popup says it failed; the message also stays above the form.
  const popup = page.getByRole('dialog', { name: 'Ça n’a pas marché' });
  await expect(popup).toBeVisible();
  await popup.getByRole('button', { name: 'Compris' }).click();
  await expect(popup).toBeHidden();
  await expect(page.locator('form [role=alert]')).toBeVisible();
});

test('sign-up asks for the password twice', async ({ page }) => {
  await page.goto('/connexion?mode=inscription');
  await page.getByLabel('Nom', { exact: true }).fill('Test');
  await page.getByLabel('Prénom(s)').fill('Codjo Mahougnon');
  const phone = randomPhone();
  await page.getByLabel('Numéro de téléphone').fill(phone);
  await page.getByLabel('Adresse e-mail').fill(addressFor(phone));
  // Each condition turns green as soon as it is met.
  const rule = (name: string) => page.getByRole('listitem').filter({ hasText: name });
  // Nothing before typing.
  await expect(rule('Un chiffre')).toHaveCount(0);
  await page.getByLabel('Mot de passe', { exact: true }).fill('motdepasse');
  await expect(rule('8 caractères minimum')).toHaveClass(/text-ok/);
  await expect(rule('Une minuscule')).toHaveClass(/text-ok/);
  await expect(rule('Une majuscule')).toHaveClass(/text-late/);
  await expect(rule('Un chiffre')).toHaveClass(/text-late/);
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await expect(rule('Une majuscule')).toHaveClass(/text-ok/);
  await expect(rule('Un chiffre')).toHaveClass(/text-ok/);
  await page.getByLabel('Confirmer le mot de passe').fill('autre-mot-de-passe');
  await expect(rule('Les mots de passe ne correspondent pas')).toHaveClass(/text-late/);
  await page.getByRole('button', { name: 'Continuer' }).click();
  const popup = page.getByRole('dialog', { name: 'Quelques informations à corriger' });
  await expect(popup.getByRole('listitem')).toHaveText([
    /Confirmer le mot de passe\s*Les deux mots de passe ne correspondent pas/,
  ]);
  await popup.getByRole('button', { name: 'Corriger' }).click();
  await expect(page.getByLabel('Confirmer le mot de passe')).toBeFocused();
  // What was typed is kept: only the confirmation needs fixing.
  await expect(page.getByLabel('Prénom(s)')).toHaveValue('Codjo Mahougnon');
  await page.getByLabel('Confirmer le mot de passe').fill(PASSWORD);
  await expect(rule('Les mots de passe correspondent')).toHaveClass(/text-ok/);
  await page.screenshot({ path: 'test-results/inscription.png', fullPage: true });
  await page.getByRole('button', { name: 'Continuer' }).click();

  // Then the code sent to the address: a wrong one is refused, the right one opens the account.
  await expect(page.getByText(`Un code vient d’être envoyé à ${addressFor(phone)}`)).toBeVisible();
  await page.getByLabel('Code reçu par e-mail').fill('000000');
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  const wrongCode = page.getByRole('dialog', { name: 'Quelques informations à corriger' });
  await expect(wrongCode.getByText(/Ce code est incorrect ou a expiré/)).toBeVisible();
  await wrongCode.getByRole('button', { name: 'Corriger' }).click();
  await page.screenshot({ path: 'test-results/inscription-code.png' });
  await enterCode(page, addressFor(phone));
  await expect(page.getByRole('heading', { name: 'Bonjour, Codjo' })).toBeVisible();

  // The account opens with the number or with the address.
  await page.goto('/profil');
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await page.getByLabel('Numéro ou adresse e-mail').fill(addressFor(phone).toUpperCase());
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: 'Bonjour, Codjo' })).toBeVisible();
});

test('signed-out visitors are sent to the login page', async ({ page }) => {
  await page.goto('/profil');
  await expect(page).toHaveURL(/\/connexion\?suivant=%2Fprofil/);
});

test('the profile is edited through dialogs', async ({ page }) => {
  await page.goto('/connexion?mode=inscription');
  await register(page, 'Kossi Adjovi', randomPhone());
  await page.getByRole('link', { name: 'Profil' }).first().click();

  // Values are shown as text; the pencil opens a dialog with the field.
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByText('Adjovi', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Modifier : prénom(s)' }).click();
  const nameDialog = page.getByRole('dialog', { name: 'Modifier prénom(s)' });
  await nameDialog.getByLabel('Prénom(s)').fill('Kossiwa Ayélé');
  await nameDialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expectToast(page, 'Nom enregistré');
  await expect(nameDialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Kossiwa Ayélé Adjovi' })).toBeVisible();

  // A profile photo: chosen, previewed, saved, then shown in the header.
  await page.getByRole('button', { name: 'Ajouter une photo de profil' }).click();
  const photoDialog = page.getByRole('dialog', { name: 'Photo de profil' });
  await photoDialog.getByLabel('Choisir une photo').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(SAMPLE_PNG, 'base64'),
  });
  await page.screenshot({ path: 'test-results/profil-photo.png' });
  await photoDialog.getByRole('button', { name: 'Enregistrer cette photo' }).click();
  await expectToast(page, 'Photo de profil enregistrée');
  const headerPhoto = page.getByRole('link', { name: 'Mon profil' }).locator('img');
  await expect(headerPhoto).toHaveAttribute('src', /^\/avatars\//);
  await expect
    .poll(() => headerPhoto.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(256);
  await page.screenshot({ path: 'test-results/profil.png' });

  // The phone number (the login) changes with the password.
  const newPhone = randomPhone();
  await page.getByRole('button', { name: 'Modifier : téléphone' }).click();
  const phoneDialog = page.getByRole('dialog', { name: 'Modifier mon numéro' });
  await phoneDialog.getByLabel('Nouveau numéro').fill(newPhone);
  await phoneDialog.getByLabel('Mot de passe actuel').fill(PASSWORD);
  await phoneDialog.getByRole('button', { name: 'Changer de numéro' }).click();
  await expectToast(page, 'Numéro mis à jour');
  await expect(page.getByText(`+229 ${newPhone.replace(/(\d{2})(?=\d)/g, '$1 ')}`)).toBeVisible();

  // The new password must be confirmed.
  await page.getByRole('button', { name: 'Changer mon mot de passe' }).click();
  const passwordDialog = page.getByRole('dialog', { name: 'Changer mon mot de passe' });
  await passwordDialog.getByLabel('Mot de passe actuel').fill(PASSWORD);
  await passwordDialog.getByLabel('Nouveau mot de passe', { exact: true }).fill('Nouveau-secret-1');
  await passwordDialog.getByLabel('Confirmer le nouveau mot de passe').fill('Nouveau-secret-2');
  await page.screenshot({ path: 'test-results/profil-mot-de-passe.png' });
  await passwordDialog.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(passwordDialog.getByText('Les mots de passe ne correspondent pas')).toBeVisible();
  await expect(passwordDialog.getByText('Vérifiez les champs signalés.')).toBeVisible();

  await passwordDialog.getByLabel('Confirmer le nouveau mot de passe').fill('Nouveau-secret-1');
  await passwordDialog.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page).toHaveURL(/\/connexion$/);
  await expectToast(page, 'Mot de passe changé');
});

test('a forgotten password: the address, then the code sent to it by email', async ({
  browser,
}) => {
  // Sign-up, sign-out, then the reset: several emailed codes to wait for.
  test.setTimeout(90_000);
  const page = await newPage(browser);
  const phone = randomPhone();
  const email = addressFor(phone);
  await page.goto('/connexion?mode=inscription');
  await register(page, 'Sena Oubli', phone);
  await expect(page.getByRole('heading', { name: 'Bonjour, Sena' })).toBeVisible();
  await page.goto('/profil');
  await page.getByRole('button', { name: 'Se déconnecter' }).click();

  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await expect(page.getByRole('heading', { name: 'Mot de passe oublié' })).toBeVisible();
  await page.getByLabel('Adresse e-mail de votre compte').fill(email);
  await page.getByRole('button', { name: 'Recevoir un code par e-mail' }).click();
  await expect(page.getByText(`Si un compte Cauri utilise ${email}`)).toBeVisible();
  const code = await emailedCode(page, email);

  // A wrong code is refused.
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
  await page.getByLabel('Code reçu par e-mail').fill(wrong);
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('Oubli-retrouve1');
  await page.getByLabel('Confirmer le nouveau mot de passe').fill('Oubli-retrouve1');
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByText(/Ce code est incorrect ou a expiré/).first()).toBeVisible();
  await page.screenshot({ path: 'test-results/mot-de-passe-oublie.png' });
  await page.getByRole('button', { name: 'Corriger' }).click();

  // The emailed code sets the new password and signs in.
  await page.getByLabel('Code reçu par e-mail').fill(code);
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expectToast(page, 'Mot de passe changé');
  await page.goto('/profil');
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await page.getByLabel('Numéro ou adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe', { exact: true }).fill('Oubli-retrouve1');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: 'Bonjour, Sena' })).toBeVisible();
});

test('the email address is changed from the profile, with the password and a code', async ({
  browser,
}) => {
  const page = await newPage(browser);
  const phone = randomPhone();
  await page.goto('/connexion?mode=inscription');
  await register(page, 'Ama Courriel', phone);
  await expect(page.getByRole('heading', { name: 'Bonjour, Ama' })).toBeVisible();
  await page.goto('/profil');
  await expect(page.getByText(addressFor(phone))).toBeVisible();

  await page.getByRole('button', { name: 'Modifier : adresse e-mail' }).click();
  const dialog = page.getByRole('dialog', { name: 'Modifier mon adresse e-mail' });
  // A wrong password stops before any email is sent.
  const next = `nouvelle-${addressFor(phone)}`;
  await dialog.getByLabel('Adresse e-mail').fill(next);
  await dialog.getByLabel('Mot de passe actuel').fill('Pas-le-bon1');
  await dialog.getByRole('button', { name: 'Recevoir un code' }).click();
  await expect(dialog.getByText('Mot de passe incorrect.').first()).toBeVisible();
  await dialog.getByLabel('Adresse e-mail').fill('pas-une-adresse');
  await dialog.getByRole('button', { name: 'Recevoir un code' }).click();
  await expect(dialog.getByText(/Entrez une adresse e-mail valide/)).toBeVisible();
  await page.screenshot({ path: 'test-results/adresse-email.png' });

  // The right password: the dialog stays open on the code step.
  await dialog.getByLabel('Adresse e-mail').fill(next);
  await dialog.getByLabel('Mot de passe actuel').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Recevoir un code' }).click();
  await expect(dialog.getByLabel('Code reçu par e-mail')).toBeVisible();
  await dialog.getByLabel('Code reçu par e-mail').fill(await emailedCode(page, next));
  await dialog.getByRole('button', { name: 'Confirmer l’adresse' }).click();
  await expectToast(page, 'Adresse e-mail confirmée');
  await expect(dialog).toBeHidden();
  await expect(page.getByText(next, { exact: true }).first()).toBeVisible();
});

test('an account is deleted from the profile', async ({ browser }) => {
  const page = await newPage(browser);
  const phone = randomPhone();
  await page.goto('/connexion?mode=inscription');
  await register(page, 'Kodjo Partant', phone);
  await expect(page.getByRole('heading', { name: 'Bonjour, Kodjo' })).toBeVisible();

  await page.goto('/profil');
  await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
  const dialog = page.getByRole('dialog', { name: 'Supprimer mon compte' });
  await dialog.getByLabel('Mot de passe actuel').fill('Pas-le-bon1');
  await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(dialog.getByText('Mot de passe incorrect.').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/suppression-compte.png' });

  await dialog.getByLabel('Mot de passe actuel').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await expect(page).toHaveURL(/\/connexion$/);
  await expectToast(page, 'Votre compte a été supprimé.');

  // The account is gone: its number and password no longer sign in.
  await page.getByLabel('Numéro ou adresse e-mail').fill(phone);
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(
    page.getByText('Numéro, adresse e-mail ou mot de passe incorrect.').first(),
  ).toBeVisible();
});
