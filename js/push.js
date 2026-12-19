/* Application installable et notifications sur le téléphone (Web Push). */
import { VAPID_PUBLIC_KEY } from './config.js';
import * as api from './api.js';

const ua = navigator.userAgent;
export const device = (() => {
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const iosOtherBrowser = ios && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  const samsung = /SamsungBrowser/i.test(ua);
  const firefox = /Firefox|FxiOS/i.test(ua);
  const edge = /Edg\//.test(ua);
  const macSafari = !ios && /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
  // Navigateur intégré d'une appli (WhatsApp, Facebook, Instagram…) : impossible d'y installer le site.
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|Snapchat|TikTok|musical_ly|Telegram|; wv\)/i.test(ua);
  const iosVersion = ios ? parseFloat((ua.match(/OS (\d+)[_.](\d+)/) || []).slice(1, 3).join('.')) || 0 : 0;
  return { ios, android, inApp, iosOtherBrowser, samsung, firefox, edge, macSafari, iosVersion, desktop: !ios && !android, kind: ios ? 'iphone' : android ? 'android' : 'computer' };
})();

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const permission = () => ('Notification' in window ? Notification.permission : 'unsupported');

/* Invitation d'installation (Chrome, Edge, Samsung sur Android et ordinateur). */
let installEvt = null;
const installListeners = new Set();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; installListeners.forEach((f) => f(true)); });
window.addEventListener('appinstalled', () => { installEvt = null; installListeners.forEach((f) => f(false)); });
export const canPromptInstall = () => !!installEvt;
export const onInstallChange = (f) => { installListeners.add(f); return () => installListeners.delete(f); };
export async function promptInstall() {
  if (!installEvt) return false;
  try {
    await installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => null);
    installEvt = null;
    return r && r.outcome === 'accepted' ? true : 'dismissed';
  } catch { installEvt = null; return false; }
}

let regP = null;
export function registerSW() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null);
  if (!regP) {
    regP = navigator.serviceWorker.register('sw.js').catch(() => null);
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.source && e.source.scriptURL && new URL(e.source.scriptURL).origin !== location.origin) return; if (e.data && e.data.type === 'go' && typeof e.data.url === 'string' && e.data.url.startsWith(location.origin + '/')) location.href = e.data.url; });
  }
  return regP;
}

const b64ToBytes = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
const toRow = (sub) => { const j = sub.toJSON(); return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: ua.slice(0, 300) }; };

export async function currentSub() {
  if (!pushSupported()) return null;
  const reg = await registerSW(); if (!reg) return null;
  return reg.pushManager.getSubscription();
}

/** À appeler depuis un geste (toucher un bouton) : demande l'autorisation puis abonne l'appareil. */
export async function enablePush() {
  if (!pushSupported()) throw new Error(device.ios && !isStandalone() ? 'Sur iPhone, ajoute d\'abord le site à l\'écran d\'accueil, puis ouvre-le depuis son icône.' : 'Ce navigateur ne permet pas les notifications.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Les notifications sont bloquées pour ce site. Autorise-les dans les réglages du téléphone ou du navigateur.' : 'Autorisation non accordée.');
  const reg = await registerSW(); if (!reg) throw new Error('Impossible de préparer les notifications sur cet appareil.');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) });
  await api.savePushSub(toRow(sub));
  return true;
}

export async function disablePush() {
  const sub = await currentSub();
  if (sub) { await api.deletePushSub(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
}

/** Au démarrage : garde l'abonnement de cet appareil à jour (changement de compte, clé renouvelée). */
export async function syncPush() {
  try { if (permission() !== 'granted') return; const sub = await currentSub(); if (sub) await api.savePushSub(toRow(sub)); } catch { /* silencieux */ }
}

/** À la déconnexion : cet appareil ne reçoit plus les notifications de ce compte. */
export async function forgetPushOnSignOut() {
  try { const sub = await currentSub(); if (sub) await api.deletePushSub(sub.endpoint); } catch { /* silencieux */ }
  try { if (self.caches) await caches.delete('edl-photos-v1'); } catch { /* photos gardées sur l'appareil : effacées à la déconnexion */ }
}
