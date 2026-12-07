import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LOOPAY_COLORS, type Subscription, type SubscriptionStatus } from '@loopay/shared';
import { InsightsModal } from './src/components/InsightsModal';
import { QuickAddSheet } from './src/components/QuickAddSheet';
import { SubscriptionDetailModal } from './src/components/SubscriptionDetailModal';
import { TopBar } from './src/components/TopBar';
import { AppProvider, useApp } from './src/context/AppContext';
import { AuthScreen } from './src/screens/AuthScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { OverviewScreen } from './src/screens/OverviewScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { SubscriptionsScreen } from './src/screens/SubscriptionsScreen';

type MobileTab = 'overview' | 'subscriptions' | 'calendar' | 'profile';

function MobileShell() {
  const { user, loading, summary, subscriptions } = useApp();
  const [tab, setTab] = useState<MobileTab>('overview');
  const [subFilter, setSubFilter] = useState<SubscriptionStatus | 'all'>('all');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [selectedSub, setSelectedSub] = useState<Subscription | null>(null);

  if (loading) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={LOOPAY_COLORS.navy} />
      </View>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const upcoming7Count = subscriptions.filter(
    (s) =>
      (s.status === 'active' || s.status === 'trial') &&
      s.days_until_renewal >= 0 &&
      s.days_until_renewal <= 7
  ).length;

  const handlePressBell = () => {
    Alert.alert(
      'Yaklaşan Hatırlatmalar',
      upcoming7Count > 0
        ? `Önümüzdeki 7 gün içinde ${upcoming7Count} aboneliğinizin yenileme veya deneme bitiş tarihi var.`
        : 'Önümüzdeki 7 gün içinde yaklaşan ödeme bulunmuyor.'
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <TopBar upcomingCount={upcoming7Count} onPressBell={handlePressBell} />

      <View style={styles.body}>
        {tab === 'overview' && (
          <OverviewScreen
            onOpenQuickAdd={() => setQuickAddOpen(true)}
            onOpenSubscriptions={() => {
              setSubFilter('all');
              setTab('subscriptions');
            }}
            onOpenTrials={() => {
              setSubFilter('trial');
              setTab('subscriptions');
            }}
            onOpenInsights={() => setInsightsOpen(true)}
            onSelectSubscription={setSelectedSub}
          />
        )}
        {tab === 'subscriptions' && (
          <SubscriptionsScreen
            key={subFilter}
            initialFilter={subFilter}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
            onSelectSubscription={setSelectedSub}
          />
        )}
        {tab === 'calendar' && <CalendarScreen onSelectSubscription={setSelectedSub} />}
        {tab === 'profile' && <ProfileScreen />}
      </View>

      {/* Bottom 4-Tab Navigation */}
      <View style={styles.bottomBar}>
        {(
          [
            { id: 'overview', label: 'Özet', icon: 'home', iconOutline: 'home-outline' },
            {
              id: 'subscriptions',
              label: 'Abonelikler',
              icon: 'wallet',
              iconOutline: 'wallet-outline',
            },
            {
              id: 'calendar',
              label: 'Takvim',
              icon: 'calendar',
              iconOutline: 'calendar-outline',
            },
            { id: 'profile', label: 'Profil', icon: 'person', iconOutline: 'person-outline' },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => {
                if (item.id === 'subscriptions') setSubFilter('all');
                setTab(item.id);
              }}
              style={styles.tabItem}
            >
              <Ionicons
                name={active ? item.icon : item.iconOutline}
                size={22}
                color={active ? LOOPAY_COLORS.cyan : '#64748B'}
              />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <QuickAddSheet visible={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <InsightsModal
        visible={insightsOpen}
        summary={summary}
        onClose={() => setInsightsOpen(false)}
      />
      <SubscriptionDetailModal
        subscription={selectedSub}
        onClose={() => setSelectedSub(null)}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppProvider>
        <MobileShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: LOOPAY_COLORS.background,
  },
  body: {
    flex: 1,
    backgroundColor: LOOPAY_COLORS.background,
  },
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EEF2F6',
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  tabLabelActive: {
    color: LOOPAY_COLORS.cyan,
    fontWeight: '800',
  },
});
