import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { Subscription } from '@loopay/shared';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestReminderPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function scheduleSubscriptionReminder(
  sub: Subscription,
  daysBefore = 3
): Promise<{ scheduled: boolean; reason?: string }> {
  if (Platform.OS === 'web') {
    return { scheduled: false, reason: 'Yerel bildirimler yalnızca iOS/Android cihazlarda çalışır.' };
  }

  const granted = await requestReminderPermission();
  if (!granted) {
    return { scheduled: false, reason: 'Bildirim izni verilmedi.' };
  }

  try {
    const [year, month, day] = sub.next_renewal_date.split('-').map(Number);
    const triggerDate = new Date(year, month - 1, day, 9, 30, 0);
    triggerDate.setDate(triggerDate.getDate() - daysBefore);

    if (triggerDate.getTime() <= Date.now()) {
      // If within threshold already, schedule a test reminder 10 seconds from now
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Loopay Hatırlatma: ${sub.service_name}`,
          body: `${sub.service_name} ödemenizin yenilenmesine ${sub.days_until_renewal} gün kaldı.`,
          data: { subscriptionId: sub.id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 10,
        },
      });
      return { scheduled: true };
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Loopay Hatırlatma: ${sub.service_name}`,
        body: `${sub.service_name} yenilemesine ${daysBefore} gün kaldı (${sub.payment_label}).`,
        data: { subscriptionId: sub.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
      },
    });
    return { scheduled: true };
  } catch (err) {
    return {
      scheduled: false,
      reason: err instanceof Error ? err.message : 'Bildirim planlanamadı.',
    };
  }
}

export async function syncWorkspaceReminders(subscriptions: Subscription[]): Promise<number> {
  if (Platform.OS === 'web') return 0;
  const granted = await requestReminderPermission();
  if (!granted) return 0;

  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    let count = 0;
    const candidates = subscriptions.filter(
      (s) => (s.status === 'active' || s.status === 'trial') && s.days_until_renewal >= 0
    );
    for (const sub of candidates.slice(0, 15)) {
      const res = await scheduleSubscriptionReminder(sub, 3);
      if (res.scheduled) count += 1;
    }
    return count;
  } catch {
    return 0;
  }
}
