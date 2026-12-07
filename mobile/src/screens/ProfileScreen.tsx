import { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LOOPAY_COLORS } from '@loopay/shared';
import { useApp } from '../context/AppContext';
import { syncWorkspaceReminders } from '../services/reminders';

export function ProfileScreen() {
  const {
    user,
    activeWorkspace,
    subscriptions,
    updateActiveWorkspace,
    submitFeedback,
    exportBackupJson,
    logout,
  } = useApp();

  const [fbMessage, setFbMessage] = useState('');
  const [fbSending, setFbSending] = useState(false);

  const handleSyncReminders = async () => {
    const count = await syncWorkspaceReminders(subscriptions);
    Alert.alert(
      'Hatırlatma Senkronizasyonu',
      count > 0
        ? `${count} yaklaşan abonelik için yerel bildirim planlandı.`
        : 'Yerel bildirimler mobil cihazlarda bildirim izni ile çalışır.'
    );
  };

  const handleShareBackup = async () => {
    try {
      const json = await exportBackupJson();
      await Share.share({
        message: json,
        title: 'Loopay Yedek (JSON)',
      });
    } catch (err) {
      Alert.alert('Hata', err instanceof Error ? err.message : 'Yedek alınamadı.');
    }
  };

  const handleSendFeedback = async () => {
    if (!activeWorkspace || !fbMessage.trim()) return;
    setFbSending(true);
    try {
      await submitFeedback({
        workspace_type: activeWorkspace.type,
        category: 'feature',
        rating: 5,
        message: fbMessage.trim(),
        platform: 'mobile',
      });
      setFbMessage('');
      Alert.alert('Teşekkürler!', 'Beta geri bildiriminiz kaydedildi.');
    } catch (err) {
      Alert.alert('Hata', err instanceof Error ? err.message : 'Gönderilemedi.');
    } finally {
      setFbSending(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.userRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{user?.full_name?.[0]?.toUpperCase() ?? 'L'}</Text>
          </View>
          <View>
            <Text style={styles.userName}>{user?.full_name}</Text>
            <Text style={styles.userEmail}>{user?.email}</Text>
          </View>
        </View>
      </View>

      {activeWorkspace && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Çalışma Alanı ({activeWorkspace.type === 'business' ? 'Kurumsal' : 'Şahsi'})
          </Text>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchLabel}>Sponsorlu / Reklam Alanı</Text>
              <Text style={styles.switchHint}>
                Kurumsal görünümde varsayılan olarak kapalıdır.
              </Text>
            </View>
            <Switch
              value={activeWorkspace.ads_enabled}
              onValueChange={(val) => {
                void updateActiveWorkspace({
                  ads_enabled: val,
                  ad_tier_mode: val
                    ? activeWorkspace.type === 'business'
                      ? 'minimal'
                      : 'standard'
                    : 'none',
                });
              }}
            />
          </View>

          <Pressable onPress={handleSyncReminders} style={styles.actionBtn}>
            <Ionicons name="notifications-outline" size={18} color={LOOPAY_COLORS.navy} />
            <Text style={styles.actionBtnText}>Yerel Bildirim Hatırlatmalarını Senkronize Et</Text>
          </Pressable>

          <Pressable onPress={handleShareBackup} style={styles.actionBtn}>
            <Ionicons name="download-outline" size={18} color={LOOPAY_COLORS.navy} />
            <Text style={styles.actionBtnText}>JSON Yedeği Dışa Aktar / Paylaş</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.trustRow}>
          <Ionicons name="shield-checkmark" size={20} color="#10B981" />
          <Text style={styles.cardTitle}>Güvenlik Garantisi</Text>
        </View>
        <Text style={styles.trustBody}>
          Loopay kredi kartı numarası, CVV veya banka şifresi saklamaz. Yalnızca kart etiketi ve
          yenileme takibi yapar.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>İlk 100 Kullanıcı Beta Geri Bildirimi</Text>
        <TextInput
          value={fbMessage}
          onChangeText={setFbMessage}
          multiline
          numberOfLines={3}
          placeholder="Önerinizi veya gördüğünüz bir eksikliği yazın..."
          style={styles.textarea}
        />
        <Pressable
          onPress={handleSendFeedback}
          disabled={fbSending}
          style={[styles.primaryBtn, fbSending && { opacity: 0.6 }]}
        >
          <Text style={styles.primaryBtnText}>
            {fbSending ? 'Gönderiliyor...' : 'Geri Bildirimi Gönder'}
          </Text>
        </Pressable>
      </View>

      <Pressable onPress={logout} style={styles.logoutBtn}>
        <Text style={styles.logoutText}>Çıkış Yap</Text>
      </Pressable>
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
    paddingBottom: 32,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EEF2F6',
    gap: 12,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: LOOPAY_COLORS.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  userName: {
    fontSize: 16,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
  },
  userEmail: {
    fontSize: 12,
    color: '#64748B',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  switchHint: {
    fontSize: 11,
    color: '#64748B',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: LOOPAY_COLORS.navy,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  trustBody: {
    fontSize: 12,
    lineHeight: 18,
    color: '#475569',
  },
  textarea: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 12,
    minHeight: 80,
    textAlignVertical: 'top',
    fontSize: 13,
    backgroundColor: '#F8FAFC',
  },
  primaryBtn: {
    backgroundColor: LOOPAY_COLORS.navy,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  logoutBtn: {
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  logoutText: {
    color: '#DC2626',
    fontSize: 14,
    fontWeight: '800',
  },
});
