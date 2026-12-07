import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Defs, LinearGradient as SvgGrad, Path, Stop } from 'react-native-svg';
import { LOOPAY_COLORS } from '@loopay/shared';
import { useApp } from '../context/AppContext';

export function TopBar({
  upcomingCount,
  onPressBell,
}: {
  upcomingCount: number;
  onPressBell: () => void;
}) {
  const { activeWorkspaceType, setActiveWorkspaceType } = useApp();

  return (
    <View style={styles.container}>
      <View style={styles.brandRow}>
        <Svg width={32} height={32} viewBox="0 0 40 40">
          <Defs>
            <SvgGrad id="mGradA" x1="4" y1="6" x2="36" y2="34" gradientUnits="userSpaceOnUse">
              <Stop offset="0%" stopColor="#0F294A" />
              <Stop offset="60%" stopColor="#0EA5E9" />
              <Stop offset="100%" stopColor="#06B6D4" />
            </SvgGrad>
          </Defs>
          <Circle cx="20" cy="20" r="18" fill="#E0F2FE" fillOpacity={0.6} />
          <Path
            d="M12.5 23.5C9.5 20.5 9.8 15.2 13.4 12.6C17.2 9.8 22.8 10.6 25.4 14.5L22.2 16.7C20.7 14.5 17.6 14 15.5 15.6C13.6 17 13.4 19.7 15 21.3L12.5 23.5Z"
            fill="url(#mGradA)"
          />
          <Path
            d="M27.5 16.5C30.5 19.5 30.2 24.8 26.6 27.4C22.8 30.2 17.2 29.4 14.6 25.5L17.8 23.3C19.3 25.5 22.4 26 24.5 24.4C26.4 23 26.6 20.3 25 18.7L27.5 16.5Z"
            fill="#0F294A"
          />
        </Svg>
        <Text style={styles.wordmark}>LOOPAY</Text>
      </View>

      <View style={styles.rightRow}>
        <View style={styles.segmentWrap}>
          <Pressable
            onPress={() => setActiveWorkspaceType('personal')}
            style={[
              styles.segmentBtn,
              activeWorkspaceType === 'personal' && styles.segmentActivePersonal,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                activeWorkspaceType === 'personal' && styles.segmentTextActivePersonal,
              ]}
            >
              Şahsi
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveWorkspaceType('business')}
            style={[
              styles.segmentBtn,
              activeWorkspaceType === 'business' && styles.segmentActiveBusiness,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                activeWorkspaceType === 'business' && styles.segmentTextActiveBusiness,
              ]}
            >
              Kurumsal
            </Text>
          </Pressable>
        </View>

        <Pressable onPress={onPressBell} style={styles.bellBtn}>
          <Ionicons name="notifications-outline" size={21} color={LOOPAY_COLORS.navy} />
          {upcomingCount > 0 && <View style={styles.bellDot} />}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2F6',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wordmark: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: LOOPAY_COLORS.navy,
  },
  rightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  segmentBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  segmentActivePersonal: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F294A',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  segmentActiveBusiness: {
    backgroundColor: LOOPAY_COLORS.navy,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  segmentTextActivePersonal: {
    color: LOOPAY_COLORS.navy,
  },
  segmentTextActiveBusiness: {
    color: '#FFFFFF',
  },
  bellBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  bellDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
});
