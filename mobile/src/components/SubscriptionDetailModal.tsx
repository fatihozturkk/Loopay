import { useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatCurrency,
  formatDateTR,
  formatDaysRemaining,
  formatTry,
  getCycleLabel,
  getStatusLabel,
  LOOPAY_COLORS,
  type Subscription,
} from '@loopay/shared';
import { useApp } from '../context/AppContext';
import { scheduleSubscriptionReminder } from '../services/reminders';
import { ServiceIcon } from './ServiceIcon';

export function SubscriptionDetailModal({
  subscription,
  onClose,
}: {
  subscription: Subscription | null;
  onClose: () => void;
}) {
  const { updateSubscription, deleteSubscription } = useApp();
  const [busy, setBusy] = useState(false);

  if (!subscription) return null;

  const handleOpenCancel = async () => {
    if (!subscription.cancel_url) return;
    try {
      await Linking.openURL(subscription.cancel_url);
    } catch {
      Alert.alert('Hata', 'Bağlantı açılamadı.');
    }
  };

  const handleScheduleReminder = async () => {
    const res = await scheduleSubscriptionReminder(subscription, 3);
    if (res.scheduled) {
      Alert.alert('Hatırlatma Planlandı', `${subscription.service_name} için yerel bildirim ayarlandı.`);
    } else {
      Alert.alert('Bilgi', res.reason ?? 'Bildirim ayarlanamadı.');
    }
  };

  const handleTogglePause = async () => {
    setBusy(true);
    try {
      await updateSubscription(subscription.id, {
        status: subscription.status === 'paused' ? 'active' : 'paused',
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await deleteSubscription(subscription.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={Boolean(subscription)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.topRow}>
            <View style={styles.headLeft}>
              <ServiceIcon
                name={subscription.service_name}
                iconKey={subscription.icon_key}
                brandColor={subscription.brand_color}
                size={46}
              />
              <View>
                <Text style={styles.name}>{subscription.service_name}</Text>
                <Text style={styles.meta}>
                  {subscription.category} • {getStatusLabel(subscription.status)}
                </Text>
              </View>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color="#64748B" />
            </Pressable>
          </View>

          <View style={styles.detailBox}>
            <View style={styles.kv}>
              <Text style={styles.k}>Tutar</Text>
              <Text style={styles.v}>
                {formatCurrency(subscription.amount, subscription.currency)} ({formatTry(subscription.amount_try)})
              </Text>
            </View>
            <View style={styles.kv}>
              <Text style={styles.k}>Döngü</Text>
              <Text style={styles.v}>{getCycleLabel(subscription.billing_cycle)}</Text>
            </View>
            <View style={styles.kv}>
              <Text style={styles.k}>Yenileme Tarihi</Text>
              <Text style={styles.v}>
                {formatDateTR(subscription.next_renewal_date)} ({formatDaysRemaining(subscription.days_until_renewal)})
              </Text>
            </View>
            <View style={styles.kv}>
              <Text style={styles.k}>Ödeme Kanalı</Text>
              <Text style={styles.v}>{subscription.payment_label}</Text>
            </View>
          </View>

          <View style={styles.actions}>
            {subscription.cancel_url && (
              <Pressable onPress={handleOpenCancel} style={styles.primaryBtn}>
                <Ionicons name="open-outline" size={16} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>İptal / Yönetim Sayfasına Git</Text>
              </Pressable>
            )}

            <Pressable onPress={handleScheduleReminder} style={styles.secondaryBtn}>
              <Ionicons name="notifications-outline" size={16} color={LOOPAY_COLORS.navy} />
              <Text style={styles.secondaryBtnText}>Yerel Hatırlatma Kur (3 Gün Önce)</Text>
            </Pressable>

            <View style={styles.rowBtns}>
              {(subscription.status === 'active' || subscription.status === 'paused') && (
                <Pressable
                  disabled={busy}
                  onPress={handleTogglePause}
                  style={[styles.halfBtn, styles.pauseBtn]}
                >
                  <Text style={styles.pauseText}>
                    {subscription.status === 'paused' ? 'Aktifleştir' : 'Duraklat'}
                  </Text>
                </Pressable>
              )}
              <Pressable
                disabled={busy}
                onPress={handleDelete}
                style={[styles.halfBtn, styles.deleteBtn]}
              >
                <Text style={styles.deleteText}>Sil</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  name: {
    fontSize: 18,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
  },
  meta: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  detailBox: {
    marginTop: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  kv: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  k: {
    fontSize: 12,
    color: '#64748B',
  },
  v: {
    fontSize: 12,
    fontWeight: '700',
    color: LOOPAY_COLORS.navy,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    marginTop: 16,
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: LOOPAY_COLORS.navy,
    borderRadius: 14,
    paddingVertical: 13,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#E0F2FE',
    borderRadius: 14,
    paddingVertical: 12,
  },
  secondaryBtnText: {
    color: LOOPAY_COLORS.navy,
    fontSize: 13,
    fontWeight: '700',
  },
  rowBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  halfBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  pauseBtn: {
    backgroundColor: '#F1F5F9',
  },
  pauseText: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
  },
  deleteBtn: {
    backgroundColor: '#FEF2F2',
  },
  deleteText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '700',
  },
});
