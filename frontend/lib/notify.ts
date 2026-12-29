"use client";
/**
 * Unifloq notifications.
 * Native (APK): Capacitor Local Notifications fire immediately for
 * chat, task, attendance and leave events on this device, with
 * Android channels and tap-to-screen routing. Push Notifications
 * (FCM) registration runs when google-services.json is present in
 * the Android project; without it registration fails silently and
 * local notifications still work. Cross-device push additionally
 * needs the backend deployed with an FCM server key.
 * Web: uses the Notification API when permission is granted.
 */
import { Capacitor } from "@capacitor/core";

export const NOTIFY_CHANNELS = [
  { id: "unifloq-chat", name: "Chat messages", description: "New team chat messages" },
  { id: "unifloq-tasks", name: "Tasks", description: "Task assigned and task updates" },
  { id: "unifloq-attendance", name: "Attendance and leave", description: "Clock in, clock out and leave approvals" },
] as const;

type ChannelId = (typeof NOTIFY_CHANNELS)[number]["id"];

const channelFor = (route: string): ChannelId =>
  route.startsWith("/chat") ? "unifloq-chat"
  : route.startsWith("/projects") ? "unifloq-tasks"
  : "unifloq-attendance";

let seq = Math.floor(Date.now() / 1000) % 100000;

export async function initNotifications(): Promise<void> {
  if (typeof window === "undefined") return;
  if (!Capacitor.isNativePlatform()) {
    if ("Notification" in window && Notification.permission === "default") {
      try { await Notification.requestPermission(); } catch { /* denied */ }
    }
    return;
  }
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    await LocalNotifications.requestPermissions();
    for (const ch of NOTIFY_CHANNELS) {
      await LocalNotifications.createChannel({
        id: ch.id, name: ch.name, description: ch.description,
        importance: 5, visibility: 1, vibration: true,
      });
    }
    await LocalNotifications.addListener("localNotificationActionPerformed", (event) => {
      const route = (event.notification.extra as { route?: string } | undefined)?.route;
      if (route) window.location.assign(route);
    });
  } catch { /* local notifications unavailable */ }
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive === "granted") {
      await PushNotifications.register();
      await PushNotifications.addListener("registration", (token) => {
        try { window.localStorage.setItem("unifloq-fcm-token", token.value); } catch { /* ignore */ }
      });
      await PushNotifications.addListener("pushNotificationActionPerformed", (event) => {
        const route = (event.notification.data as { route?: string } | undefined)?.route;
        if (route) window.location.assign(route);
      });
    }
  } catch { /* FCM not configured yet: needs google-services.json */ }
}

export async function notifyLocal(title: string, body: string, route: string): Promise<void> {
  if (typeof window === "undefined") return;
  const bridge = (window as unknown as { UnifloqNative?: { notify: (t: string, b: string, r: string) => void } }).UnifloqNative;
  if (bridge) { try { bridge.notify(title, body, route); return; } catch { /* fall through */ } }
  if (Capacitor.isNativePlatform()) {
    try {
      const { LocalNotifications } = await import("@capacitor/local-notifications");
      await LocalNotifications.schedule({
        notifications: [{
          id: ++seq, title, body, channelId: channelFor(route),
          schedule: { at: new Date(Date.now() + 300) },
          extra: { route },
        }],
      });
      return;
    } catch { /* fall through to web */ }
  }
  if ("Notification" in window && Notification.permission === "granted") {
    const n = new Notification(title, { body });
    n.onclick = () => { window.focus(); window.location.assign(route); };
  }
}
