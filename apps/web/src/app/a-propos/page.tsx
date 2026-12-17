import Link from 'next/link';
import type { ReactNode } from 'react';
import { BackIcon, ChevronIcon } from '@/components/icons';
import { CauriMark } from '@/components/ui';

export const metadata = { title: 'À propos' };

const UPDATED_ON = '14 décembre 2026';

const SECTIONS = [
  ['cauri', 'Cauri'],
  ['faq', 'Questions fréquentes'],
  ['confidentialite', 'Confidentialité'],
  ['securite', 'Sécurité'],
  ['conditions', 'Conditions d’utilisation'],
] as const;

type SectionId = (typeof SECTIONS)[number][0];

const FAQ: readonly { question: string; answer: ReactNode }[] = [
  {
    question: 'Cauri garde-t-il notre argent ?',
    answer: (
      <p>
        Non. Aucun franc ne passe par Cauri. Les membres paient comme d’habitude, en espèces, par
        MTN MoMo ou par Moov Money. Cauri garde la trace de chaque paiement pour que tout le monde
        voie la même chose.
      </p>
    ),
  },
  {
    question: 'Comment rejoindre une tontine ?',
    answer: (
      <p>
        L’organisateur·rice partage un lien d’invitation, par exemple sur WhatsApp. Ouvrez-le, créez
        votre compte ou connectez-vous, puis appuyez sur « Rejoindre la tontine ». Le lien ne
        fonctionne plus une fois la liste des membres validée.
      </p>
    ),
  },
  {
    question: 'Comment l’ordre de passage est-il décidé ?',
    answer: (
      <p>
        L’organisateur·rice choisit au départ : soit il ou elle fixe l’ordre, soit l’ordre est tiré
        au sort. Le tirage est vérifiable : son résultat est scellé avant d’être révélé, et chaque
        membre peut le recalculer dans son navigateur, depuis l’onglet « Tirage ». Personne ne peut
        relancer le tirage en cachette.
      </p>
    ),
  },
  {
    question: 'Comment un paiement est-il confirmé ?',
    answer: (
      <p>
        Le membre déclare son paiement dans Cauri, puis l’organisateur·rice le confirme après
        l’avoir reçu. Pour un paiement en espèces remis en main propre, l’organisateur·rice peut
        l’enregistrer directement. Le bénéficiaire du tour reçoit la cagnotte une fois toutes les
        cotisations confirmées.
      </p>
    ),
  },
  {
    question: 'Quand un paiement est-il « en retard » ?',
    answer: (
      <p>
        Au lendemain de l’échéance si rien n’a été déclaré, ou après le délai de grâce s’il y en a
        un. Cauri l’affiche simplement : il n’applique aucune pénalité, c’est au groupe d’en
        décider.
      </p>
    ),
  },
  {
    question: 'Peut-on payer une partie seulement ?',
    answer: <p>Non. Chaque cotisation se paie en une fois, pour le montant complet du tour.</p>,
  },
  {
    question: 'Peut-on modifier une tontine après son démarrage ?',
    answer: (
      <p>
        Seul son nom reste modifiable. Le montant, la fréquence, la date de début et l’ordre de
        passage sont figés, pour que les règles ne changent pas en cours de route.
      </p>
    ),
  },
  {
    question: 'Qui voit mes paiements ?',
    answer: (
      <p>
        Tous les membres de la tontine. Cette transparence est ce qui rend une tontine digne de
        confiance. Les personnes extérieures ne voient rien, pas même l’existence de la tontine.
      </p>
    ),
  },
  {
    question: 'Peut-on effacer ou modifier l’historique ?',
    answer: (
      <p>
        Non. Chaque action est inscrite dans le journal de la tontine, qu’on ne peut que compléter.
        Les entrées sont liées entre elles : la moindre modification serait détectée. Chaque membre
        peut vérifier l’intégrité du journal depuis l’onglet « Journal ».
      </p>
    ),
  },
  {
    question: 'J’ai oublié mon mot de passe. Que faire ?',
    answer: (
      <p>
        Sur la page de connexion, appuyez sur « Mot de passe oublié ? » et entrez l’adresse e-mail
        de votre compte. Vous y recevez un code à 6 chiffres, valable 15 minutes, qui permet de
        choisir un nouveau mot de passe. Vos autres appareils sont alors déconnectés. Le code part à
        l’adresse e-mail de votre compte, confirmée à l’inscription. Compte plus ancien sans adresse
        ? Ajoutez-en une depuis votre profil, sinon le mot de passe ne pourra pas être récupéré.
      </p>
    ),
  },
  {
    question: 'Comment supprimer mon compte ?',
    answer: (
      <p>
        Depuis votre profil, avec « Supprimer mon compte ». C’est possible une fois que vous ne
        faites plus partie d’aucune tontine en préparation ou en cours.
      </p>
    ),
  },
  {
    question: 'Combien de membres et quels montants ?',
    answer: (
      <p>
        De 2 à 100 membres, et de 500 à 5 000 000 FCFA par cotisation. Un tour peut revenir tous les
        jours, toutes les semaines, tous les mois, ou selon un rythme personnalisé.
      </p>
    ),
  },
];

function Section({ id, title, children }: { id: SectionId; title: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-titre`}
      className="card scroll-mt-4 gap-3 [&_li]:text-ink-soft [&_p]:m-0 [&_p]:text-ink-soft [&_ul]:m-0 [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:marker:text-brand"
    >
      <h2 id={`${id}-titre`} className="title text-lg">
        {title}
      </h2>
      {children}
    </section>
  );
}

function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="m-0 mt-1 text-base font-semibold">{children}</h3>;
}

/** About Cauri: FAQ, privacy, security and terms. Public: readable before signing up. */
export default function AboutPage() {
  return (
    <main className="mx-auto flex w-full max-w-[760px] flex-col gap-5 px-4 py-6 lg:px-8 lg:py-10">
      <div className="flex items-center justify-between gap-3">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 text-ink! no-underline">
          <CauriMark size={30} />
          <span className="text-lg font-extrabold tracking-tight">Cauri</span>
        </Link>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold no-underline"
        >
          <BackIcon size={18} />
          Retour
        </Link>
      </div>

      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-3xl font-extrabold tracking-tight">À propos</h1>
        <p className="label text-sm">Mis à jour le {UPDATED_ON}</p>
      </div>

      <nav
        aria-label="Sommaire"
        className="no-scrollbar -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0"
      >
        <ul className="m-0 flex min-w-max list-none gap-2 p-0">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="pill pill-info min-h-11 px-3.5 text-sm no-underline hover:bg-brand-line"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="cauri" title="Cauri, c’est quoi ?">
        <p>
          Cauri aide à gérer une tontine : qui cotise, combien, quand, et qui reçoit la cagnotte à
          chaque tour. L’organisateur·rice crée la tontine et invite les membres. Chacun déclare ses
          paiements, l’organisateur·rice les confirme, et tout le monde suit l’avancement en temps
          réel.
        </p>
        <p>
          Une tontine repose sur la confiance. Cauri ne la remplace pas : il la rend visible, avec
          un historique que personne ne peut réécrire.
        </p>
      </Section>

      <Section id="faq" title="Questions fréquentes">
        <div className="-mx-1 flex flex-col">
          {FAQ.map(({ question, answer }) => (
            <details key={question} className="group border-b border-line last:border-b-0">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-1 py-2 font-semibold hover:text-brand [&::-webkit-details-marker]:hidden">
                {question}
                <ChevronIcon
                  size={18}
                  className="flex-none text-muted transition-transform group-open:rotate-90"
                />
              </summary>
              <div className="px-1 pb-4">{answer}</div>
            </details>
          ))}
        </div>
      </Section>

      <Section id="confidentialite" title="Politique de confidentialité">
        <p>Cauri ne collecte que ce qui sert à faire fonctionner vos tontines.</p>

        <SubTitle>Ce que nous enregistrons</SubTitle>
        <ul>
          <li>
            Votre nom, vos prénoms et votre numéro de téléphone, sur lequel les membres de vos
            tontines vous paient.
          </li>
          <li>
            Votre adresse e-mail. Avec votre numéro, elle sert à vous connecter, et à vous envoyer
            les codes de sécurité (inscription, mot de passe oublié, changement d’adresse). Vous
            seul la voyez.
          </li>
          <li>
            Votre mot de passe, sous une forme chiffrée qui ne permet pas de le retrouver : personne
            ne peut le lire, pas même nous.
          </li>
          <li>
            Votre photo de profil, si vous en ajoutez une. Elle est réduite, et les informations
            cachées qu’un téléphone y glisse, comme le lieu de la prise de vue, sont supprimées.
          </li>
          <li>
            Vos tontines : cotisations, déclarations de paiement, versements et journal des actions.
          </li>
        </ul>

        <SubTitle>Qui voit quoi</SubTitle>
        <ul>
          <li>
            Les membres d’une tontine voient le nom, la photo et le numéro de téléphone des autres
            membres, ainsi que tous les paiements de cette tontine.
          </li>
          <li>Les personnes qui ne sont pas membres ne voient rien de la tontine.</li>
          <li>
            Les e-mails sont envoyés par Brevo, notre prestataire d’envoi, qui ne reçoit que votre
            adresse et le message.
          </li>
          <li>
            Vos données ne sont ni vendues, ni partagées avec des annonceurs. Cauri n’affiche pas de
            publicité et n’utilise aucun outil de suivi.
          </li>
        </ul>

        <SubTitle>Cookies</SubTitle>
        <p>
          Cauri n’utilise que les cookies nécessaires : deux pour garder votre session ouverte, et
          un troisième, effacé aussitôt lu, pour afficher les messages de confirmation. Aucun cookie
          de mesure d’audience ni de publicité.
        </p>

        <SubTitle>Conservation et suppression</SubTitle>
        <p>
          Vous pouvez modifier votre nom, vos prénoms, votre numéro, votre adresse e-mail et votre
          photo à tout moment depuis votre profil, et y supprimer votre compte. La suppression
          efface votre nom, vos prénoms, votre numéro, votre adresse e-mail, votre photo, votre mot
          de passe et vos sessions. Dans vos anciennes tontines, vous apparaissez ensuite comme «
          Compte supprimé ».
        </p>
        <p>
          Le journal d’une tontine, lui, ne peut pas être modifié : les actions qui y sont déjà
          inscrites y restent, pour que chaque membre puisse vérifier l’historique. Un compte ne
          peut pas être supprimé tant qu’il fait partie d’une tontine en préparation ou en cours,
          car les autres membres en dépendent.
        </p>
      </Section>

      <Section id="securite" title="Sécurité">
        <ul>
          <li>
            Votre session est gardée dans des cookies inaccessibles aux scripts de la page, et se
            renouvelle régulièrement.
          </li>
          <li>
            Après plusieurs mots de passe erronés, les tentatives de connexion sont temporairement
            bloquées.
          </li>
          <li>Changer de mot de passe ou vous déconnecter ferme votre session immédiatement.</li>
          <li>
            Un paiement envoyé deux fois, par exemple après une coupure de réseau, n’est jamais
            compté deux fois.
          </li>
        </ul>
        <p>
          De votre côté : choisissez un mot de passe que vous n’utilisez nulle part ailleurs, et ne
          le communiquez à personne, pas même à l’organisateur·rice.
        </p>
      </Section>

      <Section id="conditions" title="Conditions d’utilisation">
        <ul>
          <li>
            Cauri est un outil de suivi. Ce n’est ni une banque, ni un service de paiement : les
            paiements ont lieu entre les membres, en dehors de Cauri.
          </li>
          <li>
            L’organisateur·rice est responsable de la tontine : il ou elle confirme les paiements
            reçus et remet la cagnotte au bénéficiaire de chaque tour.
          </li>
          <li>
            En rejoignant une tontine, vous vous engagez à verser le montant prévu à chaque tour.
          </li>
          <li>
            Déclarez uniquement les paiements que vous avez réellement faits. Toute fausse
            déclaration reste visible de tous dans le journal.
          </li>
          <li>Un compte est personnel : n’en créez pas au nom de quelqu’un d’autre.</li>
        </ul>
      </Section>

      <p className="label pb-4 text-center">Vos tontines, claires pour tout le monde.</p>
    </main>
  );
}
