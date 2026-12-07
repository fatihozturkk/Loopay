import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CATEGORIES,
  formatCurrency,
  LOOPAY_COLORS,
  PAYMENT_LABEL_PRESETS,
  type BillingCycle,
  type CatalogService,
  type Currency,
} from '@loopay/shared';
import { useApp } from '../context/AppContext';
import { ServiceIcon } from './ServiceIcon';

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function QuickAddSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { activeWorkspace, catalog, createSubscription } = useApp();
  const [selectedCatalog, setSelectedCatalog] = useState<CatalogService | null>(null);
  const [serviceName, setServiceName] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState('199.90');
  const [currency, setCurrency] = useState<Currency>('TRY');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [nextDate, setNextDate] = useState(addDaysIso(14));
  const [paymentLabel, setPaymentLabel] = useState(
    activeWorkspace?.type === 'business' ? 'Şirket Kartı' : 'Sanal Kart'
  );
  const [cancelUrl, setCancelUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!activeWorkspace) return null;

  const presets = PAYMENT_LABEL_PRESETS[activeWorkspace.type];

  const pickCatalog = (item: CatalogService) => {
    setSelectedCatalog(item);
    setServiceName(item.name);
    setCategory(item.category);
    setAmount(String(item.default_amount));
    setCurrency(item.default_currency);
    setBillingCycle(item.default_cycle);
    setCancelUrl(item.cancel_url);
  };

  const handleSave = async () => {
    if (!serviceName.trim()) {
      setError('Lütfen servis adı girin.');
      return;
    }
    const parsed = Number(amount);
    if (Number.isNaN(parsed) || parsed < 0) {
      setError('Geçerli bir tutar girin.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await createSubscription({
        workspace_id: activeWorkspace.id,
        service_name: serviceName.trim(),
        catalog_id: selectedCatalog?.id ?? null,
        category,
        amount: parsed,
        currency,
        billing_cycle: billingCycle,
        status: billingCycle === 'trial' ? 'trial' : 'active',
        next_renewal_date: nextDate.trim(),
        trial_start_date: billingCycle === 'trial' ? addDaysIso(0) : null,
        payment_label: paymentLabel.trim() || presets[0],
        cancel_url: cancelUrl.trim() || null,
        icon_key: selectedCatalog?.icon_key ?? null,
        brand_color: selectedCatalog?.brand_color ?? null,
      });
      setServiceName('');
      setSelectedCatalog(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kayıt başarısız.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>30 Saniyede Hızlı Ekle</Text>
            <Text style={styles.subtitle}>
              {activeWorkspace.type === 'business' ? 'Kurumsal' : 'Şahsi'} • Kart no saklanmaz
            </Text>
          </View>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={LOOPAY_COLORS.navy} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionLabel}>Popüler Servisler (Tek Dokunuş)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
            {catalog.slice(0, 12).map((item) => {
              const active = selectedCatalog?.id === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => pickCatalog(item)}
                  style={[styles.catCard, active && styles.catCardActive]}
                >
                  <ServiceIcon
                    name={item.name}
                    iconKey={item.icon_key}
                    brandColor={item.brand_color}
                    size={36}
                  />
                  <Text style={styles.catName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.catPrice}>
                    {formatCurrency(item.default_amount, item.default_currency)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={styles.fieldLabel}>Servis Adı</Text>
          <TextInput
            value={serviceName}
            onChangeText={setServiceName}
            placeholder="Örn. Netflix, AWS, Notion"
            style={styles.input}
          />

          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Tutar</Text>
              <TextInput
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                style={[styles.input, { fontVariant: ['tabular-nums'] }]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Para Birimi</Text>
              <View style={styles.chipRow}>
                {(['TRY', 'USD', 'EUR'] as Currency[]).map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setCurrency(c)}
                    style={[styles.chip, currency === c && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, currency === c && styles.chipTextActive]}>
                      {c}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>

          <Text style={styles.fieldLabel}>Fatura Döngüsü</Text>
          <View style={styles.chipRow}>
            {(
              [
                { id: 'monthly', label: 'Aylık' },
                { id: 'yearly', label: 'Yıllık' },
                { id: 'trial', label: 'Deneme' },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.id}
                onPress={() => setBillingCycle(opt.id)}
                style={[styles.chip, billingCycle === opt.id && styles.chipActive]}
              >
                <Text style={[styles.chipText, billingCycle === opt.id && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.fieldLabel}>Yenileme / Deneme Bitiş Tarihi (YYYY-AA-GG)</Text>
          <TextInput
            value={nextDate}
            onChangeText={setNextDate}
            placeholder="2026-12-20"
            style={[styles.input, { fontVariant: ['tabular-nums'] }]}
          />

          <Text style={styles.fieldLabel}>Ödeme Kanalı Etiketi</Text>
          <View style={styles.chipWrap}>
            {presets.map((p) => (
              <Pressable
                key={p}
                onPress={() => setPaymentLabel(p)}
                style={[styles.chip, paymentLabel === p && styles.chipActive]}
              >
                <Text style={[styles.chipText, paymentLabel === p && styles.chipTextActive]}>
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={paymentLabel}
            onChangeText={setPaymentLabel}
            style={styles.input}
            placeholder="Örn. Sanal Kart"
          />

          <Text style={styles.fieldLabel}>İptal / Yönetim URL</Text>
          <TextInput
            value={cancelUrl}
            onChangeText={setCancelUrl}
            autoCapitalize="none"
            keyboardType="url"
            placeholder="https://..."
            style={styles.input}
          />

          {error && <Text style={styles.error}>{error}</Text>}

          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
          >
            <Text style={styles.saveBtnText}>
              {saving ? 'Kaydediliyor...' : 'Aboneliği Kaydet'}
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  body: {
    padding: 18,
    paddingBottom: 40,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 10,
  },
  catScroll: {
    marginBottom: 14,
  },
  catCard: {
    width: 104,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 10,
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  catCardActive: {
    borderColor: LOOPAY_COLORS.cyan,
    backgroundColor: '#F0F9FF',
  },
  catName: {
    fontSize: 12,
    fontWeight: '700',
    color: LOOPAY_COLORS.navy,
    marginTop: 7,
  },
  catPrice: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: LOOPAY_COLORS.textPrimary,
  },
  row2: {
    flexDirection: 'row',
    gap: 10,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  chipActive: {
    backgroundColor: LOOPAY_COLORS.navy,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  error: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 12,
  },
  saveBtn: {
    marginTop: 20,
    backgroundColor: LOOPAY_COLORS.navy,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
