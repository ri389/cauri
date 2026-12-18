import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { invitationCodeFrom } from '@/lib/invitations';
import { TextField } from './fields';
import { Sheet } from './sheet';
import { Button, Label } from './ui';

/** Joining with the link received on WhatsApp, pasted here. */
export function JoinSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();

  const open = (value: string) => {
    const code = invitationCodeFrom(value);
    if (code === null) {
      setError('Ce n’est pas un lien d’invitation Cauri. Copiez le lien entier reçu sur WhatsApp.');
      return;
    }
    setError(undefined);
    setText('');
    onClose();
    router.push({ pathname: '/rejoindre/[code]', params: { code } });
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Rejoindre une tontine">
      <Label>
        Collez le lien d’invitation envoyé par l’organisateur·rice (il contient « /rejoindre/ »).
      </Label>
      <TextField
        label="Lien d’invitation"
        value={text}
        onChangeText={(value) => {
          setText(value);
          setError(undefined);
        }}
        placeholder="https://…/rejoindre/…"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        error={error}
        onSubmitEditing={() => {
          open(text);
        }}
      />
      <Button
        variant="secondary"
        onPress={() =>
          void Clipboard.getStringAsync().then((pasted) => {
            setText(pasted);
            open(pasted);
          })
        }
      >
        Coller le lien copié
      </Button>
      <Button
        disabled={text.trim() === ''}
        onPress={() => {
          open(text);
        }}
      >
        Voir l’invitation
      </Button>
    </Sheet>
  );
}
