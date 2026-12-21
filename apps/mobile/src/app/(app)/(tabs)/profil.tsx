import { formatPhone, MONTHS_FR, type User } from '@cauri/contracts';
import * as Linking from 'expo-linking';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  CameraIcon,
  ChevronIcon,
  InfoIcon,
  LockIcon,
  LogoutIcon,
  MailIcon,
  PencilIcon,
  PhoneIcon,
  UserIcon,
  type IconProps,
} from '@/components/icons';
import { MemberAvatar } from '@/components/member-avatar';
import {
  DeleteAccountSheet,
  EmailSheet,
  NameSheet,
  PasswordSheet,
  PhoneSheet,
  PhotoSheet,
} from '@/components/profile-sheets';
import { Button, Card, IconButton, Label, Screen, Text, Title } from '@/components/ui';
import { siteUrl } from '@/lib/config';
import { useSession, useUser } from '@/lib/session';
import { colors, radius } from '@/theme';

type Editing = 'photo' | 'firstName' | 'lastName' | 'phone' | 'email' | 'password' | 'delete';

/** The profile: values read-only, each with a pencil that opens its sheet. */
export default function ProfileScreen() {
  const user = useUser();
  const { reload, signOut } = useSession();
  const [refreshing, setRefreshing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const close = () => {
    setEditing(null);
  };

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void reload().finally(() => {
          setRefreshing(false);
        });
      }}
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            setEditing('photo');
          }}
          accessibilityRole="button"
          accessibilityLabel="Modifier la photo de profil"
        >
          <MemberAvatar
            key={user.avatarUpdatedAt ?? 'none'}
            name={user.displayName}
            userId={user.id}
            avatarUpdatedAt={user.avatarUpdatedAt}
            size={76}
          />
          <View style={styles.camera}>
            <CameraIcon size={16} color={colors.white} />
          </View>
        </Pressable>
        <View style={styles.grow}>
          <Title>{user.displayName}</Title>
          <Label>Membre depuis {memberSince(user)}</Label>
        </View>
      </View>

      <View style={styles.section}>
        <Title size={18}>Mes informations</Title>
        <Card style={styles.list}>
          <Row
            icon={UserIcon}
            label="Nom"
            onEdit={() => {
              setEditing('lastName');
            }}
          >
            {user.lastName}
          </Row>
          <Row
            icon={UserIcon}
            label="Prénom(s)"
            onEdit={() => {
              setEditing('firstName');
            }}
          >
            {user.firstName}
          </Row>
          <Row
            icon={PhoneIcon}
            label="Numéro de téléphone"
            onEdit={() => {
              setEditing('phone');
            }}
          >
            {formatPhone(user.phone)}
          </Row>
          <Row
            icon={MailIcon}
            label="Adresse e-mail"
            last
            onEdit={() => {
              setEditing('email');
            }}
          >
            {user.email ?? 'Aucune adresse'}
          </Row>
        </Card>
      </View>

      <Button
        variant="danger"
        icon={LogoutIcon}
        busy={leaving}
        onPress={() => {
          setLeaving(true);
          void signOut();
        }}
      >
        Se déconnecter
      </Button>

      <View style={styles.section}>
        <Title size={18}>Sécurité</Title>
        <Button
          variant="secondary"
          icon={LockIcon}
          onPress={() => {
            setEditing('password');
          }}
        >
          Changer mon mot de passe
        </Button>
      </View>

      <Card onPress={() => void Linking.openURL(`${siteUrl()}/a-propos`)} style={styles.about}>
        <View style={styles.aboutIcon}>
          <InfoIcon size={22} color={colors.brand} />
        </View>
        <View style={styles.grow}>
          <Text weight="semibold">À propos de Cauri</Text>
          <Label>Questions fréquentes, confidentialité, conditions</Label>
        </View>
        <ChevronIcon size={20} color={colors.muted} />
      </Card>

      <Card style={styles.danger}>
        <Title size={18}>Supprimer mon compte</Title>
        <Text color={colors.inkSoft}>
          Vos informations personnelles sont effacées. Vous ne pourrez plus vous connecter.
        </Text>
        <Button
          variant="danger"
          onPress={() => {
            setEditing('delete');
          }}
        >
          Supprimer mon compte
        </Button>
      </Card>

      <PhotoSheet
        visible={editing === 'photo'}
        hasPhoto={user.avatarUpdatedAt !== null}
        onClose={close}
      />
      <NameSheet
        field={editing === 'firstName' || editing === 'lastName' ? editing : null}
        user={user}
        onClose={close}
      />
      <PhoneSheet visible={editing === 'phone'} onClose={close} />
      <EmailSheet visible={editing === 'email'} current={user.email} onClose={close} />
      <PasswordSheet visible={editing === 'password'} onClose={close} />
      <DeleteAccountSheet visible={editing === 'delete'} onClose={close} />
    </Screen>
  );
}

function memberSince(user: User): string {
  // Benin is UTC+1 all year; no time zone data needed on the phone.
  const date = new Date(Date.parse(user.createdAt) + 60 * 60 * 1000);
  return `${MONTHS_FR[date.getUTCMonth()] ?? ''} ${String(date.getUTCFullYear())}`;
}

function Row({
  icon: Icon,
  label,
  children,
  onEdit,
  last = false,
}: {
  icon: (props: IconProps) => ReactNode;
  label: string;
  children: ReactNode;
  onEdit: () => void;
  last?: boolean;
}) {
  return (
    <View style={[styles.row, !last && styles.rowLine]}>
      <Icon size={22} color={colors.brand} />
      <View style={styles.grow} accessible>
        <Label>{label}</Label>
        <Text weight="medium" style={styles.value}>
          {children}
        </Text>
      </View>
      <IconButton icon={PencilIcon} label={`Modifier : ${label}`} onPress={onEdit} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  grow: { flex: 1, minWidth: 0 },
  section: { gap: 12 },
  list: { gap: 0, paddingVertical: 4, paddingRight: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  value: { flexShrink: 1 },
  camera: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.canvas,
    backgroundColor: colors.brand,
  },
  about: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  aboutIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.brandSoft,
  },
  danger: { marginTop: 12 },
});
