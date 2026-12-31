'use client';

import { useEffect, useRef } from 'react';
import { AnimatePresence } from 'motion/react';
import { useAppStore } from '@/store/useAppStore';
import { auth, db, isFirebaseConfigured } from '@/lib/firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { SplashView } from '@/components/views/SplashView';
import { LoginView } from '@/components/views/LoginView';
import { RegisterView } from '@/components/views/RegisterView';
import { RoleSelectionView } from '@/components/views/RoleSelectionView';
import { MainAppView } from '@/components/views/MainAppView';
import { SmartPwaInstallModal } from '@/components/modals/SmartPwaInstallModal';
import { CapacitorNativeBridge } from '@/components/shared/CapacitorNativeBridge';
import { DevTesterSwitcher } from '@/components/shared/DevTesterSwitcher';
import { captureRefFromUrl } from '@/services/rewardsClient';
import { MAINTENANCE } from '@/lib/appVersion';

const INTRO_DURATION_MS = 3400;

export default function App() {
  const { currentView, setCurrentView, loginUser } = useAppStore();
  const splashDoneRef = useRef(false);
  const pendingPostSplashViewRef = useRef<'MAIN_APP' | 'ROLE_SELECTION' | 'LOGIN' | null>(null);

  // Link de invitación de un conductor (?ref=...): se guarda para cuando el pasajero se registre
  useEffect(() => { captureRefFromUrl(); }, []);

  // Respaldo en cliente: si el CDN o el proxy no redirigen en el servidor, los navegadores Android
  // van directo a /descargar-apk (iOS, app nativa Capacitor y escritorio siguen en la app).
  useEffect(() => {
    const ua = (navigator.userAgent || '').toLowerCase();
    const isCapacitorParam = new URLSearchParams(window.location.search).get('app') === 'capacitor';
    const isNativeApp =
      isCapacitorParam ||
      ua.startsWith('dart/') ||
      ua.includes('llamagoapp') ||
      ua.includes('capacitor');
    if (process.env.NODE_ENV !== 'development' && ua.includes('android') && !isNativeApp) {
      window.location.replace('/descargar-apk');
    }
  }, []);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then((registration) => {
        registration.update();
      }).catch((err) => {
        console.warn('SW registration failed:', err);
      });

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        const { activeTrip, passengerState, driverState } = useAppStore.getState();
        const inTrip = Boolean(activeTrip) || (passengerState !== 'IDLE' && passengerState !== 'LOCATION_READY' && passengerState !== 'LOCATION_LOADING') || !['OFFLINE', 'ONLINE', 'TRIP_COMPLETED'].includes(driverState);
        const busy = (window as unknown as { __llamagoBusy?: number }).__llamagoBusy ?? 0;
        if (inTrip || busy > 0) return;
        refreshing = true;
        window.location.reload();
      });
    }
  }, []);

  // Firebase Auth session observer (hidrata en paralelo mientras corre la intro de JEFAR)
  useEffect(() => {
    if (!isFirebaseConfigured()) return;

    let isBoot = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const state = useAppStore.getState();
      const boot = isBoot;
      isBoot = false;
      if (boot) {
        if (firebaseUser && state.resetNotice) {
          await signOut(auth).catch(() => {});
          return;
        }
        if (!firebaseUser && state.user) {
          if (state.user.id?.startsWith('dev-tester-')) return;
          state.forceReset();
          return;
        }
      }
      if (firebaseUser) {
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            const profileData = userDoc.data() as any;
            const current = useAppStore.getState().currentView;
            const cleanPhone = (profileData.phone || '').replace(/[^0-9]/g, '');
            const hasPhone = cleanPhone.length >= 8 && cleanPhone !== '59170000000';
            const hasRole = profileData.hasSelectedRole === true || (Boolean(profileData.role) && hasPhone);
            const target = hasRole ? 'MAIN_APP' : 'ROLE_SELECTION';

            if (current === 'SPLASH' && !splashDoneRef.current) {
              // Guardar sesión en store sin cortar la intro de JEFAR antes de tiempo
              loginUser(profileData, 'SPLASH');
              pendingPostSplashViewRef.current = target;
            } else if (current === 'SPLASH') {
              loginUser(profileData, target);
            }
          } else if (boot) {
            await signOut(auth).catch(() => {});
            useAppStore.getState().forceReset();
          }
        } catch (e) {
          console.warn('Error rehydrating Firebase session:', e);
        }
      }
    });

    return () => unsubscribe();
  }, [loginUser]);

  // Temporizador limpio de la intro de JEFAR antes de entrar a Login o MainApp
  useEffect(() => {
    if (currentView === 'SPLASH') {
      splashDoneRef.current = false;
      const timer = setTimeout(() => {
        splashDoneRef.current = true;
        if (pendingPostSplashViewRef.current) {
          const target = pendingPostSplashViewRef.current;
          pendingPostSplashViewRef.current = null;
          setCurrentView(target);
          return;
        }
        const activeUser = useAppStore.getState().user;
        if (activeUser) {
          const cleanPhone = (activeUser.phone || '').replace(/[^0-9]/g, '');
          const hasPhone = cleanPhone.length >= 8 && cleanPhone !== '59170000000';
          const hasRole = activeUser.hasSelectedRole === true || (Boolean(activeUser.role) && hasPhone);
          setCurrentView(hasRole ? 'MAIN_APP' : 'ROLE_SELECTION');
        } else {
          setCurrentView('LOGIN');
        }
      }, INTRO_DURATION_MS);
      return () => clearTimeout(timer);
    }
  }, [currentView, setCurrentView]);

  return (
    <main className="relative flex h-full h-[100dvh] w-full select-none flex-col overflow-hidden bg-background text-white">
      <AnimatePresence mode="wait">
        {currentView === 'SPLASH' && <SplashView key="splash" />}
        {currentView === 'LOGIN' && <LoginView key="login" />}
        {currentView === 'REGISTER' && <RegisterView key="register" />}
        {currentView === 'ROLE_SELECTION' && <RoleSelectionView key="role" />}
        {currentView === 'MAIN_APP' && <MainAppView key="main" />}
      </AnimatePresence>

      <SmartPwaInstallModal />
      <CapacitorNativeBridge />
      <DevTesterSwitcher />

      {MAINTENANCE && (
        <div role="alert" className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-5 bg-background px-8 text-center pt-safe pb-safe">
          <div className="text-6xl" aria-hidden>🛠️</div>
          <h1 className="font-display text-3xl font-bold text-white">Estamos en mantenimiento</h1>
          <p className="max-w-sm text-[17px] leading-relaxed text-white/75">
            Nuestros servidores están en mantenimiento para dejar LlamaGO mejor. Volveremos muy pronto. ¡Gracias por tu paciencia! 💛
          </p>
        </div>
      )}
    </main>
  );
}
