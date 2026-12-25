'use client';

/**
 * Puente entre la app web/Next.js de LlamaGO Negocios y la app Android nativa (WebView),
 * más timbre repetitivo tipo llamada (Web Audio + Vibración) para navegadores normales.
 */

export interface LlamaGoNativeBridge {
  isNativeApp?: () => boolean;
  requestNotificationPermission?: () => void;
  hasNotificationPermission?: () => boolean;
  requestLocationPermission?: () => void;
  triggerOrderCallAlert?: (orderCode: string, summary: string) => void;
  stopOrderCallAlert?: () => void;
  playTestChime?: () => void;
  openWhatsApp?: (phoneDigits: string) => void;
}

declare global {
  interface Window {
    LlamaGoNative?: LlamaGoNativeBridge;
  }
}

export function getNativeBridge(): LlamaGoNativeBridge | null {
  if (typeof window === 'undefined') return null;
  return window.LlamaGoNative ?? null;
}

export function isAndroidNativeApp(): boolean {
  try {
    return !!getNativeBridge()?.isNativeApp?.();
  } catch {
    return false;
  }
}

/** Pide permiso real de notificaciones (nativo Android 13+ o Web Notification API). */
export async function requestAlertsPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  const native = getNativeBridge();
  if (native?.requestNotificationPermission) {
    try {
      native.requestNotificationPermission();
      return 'granted';
    } catch {
      /* fallback web */
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    const res = await Notification.requestPermission();
    return res === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export function hasAlertsPermission(): boolean {
  const native = getNativeBridge();
  if (native?.hasNotificationPermission) {
    try {
      return !!native.hasNotificationPermission();
    } catch {
      /* fallback */
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  return Notification.permission === 'granted';
}

/** Reproduce un timbre corto agradable de prueba (desbloquea el AudioContext del navegador). */
export function playTestOrderChime() {
  const native = getNativeBridge();
  if (native?.playTestChime) {
    try {
      native.playTestChime();
      return;
    } catch {
      /* fallback web */
    }
  }
  playToneBurst();
  try {
    navigator.vibrate?.([140, 80, 140]);
  } catch {
    /* ignore */
  }
}

function playToneBurst() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [784, 987.77, 1174.66]; // Sol5 - Si5 - Re6 (timbre limpio y fuerte)
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const t = ctx.currentTime + idx * 0.16;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.32, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.start(t);
      osc.stop(t + 0.3);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    /* sin audio disponible */
  }
}

let activeRingInterval: number | null = null;
let isAlertRinging = false;

/** Inicia la alarma tipo llamada (nativa en Android + sonido/vibración repetitiva en web). */
export function startCallStyleOrderAlert(orderCode: string, summary: string) {
  stopCallStyleOrderAlert();
  isAlertRinging = true;

  const native = getNativeBridge();
  if (native?.triggerOrderCallAlert) {
    try {
      native.triggerOrderCallAlert(orderCode, summary);
    } catch {
      /* continúa con web */
    }
  } else if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(`Nuevo pedido ${orderCode}`, {
        body: summary,
        icon: '/icon-192.png',
        tag: `order-${orderCode}`,
        requireInteraction: true,
      });
    } catch {
      /* algunos navegadores móviles exigen SW para new Notification */
    }
  }

  // Sonido y vibración tipo llamada cada 2.4 s hasta que el dueño toque "Entendido"
  playToneBurst();
  try {
    navigator.vibrate?.([350, 150, 350, 150, 500]);
  } catch {
    /* ignore */
  }
  activeRingInterval = window.setInterval(() => {
    playToneBurst();
    try {
      navigator.vibrate?.([350, 150, 350]);
    } catch {
      /* ignore */
    }
  }, 2400);
}

/** Detiene la alarma tipo llamada inmediatamente. */
export function stopCallStyleOrderAlert() {
  if (activeRingInterval !== null) {
    window.clearInterval(activeRingInterval);
    activeRingInterval = null;
  }
  if (!isAlertRinging) return;
  isAlertRinging = false;
  try {
    navigator.vibrate?.(0);
  } catch {
    /* ignore */
  }
  try {
    getNativeBridge()?.stopOrderCallAlert?.();
  } catch {
    /* ignore */
  }
}

/** Abre WhatsApp nativamente en Android o en nueva pestaña en web. */
export function openWhatsAppChat(phoneRaw: string) {
  const digits = phoneRaw.replace(/\D/g, '');
  if (!digits) return;
  const full = digits.startsWith('591') ? digits : `591${digits}`;
  const native = getNativeBridge();
  if (native?.openWhatsApp) {
    try {
      native.openWhatsApp(full);
      return;
    } catch {
      /* fallback */
    }
  }
  window.open(`https://wa.me/${full}`, '_blank', 'noopener,noreferrer');
}
