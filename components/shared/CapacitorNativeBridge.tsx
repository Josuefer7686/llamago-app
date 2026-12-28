'use client';

import { useEffect, useRef } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { enablePushDetailed } from '@/services/pushClient';

interface CapacitorWindow {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      App?: {
        addListener: (
          eventName: 'backButton',
          cb: (data: { canGoBack?: boolean }) => void
        ) => Promise<{ remove: () => Promise<void> }>;
        minimizeApp?: () => Promise<void>;
      };
      KeepAwake?: {
        keepAwake: () => Promise<void>;
        allowSleep: () => Promise<void>;
      };
    };
  };
}

/**
 * Puente nativo global para la app Capacitor (Android / iOS):
 * - Registra automáticamente FCM nativo cuando el usuario inicia sesión (viajes, chat y llamadas entrantes).
 * - Maneja el botón físico "Atrás" de Android sin cerrar la app en medio de un viaje.
 * - Mantiene la pantalla encendida durante un viaje activo o turno en línea del conductor.
 */
export function CapacitorNativeBridge() {
  const { user, activeTrip, driverState, currentView } = useAppStore();
  const fcmRegisteredUidRef = useRef<string | null>(null);

  // 1. Registro automático de Push FCM nativo al iniciar sesión
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cap = (window as unknown as CapacitorWindow).Capacitor;
    if (!cap?.isNativePlatform?.()) return;
    if (!user?.id || currentView !== 'MAIN_APP') return;
    if (fcmRegisteredUidRef.current === user.id) return;

    fcmRegisteredUidRef.current = user.id;
    void enablePushDetailed().catch(() => {});
  }, [user?.id, currentView]);

  // 2. Botón físico "Atrás" de Android: regresa en historial o minimiza sin matar la app
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cap = (window as unknown as CapacitorWindow).Capacitor;
    const appPlugin = cap?.Plugins?.App;
    if (!cap?.isNativePlatform?.() || !appPlugin?.addListener) return;

    let handle: { remove?: () => void | Promise<void> } | null = null;
    try {
      const maybePromise = appPlugin.addListener('backButton', ({ canGoBack }) => {
        try {
          if (canGoBack && window.history.length > 1) {
            window.history.back();
          } else if (appPlugin.minimizeApp) {
            void Promise.resolve(appPlugin.minimizeApp()).catch(() => {});
          }
        } catch { /* ignorar */ }
      });
      void Promise.resolve(maybePromise)
        .then((h) => {
          handle = h || null;
        })
        .catch(() => {});
    } catch { /* ignorar */ }

    return () => {
      try {
        if (handle?.remove) void Promise.resolve(handle.remove()).catch(() => {});
      } catch { /* ignorar */ }
    };
  }, []);

  // 3. Mantener pantalla encendida durante viajes activos o conductor en línea
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cap = (window as unknown as CapacitorWindow).Capacitor;
    const keepAwake = cap?.Plugins?.KeepAwake;
    if (!cap?.isNativePlatform?.() || !keepAwake) return;

    const shouldStayAwake = Boolean(activeTrip) || (user?.role === 'DRIVER' && driverState !== 'OFFLINE');
    if (shouldStayAwake) {
      void keepAwake.keepAwake().catch(() => {});
    } else {
      void keepAwake.allowSleep().catch(() => {});
    }
  }, [activeTrip, user?.role, driverState]);

  return null;
}
