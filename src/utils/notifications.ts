export type NotifyPermissionState = NotificationPermission | 'unsupported';

const STORAGE_NOTIFY_KEY = 'oasis_stone_notify_v1';

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function isIosSafariNotStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone);
  return isIos && !standalone;
}

export function getNotificationPermission(): NotifyPermissionState {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function loadNotificationsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  if (!isNotificationSupported() || Notification.permission !== 'granted') return false;
  try {
    const saved = localStorage.getItem(STORAGE_NOTIFY_KEY);
    return saved !== 'off';
  } catch {
    return true;
  }
}

export function saveNotificationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_NOTIFY_KEY, enabled ? 'on' : 'off');
  } catch {
    // Ignore storage errors
  }
}

export async function requestNotificationPermission(): Promise<NotifyPermissionState> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      saveNotificationsEnabled(true);
    }
    return result;
  } catch {
    return getNotificationPermission();
  }
}

interface StudyNotificationOptions {
  title: string;
  body: string;
  tag?: string;
  roomId?: string;
  onlyWhenHidden?: boolean;
}

/**
 * Displays a native OS/mobile notification.
 * Prefers ServiceWorkerRegistration.showNotification (required on Android Chrome & iOS PWA)
 * and falls back gracefully to the window Notification constructor on desktop.
 */
export async function showStudyNotification({
  title,
  body,
  tag,
  roomId,
  onlyWhenHidden = false,
}: StudyNotificationOptions): Promise<boolean> {
  if (!isNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  if (!loadNotificationsEnabled()) return false;
  if (onlyWhenHidden && typeof document !== 'undefined' && document.visibilityState === 'visible') {
    return false;
  }

  const targetUrl = roomId && roomId !== 'lobby' ? `/?room=${encodeURIComponent(roomId)}` : '/';
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: tag || 'oasis-stone-msg',
    renotify: true,
    vibrate: [80, 40, 80],
    data: { url: targetUrl, roomId: roomId || 'lobby' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall through to window Notification
  }

  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
