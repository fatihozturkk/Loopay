import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LOOPAY_COLORS } from '@loopay/shared';

export function QuickActionsRow({
  upcomingCount,
  trialCount,
  activeCount,
  onPressUpcoming,
  onPressTrials,
  onPressInsights,
  onPressAdd,
}: {
  upcomingCount: number;
  trialCount: number;
  activeCount: number;
  onPressUpcoming: () => void;
  onPressTrials: () => void;
  onPressInsights: () => void;
  onPressAdd: () => void;
}) {
  const actions = [
    {
      key: 'upcoming',
      label: 'Yaklaşanlar',
      icon: 'time-outline' as const,
      bg: '#E0F2FE',
      iconColor: '#0284C7',
      badgeBg: '#0EA5E9',
      badge: upcomingCount,
      onPress: onPressUpcoming,
    },
    {
      key: 'trials',
      label: 'Denemeler',
      icon: 'calendar-outline' as const,
      bg: '#DCFCE7',
      iconColor: '#16A34A',
      badgeBg: '#10B981',
      badge: trialCount,
      onPress: onPressTrials,
    },
    {
      key: 'insights',
      label: 'Analiz',
      icon: 'stats-chart' as const,
      bg: '#F3E8FF',
      iconColor: '#7C3AED',
      badgeBg: '#8B5CF6',
      badge: activeCount,
      onPress: onPressInsights,
    },
    {
      key: 'add',
      label: 'Ekle',
      icon: 'add' as const,
      bg: '#F1F5F9',
      iconColor: LOOPAY_COLORS.navy,
      badgeBg: '#475569',
      badge: '+',
      onPress: onPressAdd,
    },
  ];

  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Hızlı İşlemler</Text>
      <View style={styles.grid}>
        {actions.map((item) => (
          <Pressable key={item.key} onPress={item.onPress} style={styles.item}>
            <View style={[styles.tile, { backgroundColor: item.bg }]}>
              <Ionicons name={item.icon} size={24} color={item.iconColor} />
              <View style={[styles.badge, { backgroundColor: item.badgeBg }]}>
                <Text style={styles.badgeText}>{item.badge}</Text>
              </View>
            </View>
            <Text style={styles.label}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 18,
  },
  heading: {
    fontSize: 15,
    fontWeight: '800',
    color: LOOPAY_COLORS.textPrimary,
    marginBottom: 12,
  },
  grid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  item: {
    flex: 1,
    alignItems: 'center',
  },
  tile: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 2,
    borderColor: '#F8FAFC',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  label: {
    marginTop: 7,
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
});
