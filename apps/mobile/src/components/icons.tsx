import type { ReactNode } from 'react';
import type { ColorValue } from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';
import { colors } from '@/theme';

export interface IconProps {
  size?: number;
  color?: ColorValue;
}

/** The web site's line icons (24×24, round strokes), for React Native. */
function icon(shape: ReactNode, strokeWidth = 2) {
  return function Icon({ size = 24, color = colors.ink }: IconProps) {
    return (
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        accessible={false}
      >
        {shape}
      </Svg>
    );
  };
}

export const HomeIcon = icon(<Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />);
export const UserIcon = icon(
  <>
    <Circle cx="12" cy="8" r="4" />
    <Path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </>,
);
export const BackIcon = icon(<Path d="M15 18l-6-6 6-6" />, 2.2);
export const ChevronIcon = icon(<Path d="M9 6l6 6-6 6" />, 2.2);
export const CheckIcon = icon(<Path d="M5 12l5 5L20 7" />, 2.6);
export const CopyIcon = icon(
  <>
    <Path d="M11 9h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z" />
    <Path d="M5 15V5a2 2 0 0 1 2-2h10" />
  </>,
);
export const ReviewIcon = icon(
  <>
    <Path d="M9 11l3 3 8-8" />
    <Path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9" />
  </>,
);
export const PlusIcon = icon(<Path d="M12 5v14M5 12h14" />, 2.2);
export const PlusCircleIcon = icon(
  <>
    <Circle cx="12" cy="12" r="9" />
    <Path d="M12 8v8M8 12h8" />
  </>,
);
export const CloseIcon = icon(<Path d="M6 6l12 12M18 6L6 18" />, 2.2);
export const ShieldIcon = icon(
  <>
    <Path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />
    <Path d="M8.5 12l2.5 2.5 4.5-5" />
  </>,
);
export const TrashIcon = icon(
  <Path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />,
);
export const InfoIcon = icon(
  <>
    <Circle cx="12" cy="12" r="9" />
    <Path d="M12 11v5M12 8h.01" />
  </>,
);
export const CashIcon = icon(
  <>
    <Path d="M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
    <Circle cx="12" cy="12" r="2.5" />
  </>,
);
export const DiceIcon = icon(
  <>
    <Path d="M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" />
    <Path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01" strokeWidth={3} />
  </>,
);
export const ArrowUpIcon = icon(<Path d="M12 19V5M6 11l6-6 6 6" />);
export const ArrowDownIcon = icon(<Path d="M12 5v14M6 13l6 6 6-6" />);
export const ClockIcon = icon(
  <>
    <Circle cx="12" cy="12" r="9" />
    <Path d="M12 7v5l3 2" />
  </>,
);
export const PencilIcon = icon(<Path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />);
export const CameraIcon = icon(
  <>
    <Path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
    <Circle cx="12" cy="13.5" r="3.5" />
  </>,
);
export const CalendarIcon = icon(
  <>
    <Path d="M6 5h12a2.5 2.5 0 0 1 2.5 2.5V18a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V7.5A2.5 2.5 0 0 1 6 5z" />
    <Path d="M3.5 10h17M8 3v4M16 3v4" />
  </>,
);
export const LinkIcon = icon(
  <Path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />,
);
export const ShareIcon = icon(
  <Path d="M4 13v6a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M12 3v12M7 8l5-5 5 5" />,
);
export const WhatsAppIcon = icon(
  <>
    <Path d="M3.5 20.5l1.3-4A8.5 8.5 0 1 1 8 19.6z" />
    <Path d="M9 9.5c.3 2.5 2.5 4.7 5 5l1.2-1.2 2 1-.5 1.7c-3.6.2-8.3-4.4-8.2-8.2l1.7-.5 1 2z" />
  </>,
);
export const AlertIcon = icon(
  <>
    <Path d="M12 3l10 18H2z" />
    <Path d="M12 10v4M12 17.5h.01" />
  </>,
);
export const OfflineIcon = icon(
  <Path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 9-2.6M8.5 15.5a5 5 0 0 1 4.3-1.4M12 19h.01M3 3l18 18" />,
);
export const LogoutIcon = icon(
  <>
    <Path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
    <Path d="M10 8l-4 4 4 4M6 12h10" />
  </>,
);
export const LockIcon = icon(
  <>
    <Path d="M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z" />
    <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>,
);
export const MailIcon = icon(
  <>
    <Path d="M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
    <Path d="M3 7l9 6 9-6" />
  </>,
);
export const PhoneIcon = icon(
  <>
    <Path d="M9 2.5h6a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1-2.5 2.5H9A2.5 2.5 0 0 1 6.5 19V5A2.5 2.5 0 0 1 9 2.5z" />
    <Path d="M11 18.5h2" />
  </>,
);
export const EyeIcon = icon(
  <>
    <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <Circle cx="12" cy="12" r="3" />
  </>,
);
export const EyeOffIcon = icon(
  <>
    <Path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.6 3.6M6.5 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6" />
    <Path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  </>,
);
export const GlobeIcon = icon(
  <>
    <Circle cx="12" cy="12" r="9" />
    <Path d="M3 12h18M12 3c2.5 2.8 3.5 5.8 3.5 9s-1 6.2-3.5 9c-2.5-2.8-3.5-5.8-3.5-9s1-6.2 3.5-9z" />
  </>,
);

/** The cowrie shell of the brand. */
export function CauriMark({ size = 34, muted = false }: { size?: number; muted?: boolean }) {
  const stroke = muted ? colors.field : colors.brand;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessible={false}>
      <Ellipse
        cx="16"
        cy="16"
        rx="10"
        ry="13"
        fill={colors.shell}
        stroke={stroke}
        strokeWidth="2"
      />
      <Path d="M16 5.5c-1.6 4.5-1.6 16.5 0 21" stroke={stroke} strokeWidth="2" fill="none" />
      {!muted && (
        <Path
          d="M13 10h2M13 14h2M13 18h2M13 22h2M17 10h2M17 14h2M17 18h2M17 22h2"
          stroke={stroke}
          strokeWidth="1.5"
        />
      )}
    </Svg>
  );
}
