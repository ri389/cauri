import { initials } from '@cauri/contracts';
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { api } from '@/lib/api';
import { Avatar } from './ui';

/**
 * A member's profile photo, or their initials. The API serves photos to
 * signed-in members only: the request carries the access token.
 */
export function MemberAvatar({
  name,
  userId,
  avatarUpdatedAt,
  size = 40,
  me = false,
}: {
  name: string;
  userId?: string | undefined;
  avatarUpdatedAt?: string | null | undefined;
  size?: number;
  me?: boolean;
}) {
  const [token, setToken] = useState<string>();
  const [failed, setFailed] = useState(false);
  const hasPhoto = userId !== undefined && typeof avatarUpdatedAt === 'string';

  useEffect(() => {
    if (!hasPhoto) return;
    let active = true;
    api.accessToken().then(
      (value) => {
        if (active) setToken(value);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [hasPhoto]);

  if (!hasPhoto || failed || token === undefined) {
    return <Avatar initials={initials(name)} size={size} me={me} />;
  }
  return (
    <Image
      source={{
        // Versioned by the photo's date: a new photo is a new address.
        uri: `${api.baseUrl}/users/${userId}/avatar?v=${Date.parse(avatarUpdatedAt).toString(36)}`,
        headers: { authorization: `Bearer ${token}` },
      }}
      onError={() => {
        setFailed(true);
      }}
      accessibilityIgnoresInvertColors
      style={{ width: size, height: size, borderRadius: size / 2 }}
    />
  );
}
