import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { formatTry, LOOPAY_COLORS } from '@loopay/shared';

export function HeroSummaryCard({
  monthlyTotalTry,
  upcoming7DaysTotalTry,
  isBusiness,
}: {
  monthlyTotalTry: number;
  upcoming7DaysTotalTry: number;
  isBusiness: boolean;
}) {
  return (
    <LinearGradient
      colors={['#0F294A', '#134E7E', '#0EA5E9']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <Text style={styles.caption}>Bu Ayki Toplam</Text>
        <View style={styles.modeTag}>
          <Text style={styles.modeTagText}>{isBusiness ? 'Kurumsal' : 'Şahsi'}</Text>
        </View>
      </View>

      <Text style={styles.amount}>{formatTry(monthlyTotalTry)}</Text>

      <View style={styles.pill}>
        <Ionicons name="information-circle" size={16} color={LOOPAY_COLORS.cyan} />
        <Text style={styles.pillText}>
          7 günde yaklaşan:{' '}
          <Text style={styles.pillAmount}>{formatTry(upcoming7DaysTotalTry)}</Text>
        </Text>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    padding: 20,
    shadowColor: '#0F294A',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  caption: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    fontWeight: '600',
  },
  modeTag: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  modeTagText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  amount: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 6,
    marginBottom: 14,
    fontVariant: ['tabular-nums'],
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
    color: LOOPAY_COLORS.navy,
  },
  pillAmount: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
