import type { AppNotification } from '../types';

const OPT_IN_KEY = 'lubaga_phone_alerts_optin_v1';
const SEEN_PREFIX = 'lubaga_notified_ids_v1:';
const SEEN_INIT_PREFIX = 'lubaga_notified_init_v1:';

export type DevicePermissionState = NotificationPermission | 'unsupported';

export function getNotificationPermissionState(): DevicePermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function isDeviceAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  if (getNotificationPermissionState() !== 'granted') return false;
  try {
    return window.localStorage.getItem(OPT_IN_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setDeviceAlertsPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(OPT_IN_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage restriction
  }
}

function hasInitializedUser(userId: string): boolean {
  try {
    return window.localStorage.getItem(`${SEEN_INIT_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

function markInitializedUser(userId: string): void {
  try {
    window.localStorage.setItem(`${SEEN_INIT_PREFIX}${userId}`, '1');
  } catch {
    // Ignore storage quota errors
  }
}

function loadSeenIds(userId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(`${SEEN_PREFIX}${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenIds(userId: string, ids: Set<string>): void {
  try {
    const trimmed = Array.from(ids).slice(-120);
    window.localStorage.setItem(`${SEEN_PREFIX}${userId}`, JSON.stringify(trimmed));
    markInitializedUser(userId);
  } catch {
    // Ignore storage quota errors
  }
}

export function seedSeenNotificationIds(userId: string, notifications: AppNotification[]): void {
  const seen = loadSeenIds(userId);
  for (const item of notifications) {
    seen.add(item.id);
  }
  saveSeenIds(userId, seen);
}

export async function showDeviceNotification(
  title: string,
  options: { body: string; tag?: string },
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }

  const payload = {
    body: options.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: options.tag || 'lubaga-ops-alert',
    renotify: true,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 900)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, payload);
        return true;
      }
    }
  } catch {
    // Fall back to direct Notification constructor
  }

  try {
    new window.Notification(title, {
      body: options.body,
      icon: '/pwa-192x192.png',
      tag: options.tag || 'lubaga-ops-alert',
    });
    return true;
  } catch {
    return false;
  }
}

export async function enableDeviceAlerts(
  userId: string,
  existingNotifications: AppNotification[],
): Promise<DevicePermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }

  let permission = window.Notification.permission;
  if (permission === 'default') {
    permission = await window.Notification.requestPermission();
  }

  if (permission === 'granted') {
    setDeviceAlertsPreference(true);
    seedSeenNotificationIds(userId, existingNotifications);
    await showDeviceNotification('Uganda Martyrs Lubaga Hospital', {
      body: 'Phone and desktop notification pop-ups are now active for your bookings.',
      tag: 'lubaga-alerts-enabled',
    });
  } else {
    setDeviceAlertsPreference(false);
  }

  return permission;
}

export async function dispatchNewDeviceNotifications(
  userId: string,
  notifications: AppNotification[],
): Promise<AppNotification[]> {
  const seen = loadSeenIds(userId);
  const firstRunForUser = !hasInitializedUser(userId) && seen.size === 0;

  if (firstRunForUser) {
    seedSeenNotificationIds(userId, notifications);
    return [];
  }

  const freshUnread = notifications.filter((n) => !n.read && !seen.has(n.id));
  if (freshUnread.length === 0) return [];

  for (const item of freshUnread) {
    seen.add(item.id);
  }
  saveSeenIds(userId, seen);

  if (isDeviceAlertsEnabled()) {
    for (const item of freshUnread.slice(0, 3)) {
      await showDeviceNotification(item.title, {
        body: item.message,
        tag: `lubaga-ntf-${item.id}`,
      });
    }
  }

  return freshUnread;
}
