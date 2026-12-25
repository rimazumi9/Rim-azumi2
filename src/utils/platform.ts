/**
 * Cross-version Android WebView & Browser compatibility utilities.
 * Ensures graceful behavior from Android 6.0 (API 23) through Android 17.
 */

export const MAX_IMAGE_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const INTRO_SEEN_KEY = 'rim_azumi_intro_seen_v1';
const SEARCH_HISTORY_KEY = 'rim_azumi_search_history_v1';

export function supportsBackdropFilter(): boolean {
  if (typeof window === 'undefined' || typeof CSS === 'undefined' || !CSS.supports) {
    return false;
  }
  return (
    CSS.supports('backdrop-filter', 'blur(2px)') ||
    CSS.supports('-webkit-backdrop-filter', 'blur(2px)')
  );
}

export function isLowMemoryOrLegacyDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number; hardwareConcurrency?: number };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) return true;
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) return true;
  if (/Android\s+(6|7|8|9)\b/i.test(nav.userAgent || '')) return true;
  return false;
}

export function applyDeviceCompatibilityClasses(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!supportsBackdropFilter()) {
    root.classList.add('no-backdrop-filter');
  }
  if (isLowMemoryOrLegacyDevice()) {
    root.classList.add('low-spec-device');
  }
}

declare global {
  interface Window {
    RimAzumiNative?: {
      shareText?: (title: string, text: string) => void;
      copyText?: (text: string) => void;
      saveImage?: (urlOrDataUrl: string, fileName: string) => boolean;
      hasSeenIntro?: () => boolean;
      markIntroSeen?: () => void;
      requestCameraPermission?: () => void;
      requestMediaPermissions?: () => void;
      requestNotificationPermission?: () => void;
      getPermissionsStatus?: () => string;
      openAppSettings?: () => void;
      showNotification?: (title: string, body: string) => void;
      openExternalUrl?: (url: string) => void;
      getAppVersion?: () => string;
      getAndroidApiLevel?: () => number;
    };
  }
}

export function isAndroidNativeApp(): boolean {
  return typeof window !== 'undefined' && typeof window.RimAzumiNative?.getAndroidApiLevel === 'function';
}

export function openExternalUrlNatively(url: string): boolean {
  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.openExternalUrl === 'function') {
    try {
      window.RimAzumiNative.openExternalUrl(url);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function showBrowserOrNativeNotification(title: string, body: string): void {
  if (typeof window === 'undefined') return;
  if (typeof window.RimAzumiNative?.showNotification === 'function') {
    try {
      window.RimAzumiNative.showNotification(title, body);
      return;
    } catch {
      // fall back to Web Notification API
    }
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
    try {
      new Notification(title, { body, icon: '/favicon.ico' });
    } catch {
      // ignore notification errors
    }
  }
}

export function getSearchHistory(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function addSearchHistory(term: string): string[] {
  const clean = term.trim().slice(0, 60);
  if (!clean) return getSearchHistory();
  const existing = getSearchHistory().filter((x) => x.toLowerCase() !== clean.toLowerCase());
  const next = [clean, ...existing].slice(0, 12);
  try {
    window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function removeSearchHistoryItem(term: string): string[] {
  const next = getSearchHistory().filter((x) => x !== term);
  try {
    window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearSearchHistory(): void {
  try {
    window.localStorage.removeItem(SEARCH_HISTORY_KEY);
  } catch {
    // ignore
  }
}

/**
 * Permanent one-time intro flag (persisted across refresh, reopen, and app updates).
 * Uses native Android SharedPreferences inside the APK plus localStorage fallback.
 */
export function hasSeenIntro(): boolean {
  if (typeof window === 'undefined') return true;
  if (typeof window.RimAzumiNative?.hasSeenIntro === 'function') {
    try {
      if (window.RimAzumiNative.hasSeenIntro()) return true;
    } catch {
      // fall back to localStorage
    }
  }
  try {
    return window.localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // ignore storage errors
  }
  if (typeof window.RimAzumiNative?.markIntroSeen === 'function') {
    try {
      window.RimAzumiNative.markIntroSeen();
    } catch {
      // ignore bridge errors
    }
  }
}

export function requestCameraPermissionNatively(): void {
  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.requestCameraPermission === 'function') {
    try {
      window.RimAzumiNative.requestCameraPermission();
    } catch {
      // ignore
    }
  }
}

export function requestMediaPermissionsNatively(): void {
  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.requestMediaPermissions === 'function') {
    try {
      window.RimAzumiNative.requestMediaPermissions();
    } catch {
      // ignore
    }
  }
}

export type RealPermissionState = 'granted' | 'partial' | 'denied' | 'unknown';

export interface AppPermissionsSnapshot {
  photos: RealPermissionState;
  camera: RealPermissionState;
  notifications: RealPermissionState;
  isNative: boolean;
  apiLevel?: number;
}

export async function readPermissionsStatus(): Promise<AppPermissionsSnapshot> {
  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.getPermissionsStatus === 'function') {
    try {
      const parsed = JSON.parse(window.RimAzumiNative.getPermissionsStatus()) as {
        photos?: string;
        camera?: string;
        notifications?: string;
        apiLevel?: number;
      };
      const norm = (v?: string): RealPermissionState =>
        v === 'granted' || v === 'partial' || v === 'denied' ? v : 'unknown';
      return {
        photos: norm(parsed.photos),
        camera: norm(parsed.camera),
        notifications: norm(parsed.notifications),
        isNative: true,
        apiLevel: typeof parsed.apiLevel === 'number' ? parsed.apiLevel : undefined,
      };
    } catch {
      return { photos: 'unknown', camera: 'unknown', notifications: 'unknown', isNative: true };
    }
  }

  let notifications: RealPermissionState = 'unknown';
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'granted') notifications = 'granted';
    else if (Notification.permission === 'denied') notifications = 'denied';
  }

  let camera: RealPermissionState = 'unknown';
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      const res = await navigator.permissions.query({ name: 'camera' as PermissionName });
      if (res.state === 'granted') camera = 'granted';
      else if (res.state === 'denied') camera = 'denied';
    } catch {
      camera = 'unknown';
    }
  }

  return {
    photos: 'unknown',
    camera,
    notifications,
    isNative: false,
  };
}

export function openAppSettingsNatively(): boolean {
  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.openAppSettings === 'function') {
    try {
      window.RimAzumiNative.openAppSettings();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function requestNotificationPermissionNatively(): void {
  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.requestNotificationPermission === 'function') {
    try {
      window.RimAzumiNative.requestNotificationPermission();
      return;
    } catch {
      // ignore
    }
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
}

/**
 * Opens native Android share sheet inside the APK, or copies safely on browsers/WebViews.
 */
export async function shareTextNatively(title: string, text: string): Promise<boolean> {
  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.shareText === 'function') {
    try {
      window.RimAzumiNative.shareText(title, text);
      return true;
    } catch {
      // fall back to clipboard
    }
  }
  return copyTextSafely(text);
}

/**
 * Downloads an image directly to the device gallery inside Android APK,
 * or triggers a high-quality file download on browsers.
 */
export async function downloadImageNatively(imageUrl: string, suggestedName: string): Promise<boolean> {
  if (!imageUrl) return false;
  const cleanName =
    suggestedName
      .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || `rim_azumi_${Date.now()}`;

  let ext = 'png';
  if (imageUrl.startsWith('data:image/jpeg')) ext = 'jpg';
  else if (imageUrl.startsWith('data:image/webp')) ext = 'webp';
  else if (imageUrl.startsWith('data:image/gif')) ext = 'gif';
  else if (/\.jpe?g(\?|$)/i.test(imageUrl)) ext = 'jpg';
  else if (/\.webp(\?|$)/i.test(imageUrl)) ext = 'webp';
  else if (/\.gif(\?|$)/i.test(imageUrl)) ext = 'gif';

  const fileName = `${cleanName}.${ext}`;

  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.saveImage === 'function') {
    try {
      return Boolean(window.RimAzumiNative.saveImage(imageUrl, fileName));
    } catch {
      // fall through to browser download
    }
  }

  try {
    if (imageUrl.startsWith('data:image/')) {
      const a = document.createElement('a');
      a.href = imageUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    }

    const res = await fetch(imageUrl, { mode: 'cors' });
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return true;
  } catch {
    try {
      const a = document.createElement('a');
      a.href = imageUrl;
      a.download = fileName;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    } catch {
      return false;
    }
  }
}

export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof window !== 'undefined' && typeof window.RimAzumiNative?.copyText === 'function') {
    try {
      window.RimAzumiNative.copyText(text);
      return true;
    } catch {
      // fall through
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

export async function compressImageForUpload(
  file: File,
  maxDimension = 4096,
  quality = 0.94
): Promise<{ dataUrl: string; aspectRatio: number }> {
  const originalDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/gif') {
    const dims = await measureImage(originalDataUrl);
    return { dataUrl: originalDataUrl, aspectRatio: dims.aspectRatio };
  }

  try {
    const img = await loadImage(originalDataUrl);
    const w = img.naturalWidth || 1;
    const h = img.naturalHeight || 1;
    const aspectRatio = Math.max(0.55, Math.min(1.85, h / w));

    if (file.size <= MAX_IMAGE_UPLOAD_BYTES && Math.max(w, h) <= maxDimension) {
      return { dataUrl: originalDataUrl, aspectRatio };
    }

    const scale = Math.min(1, maxDimension / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: originalDataUrl, aspectRatio };
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let encoded = canvas.toDataURL('image/webp', quality);
    if (!encoded.startsWith('data:image/webp;base64,')) {
      encoded = canvas.toDataURL('image/jpeg', quality);
    }

    if (encoded.length < originalDataUrl.length || file.size > MAX_IMAGE_UPLOAD_BYTES) {
      return { dataUrl: encoded, aspectRatio };
    }
    return { dataUrl: originalDataUrl, aspectRatio };
  } catch {
    return { dataUrl: originalDataUrl, aspectRatio: 1.2 };
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function measureImage(src: string): Promise<{ width: number; height: number; aspectRatio: number }> {
  try {
    const img = await loadImage(src);
    const w = img.naturalWidth || 1;
    const h = img.naturalHeight || 1;
    return { width: w, height: h, aspectRatio: Math.max(0.55, Math.min(1.85, h / w)) };
  } catch {
    return { width: 1, height: 1, aspectRatio: 1.2 };
  }
}
