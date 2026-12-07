import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatTry, LOOPAY_COLORS, type AnalyticsSummary } from '@loopay/shared';

export function InsightsModal({
  visible,
  summary,
  onClose,
}: {
  visible: boolean;
  summary: AnalyticsSummary | null;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>Harcama Analizi</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={LOOPAY_COLORS.navy} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          {summary ? (
            <>
              <View style={styles.kpiGrid}>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiLabel}>Aylık Toplam</Text>
                  <Text style={styles.kpiVal}>{formatTry(summary.monthly_total_try)}</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.kpiLabel}>Yıllık Tahmin</Text>
                  <Text style={styles.kpiVal}>{formatTry(summary.annual_total_try)}</Text>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Kategori Dağılımı</Text>
                {summary.by_category.map((cat) => (
                  <View key={cat.category} style={styles.catRow}>
                    <View style={styles.catHeader}>
                      <View style={styles.catLeft}>
                        <View style={[styles.dot, { backgroundColor: cat.color }]} />
                        <Text style={styles.catName}>{cat.category}</Text>
                      </View>
                      <Text style={styles.catAmount}>
                        {formatTry(cat.monthly_total_try)} (%{cat.percentage.toFixed(0)})
                      </Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          { width: `${Math.max(8, cat.percentage)}%`, backgroundColor: cat.color },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Para Birimi Kırılımı</Text>
                {summary.by_currency.map((cur) => (
                  <View key={cur.currency} style={styles.curRow}>
                    <Text style={styles.curName}>{cur.currency}</Text>
                    <Text style={styles.curVal}>
                      {formatTry(cur.monthly_total_try)} ({cur.count} abonelik)
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <Text style={styles.empty}>Analiz verileri yükleniyor...</Text>
          )}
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
  closeBtn: {
    padding: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  body: {
    padding: 16,
    gap: 14,
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  kpiLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  kpiVal: {
    marginTop: 6,
    fontSize: 19,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: LOOPAY_COLORS.navy,
  },
  catRow: {
    gap: 6,
  },
  catHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  catName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  catAmount: {
    fontSize: 12,
    fontWeight: '700',
    color: LOOPAY_COLORS.navy,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  curRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  curName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  curVal: {
    fontSize: 13,
    fontWeight: '700',
    color: LOOPAY_COLORS.navy,
    fontVariant: ['tabular-nums'],
  },
  empty: {
    textAlign: 'center',
    color: '#64748B',
    marginTop: 30,
  },
});
