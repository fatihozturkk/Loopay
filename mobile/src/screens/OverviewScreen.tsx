import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LOOPAY_COLORS, type Subscription } from '@loopay/shared';
import { HeroSummaryCard } from '../components/HeroSummaryCard';
import { QuickActionsRow } from '../components/QuickActionsRow';
import { SubscriptionRow } from '../components/SubscriptionRow';
import { useApp } from '../context/AppContext';

export function OverviewScreen({
  onOpenQuickAdd,
  onOpenSubscriptions,
  onOpenTrials,
  onOpenInsights,
  onSelectSubscription,
}: {
  onOpenQuickAdd: () => void;
  onOpenSubscriptions: () => void;
  onOpenTrials: () => void;
  onOpenInsights: () => void;
  onSelectSubscription: (sub: Subscription) => void;
}) {
  const { activeWorkspace, subscriptions, summary, refreshing, refreshAll } = useApp();
  const isBusiness = activeWorkspace?.type === 'business';

  const upcomingSubs = subscriptions
    .filter((s) => s.status === 'active' || s.status === 'trial')
    .sort((a, b) => a.days_until_renewal - b.days_until_renewal)
    .slice(0, 5);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} />}
    >
      <HeroSummaryCard
        monthlyTotalTry={summary?.monthly_total_try ?? 0}
        upcoming7DaysTotalTry={summary?.upcoming_7_days_total_try ?? 0}
        isBusiness={isBusiness}
      />

      <QuickActionsRow
        upcomingCount={summary?.upcoming_7_days_count ?? 0}
        trialCount={summary?.trial_count ?? 0}
        activeCount={summary?.active_count ?? 0}
        onPressUpcoming={onOpenSubscriptions}
        onPressTrials={onOpenTrials}
        onPressInsights={onOpenInsights}
        onPressAdd={onOpenQuickAdd}
      />

      {/* Upcoming Renewals Card */}
      <View style={styles.listCard}>
        <View style={styles.listHeader}>
          <Text style={styles.listTitle}>Yaklaşan Ödemeler</Text>
          <Pressable onPress={onOpenSubscriptions}>
            <Text style={styles.seeAll}>Tümünü Gör</Text>
          </Pressable>
        </View>

        {upcomingSubs.length === 0 ? (
          <Text style={styles.empty}>Henüz yaklaşan abonelik kaydı yok.</Text>
        ) : (
          <View style={styles.rowsWrap}>
            {upcomingSubs.map((sub, idx) => (
              <View key={sub.id}>
                <SubscriptionRow
                  subscription={sub}
                  onPress={() => onSelectSubscription(sub)}
                />
                {idx < upcomingSubs.length - 1 && <View style={styles.divider} />}
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Ad slot: hidden in Kurumsal when ads_enabled is false */}
      {activeWorkspace?.ads_enabled && activeWorkspace.ad_tier_mode !== 'none' && (
        <View style={styles.adCard}>
          <Text style={styles.adBadge}>SPONSORLU</Text>
          <Text style={styles.adTitle}>Sanal Kart ile Deneme Koruması</Text>
          <Text style={styles.adBody}>
            Loopay Şahsi sürümünde reklamlar ücretsiz erişimi destekler; Kurumsal modda otomatik
            gizlenir.
          </Text>
        </View>
      )}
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
    paddingBottom: 28,
  },
  listCard: {
    marginTop: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    shadowColor: '#0F294A',
    shadowOpacity: 0.04,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  listTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: LOOPAY_COLORS.textPrimary,
  },
  seeAll: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  rowsWrap: {
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  empty: {
    paddingVertical: 24,
    textAlign: 'center',
    fontSize: 13,
    color: '#64748B',
  },
  adCard: {
    marginTop: 14,
    borderRadius: 16,
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    padding: 14,
  },
  adBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.6,
  },
  adTitle: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '700',
    color: LOOPAY_COLORS.navy,
  },
  adBody: {
    marginTop: 2,
    fontSize: 11,
    color: '#475569',
    lineHeight: 16,
  },
});
