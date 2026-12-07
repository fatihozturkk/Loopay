import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LOOPAY_COLORS, type Subscription } from '@loopay/shared';
import { SubscriptionRow } from '../components/SubscriptionRow';
import { useApp } from '../context/AppContext';

const MONTHS_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

export function CalendarScreen({
  onSelectSubscription,
}: {
  onSelectSubscription: (sub: Subscription) => void;
}) {
  const { subscriptions } = useApp();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());

  const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;

  const monthSubs = useMemo(() => {
    return subscriptions
      .filter(
        (s) =>
          (s.status === 'active' || s.status === 'trial') &&
          s.next_renewal_date.startsWith(prefix)
      )
      .sort((a, b) => a.next_renewal_date.localeCompare(b.next_renewal_date));
  }, [subscriptions, prefix]);

  const markedDays = useMemo(() => {
    const set = new Set<number>();
    for (const s of monthSubs) {
      const day = Number(s.next_renewal_date.split('-')[2]);
      if (!Number.isNaN(day)) set.add(day);
    }
    return set;
  }, [monthSubs]);

  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const shiftMonth = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.monthBar}>
        <Pressable onPress={() => shiftMonth(-1)} style={styles.navBtn}>
          <Ionicons name="chevron-back" size={18} color={LOOPAY_COLORS.navy} />
        </Pressable>
        <Text style={styles.monthTitle}>
          {MONTHS_TR[month]} {year}
        </Text>
        <Pressable onPress={() => shiftMonth(1)} style={styles.navBtn}>
          <Ionicons name="chevron-forward" size={18} color={LOOPAY_COLORS.navy} />
        </Pressable>
      </View>

      <View style={styles.gridCard}>
        <View style={styles.daysGrid}>
          {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
            const hasRenewal = markedDays.has(day);
            return (
              <View
                key={day}
                style={[styles.dayCell, hasRenewal && styles.dayCellMarked]}
              >
                <Text style={[styles.dayNum, hasRenewal && styles.dayNumMarked]}>{day}</Text>
                {hasRenewal && <View style={styles.dot} />}
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.listCard}>
        <Text style={styles.listTitle}>
          Bu Ayki Yenilemeler ({monthSubs.length})
        </Text>
        {monthSubs.length === 0 ? (
          <Text style={styles.empty}>Bu ayda planlı yenileme yok.</Text>
        ) : (
          monthSubs.map((sub, idx) => (
            <View key={sub.id}>
              <SubscriptionRow
                subscription={sub}
                onPress={() => onSelectSubscription(sub)}
              />
              {idx < monthSubs.length - 1 && <View style={styles.divider} />}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: LOOPAY_COLORS.background,
  },
  content: {
    padding: 16,
    gap: 14,
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  navBtn: {
    padding: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  monthTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
  },
  gridCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dayCell: {
    width: '12.8%',
    aspectRatio: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  dayCellMarked: {
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#0EA5E9',
  },
  dayNum: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    fontVariant: ['tabular-nums'],
  },
  dayNumMarked: {
    color: LOOPAY_COLORS.navy,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#0EA5E9',
    marginTop: 2,
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  listTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
    marginBottom: 6,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  empty: {
    paddingVertical: 20,
    textAlign: 'center',
    color: '#64748B',
    fontSize: 13,
  },
});
