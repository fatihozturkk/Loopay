import { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LOOPAY_COLORS, type Subscription, type SubscriptionStatus } from '@loopay/shared';
import { SubscriptionRow } from '../components/SubscriptionRow';
import { useApp } from '../context/AppContext';

export function SubscriptionsScreen({
  initialFilter = 'all',
  onOpenQuickAdd,
  onSelectSubscription,
}: {
  initialFilter?: SubscriptionStatus | 'all';
  onOpenQuickAdd: () => void;
  onSelectSubscription: (sub: Subscription) => void;
}) {
  const { subscriptions, refreshing, refreshAll } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SubscriptionStatus | 'all'>(initialFilter);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions.filter((s) => {
      if (filter !== 'all' && s.status !== filter) return false;
      if (q) {
        return (
          s.service_name.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.payment_label.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [subscriptions, filter, search]);

  return (
    <View style={styles.root}>
      <View style={styles.controls}>
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={16} color="#94A3B8" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Servis veya kart etiketi ara..."
              style={styles.searchInput}
            />
          </View>
          <Pressable onPress={onOpenQuickAdd} style={styles.addBtn}>
            <Ionicons name="add" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
          {(
            [
              { id: 'all', label: 'Tümü' },
              { id: 'active', label: 'Aktif' },
              { id: 'trial', label: 'Deneme' },
              { id: 'paused', label: 'Duraklatıldı' },
              { id: 'cancelled', label: 'İptal' },
            ] as const
          ).map((f) => (
            <Pressable
              key={f.id}
              onPress={() => setFilter(f.id)}
              style={[styles.pill, filter === f.id && styles.pillActive]}
            >
              <Text style={[styles.pillText, filter === f.id && styles.pillTextActive]}>
                {f.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} />}
      >
        <View style={styles.card}>
          {filtered.length === 0 ? (
            <Text style={styles.empty}>Bu filtrede abonelik bulunamadı.</Text>
          ) : (
            filtered.map((sub, idx) => (
              <View key={sub.id}>
                <SubscriptionRow
                  subscription={sub}
                  onPress={() => onSelectSubscription(sub)}
                />
                {idx < filtered.length - 1 && <View style={styles.divider} />}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: LOOPAY_COLORS.background,
  },
  controls: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2F6',
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 9,
    fontSize: 13,
  },
  addBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: LOOPAY_COLORS.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    flexDirection: 'row',
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    marginRight: 8,
  },
  pillActive: {
    backgroundColor: LOOPAY_COLORS.navy,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#EEF2F6',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  empty: {
    paddingVertical: 28,
    textAlign: 'center',
    color: '#64748B',
    fontSize: 13,
  },
});
