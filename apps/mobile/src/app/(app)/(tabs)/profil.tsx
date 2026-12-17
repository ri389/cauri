import { formatPhone, initials, MONTHS_FR, type User } from '@cauri/contracts';
import * as Linking from 'expo-linking';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GlobeIcon,
  LogoutIcon,
  MailIcon,
  PhoneIcon,
  UserIcon,
  type IconProps,
} from '@/components/icons';
import { Avatar, Button, Card, Label, Screen, Text, Title } from '@/components/ui';
import { siteUrl } from '@/lib/config';
import { useSession, useUser } from '@/lib/session';
import { colors } from '@/theme';

export default function ProfileScreen() {
  const user = useUser();
  const { reload, signOut } = useSession();
  const [refreshing, setRefreshing] = useState(false);
  const [leaving, setLeaving] = useState(false);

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
        <Avatar initials={initials(user.displayName)} size={72} />
        <View style={styles.grow}>
          <Title>{user.displayName}</Title>
          <Label>Membre depuis {memberSince(user)}</Label>
        </View>
      </View>

      <View style={styles.section}>
        <Title size={18}>Mes informations</Title>
        <Card style={styles.list}>
          <Row icon={UserIcon} label="Nom et prénom(s)">
            {user.displayName}
          </Row>
          <Row icon={PhoneIcon} label="Numéro de téléphone">
            {formatPhone(user.phone)}
          </Row>
          <Row icon={MailIcon} label="Adresse e-mail" last>
            {user.email ?? 'Aucune adresse'}
          </Row>
        </Card>
        <Label>Pour modifier ces informations, ouvrez votre profil sur le site Cauri.</Label>
        <Button
          variant="secondary"
          icon={GlobeIcon}
          onPress={() => void Linking.openURL(`${siteUrl()}/profil`)}
        >
          Ouvrir le site Cauri
        </Button>
      </View>

      <View style={styles.section}>
        <Title size={18}>Sécurité</Title>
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
      </View>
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
  last = false,
}: {
  icon: (props: IconProps) => ReactNode;
  label: string;
  children: ReactNode;
  last?: boolean;
}) {
  return (
    <View style={[styles.row, !last && styles.rowLine]} accessible>
      <Icon size={22} color={colors.brand} />
      <View style={styles.grow}>
        <Label>{label}</Label>
        <Text weight="medium" style={styles.value}>
          {children}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  grow: { flex: 1 },
  section: { gap: 12 },
  list: { gap: 0, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  value: { flexShrink: 1 },
});
