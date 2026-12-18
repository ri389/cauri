import {
  formatDateFr,
  formatFcfa,
  frequencyPhraseFr,
  invitationSchema,
  type Tontine,
} from '@cauri/contracts';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { api, ApiProblem } from '@/lib/api';
import { invitationUrl } from '@/lib/config';
import { useLoader } from '@/lib/use-api';
import { useSubmit } from '@/lib/use-submit';
import { colors, radius } from '@/theme';
import { CheckIcon, CopyIcon, ShareIcon, WhatsAppIcon } from './icons';
import { ConfirmSheet } from './sheet';
import { flash } from './toast';
import { Button, Card, ErrorBanner, Label, Loading, Text, Title } from './ui';

const WHATSAPP = '#075E54';

/** The organizer's invitation link, to send on WhatsApp, while the list is open. */
export function InvitationCard({ tontine }: { tontine: Tontine }) {
  const invitation = useLoader(`invitation:${tontine.id}`, async () => {
    try {
      return await api.request(`/tontines/${tontine.id}/invitations/current`, {
        schema: invitationSchema,
      });
    } catch (error) {
      // No active link: the card offers to create one.
      if (error instanceof ApiProblem && error.status === 404) return null;
      throw error;
    }
  });
  const create = useSubmit();
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState<'renew' | 'revoke' | null>(null);

  const newLink = async () => {
    await api.request(`/tontines/${tontine.id}/invitations`, {
      method: 'POST',
      schema: invitationSchema,
    });
    setCopied(false);
    await invitation.refresh();
  };

  if (invitation.data === undefined) {
    return (
      <Card>
        <Title size={18}>Inviter les membres</Title>
        {invitation.error !== undefined ? (
          <ErrorBanner>{invitation.error}</ErrorBanner>
        ) : (
          <Loading />
        )}
      </Card>
    );
  }

  if (invitation.data === null) {
    return (
      <Card style={styles.card}>
        <Title size={18}>Inviter les membres</Title>
        <Label>Aucun lien actif. Créez-en un pour l’envoyer sur WhatsApp.</Label>
        {create.errors.error !== undefined && <ErrorBanner>{create.errors.error}</ErrorBanner>}
        <Button
          busy={create.busy}
          onPress={() =>
            void create.submit(async () => {
              await newLink();
              flash('Nouveau lien d’invitation créé');
            })
          }
        >
          Créer un lien d’invitation
        </Button>
      </Card>
    );
  }

  const url = invitationUrl(invitation.data.code);
  const message = `Rejoins ma tontine « ${tontine.name} » sur Cauri (${formatFcfa(tontine.contributionAmount)} par tour, ${frequencyPhraseFr(tontine.frequency)}, premier tour le ${formatDateFr(tontine.startDate)}) :\n${url}`;

  return (
    <Card style={styles.card}>
      <Title size={18}>Inviter les membres</Title>
      <Label>
        Envoyez ce lien. Chaque personne crée son compte avec son numéro et rejoint la tontine.
      </Label>
      <View style={styles.link}>
        <Text size={14} selectable>
          {url}
        </Text>
      </View>
      <Button
        icon={WhatsAppIcon}
        style={styles.whatsapp}
        onPress={() => {
          const text = encodeURIComponent(message);
          // The app if installed, otherwise WhatsApp's web page.
          void Linking.openURL(`whatsapp://send?text=${text}`).catch(() =>
            Linking.openURL(`https://wa.me/?text=${text}`),
          );
        }}
      >
        Envoyer sur WhatsApp
      </Button>
      <View style={styles.row}>
        <Button
          variant="secondary"
          icon={ShareIcon}
          style={styles.grow}
          onPress={() => void Share.share({ message })}
        >
          Partager
        </Button>
        <Button
          variant="secondary"
          icon={copied ? CheckIcon : CopyIcon}
          style={styles.grow}
          onPress={() =>
            void Clipboard.setStringAsync(url).then(() => {
              setCopied(true);
            })
          }
        >
          {copied ? 'Copié' : 'Copier'}
        </Button>
      </View>
      <View style={styles.row}>
        <Button
          variant="neutral"
          style={styles.grow}
          onPress={() => {
            setAsking('renew');
          }}
        >
          Nouveau lien
        </Button>
        <Button
          variant="danger"
          style={styles.grow}
          onPress={() => {
            setAsking('revoke');
          }}
        >
          Désactiver
        </Button>
      </View>
      <ConfirmSheet
        visible={asking === 'renew'}
        onClose={() => {
          setAsking(null);
        }}
        title="Créer un nouveau lien ?"
        confirmLabel="Nouveau lien"
        onConfirm={async () => {
          await newLink();
          flash('Nouveau lien d’invitation créé');
        }}
      >
        L’ancien lien ne fonctionnera plus : envoyez le nouveau aux personnes qui n’ont pas encore
        rejoint.
      </ConfirmSheet>
      <ConfirmSheet
        visible={asking === 'revoke'}
        onClose={() => {
          setAsking(null);
        }}
        title="Désactiver le lien ?"
        confirmLabel="Désactiver"
        danger
        onConfirm={async () => {
          await api.request(`/tontines/${tontine.id}/invitations/current`, { method: 'DELETE' });
          flash('Lien d’invitation désactivé');
          await invitation.refresh();
        }}
      >
        Plus personne ne pourra rejoindre avec, jusqu’à ce que vous en créiez un nouveau.
      </ConfirmSheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  grow: { flex: 1 },
  row: { flexDirection: 'row', gap: 10 },
  link: {
    borderRadius: radius.field,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.field,
    backgroundColor: colors.canvas,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  whatsapp: { backgroundColor: WHATSAPP },
});
