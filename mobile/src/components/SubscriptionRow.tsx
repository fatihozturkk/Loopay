import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  formatCurrency,
  formatDaysRemaining,
  formatShortDateTR,
  getCycleShortSuffix,
  LOOPAY_COLORS,
  type Subscription,
} from '@loopay/shared';
import { ServiceIcon } from './ServiceIcon';

export function SubscriptionRow({
  subscription,
  onPress,
}: {
  subscription: Subscription;
  onPress: () => void;
}) {
  const isUrgent = subscription.days_until_renewal <= 3;

  return (
    <Pressable onPress={onPress} style={styles.row}>
      <View style={styles.left}>
        <ServiceIcon
          name={subscription.service_name}
          iconKey={subscription.icon_key}
          brandColor={subscription.brand_color}
        />
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {subscription.service_name}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {subscription.category} • {subscription.payment_label}
          </Text>
        </View>
      </View>

      <View style={styles.mid}>
        <Text style={styles.dateText}>{formatShortDateTR(subscription.next_renewal_date)}</Text>
      </View>

      <View style={styles.right}>
        <Text style={styles.amount}>
          {formatCurrency(subscription.amount, subscription.currency)}{' '}
          <Text style={styles.suffix}>{getCycleShortSuffix(subscription.billing_cycle)}</Text>
        </Text>
        <View style={[styles.daysPill, isUrgent ? styles.daysPillUrgent : styles.daysPillNormal]}>
          <Text style={styles.daysText}>{formatDaysRemaining(subscription.days_until_renewal)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 8,
  },
  left: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  info: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: 14,
    fontWeight: '700',
    color: LOOPAY_COLORS.textPrimary,
  },
  sub: {
    fontSize: 11,
    color: LOOPAY_COLORS.textMuted,
    marginTop: 2,
  },
  mid: {
    alignItems: 'flex-end',
    paddingHorizontal: 4,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
    fontVariant: ['tabular-nums'],
  },
  right: {
    alignItems: 'flex-end',
    gap: 4,
  },
  amount: {
    fontSize: 13,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
    fontVariant: ['tabular-nums'],
  },
  suffix: {
    fontSize: 11,
    fontWeight: '500',
    color: '#64748B',
  },
  daysPill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  daysPillNormal: {
    backgroundColor: '#0284C7',
  },
  daysPillUrgent: {
    backgroundColor: '#0F294A',
  },
  daysText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
