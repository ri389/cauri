import { paymentMethodLabelsFr } from '@cauri/contracts';
import { PAYMENT_METHODS, type PaymentMethod } from '@cauri/domain';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius } from '@/theme';
import { Text } from './ui';

/** Cash or one of the Mobile Money networks, as radio cards. */
export function PaymentMethodPicker({
  value,
  onChange,
  label = 'Moyen de paiement',
}: {
  value: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
  label?: string;
}) {
  return (
    <View style={styles.methods} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text weight="semibold" size={14}>
        {label}
      </Text>
      {PAYMENT_METHODS.map((option) => {
        const selected = value === option;
        return (
          <Pressable
            key={option}
            onPress={() => {
              onChange(option);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            style={[styles.method, selected ? styles.methodOn : styles.methodOff]}
          >
            <View style={[styles.radio, selected && styles.radioOn]}>
              {selected && <View style={styles.radioDot} />}
            </View>
            <Text weight={selected ? 'semibold' : 'medium'}>{paymentMethodLabelsFr[option]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  methods: { gap: 8 },
  method: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.field,
    paddingHorizontal: 14,
  },
  methodOn: { borderWidth: 2, borderColor: colors.brand, backgroundColor: colors.brandSoft },
  methodOff: { borderWidth: 1.5, borderColor: colors.field, backgroundColor: colors.white },
  radio: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.field,
  },
  radioOn: { borderColor: colors.brand },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brand },
});
