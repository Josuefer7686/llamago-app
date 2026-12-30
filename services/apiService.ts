import { 
  ActiveTripInfo, LocationPoint, UserProfile, UserRole, ServiceType,
  TerminalDeparture, TerminalBooking, TerminalExpreso, TerminalEncomienda 
} from '@/store/useAppStore';
import { DriverData, VehicleType } from './mockData';
import { pickupFee } from '@/lib/fares';
import { db, auth, isFirebaseConfigured } from '@/lib/firebase';
import { enablePush, pushEvent } from '@/services/pushClient';
import { 
  collection, doc, setDoc, getDoc, getDocs, addDoc, updateDoc, onSnapshot, query, where, orderBy, serverTimestamp, runTransaction, deleteField
} from 'firebase/firestore';
import { 
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, GoogleAuthProvider, signInWithPopup, signInWithCredential, UserCredential,
  RecaptchaVerifier, signInWithPhoneNumber, ConfirmationResult
} from 'firebase/auth';

/**
 * LLAMAGO REAL FIREBASE & LOCAL DATA SERVICE LAYER
 * Supports Phone SMS Auth (RecaptchaVerifier + signInWithPhoneNumber), Google Sign-In, and Cloud Firestore.
 */

/** Un conductor sin señal por más de este tiempo se considera desconectado. */
/** Límites de lo que un pasajero puede ofrecer por un viaje (Bs). */
export const MIN_RIDE_OFFER = 5;
export const MAX_RIDE_OFFER = 200;
export const DRIVER_PRESENCE_TTL_MS = 3 * 60 * 1000;
/** Turno máximo de un conductor conectado en segundo plano (con avisos push activados). */
export const DRIVER_SHIFT_TTL_MS = 8 * 60 * 60 * 1000;
/** Cada cuánto un conductor en línea avisa que sigue ahí. */
export const DRIVER_HEARTBEAT_MS = 30 * 1000;
/** Tiempo máximo que un pedido buscando conductor sigue visible/aceptable (8 min). */
export const PENDING_RIDE_MAX_AGE_MS = 8 * 60 * 1000;
/** Si el pasajero cerró la app por más de 2.5 min mientras buscaba conductor, el pedido caduca para que nadie vaya en vano. */
export const PASSENGER_ALIVE_TTL_MS = 150 * 1000;
/** Cada cuánto el pasajero avisa que sigue esperando en la app mientras busca conductor. */
export const PASSENGER_SEARCH_HEARTBEAT_MS = 45 * 1000;

// Helper to format phone number to E.164 (+591XXXXXXXX for Bolivia if no country code provided)
export const formatPhoneNumber = (phone: string): string => {
  let clean = phone.trim();
  if (clean.startsWith('+')) return clean;
  const digits = clean.replace(/[^0-9]/g, '');
  return `+591${digits}`;
};

// Helper to convert phone numbers to valid Firebase Auth identifier for legacy email/pass
const formatAuthIdentifier = (identifier: string): string => {
  const clean = identifier.trim().toLowerCase();
  if (clean.includes('@')) return clean;
  const numericPhone = clean.replace(/[^0-9]/g, '');
  return `${numericPhone}@llamago.bo`;
};

export interface DriverTripRecord {
  id: string;
  date: string;       // e.g. "Hoy" o "04 Nov 2026"
  time: string;       // e.g. "17:45"
  isoDate: string;    // "YYYY-MM-DD"
  pickup: string;
  destination: string;
  price: number;
  passengerName: string;
  passengerId?: string;
  passengerPhone?: string;
  rating?: number;    // Calificación en estrellas (1 - 5)
  comment?: string;   // Reseña del pasajero
  status: 'COMPLETED';
  completedAtMs: number;
}

export interface DriverBox {
  driverId: string;
  driverName?: string;
  driverPhone?: string;
  vehicleType?: VehicleType;
  motorcycle?: string;
  plate?: string;
  totalIncome: number;
  todayIncome: number;
  todayDate: string; // "YYYY-MM-DD"
  totalTrips: number;
  ratingsCount: number; // Cantidad de personas que lo han calificado
  ratingsSum: number;   // Suma de estrellas recibidas
  rating: number | null; // Promedio real (null si ratingsCount === 0)
  trips: DriverTripRecord[];
  updatedAtMs: number;
}

// ============================================================================
// REALTIME MULTI-TAB & FIRESTORE HYBRID SYNC BUS
// Garantiza 0ms de latencia en pruebas locales entre pestañas (BroadcastChannel + LocalStorage Event)
// y sincronización simultánea con Cloud Firestore.
// ============================================================================

interface SyncEvent {
  type: 'RIDE_REQUESTED' | 'RIDE_UPDATED' | 'RIDE_CANCELLED' | 'CHAT_MESSAGE' | 'DRIVER_ONLINE_UPDATED' | 'DRIVER_OFFLINE';
  payload: any;
  timestamp: number;
}

const RIDES_STORAGE_KEY = 'llamago_active_rides_cache_v3';
const CHAT_STORAGE_KEY_PREFIX = 'llamago_chat_cache_v3_';
const DRIVERS_STORAGE_KEY = 'llamago_online_drivers_cache_v3';
const CHANNEL_NAME = 'llamago_realtime_sync_channel';

class RealtimeSyncBus {
  private channel: BroadcastChannel | null = null;
  private pendingRidesListeners: Set<(rides: any[]) => void> = new Set();
  private rideListeners: Map<string, Set<(ride: any) => void>> = new Map();
  private messageListeners: Map<string, Set<(messages: any[]) => void>> = new Map();
  private driversListeners: Set<(drivers: DriverData[]) => void> = new Set();

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        if ('BroadcastChannel' in window) {
          this.channel = new BroadcastChannel(CHANNEL_NAME);
          this.channel.onmessage = (event) => {
            this.handleIncomingEvent(event.data);
          };
        }
      } catch (e) {
        console.warn('BroadcastChannel not initialized:', e);
      }

      // Storage event listener fallback (multi-tab / multi-window)
      window.addEventListener('storage', (e) => {
        if (e.key === RIDES_STORAGE_KEY && e.newValue) {
          try {
            this.notifyPendingRides();
            const rides = JSON.parse(e.newValue);
            for (const r of rides) {
              this.notifyRide(r.id, r);
            }
          } catch (err) {}
        }
        if (e.key && e.key.startsWith(CHAT_STORAGE_KEY_PREFIX)) {
          const rId = e.key.replace(CHAT_STORAGE_KEY_PREFIX, '');
          this.notifyMessages(rId);
        }
        if (e.key === DRIVERS_STORAGE_KEY) {
          this.notifyDrivers();
        }
      });
    }
  }

  private handleIncomingEvent(event: SyncEvent) {
    if (!event || !event.type) return;

    if (event.type === 'RIDE_REQUESTED' || event.type === 'RIDE_UPDATED' || event.type === 'RIDE_CANCELLED') {
      this.notifyPendingRides();
      if (event.payload?.id) {
        this.notifyRide(event.payload.id, event.payload);
      }
    } else if (event.type === 'CHAT_MESSAGE') {
      if (event.payload?.rideId) {
        this.notifyMessages(event.payload.rideId);
      }
    } else if (event.type === 'DRIVER_ONLINE_UPDATED' || event.type === 'DRIVER_OFFLINE') {
      this.notifyDrivers();
    }
  }

  private broadcast(event: SyncEvent) {
    if (this.channel) {
      try {
        this.channel.postMessage(event);
      } catch (e) {}
    }
  }

  public getActiveRides(): any[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(RIDES_STORAGE_KEY);
      if (!raw) return [];
      const rides = JSON.parse(raw) as any[];
      const now = Date.now();
      // Filtrar viajes menores a 5 minutos y no completados/cancelados
      const valid = rides.filter(r => {
        const age = now - (r.createdAtMs || 0);
        return age < 5 * 60 * 1000 && r.status !== 'COMPLETED' && r.status !== 'CANCELLED';
      });
      if (valid.length !== rides.length) {
        localStorage.setItem(RIDES_STORAGE_KEY, JSON.stringify(valid));
      }
      return valid;
    } catch (e) {
      return [];
    }
  }

  public saveRide(ride: any) {
    if (typeof window === 'undefined') return;
    try {
      const rides = this.getActiveRides();
      const idx = rides.findIndex(r => r.id === ride.id);
      const updatedItem = {
        ...(idx >= 0 ? rides[idx] : {}),
        ...ride,
        updatedAtMs: Date.now()
      };
      if (idx >= 0) {
        rides[idx] = updatedItem;
      } else {
        rides.unshift(updatedItem);
      }
      localStorage.setItem(RIDES_STORAGE_KEY, JSON.stringify(rides));
      this.broadcast({ type: 'RIDE_UPDATED', payload: updatedItem, timestamp: Date.now() });
      this.notifyPendingRides();
      this.notifyRide(updatedItem.id, updatedItem);
    } catch (e) {
      console.warn('Error saving ride to sync bus:', e);
    }
  }

  public getRide(rideId: string): any | null {
    const rides = this.getActiveRides();
    return rides.find(r => r.id === rideId) || null;
  }

  public removeRide(rideId: string) {
    if (typeof window === 'undefined') return;
    try {
      const rides = this.getActiveRides().filter(r => r.id !== rideId);
      localStorage.setItem(RIDES_STORAGE_KEY, JSON.stringify(rides));
      this.broadcast({ type: 'RIDE_CANCELLED', payload: { id: rideId, status: 'CANCELLED' }, timestamp: Date.now() });
      this.notifyPendingRides();
      this.notifyRide(rideId, { id: rideId, status: 'CANCELLED' });
    } catch (e) {}
  }

  public getPendingRides(): any[] {
    const rides = this.getActiveRides();
    return rides.filter(r => r.status === 'SEARCHING_DRIVER' && !r.driverId);
  }

  public subscribePendingRides(callback: (rides: any[]) => void): () => void {
    this.pendingRidesListeners.add(callback);
    callback(this.getPendingRides());

    return () => {
      this.pendingRidesListeners.delete(callback);
    };
  }

  public notifyPendingRides() {
    const pending = this.getPendingRides();
    this.pendingRidesListeners.forEach(cb => {
      try { cb(pending); } catch (e) {}
    });
  }

  public subscribeRide(rideId: string, callback: (ride: any) => void): () => void {
    if (!this.rideListeners.has(rideId)) {
      this.rideListeners.set(rideId, new Set());
    }
    this.rideListeners.get(rideId)!.add(callback);

    const existing = this.getRide(rideId);
    if (existing) {
      callback(existing);
    }

    return () => {
      this.rideListeners.get(rideId)?.delete(callback);
    };
  }

  public notifyRide(rideId: string, rideData: any) {
    const listeners = this.rideListeners.get(rideId);
    if (listeners) {
      listeners.forEach(cb => {
        try { cb(rideData); } catch (e) {}
      });
    }
  }

  public getMessages(rideId: string): any[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(CHAT_STORAGE_KEY_PREFIX + rideId);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  public saveMessage(rideId: string, message: any) {
    if (typeof window === 'undefined') return;
    try {
      const msgs = this.getMessages(rideId);
      msgs.push(message);
      localStorage.setItem(CHAT_STORAGE_KEY_PREFIX + rideId, JSON.stringify(msgs));
      this.broadcast({ type: 'CHAT_MESSAGE', payload: { rideId, message }, timestamp: Date.now() });
      this.notifyMessages(rideId);
    } catch (e) {}
  }

  public subscribeMessages(rideId: string, callback: (messages: any[]) => void): () => void {
    if (!this.messageListeners.has(rideId)) {
      this.messageListeners.set(rideId, new Set());
    }
    this.messageListeners.get(rideId)!.add(callback);
    callback(this.getMessages(rideId));

    return () => {
      this.messageListeners.get(rideId)?.delete(callback);
    };
  }

  public notifyMessages(rideId: string) {
    const msgs = this.getMessages(rideId);
    const listeners = this.messageListeners.get(rideId);
    if (listeners) {
      listeners.forEach(cb => {
        try { cb(msgs); } catch (e) {}
      });
    }
  }

  // --- Real-time Driver Online & GPS Location Tracking Sync ---
  public getActiveDrivers(): DriverData[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(DRIVERS_STORAGE_KEY);
      if (!raw) return [];
      const drivers = JSON.parse(raw) as DriverData[];
      return drivers;
    } catch (e) {
      return [];
    }
  }

  public saveDriver(driver: DriverData) {
    if (typeof window === 'undefined') return;
    try {
      const drivers = this.getActiveDrivers();
      const idx = drivers.findIndex(d => d.id === driver.id);
      if (idx >= 0) {
        drivers[idx] = { ...drivers[idx], ...driver };
      } else {
        drivers.push(driver);
      }
      localStorage.setItem(DRIVERS_STORAGE_KEY, JSON.stringify(drivers));
      this.notifyDrivers();
      this.broadcast({ type: 'DRIVER_ONLINE_UPDATED', payload: driver, timestamp: Date.now() });
    } catch (e) {}
  }

  public updateDriverLocation(driverId: string, location: LocationPoint, heading: number = 0, speed: number = 0) {
    if (typeof window === 'undefined') return;
    try {
      const drivers = this.getActiveDrivers();
      const idx = drivers.findIndex(d => d.id === driverId);
      if (idx >= 0) {
        drivers[idx] = {
          ...drivers[idx],
          currentLocation: location,
          heading,
          speed,
        };
        localStorage.setItem(DRIVERS_STORAGE_KEY, JSON.stringify(drivers));
        this.notifyDrivers();
        this.broadcast({ 
          type: 'DRIVER_ONLINE_UPDATED', 
          payload: drivers[idx], 
          timestamp: Date.now() 
        });
      }
    } catch (e) {}
  }

  public removeDriver(driverId: string) {
    if (typeof window === 'undefined') return;
    try {
      const drivers = this.getActiveDrivers().filter(d => d.id !== driverId);
      localStorage.setItem(DRIVERS_STORAGE_KEY, JSON.stringify(drivers));
      this.notifyDrivers();
      this.broadcast({ type: 'DRIVER_OFFLINE', payload: { id: driverId }, timestamp: Date.now() });
    } catch (e) {}
  }

  public subscribeDrivers(callback: (drivers: DriverData[]) => void): () => void {
    this.driversListeners.add(callback);
    callback(this.getActiveDrivers());
    return () => {
      this.driversListeners.delete(callback);
    };
  }

  public notifyDrivers() {
    const drivers = this.getActiveDrivers();
    this.driversListeners.forEach(cb => {
      try { cb(drivers); } catch (e) {}
    });
  }
}

export const realtimeSyncBus = new RealtimeSyncBus();

export const apiService = {
  /**
   * Check if a user with given phone exists in Cloud Firestore 'users'
   */
  async checkUserExistsByPhone(phone: string): Promise<{ exists: boolean; profile?: UserProfile }> {
    const formattedPhone = formatPhoneNumber(phone);
    const cleanDigits = phone.replace(/[^0-9]/g, '');

    if (isFirebaseConfigured()) {
      try {
        const usersRef = collection(db, 'users');
        // Search by formatted phone (e.g. +59176868110)
        let q = query(usersRef, where('phone', '==', formattedPhone));
        let querySnap = await getDocs(q);

        if (querySnap.empty && cleanDigits.length >= 7) {
          // Try searching by digits if stored differently
          q = query(usersRef, where('phone', '==', cleanDigits));
          querySnap = await getDocs(q);
        }

        if (!querySnap.empty) {
          const docData = querySnap.docs[0].data() as UserProfile;
          return { exists: true, profile: docData };
        }
        return { exists: false };
      } catch (err: any) {
        console.warn('Notice: Firestore user check fallback:', err?.message || err);
        // Fallback: Assume user exists so SMS verification proceeds smoothly
        return { exists: true };
      }
    }

    // Local demo check
    return { exists: true };
  },

  /**
   * Initialize invisible reCAPTCHA verifier for Phone Auth
   */
  setupRecaptcha(containerId: string = 'recaptcha-container'): RecaptchaVerifier | null {
    if (typeof window === 'undefined' || !isFirebaseConfigured()) return null;
    try {
      if ((window as any).recaptchaVerifier) {
        try {
          (window as any).recaptchaVerifier.clear();
        } catch (e) {
          // Ignore cleanup errors
        }
      }
      const recaptchaVerifier = new RecaptchaVerifier(auth, containerId, {
        size: 'invisible',
        callback: () => {
          console.log('reCAPTCHA verificado exitosamente');
        },
        'expired-callback': () => {
          console.warn('reCAPTCHA ha expirado');
        }
      });
      (window as any).recaptchaVerifier = recaptchaVerifier;
      return recaptchaVerifier;
    } catch (err) {
      console.error('Error inicializando RecaptchaVerifier:', err);
      return null;
    }
  },

  /**
   * Send SMS Verification Code to user's phone via Firebase Phone Auth
   */
  async sendSmsVerification(phoneNumber: string, appVerifier: any): Promise<ConfirmationResult | null> {
    const formattedPhone = formatPhoneNumber(phoneNumber);

    if (isFirebaseConfigured()) {
      try {
        const confirmationResult = await signInWithPhoneNumber(auth, formattedPhone, appVerifier);
        return confirmationResult;
      } catch (err: any) {
        console.error('Error enviando SMS con Firebase:', err);
        throw err;
      }
    }

    // Local / Demo Fallback ConfirmationResult mock
    return {
      confirm: async (code: string) => {
        return {
          user: {
            uid: 'usr-sms-demo-' + Date.now(),
            phoneNumber: formattedPhone,
          }
        } as any;
      }
    } as ConfirmationResult;
  },

  /**
   * Confirm SMS verification code & log in or create user profile in Firestore
   */
  async confirmSmsCode(
    confirmationResult: ConfirmationResult, 
    code: string, 
    userMetadata?: { name?: string; role?: UserRole }
  ): Promise<UserProfile> {
    if (isFirebaseConfigured()) {
      try {
        const userCred = await confirmationResult.confirm(code);
        const user = userCred.user;
        const userDocRef = doc(db, 'users', user.uid);
        const userDoc = await getDoc(userDocRef);

        if (userDoc.exists()) {
          return userDoc.data() as UserProfile;
        }

        // New profile creation on first login with SMS
        const newProfile: UserProfile = {
          id: user.uid,
          name: userMetadata?.name || 'Usuario ' + (user.phoneNumber || ''),
          phone: user.phoneNumber || '',
          email: `${user.phoneNumber?.replace(/[^0-9]/g, '') || 'user'}@llamago.bo`,
          rating: null,
          ratingsCount: 0,
          trips: 0,
          role: userMetadata?.role || 'PASSENGER',
        };

        await setDoc(userDocRef, {
          ...newProfile,
          createdAt: serverTimestamp(),
        });

        return newProfile;
      } catch (err: any) {
        console.error('Error al verificar código SMS:', err);
        throw err;
      }
    }

    // Demo fallback
    return {
      id: 'usr-sms-' + Date.now(),
      name: userMetadata?.name || 'Usuario LlamaGO SMS',
      phone: '+591 71234567',
      email: 'demo@llamago.bo',
      rating: null,
      ratingsCount: 0,
      trips: 0,
      role: userMetadata?.role || 'PASSENGER',
    };
  },

  /**
   * Register user with Phone/Email + Password in Firebase Auth & Cloud Firestore
   */
  async registerUser(name: string, phone: string, emailOrPhone: string, pass: string, role: UserRole): Promise<UserProfile> {
    const authIdentifier = formatAuthIdentifier(emailOrPhone || phone);

    if (isFirebaseConfigured()) {
      try {
        const userCred: UserCredential = await createUserWithEmailAndPassword(auth, authIdentifier, pass);
        const uid = userCred.user.uid;

        const profileData: UserProfile = {
          id: uid,
          name: name || 'Usuario LlamaGO',
          phone: phone || '+591 70000000',
          email: authIdentifier,
          rating: null,
          ratingsCount: 0,
          trips: 0,
          role: role,
          motorcycle: role === 'DRIVER' ? 'Honda Wave 110' : undefined,
          plate: role === 'DRIVER' ? 'RBT-' + Math.floor(100 + Math.random() * 900) : undefined,
          verified: role === 'DRIVER' ? true : undefined,
        };

        // Save User Profile to Cloud Firestore collection 'users'
        await setDoc(doc(db, 'users', uid), {
          ...profileData,
          createdAt: serverTimestamp(),
        });

        return profileData;
      } catch (err: any) {
        console.error('Firebase Auth Register Error:', err);
        throw err;
      }
    }

    // Local Fallback
    return {
      id: 'usr-' + Date.now(),
      name,
      phone: phone || '+591 70000000',
      email: authIdentifier,
      rating: null,
      ratingsCount: 0,
      trips: 0,
      role,
      motorcycle: role === 'DRIVER' ? 'Honda Wave 110' : undefined,
      plate: role === 'DRIVER' ? 'RBT-482' : undefined,
      verified: true,
    };
  },

  /**
   * Login user with Phone/Email + Password
   */
  async loginUser(emailOrPhone: string, pass: string): Promise<UserProfile> {
    const authIdentifier = formatAuthIdentifier(emailOrPhone);

    if (isFirebaseConfigured()) {
      try {
        const userCred = await signInWithEmailAndPassword(auth, authIdentifier, pass);
        const uid = userCred.user.uid;

        const userDoc = await getDoc(doc(db, 'users', uid));
        if (userDoc.exists()) {
          return userDoc.data() as UserProfile;
        }
      } catch (err: any) {
        console.error('Firebase Auth Login Error:', err);
        throw err;
      }
    }

    // Local Fallback
    return {
      id: 'usr-demo',
      name: emailOrPhone.split('@')[0] || 'Fernando',
      email: authIdentifier,
      phone: '+591 76543210',
      rating: 4.9,
      trips: 24,
      role: 'PASSENGER',
    };
  },

  /**
   * Google Sign-In (Fastest 1-Tap Login)
   * Retorna el perfil y si es su primer registro (o si le falta ingresar su teléfono o elegir rol)
   */
  async loginWithGoogle(): Promise<{ profile: UserProfile; isFirstTime: boolean }> {
    if (isFirebaseConfigured()) {
      try {
        const cap =
          typeof window !== 'undefined'
            ? (window as unknown as {
                Capacitor?: {
                  isNativePlatform?: () => boolean;
                  Plugins?: {
                    FirebaseAuthentication?: {
                      signInWithGoogle: (opts?: { skipNativeAuth?: boolean }) => Promise<{
                        credential?: { idToken?: string | null; accessToken?: string | null };
                      }>;
                      signOut?: () => Promise<void>;
                    };
                  };
                };
              }).Capacitor
            : undefined;

        let userCred: UserCredential;
        if (cap?.isNativePlatform?.() && cap.Plugins?.FirebaseAuthentication?.signInWithGoogle) {
          try {
            // Limpiar la cuenta previa en Google Play Services para mostrar SIEMPRE el selector de cuentas del teléfono
            if (cap.Plugins.FirebaseAuthentication.signOut) {
              await cap.Plugins.FirebaseAuthentication.signOut().catch(() => {});
            }
            // Selector nativo de cuentas Google del teléfono (1 toque, sin navegador ni contraseña)
            const nativeRes = await cap.Plugins.FirebaseAuthentication.signInWithGoogle({
              skipNativeAuth: true,
            });
            const idToken = nativeRes?.credential?.idToken;
            const accessToken = nativeRes?.credential?.accessToken || undefined;
            if (!idToken) {
              throw new Error('No se recibió el token de Google.');
            }
            const credential = GoogleAuthProvider.credential(idToken, accessToken);
            userCred = await signInWithCredential(auth, credential);
          } catch (nativeErr: unknown) {
            const msg = String(
              (nativeErr as { message?: string })?.message || nativeErr || ''
            ).toLowerCase();
            if (msg.includes('cancel') || msg.includes('12501') || msg.includes('16:')) {
              const cancelErr = new Error('Inicio de sesión cancelado.') as Error & { code?: string };
              cancelErr.code = 'auth/popup-closed-by-user';
              throw cancelErr;
            }
            throw nativeErr;
          }
        } else {
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          userCred = await signInWithPopup(auth, provider);
        }
        const user = userCred.user;

        const userDocRef = doc(db, 'users', user.uid);
        const userDoc = await getDoc(userDocRef);

        if (userDoc.exists()) {
          const profile = userDoc.data() as UserProfile;
          const cleanPhone = (profile.phone || '').replace(/[^0-9]/g, '');
          const hasPhone = Boolean(profile.phone) && cleanPhone.length >= 8 && cleanPhone !== '59170000000';
          // Si el usuario ya seleccionó su rol de forma permanente o ya está registrado con rol y teléfono
          const hasSelectedRole = profile.hasSelectedRole === true || (Boolean(profile.role) && hasPhone);
          const isFirstTime = !hasPhone || !hasSelectedRole;
          
          return { 
            profile: {
              ...profile,
              hasSelectedRole,
            }, 
            isFirstTime 
          };
        }

        const newProfile: UserProfile = {
          id: user.uid,
          name: user.displayName || user.email?.split('@')[0] || 'Usuario LlamaGO',
          email: user.email || '',
          phone: user.phoneNumber || '',
          avatar: user.photoURL || undefined,
          rating: null,
          ratingsCount: 0,
          trips: 0,
          role: 'PASSENGER',
          hasSelectedRole: false,
        };

        await setDoc(userDocRef, {
          ...newProfile,
          hasSelectedRole: false,
          createdAt: serverTimestamp(),
        });

        return { profile: newProfile, isFirstTime: true };
      } catch (err: any) {
        console.error('Google Sign-In Error:', err);
        throw err;
      }
    }

    // Demo Fallback
    return {
      profile: {
        id: 'usr-google-demo',
        name: 'Usuario Google LlamaGO',
        email: 'usuario@gmail.com',
        phone: '',
        rating: null,
        ratingsCount: 0,
        trips: 0,
        role: 'PASSENGER',
        hasSelectedRole: false,
      },
      isFirstTime: true,
    };
  },

  /**
   * Cerrar sesión en Firebase Auth
   */
  async logout(): Promise<void> {
    if (typeof window !== 'undefined') {
      const cap = (window as unknown as {
        Capacitor?: { Plugins?: { FirebaseAuthentication?: { signOut?: () => Promise<void> } } };
      }).Capacitor;
      if (cap?.Plugins?.FirebaseAuthentication?.signOut) {
        await cap.Plugins.FirebaseAuthentication.signOut().catch(() => {});
      }
    }
    if (isFirebaseConfigured()) {
      try {
        await signOut(auth);
      } catch (err) {
        console.warn('Firebase signOut error:', err);
      }
    }
  },

  /**
   * Actualizar número de celular del usuario en Firestore
   */
  async updateUserPhone(userId: string, phone: string): Promise<string> {
    const formatted = formatPhoneNumber(phone);
    if (isFirebaseConfigured() && userId) {
      try {
        await updateDoc(doc(db, 'users', userId), {
          phone: formatted,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Error updating user phone in Firestore:', err);
      }
    }
    return formatted;
  },

  /**
   * Set driver online / offline status in RealtimeSyncBus & Cloud Firestore 'online_drivers' collection
   */
  async setDriverOnlineStatus(
    driverId: string, 
    driverName: string, 
    phone: string, 
    motorcycle: string, 
    plate: string, 
    rating: number | null, 
    location: LocationPoint, 
    isOnline: boolean,
    heading: number = 0,
    speed: number = 0,
    trips: number = 0,
    avatar: string = '',
    vehicleType: VehicleType = 'MOTOTAXI',
    autoClass: 'STANDARD' | 'COMFORT' | 'PREMIUM' = 'STANDARD',
    backgroundPush: boolean = false
  ) {
    let realName = driverName;
    let realPhone = phone;
    let realMotorcycle = motorcycle;
    let realPlate = plate;
    let realRating: number | null = rating;
    let realTrips = trips;
    let realAvatar = avatar;
    let realVehicleType: VehicleType = vehicleType || 'MOTOTAXI';

    // Obtener datos del casillero único del conductor para reflejar calificación real
    if (driverId) {
      try {
        const box = await this.getDriverBox(driverId);
        realRating = box.rating;
        realTrips = box.totalTrips;
        if (box.driverName) realName = box.driverName;
        if (box.vehicleType) realVehicleType = box.vehicleType;
        if (box.motorcycle) realMotorcycle = box.motorcycle;
        if (box.plate) realPlate = box.plate;
      } catch (e) {}
    }

    // Fetch latest genuine profile from Firestore 'users' collection if available
    if (isFirebaseConfigured() && driverId) {
      try {
        const userDoc = await getDoc(doc(db, 'users', driverId));
        if (userDoc.exists()) {
          const uData = userDoc.data();
          if (uData.name) realName = uData.name;
          if (uData.phone) realPhone = uData.phone;
          if (uData.vehicleType) realVehicleType = uData.vehicleType;
          if (uData.motorcycle) realMotorcycle = uData.motorcycle;
          if (uData.plate) realPlate = uData.plate;
          if (typeof uData.rating === 'number' || uData.rating === null) realRating = uData.rating;
          if (typeof uData.trips === 'number') realTrips = uData.trips;
          if (uData.avatar) realAvatar = uData.avatar;
        }
      } catch (err) {
        console.warn('Notice: could not load user profile for driver status:', err);
      }
    }

    const driverData: DriverData = {
      id: driverId,
      name: realName || 'Conductor',
      phone: realPhone,
      rating: realRating,
      trips: realTrips,
      avatar: realAvatar,
      vehicleType: realVehicleType,
      autoClass,
      motorcycle: realMotorcycle,
      plate: realPlate,
      currentLocation: location,
      heading,
      speed,
    };

    if (isOnline) {
      realtimeSyncBus.saveDriver(driverData);
    } else {
      realtimeSyncBus.removeDriver(driverId);
    }

    if (isFirebaseConfigured()) {
      try {
        const driverDocRef = doc(db, 'online_drivers', driverId);
        if (isOnline) {
          await setDoc(driverDocRef, {
            ...driverData,
            clientVer: 999,
            backgroundPush: Boolean(backgroundPush),
            connectedAtMs: Date.now(),
            lastActive: serverTimestamp(),
          });
        } else {
          const { deleteDoc } = await import('firebase/firestore');
          await deleteDoc(driverDocRef);
        }
      } catch (err) {
        console.error('Firestore Driver Online Status Error:', err);
      }
    }
  },

  /**
   * Update real-time GPS coordinates and heading direction of an online driver
   */
  async updateDriverLocation(
    driverId: string,
    location: LocationPoint,
    heading: number = 0,
    speed: number = 0
  ): Promise<boolean> {
    // 1. Broadcast immediately to RealtimeSyncBus for 0ms multi-tab/local reflection
    realtimeSyncBus.updateDriverLocation(driverId, location, heading, speed);

    // 2. Sync to Cloud Firestore if available
    if (isFirebaseConfigured()) {
      try {
        const driverDocRef = doc(db, 'online_drivers', driverId);
        await setDoc(driverDocRef, {
          currentLocation: location,
          heading,
          speed,
          clientVer: 999,
          lastActive: serverTimestamp(),
        }, { merge: true });
        return true;
      } catch {
        return false;
      }
    }
    return true;
  },

  /**
   * Latido: el conductor en línea avisa que sigue conectado aunque no se mueva.
   * No recrea el documento si ya se desconectó.
   */
  async touchDriverPresence(driverId: string) {
    if (!isFirebaseConfigured() || !driverId) return;
    try {
      await updateDoc(doc(db, 'online_drivers', driverId), { clientVer: 999, lastActive: serverTimestamp() });
    } catch {
      // el documento ya no existe: el conductor está desconectado
    }
  },

  /**
   * Listen to real-time online drivers on the Riberalta map (Hybrid SyncBus + Firestore)
   */
  subscribeToOnlineDrivers(callback: (drivers: DriverData[]) => void) {
    // 1. Listen to Local RealtimeSyncBus
    const unsubLocal = realtimeSyncBus.subscribeDrivers((localDrivers) => {
      callback(localDrivers);
    });

    // 2. Listen to Cloud Firestore if configured and merge
    let unsubFirestore = () => {};
    if (isFirebaseConfigured()) {
      try {
        unsubFirestore = onSnapshot(
          collection(db, 'online_drivers'),
          (snapshot) => {
            const nowMs = Date.now();
            const firestoreDrivers = snapshot.docs.filter((docSnap) => {
              // Un conductor sin señal en los últimos 3 min NO aparece en el mapa (evita fantasmas desconectados).
              if (docSnap.metadata.hasPendingWrites) return true;
              const d = docSnap.data();
              const last = d.lastActive;
              const lastMs = typeof last?.toMillis === 'function' ? last.toMillis() : (Number(d.connectedAtMs) || 0);
              return lastMs > 0 && nowMs - lastMs <= DRIVER_PRESENCE_TTL_MS;
            }).map((docSnap) => {
              const data = docSnap.data();
              const lastRaw = data.lastActive;
              const lastMs = typeof lastRaw?.toMillis === 'function' ? lastRaw.toMillis() : (Number(data.connectedAtMs) || 0);
              return {
                id: docSnap.id,
                name: data.name || 'Conductor',
                phone: data.phone || '',
                rating: typeof data.rating === 'number' ? data.rating : null,
                trips: typeof data.trips === 'number' ? data.trips : 0,
                avatar: data.avatar || '',
                vehicleType: (data.vehicleType as VehicleType) || 'MOTOTAXI',
                autoClass: data.autoClass,
                motorcycle: data.motorcycle || '',
                plate: data.plate || '',
                currentLocation: data.currentLocation || { lat: -11.0061, lng: -66.0747 },
                heading: data.heading || 0,
                speed: data.speed || 0,
                lastActiveMs: lastMs,
              } as DriverData;
            });

            // Merge local and firestore drivers so there are no duplicates
            const localDrivers = realtimeSyncBus.getActiveDrivers();
            const driverMap = new Map<string, DriverData>();
            for (const d of localDrivers) driverMap.set(d.id, d);
            for (const d of firestoreDrivers) driverMap.set(d.id, d);

            callback(Array.from(driverMap.values()));
          },
          (err) => {
            console.warn('Firestore online_drivers listener permission error:', err?.message || err);
          }
        );
      } catch (e) {}
    }

    return () => {
      unsubLocal();
      unsubFirestore();
    };
  },



  /**
   * Create a new mototaxi ride request in Cloud Firestore 'active_requests' & RealtimeSyncBus
   */
  async requestRide(
    pickup: LocationPoint, 
    destination: LocationPoint, 
    price: number, 
    passengerId: string, 
    passengerName: string,
    paymentMethod: 'CASH' | 'QR' = 'CASH',
    passengerPhone?: string,
    serviceType: ServiceType = 'MOTOTAXI',
    /** Datos extra del viaje (taxímetro, distancia estimada…) */
    extra: Partial<ActiveTripInfo> = {}
  ): Promise<ActiveTripInfo> {
    const rideId = 'ride-' + Date.now();
    const nowMs = Date.now();
    void enablePush(); // pide permiso de avisos la primera vez (viene de un toque)

    const tripData: ActiveTripInfo = {
      id: rideId,
      pickup,
      destination,
      price,
      distanceKm: 2.4,
      durationMin: 6,
      passengerId,
      passengerName,
      passengerPhone: passengerPhone || '+591 70000000',
      paymentMethod,
      paymentStatus: 'PENDING',
      status: 'SEARCHING_DRIVER',
      serviceType,
      createdAtMs: nowMs,
      ...extra,
    };

    // 1. Guardar y emitir inmediatamente en RealtimeSyncBus (0ms de latencia)
    realtimeSyncBus.saveRide({
      ...tripData,
      status: 'SEARCHING_DRIVER',
      createdAtMs: nowMs,
    });

    // 2. Persistir en la colección 'rides' en Cloud Firestore (100% autorizada y en tiempo real)
    if (isFirebaseConfigured()) {
      try {
        // Evitar pedidos duplicados: cerrar cualquier pedido anterior del mismo pasajero que siga buscando conductor
        try {
          const prevSnap = await getDocs(query(collection(db, 'rides'), where('passengerId', '==', passengerId)));
          const { deleteDoc } = await import('firebase/firestore');
          for (const d of prevSnap.docs) {
            const x = d.data();
            if (x.status === 'SEARCHING_DRIVER' && !x.driverId) {
              await updateDoc(doc(db, 'rides', d.id), {
                status: 'CANCELLED',
                replacedBy: rideId,
                cancelledAtMs: nowMs,
                updatedAt: serverTimestamp(),
              }).catch(() => {});
              await deleteDoc(doc(db, 'active_requests', d.id)).catch(() => {});
            }
          }
        } catch { /* no bloquear el nuevo pedido */ }

        const payload = {
          ...tripData,
          clientVer: 999,
          status: 'SEARCHING_DRIVER',
          createdAtMs: nowMs,
          passengerAliveAtMs: nowMs,
          createdAt: serverTimestamp(),
        };
        // 1. Guardar en 'rides' (colección principal autorizada en Firestore)
        await setDoc(doc(db, 'rides', rideId), payload).catch((err) => {
          console.error('Firestore rides setDoc error:', err);
        });
        // 2. Espejo opcional en 'active_requests'
        setDoc(doc(db, 'active_requests', rideId), payload).catch(() => {});
        pushEvent('ride_new', rideId);
      } catch (err) {
        console.warn('Firestore Request Ride Error:', err);
      }
    }

    return tripData;
  },

  /** Latido del pasajero mientras busca conductor: confirma que sigue en la app esperando. */
  async touchRidePassenger(rideId: string) {
    if (!isFirebaseConfigured() || !rideId) return;
    try {
      await updateDoc(doc(db, 'rides', rideId), { passengerAliveAtMs: Date.now() });
    } catch { /* si el viaje ya se cerró, ignorar */ }
  },

  /**
   * Cancel and AUTODESTROY a ride request completely from Firestore
   * (No deja rastros ni viajes fantasmas en la base de datos)
   */
  async cancelRideRequest(rideId: string) {
    if (!rideId) return;

    // 1. Autodestruir de la memoria local y emitir evento inmediatamente (0ms)
    realtimeSyncBus.removeRide(rideId);

    // 2. Autodestruir físicamente el documento en Cloud Firestore
    if (isFirebaseConfigured()) {
      try {
        const { deleteDoc } = await import('firebase/firestore');
        // El viaje queda como CANCELLED (con su chat) para tener historial; solo se
        // cierra la copia de "pedidos esperando conductor" para que no quede activa.
        await updateDoc(doc(db, 'rides', rideId), {
          status: 'CANCELLED',
          cancelledAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        await deleteDoc(doc(db, 'active_requests', rideId)).catch(() => {});
        pushEvent('ride_update', rideId);
      } catch (err) {
        console.warn('Firestore autodestroy error:', err);
      }
    }
  },

  /**
   * Obtener el casillero único del conductor (persistencia local + Firestore)
   */
  async getDriverBox(driverId: string): Promise<DriverBox> {
    const todayStr = new Date().toISOString().slice(0, 10);
    const localKey = `llamago_driver_box_${driverId}`;
    let box: DriverBox = {
      driverId,
      totalIncome: 0,
      todayIncome: 0,
      todayDate: todayStr,
      totalTrips: 0,
      ratingsCount: 0,
      ratingsSum: 0,
      rating: null,
      trips: [],
      updatedAtMs: Date.now(),
    };

    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(localKey);
        if (raw) {
          box = { ...box, ...JSON.parse(raw) };
        }
      } catch (e) {}
    }

    if (isFirebaseConfigured() && driverId) {
      try {
        const snap = await getDoc(doc(db, 'driver_boxes', driverId));
        if (snap.exists()) {
          const remoteData = snap.data() as Partial<DriverBox>;
          box = {
            ...box,
            ...remoteData,
            trips: remoteData.trips || box.trips || [],
          };
        }
      } catch (err) {
        console.warn('Error fetching driver box from Firestore:', err);
      }
    }

    // Recalcular ingresos y calificación dinámicamente con base en los viajes reales
    if (box.trips && Array.isArray(box.trips)) {
      box.totalTrips = box.trips.length;
      box.totalIncome = box.trips.reduce((acc, t) => acc + (Number(t.price) || 0), 0);
      const todayTrips = box.trips.filter((t) => t.isoDate === todayStr || t.date === 'Hoy');
      box.todayIncome = todayTrips.reduce((acc, t) => acc + (Number(t.price) || 0), 0);
      box.todayDate = todayStr;
      if (box.ratingsCount > 0 && box.ratingsSum > 0) {
        box.rating = Number((box.ratingsSum / box.ratingsCount).toFixed(2));
      } else {
        box.rating = null;
      }
    }

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(localKey, JSON.stringify(box));
      } catch (e) {}
    }

    return box;
  },

  /**
   * Suscribirse en tiempo real al casillero único del conductor
   */
  subscribeToDriverBox(driverId: string, callback: (box: DriverBox) => void): () => void {
    if (!driverId) return () => {};

    // 1. Notificar inmediatamente con el casillero local
    this.getDriverBox(driverId).then(callback).catch(() => {});

    // 2. Suscribirse a cambios en Firestore
    let unsub = () => {};
    if (isFirebaseConfigured()) {
      try {
        unsub = onSnapshot(doc(db, 'driver_boxes', driverId), (snap) => {
          if (snap.exists()) {
            const data = snap.data() as DriverBox;
            const todayStr = new Date().toISOString().slice(0, 10);
            const trips = data.trips || [];
            const todayTrips = trips.filter((t) => t.isoDate === todayStr || t.date === 'Hoy');
            const fullBox: DriverBox = {
              ...data,
              trips,
              totalTrips: trips.length,
              totalIncome: trips.reduce((acc, t) => acc + (Number(t.price) || 0), 0),
              todayIncome: todayTrips.reduce((acc, t) => acc + (Number(t.price) || 0), 0),
              todayDate: todayStr,
              rating: (data.ratingsCount || 0) > 0 ? Number(((data.ratingsSum || 0) / data.ratingsCount).toFixed(2)) : null,
            };
            if (typeof window !== 'undefined') {
              try {
                localStorage.setItem(`llamago_driver_box_${driverId}`, JSON.stringify(fullBox));
              } catch (e) {}
            }
            callback(fullBox);
          }
        }, (err) => {
          console.warn('Firestore driver_boxes notice:', err?.message || err);
        });
      } catch (err) {
        console.warn('Error subscribing to driver box:', err);
      }
    }

    return () => unsub();
  },

  /**
   * Agregar un viaje completado al casillero único del conductor
   */
  async addTripToDriverBox(driverId: string, trip: DriverTripRecord): Promise<DriverBox> {
    const box = await this.getDriverBox(driverId);
    
    // Evitar duplicados
    const existingIndex = box.trips.findIndex((t) => t.id === trip.id);
    if (existingIndex >= 0) {
      box.trips[existingIndex] = { ...box.trips[existingIndex], ...trip };
    } else {
      box.trips.unshift(trip);
    }

    box.totalTrips = box.trips.length;
    box.totalIncome = box.trips.reduce((acc, t) => acc + (Number(t.price) || 0), 0);
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayTrips = box.trips.filter((t) => t.isoDate === todayStr || t.date === 'Hoy');
    box.todayIncome = todayTrips.reduce((acc, t) => acc + (Number(t.price) || 0), 0);
    box.updatedAtMs = Date.now();

    // Guardar en LocalStorage
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`llamago_driver_box_${driverId}`, JSON.stringify(box));
      } catch (e) {}
    }

    // Guardar en Firestore
    if (isFirebaseConfigured() && driverId) {
      try {
        await setDoc(doc(db, 'driver_boxes', driverId), {
          ...box,
          updatedAt: serverTimestamp(),
        }, { merge: true }).catch(() => {});

        // Actualizar contador de viajes en el perfil del usuario
        await updateDoc(doc(db, 'users', driverId), {
          trips: box.totalTrips,
        }).catch(() => {});
      } catch (err) {
        console.warn('Error saving trip to driver box in Firestore:', err);
      }
    }

    return box;
  },

  /**
   * Registrar calificación (estrellas y comentario) otorgada por el pasajero en el casillero del conductor
   */
  async recordRatingInDriverBox(driverId: string, rideId: string, rating: number, comment?: string): Promise<DriverBox> {
    const box = await this.getDriverBox(driverId);

    // Actualizar el viaje en el casillero
    const trip = box.trips.find((t) => t.id === rideId);
    if (trip) {
      trip.rating = rating;
      if (comment) trip.comment = comment;
    }

    if (rating > 0) {
      box.ratingsCount = (box.ratingsCount || 0) + 1;
      box.ratingsSum = (box.ratingsSum || 0) + rating;
      box.rating = Number((box.ratingsSum / box.ratingsCount).toFixed(2));
    }

    box.updatedAtMs = Date.now();

    // Guardar en LocalStorage
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`llamago_driver_box_${driverId}`, JSON.stringify(box));
      } catch (e) {}
    }

    // Guardar en Firestore y actualizar perfil de usuario y conductores en línea
    if (isFirebaseConfigured() && driverId) {
      try {
        await setDoc(doc(db, 'driver_boxes', driverId), {
          ...box,
          updatedAt: serverTimestamp(),
        }, { merge: true }).catch(() => {});

        if (box.rating !== null) {
          await updateDoc(doc(db, 'users', driverId), {
            rating: box.rating,
            ratingsCount: box.ratingsCount,
          }).catch(() => {});

          await updateDoc(doc(db, 'online_drivers', driverId), {
            rating: box.rating,
          }).catch(() => {});
        }
      } catch (err) {
        console.warn('Error recording rating in driver box:', err);
      }
    }

    return box;
  },

  /**
   * Complete trip by driver:
   * Sets status to 'COMPLETED' in both realtimeSyncBus and Firestore rides/{rideId}.
   * Registers the trip in the driver's unique locker (casillero) with earnings.
   * Keeps the ride document with status 'COMPLETED' so the passenger receives it and sees the rating modal!
   */
  async completeDriverTrip(rideId: string, tripSummary: any) {
    if (!rideId) return;

    // 1. Guardar en SyncBus en memoria como COMPLETED inmediatamente
    const existing = realtimeSyncBus.getRide(rideId) || {};
    const completedRide = {
      ...existing,
      id: rideId,
      status: 'COMPLETED',
      completedAtMs: Date.now(),
      price: tripSummary.price || existing.price || 10,
    };
    realtimeSyncBus.saveRide(completedRide);

    // 2. Registrar en el casillero exclusivo del conductor
    if (tripSummary.driverId) {
      await this.addTripToDriverBox(tripSummary.driverId, {
        id: rideId,
        date: 'Hoy',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isoDate: new Date().toISOString().slice(0, 10),
        pickup: tripSummary.pickup || 'Origen',
        destination: tripSummary.destination || 'Destino',
        price: Number(tripSummary.price || 10),
        passengerName: tripSummary.passengerName || 'Pasajero',
        passengerId: tripSummary.passengerId,
        passengerPhone: tripSummary.passengerPhone,
        status: 'COMPLETED',
        completedAtMs: Date.now(),
      });
    }

    // 3. Notificar en Cloud Firestore para que el pasajero reciba status 'COMPLETED'
    if (isFirebaseConfigured()) {
      try {
        await updateDoc(doc(db, 'rides', rideId), {
          status: 'COMPLETED',
          completedAt: serverTimestamp(),
          completedAtMs: Date.now(),
          // Precio final (con taxímetro puede ser distinto al del pedido) y km medidos
          ...(Number.isFinite(Number(tripSummary.price)) ? { price: Number(tripSummary.price) } : {}),
          ...(Number.isFinite(Number(tripSummary.meterKm)) ? { meterKm: Number(tripSummary.meterKm) } : {}),
        }).catch(() => {});
        pushEvent('ride_update', rideId);

        // Cerrar la copia de "pedidos esperando conductor": el viaje ya terminó
        const { deleteDoc } = await import('firebase/firestore');
        await deleteDoc(doc(db, 'active_requests', rideId)).catch(() => {});

        // Respaldar en historial permanente inmutable de seguridad
        await setDoc(doc(db, 'trips_history', rideId), {
          id: rideId,
          ...tripSummary,
          status: 'COMPLETED',
          completedAtMs: Date.now(),
          completedAt: serverTimestamp(),
        }).catch(() => {});
      } catch (err) {
        console.warn('Error completing trip in Firestore:', err);
      }
    }
  },

  /**
   * Complete trip legacy alias
   */
  async finishTripAndArchive(rideId: string, tripSummary: any) {
    await this.completeDriverTrip(rideId, tripSummary);
  },

  /**
   * El pasajero califica el viaje con estrellas y comentario:
   * Actualiza la calificación en el casillero único del conductor.
   * Recalcula el promedio de estrellas real del conductor.
   * Ahora sí limpia el viaje activo de la cola 'rides'.
   */
  async submitPassengerRating(rideId: string, {
    driverId,
    rating,
    comment,
    passengerName,
  }: {
    driverId: string;
    rating: number;
    comment?: string;
    passengerName?: string;
  }) {
    // 1. Actualizar calificación en el casillero del conductor si hubo calificación
    if (driverId && rating > 0) {
      await this.recordRatingInDriverBox(driverId, rideId, rating, comment);
    }

    // 2. Actualizar registro en trips_history
    if (isFirebaseConfigured() && rideId) {
      try {
        await updateDoc(doc(db, 'trips_history', rideId), {
          rating: rating > 0 ? rating : null,
          comment: comment || '',
          ratedAtMs: Date.now(),
        }).catch(() => {});
      } catch (e) {}
    }

    // 3. Limpiar SOLO la caché local y el espejo active_requests (NUNCA sobrescribir rides.status = COMPLETED a CANCELLED)
    if (rideId) {
      realtimeSyncBus.removeRide(rideId);
      if (isFirebaseConfigured()) {
        try {
          const { deleteDoc } = await import('firebase/firestore');
          await deleteDoc(doc(db, 'active_requests', rideId)).catch(() => {});
        } catch { /* ok */ }
      }
    }
  },

  /**
   * Listen to real-time updates for a specific ride (rides collection + bus)
   */
  subscribeToRide(rideId: string, callback: (ride: any) => void) {
    // 1. Suscribirse inmediatamente a RealtimeSyncBus
    const unsubBus = realtimeSyncBus.subscribeRide(rideId, callback);

    // 2. Suscribirse a Firestore en la colección autorizada 'rides'
    let unsubFirestore = () => {};
    if (isFirebaseConfigured()) {
      try {
        unsubFirestore = onSnapshot(
          doc(db, 'rides', rideId),
          (snapshot) => {
            if (snapshot.exists()) {
              const data: any = { id: snapshot.id, ...snapshot.data() };
              // Guard contra lecturas obsoletas de Firestore: si el cliente local ya está en NEGOTIATING o superior,
              // no permitir que un snapshot previo con SEARCHING_DRIVER degrade el estado local
              const currentLocal = realtimeSyncBus.getRide(rideId);
              if (currentLocal && (currentLocal.status === 'NEGOTIATING' || currentLocal.status === 'GOING_TO_PASSENGER') && data.status === 'SEARCHING_DRIVER') {
                return;
              }
              realtimeSyncBus.saveRide(data);
              callback(data);
            } else {
              // Si el documento fue eliminado (autodestruido por cancelación o finalización)
              callback({ id: rideId, status: 'CANCELLED' });
            }
          },
          (err) => {
            console.warn('Firestore rides listener error:', err?.message || err);
          }
        );
      } catch (e) {
        console.warn('Firestore subscribeToRide error:', e);
      }
    }

    return () => {
      unsubBus();
      unsubFirestore();
    };
  },

  /**
   * Listen to pending ride requests for online drivers (Hybrid RealtimeSyncBus + Firestore 'rides' collection)
   */
  subscribeToPendingRides(callback: (rides: any[]) => void, driverVehicleType?: VehicleType) {
    let lastFirestoreRides: any[] = [];

    const notifyCombined = () => {
      const busRides = realtimeSyncBus.getPendingRides();
      const rideMap = new Map<string, any>();

      // 1. Añadir viajes locales del bus
      for (const r of busRides) {
        if (r && r.id) {
          rideMap.set(r.id, r);
        }
      }

      // 2. Añadir y fusionar viajes de Firestore sin disparar eventos recursivos
      for (const r of lastFirestoreRides) {
        if (r && r.id) {
          rideMap.set(r.id, r);
        }
      }

      // 3. Filtrar estrictamente solicitudes buscando conductor, sin chofer asignado, vigentes (< 8 min)
      //    y cuyo pasajero siga activo en la app (< 2.5 min desde su último latido)
      const now = Date.now();
      const validPending = Array.from(rideMap.values()).filter(r => {
        if (r.status !== 'SEARCHING_DRIVER') return false;
        if (r.driverId) return false;
        const timeVal = r.createdAtMs || (typeof r.createdAt?.toMillis === 'function' ? r.createdAt.toMillis() : (r.createdAt?.seconds ? r.createdAt.seconds * 1000 : 0));
        const age = now - (timeVal || 0);
        if (timeVal && age > PENDING_RIDE_MAX_AGE_MS) return false;
        const aliveMs = Number(r.passengerAliveAtMs) || 0;
        if (aliveMs && now - aliveMs > PASSENGER_ALIVE_TTL_MS) return false;

        // Filtrado por categoría de vehículo del conductor si se especificó
        if (driverVehicleType) {
          const reqService = (r.serviceType as ServiceType) || 'MOTOTAXI';
          if (driverVehicleType === 'MOTOCAR') {
            if (reqService !== 'MOTOCAR' && reqService !== 'REMOLCADA') return false;
          } else if (driverVehicleType === 'TAXI_AUTO') {
            if (reqService !== 'TAXI_AUTO') return false;
          } else {
            // MOTOTAXI
            if (reqService !== 'MOTOTAXI' && reqService !== 'REMOLCADA') return false;
          }
        }

        return true;
      }).sort((a, b) => {
        const timeA = a.createdAtMs || (typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : (a.createdAt?.seconds ? a.createdAt.seconds * 1000 : 0));
        const timeB = b.createdAtMs || (typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : (b.createdAt?.seconds ? b.createdAt.seconds * 1000 : 0));
        return timeB - timeA;
      });

      callback(validPending);
    };

    // 1. Suscribirse a RealtimeSyncBus (0ms)
    const unsubBus = realtimeSyncBus.subscribePendingRides(() => {
      notifyCombined();
    });

    // 2. Suscribirse SOLO a los viajes en SEARCHING_DRIVER (ahorra miles de lecturas de Firestore)
    let unsubFirestore = () => {};
    if (isFirebaseConfigured()) {
      try {
        unsubFirestore = onSnapshot(
          query(collection(db, 'rides'), where('status', '==', 'SEARCHING_DRIVER')),
          (snapshot) => {
            lastFirestoreRides = snapshot.docs
              .map(docSnap => ({
                id: docSnap.id,
                ...docSnap.data()
              } as any))
              .filter(r => r.status === 'SEARCHING_DRIVER' && !r.driverId);

            notifyCombined();
          },
          (err) => {
            console.warn('Firestore rides listener notice (usando bus local):', err?.message || err);
            notifyCombined();
          }
        );
      } catch (e) {
        console.warn('Firestore rides query error:', e);
      }
    }

    return () => {
      unsubBus();
      unsubFirestore();
    };
  },

  /**
   * El conductor acepta el viaje al precio que está viendo (estilo inDrive).
   * Es atómico: solo gana el primero, y solo si el precio no cambió mientras tocaba "Aceptar".
   * Pasa directo a GOING_TO_PASSENGER (sin regateo en el chat).
   */
  async acceptRide(
    rideId: string,
    driver: DriverData,
    seenPrice: number,
    /** Km por calle del conductor al pasajero (para el recojo lejano) y dónde estaba al aceptar (para la multa por cancelar). */
    pickup?: { km: number | null; from?: { lat: number; lng: number } | null }
  ): Promise<{ ok: true; price: number; pickupFee: number } | { ok: false; reason: 'TAKEN' | 'PRICE_CHANGED' | 'GONE' | 'EXPIRED' | 'ERROR'; price?: number }> {
    const fee = pickupFee(pickup?.km);
    const pickupFields = {
      pickupKm: pickup?.km ?? null,
      pickupFee: fee,
      ...(pickup?.from ? { driverStart: { lat: pickup.from.lat, lng: pickup.from.lng } } : {}),
    };
    const driverFields = {
      driverId: driver.id,
      driverName: driver.name,
      driverPhone: driver.phone,
      driverRating: driver.rating ?? null,
      vehicleType: driver.vehicleType || 'MOTOTAXI',
      motorcycle: driver.motorcycle || '',
      plate: driver.plate || '',
    };

    if (!isFirebaseConfigured()) {
      const local = realtimeSyncBus.getRide(rideId);
      if (!local) return { ok: false, reason: 'GONE' };
      if (local.status !== 'SEARCHING_DRIVER' || local.driverId) return { ok: false, reason: 'TAKEN' };
      if (Number(local.price) !== Number(seenPrice)) return { ok: false, reason: 'PRICE_CHANGED', price: Number(local.price) };
      const total = Number(seenPrice) + fee;
      realtimeSyncBus.saveRide({ id: rideId, ...driverFields, ...pickupFields, price: total, baseFare: Number(seenPrice), status: 'GOING_TO_PASSENGER', fareAgreed: true, acceptedAtMs: Date.now() });
      return { ok: true, price: total, pickupFee: fee };
    }

    try {
      const rideRef = doc(db, 'rides', rideId);
      const outcome = await runTransaction(db, async (tx) => {
        const snap = await tx.get(rideRef);
        if (!snap.exists()) return { ok: false as const, reason: 'GONE' as const };
        const data: any = snap.data();
        if (data.status !== 'SEARCHING_DRIVER' || data.driverId) return { ok: false as const, reason: 'TAKEN' as const };
        const nowTx = Date.now();
        const createdMs = Number(data.createdAtMs) || 0;
        const aliveMs = Number(data.passengerAliveAtMs) || 0;
        if ((createdMs && nowTx - createdMs > PENDING_RIDE_MAX_AGE_MS) || (aliveMs && nowTx - aliveMs > PASSENGER_ALIVE_TTL_MS)) {
          return { ok: false as const, reason: 'EXPIRED' as const };
        }
        const livePrice = Number(data.price);
        if (livePrice !== Number(seenPrice)) {
          return { ok: false as const, reason: 'PRICE_CHANGED' as const, price: livePrice };
        }
        // El recojo lejano se suma al precio: así todo lo demás (ingresos, historial, pago) ya lo trae sumado.
        const total = livePrice + fee;
        tx.update(rideRef, {
          ...driverFields,
          ...pickupFields,
          price: total,
          baseFare: livePrice,
          status: 'GOING_TO_PASSENGER',
          fareAgreed: true,
          proposedPrice: total,
          acceptedAtMs: Date.now(),
          acceptedAt: serverTimestamp(),
        });
        return { ok: true as const, price: total, pickupFee: fee };
      });

      if (outcome.ok) {
        const mirror = {
          ...driverFields,
          ...pickupFields,
          price: outcome.price,
          status: 'GOING_TO_PASSENGER',
          fareAgreed: true,
          proposedPrice: outcome.price,
          acceptedAt: serverTimestamp(),
        };
        realtimeSyncBus.saveRide({ id: rideId, ...driverFields, ...pickupFields, status: 'GOING_TO_PASSENGER', fareAgreed: true, price: outcome.price, acceptedAtMs: Date.now() });
        await updateDoc(doc(db, 'active_requests', rideId), mirror).catch(() => {});
        pushEvent('ride_update', rideId);
      }
      return outcome;
    } catch (err) {
      console.warn('Firestore Accept Ride Error:', err);
      return { ok: false, reason: 'ERROR' };
    }
  },

  /**
   * El pasajero sube o baja lo que ofrece mientras busca conductor.
   * Solo vale mientras nadie haya aceptado; los conductores lo ven cambiar en vivo.
   */
  async updateRideOffer(rideId: string, price: number): Promise<boolean> {
    const clean = Math.max(MIN_RIDE_OFFER, Math.min(MAX_RIDE_OFFER, Math.round(price)));
    const local = realtimeSyncBus.getRide(rideId);
    if (local && (local.status !== 'SEARCHING_DRIVER' || local.driverId)) return false;
    realtimeSyncBus.saveRide({ id: rideId, price: clean, proposedPrice: clean, priceOfferedBy: 'PASSENGER' });

    if (!isFirebaseConfigured()) return true;
    try {
      const rideRef = doc(db, 'rides', rideId);
      const ok = await runTransaction(db, async (tx) => {
        const snap = await tx.get(rideRef);
        if (!snap.exists()) return false;
        const data: any = snap.data();
        if (data.status !== 'SEARCHING_DRIVER' || data.driverId) return false;
        const prev = Number(data.price) || 0;
        tx.update(rideRef, {
          price: clean,
          proposedPrice: clean,
          priceOfferedBy: 'PASSENGER',
          offerUpdatedAtMs: Date.now(),
          // Primer aumento: guarda el precio original para que los avisos digan "+X Bs de aumento"
          ...(clean > prev && !Number(data.boostStartPrice) ? { boostStartPrice: prev || clean } : {}),
        });
        return true;
      });
      if (ok) {
        await updateDoc(doc(db, 'active_requests', rideId), {
          price: clean,
          proposedPrice: clean,
          priceOfferedBy: 'PASSENGER',
        }).catch(() => {});
      }
      return ok;
    } catch (err) {
      console.warn('Firestore updateRideOffer error:', err);
      return false;
    }
  },

  /**
   * Actualizar vehículo del conductor (categoría, modelo y placa)
   */
  async updateDriverVehicle(driverId: string, vehicleType: VehicleType, motorcycle: string, plate: string) {
    if (!driverId) return;

    // Actualizar casillero local
    const box = await this.getDriverBox(driverId);
    box.vehicleType = vehicleType;
    box.motorcycle = motorcycle;
    box.plate = plate;
    box.updatedAtMs = Date.now();
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`llamago_driver_box_${driverId}`, JSON.stringify(box));
      } catch (e) {}
    }

    if (isFirebaseConfigured()) {
      try {
        await Promise.all([
          updateDoc(doc(db, 'users', driverId), {
            vehicleType,
            motorcycle,
            plate,
          }).catch(() => {}),
          setDoc(doc(db, 'driver_boxes', driverId), {
            vehicleType,
            motorcycle,
            plate,
            updatedAt: serverTimestamp(),
          }, { merge: true }).catch(() => {}),
          updateDoc(doc(db, 'online_drivers', driverId), {
            vehicleType,
            motorcycle,
            plate,
            clientVer: 999,
          }).catch(() => {}),
        ]);
      } catch (err) {
        console.warn('Error updating driver vehicle in Firestore:', err);
      }
    }
  },

  /**
   * Propose a new fare or destination during negotiation
   */
  async proposeRideFare(rideId: string, proposedPrice: number, offeredBy: 'PASSENGER' | 'DRIVER', destinationName?: string) {
    const current = realtimeSyncBus.getRide(rideId) || {};
    const updatePayload: any = {
      ...current,
      id: rideId,
      proposedPrice,
      priceOfferedBy: offeredBy,
      updatedAtMs: Date.now(),
    };
    if (destinationName) {
      updatePayload.destination = {
        ...(current.destination || { lat: -11.0061, lng: -66.0747 }),
        name: destinationName,
      };
    }

    realtimeSyncBus.saveRide(updatePayload);

    if (isFirebaseConfigured()) {
      try {
        const updateData: any = {
          proposedPrice,
          priceOfferedBy: offeredBy,
          updatedAt: serverTimestamp(),
        };
        if (destinationName) {
          updateData['destination.name'] = destinationName;
        }
        await updateDoc(doc(db, 'active_requests', rideId), updateData).catch(() => {});
        await updateDoc(doc(db, 'rides', rideId), updateData).catch(() => {});
      } catch (err) {
        console.warn('Firestore Propose Fare Error:', err);
      }
    }
  },

  /**
   * Update ride destination with real coordinates or custom destination flag
   */
  async updateRideDestination(rideId: string, destination: any) {
    const current = realtimeSyncBus.getRide(rideId) || {};
    const updatePayload: any = {
      ...current,
      id: rideId,
      destination,
      updatedAtMs: Date.now(),
    };
    realtimeSyncBus.saveRide(updatePayload);

    if (isFirebaseConfigured()) {
      try {
        await updateDoc(doc(db, 'active_requests', rideId), {
          destination,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        await updateDoc(doc(db, 'rides', rideId), {
          destination,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      } catch (err) {
        console.warn('Firestore Update Destination Error:', err);
      }
    }
  },

  /**
   * Confirm the negotiated fare and start going to passenger
   */
  async confirmRideFare(rideId: string, finalPrice: number, finalDestination?: string | any) {
    const current = realtimeSyncBus.getRide(rideId) || {};
    let destObj = current.destination;
    if (finalDestination) {
      if (typeof finalDestination === 'object') {
        destObj = finalDestination;
      } else if (typeof finalDestination === 'string') {
        destObj = {
          ...(current.destination || { lat: -11.0061, lng: -66.0747 }),
          name: finalDestination,
        };
      }
    }

    const updatePayload: any = {
      ...current,
      id: rideId,
      price: finalPrice,
      proposedPrice: finalPrice,
      fareAgreed: true,
      status: 'GOING_TO_PASSENGER',
      destination: destObj,
      updatedAtMs: Date.now(),
    };

    realtimeSyncBus.saveRide(updatePayload);

    if (isFirebaseConfigured()) {
      try {
        const updateData: any = {
          price: finalPrice,
          proposedPrice: finalPrice,
          fareAgreed: true,
          status: 'GOING_TO_PASSENGER',
          updatedAt: serverTimestamp(),
        };
        if (destObj) {
          updateData.destination = destObj;
        }
        await updateDoc(doc(db, 'active_requests', rideId), updateData).catch(() => {});
        await updateDoc(doc(db, 'rides', rideId), updateData).catch(() => {});
      } catch (err) {
        console.warn('Firestore Confirm Fare Error:', err);
      }
    }
  },

  /**
   * Cancel negotiation and autodestroy the active request
   */
  async cancelRideNegotiation(rideId: string) {
    await this.cancelRideRequest(rideId);
  },

  /**
   * Release negotiation: driver rejects or passenger wants another driver.
   * Keeps active_requests document alive in 'SEARCHING_DRIVER' status so other drivers can take it.
   */
  async releaseRideNegotiation(rideId: string) {
    const current = realtimeSyncBus.getRide(rideId) || {};
    const updated = {
      ...current,
      id: rideId,
      status: 'SEARCHING_DRIVER',
      driverId: null,
      driverName: null,
      driverPhone: null,
      driverRating: null,
      motorcycle: null,
      plate: null,
      updatedAtMs: Date.now(),
    };
    realtimeSyncBus.saveRide(updated);

    if (isFirebaseConfigured()) {
      try {
        const updateData: any = {
          status: 'SEARCHING_DRIVER',
          driverId: null,
          driverName: null,
          driverPhone: null,
          driverRating: null,
          motorcycle: null,
          plate: null,
          updatedAt: serverTimestamp(),
        };
        await updateDoc(doc(db, 'active_requests', rideId), updateData).catch(() => {});
        await updateDoc(doc(db, 'rides', rideId), updateData).catch(() => {});
      } catch (err) {
        console.warn('Firestore releaseRideNegotiation error:', err);
      }
    }
  },

  /**
   * Update ride status (GOING_TO_PASSENGER -> TRIP_STARTED -> COMPLETED)
   */
  /** Taxímetro: el conductor manda los km medidos y el precio que marcan (el pasajero lo ve en vivo). */
  async updateRideMeter(rideId: string, km: number, price: number) {
    if (!rideId || !isFirebaseConfigured()) return;
    const meterKm = Math.round(km * 1000) / 1000;
    const existing = realtimeSyncBus.getRide(rideId);
    if (existing) realtimeSyncBus.saveRide({ ...existing, meterKm, price });
    await updateDoc(doc(db, 'rides', rideId), { meterKm, price, meterUpdatedAtMs: Date.now() }).catch(() => {});
  },

  /** El conductor apretó "Iniciar viaje" sin querer: el viaje vuelve a "yendo por el pasajero". */
  async undoTripStart(rideId: string) {
    const current = realtimeSyncBus.getRide(rideId) || {};
    realtimeSyncBus.saveRide({ ...current, id: rideId, status: 'GOING_TO_PASSENGER', updatedAtMs: Date.now() });
    if (!isFirebaseConfigured()) return;
    const patch = { status: 'GOING_TO_PASSENGER', updatedAt: serverTimestamp() };
    await updateDoc(doc(db, 'active_requests', rideId), patch).catch(() => {});
    await updateDoc(doc(db, 'rides', rideId), { ...patch, tripStartedAtMs: deleteField() }).catch(() => {});
    pushEvent('ride_update', rideId);
  },

  async updateRideStatus(rideId: string, status: string) {
    const current = realtimeSyncBus.getRide(rideId) || {};
    const updated = {
      ...current,
      id: rideId,
      status,
      updatedAtMs: Date.now(),
    };
    realtimeSyncBus.saveRide(updated);

    if (isFirebaseConfigured()) {
      try {
        await updateDoc(doc(db, 'active_requests', rideId), {
          status,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        await updateDoc(doc(db, 'rides', rideId), {
          status,
          // el servidor usa esta hora para saber que el viaje ya empezó (después de eso no hay multa por cancelar)
          ...(status === 'TRIP_STARTED' ? { tripStartedAtMs: Date.now() } : {}),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        pushEvent('ride_update', rideId);
      } catch (err) {
        console.warn('Firestore Update Ride Status Error:', err);
      }
    }
  },

  /**
   * Send real-time chat message inside ride (0ms latency, zero duplicate guarantee)
   */
  async sendMessage(rideId: string, senderRole: 'PASSENGER' | 'DRIVER', text: string) {
    const nowMs = Date.now();
    let msgId = 'msg-' + nowMs + '-' + Math.random().toString(36).substring(2, 7);
    let msgDocRef: any = null;

    if (isFirebaseConfigured()) {
      try {
        // Pre-generar la referencia en Firestore para que el ID local del bus y de Firestore sean exactamente idénticos
        msgDocRef = doc(collection(db, 'rides', rideId, 'messages'));
        msgId = msgDocRef.id;
      } catch (e) {}
    }

    const msg = {
      id: msgId,
      sender: senderRole,
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      createdAtMs: nowMs,
    };

    // 1. Guardar y emitir inmediatamente por el bus local (0ms)
    realtimeSyncBus.saveMessage(rideId, msg);

    // 2. Persistir en Firestore con el mismo ID de documento
    if (isFirebaseConfigured() && msgDocRef) {
      setDoc(msgDocRef, {
        sender: senderRole,
        text,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      }).then(() => pushEvent('ride_chat', rideId, msgId)).catch((err) => {
        console.warn('Firestore setDoc chat error:', err?.message || err);
      });
    }
    return msg;
  },

  /** Llama a una ruta de seguridad del servidor con el token de la sesión. */
  async callSafetyApi(path: 'report' | 'sos', payload: Record<string, unknown>): Promise<{ ok: boolean; already?: boolean; error?: string }> {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return { ok: false, error: 'Vuelve a iniciar sesión para continuar.' };
      const res = await fetch(`/api/safety/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) return { ok: false, error: json.error || 'No se pudo enviar. Intenta otra vez.' };
      return { ok: true, already: !!json.already };
    } catch {
      return { ok: false, error: 'Sin conexión. Intenta otra vez.' };
    }
  },

  /** Reporta el chat de un viaje (el servidor guarda la conversación completa como prueba). */
  reportChat(rideId: string, reason: string, note: string) {
    return this.callSafetyApi('report', { rideId, reason, note });
  },

  /** Alerta SOS del pasajero durante el viaje. */
  sendSos(rideId: string, position: { lat: number; lng: number } | null) {
    return this.callSafetyApi('sos', { rideId, lat: position?.lat, lng: position?.lng });
  },

  /**
   * Listen to real-time chat messages for a ride (merged 0ms local bus + Firestore with semantic deduplication)
   */
  subscribeToMessages(rideId: string, callback: (messages: any[]) => void) {
    const messageMap = new Map<string, any>();

    const emitMerged = (freshList: any[] = []) => {
      for (const m of freshList) {
        if (!m || !m.text) continue;
        const cleanText = m.text.trim();
        const timeBucket = Math.floor((m.createdAtMs || Date.now()) / 2000);
        const semanticKey = `${m.sender}-${cleanText}-${timeBucket}`;

        // 1. Si coincide por ID exacto, actualizar
        if (m.id && messageMap.has(m.id)) {
          messageMap.set(m.id, { ...messageMap.get(m.id), ...m });
        } else {
          // 2. Verificar deduplicación semántica (mismo remitente, mismo texto en ventana de 2 segundos)
          let duplicateExistingId: string | null = null;
          for (const [existingId, existingMsg] of messageMap.entries()) {
            const existingTimeBucket = Math.floor((existingMsg.createdAtMs || Date.now()) / 2000);
            const existingSemantic = `${existingMsg.sender}-${existingMsg.text?.trim()}-${existingTimeBucket}`;
            if (existingSemantic === semanticKey) {
              duplicateExistingId = existingId;
              break;
            }
          }

          if (duplicateExistingId) {
            // Reemplazar la entrada existente con la versión más reciente/oficial
            const existingMsg = messageMap.get(duplicateExistingId);
            messageMap.delete(duplicateExistingId);
            const finalId = m.id || duplicateExistingId;
            messageMap.set(finalId, { ...existingMsg, ...m, id: finalId });
          } else {
            messageMap.set(m.id || semanticKey, m);
          }
        }
      }

      const sorted = Array.from(messageMap.values()).sort((a, b) => {
        const tA = a.createdAtMs || 0;
        const tB = b.createdAtMs || 0;
        return tA - tB;
      });
      callback(sorted);
    };

    // 1. Bus local (0ms de latencia para ver el mensaje inmediatamente)
    const unsubBus = realtimeSyncBus.subscribeMessages(rideId, (busMsgs) => {
      emitMerged(busMsgs);
    });

    // 2. Firestore en tiempo real ordenado por createdAtMs
    let unsubFirestore = () => {};
    if (isFirebaseConfigured()) {
      try {
        const q = query(collection(db, 'rides', rideId, 'messages'), orderBy('createdAtMs', 'asc'));
        unsubFirestore = onSnapshot(
          q,
          (snapshot) => {
            const fsMsgs = snapshot.docs.map((docSnap) => {
              const data = docSnap.data();
              const timeStr = data.createdAt?.toDate?.()?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                || (data.createdAtMs ? new Date(data.createdAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ahora');
              return {
                id: docSnap.id,
                ...data,
                time: timeStr,
              };
            });
            emitMerged(fsMsgs);
          },
          (err) => {
            console.warn('Firestore messages onSnapshot warning:', err?.message || err);
          }
        );
      } catch (e) {
        console.warn('Firestore chat query error:', e);
      }
    }

    return () => {
      unsubBus();
      unsubFirestore();
    };
  },

  /**
   * Lee el saldo real de la billetera desde Cloud Firestore.
   * El saldo SOLO lo acredita el servidor al aprobar una recarga (webhook de
   * Telegram); el cliente nunca escribe un saldo de recarga. Devuelve null si
   * no se pudo leer.
   */
  async fetchWalletBalance(driverId: string): Promise<number | null> {
    if (!isFirebaseConfigured() || !driverId) return null;
    try {
      const snap = await getDoc(doc(db, 'users', driverId));
      if (!snap.exists()) return null;
      const value = Number(snap.data()?.walletBalance);
      return Number.isFinite(value) ? value : null;
    } catch (err) {
      console.error('Firestore fetchWalletBalance Error:', err);
      return null;
    }
  },

  /**
   * Enviar solicitud de recarga con comprobante al bot administrador de Telegram
   */
  async submitRechargeRequest(payload: {
    receipt: File | Blob;
    driverId: string;
    driverName: string;
    driverPhone: string;
    vehicle: string;
    amount: number;
    currentBalance?: number;
  }): Promise<{ ok: boolean; rechargeId?: string; error?: string }> {
    try {
      const formData = new FormData();
      formData.append('receipt', payload.receipt);
      formData.append('driverId', payload.driverId);
      formData.append('driverName', payload.driverName);
      formData.append('driverPhone', payload.driverPhone);
      formData.append('vehicle', payload.vehicle);
      formData.append('amount', String(payload.amount));

      const res = await fetch('/api/wallet/request-topup', {
        method: 'POST',
        body: formData,
      });

      return await res.json();
    } catch (e: any) {
      console.error('Error submitting recharge request:', e);
      return { ok: false, error: e?.message || 'Error de conexión' };
    }
  },

  /**
   * Escuchar en tiempo real la aprobación o rechazo de una recarga
   */
  subscribeToRecharge(rechargeId: string, callback: (recharge: any) => void): () => void {
    if (!rechargeId || !isFirebaseConfigured()) return () => {};

    try {
      return onSnapshot(
        doc(db, 'wallet_recharges', rechargeId),
        (snapshot) => {
          if (snapshot.exists()) {
            callback({ id: snapshot.id, ...snapshot.data() });
          }
        },
        (err) => {
          console.warn('Firestore wallet_recharges notice:', err?.message || err);
        }
      );
    } catch (e) {
      console.warn('Error subscribing to recharge:', e);
      return () => {};
    }
  },

  /**
   * Update arbitrary user profile fields in Cloud Firestore
   */
  async updateUserProfileFirestore(userId: string, data: Partial<UserProfile>) {
    if (isFirebaseConfigured() && userId) {
      try {
        await setDoc(doc(db, 'users', userId), {
          ...data,
          updatedAt: serverTimestamp(),
        }, { merge: true });
      } catch (err) {
        console.error('Firestore updateUserProfileFirestore Error:', err);
      }
    }
  },

  /**
   * Mark driver onboarding tutorial as completed in Cloud Firestore
   */
  async setDriverTutorialCompleted(driverId: string) {
    if (isFirebaseConfigured() && driverId) {
      try {
        await setDoc(doc(db, 'users', driverId), {
          hasCompletedDriverTutorial: true,
          updatedAt: serverTimestamp(),
        }, { merge: true });
      } catch (err) {
        console.error('Firestore setDriverTutorialCompleted Error:', err);
      }
    }
  },

  /**
   * Deduct 1 BOB trip commission from driver balance in Cloud Firestore
   */
  async deductTripCommission(driverId: string, currentBalance: number = 0, commissionFee: number = 1.0): Promise<number> {
    let newBalance = Math.max(0, (currentBalance || 0) - commissionFee);
    if (isFirebaseConfigured() && driverId) {
      try {
        // Transacción: parte del saldo REAL del servidor, así una recarga aprobada
        // mientras termina el viaje no se pierde por usar un valor local viejo.
        const ref = doc(db, 'users', driverId);
        newBalance = await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          const raw = snap.exists() ? snap.data()?.walletBalance : undefined;
          const serverBalance = typeof raw === 'number' ? raw : (currentBalance || 0);
          const next = Math.max(0, serverBalance - commissionFee);
          tx.set(ref, { walletBalance: next, updatedAt: serverTimestamp() }, { merge: true });
          return next;
        });
      } catch (err) {
        console.error('Firestore deductTripCommission Error:', err);
      }
    }
    return newBalance;
  },

  /**
   * Decrement gift free trips remaining for a driver in Cloud Firestore
   */
  async decrementDriverFreeTrips(driverId: string, currentFreeTrips: number = 0): Promise<number> {
    let newRemaining = Math.max(0, (currentFreeTrips || 0) - 1);
    if (isFirebaseConfigured() && driverId) {
      try {
        const ref = doc(db, 'users', driverId);
        newRemaining = await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          const raw = snap.exists() ? snap.data()?.freeTripsRemaining : undefined;
          const serverRemaining = typeof raw === 'number' ? raw : (currentFreeTrips || 0);
          const next = Math.max(0, serverRemaining - 1);
          tx.set(ref, { freeTripsRemaining: next, updatedAt: serverTimestamp() }, { merge: true });
          return next;
        });
      } catch (err) {
        console.error('Firestore decrementDriverFreeTrips Error:', err);
      }
    }
    return newRemaining;
  },

  /**
   * Driver marks QR payment as confirmed and updates ride status in Cloud Firestore & RealtimeSyncBus
   */
  async confirmRideQrPayment(rideId: string) {
    const current = realtimeSyncBus.getRide(rideId) || {};
    realtimeSyncBus.saveRide({
      ...current,
      id: rideId,
      paymentStatus: 'CONFIRMED',
    });

    if (isFirebaseConfigured() && rideId) {
      try {
        await updateDoc(doc(db, 'rides', rideId), {
          paymentStatus: 'CONFIRMED',
          paymentConfirmedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Firestore confirmRideQrPayment Error:', err);
      }
    }
  },

  /**
   * Passenger indicates they sent the QR payment and is waiting for driver approval
   */
  async submitRideQrPayment(rideId: string) {
    const current = realtimeSyncBus.getRide(rideId) || {};
    realtimeSyncBus.saveRide({
      ...current,
      id: rideId,
      paymentStatus: 'WAITING_DRIVER_CONFIRM',
    });

    if (isFirebaseConfigured() && rideId) {
      try {
        await updateDoc(doc(db, 'rides', rideId), {
          paymentStatus: 'WAITING_DRIVER_CONFIRM',
          paymentSentAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Firestore submitRideQrPayment Error:', err);
      }
    }
  },

  /**
   * Fetch terminal departures or seed initial real departures
   */
  async getOrSeedTerminalDepartures(): Promise<TerminalDeparture[]> {
    const defaultDepartures: TerminalDeparture[] = [
      {
        id: 'dep-rib-gua-0800',
        route: 'Riberalta ➔ Guayaramerín',
        time: '08:00 AM',
        date: 'Hoy',
        vehicleType: 'TOYOTA_NOAH',
        vehicleModel: 'Toyota Noah (A/C - 7 Asientos)',
        plate: 'RBT-4821',
        driverName: 'Don Mario Justiniano',
        driverPhone: '+591 74512389',
        driverRating: 4.9,
        pricePerSeat: 35.00,
        totalSeats: 7,
        occupiedSeats: [2, 4],
      },
      {
        id: 'dep-rib-gua-1000',
        route: 'Riberalta ➔ Guayaramerín',
        time: '10:00 AM',
        date: 'Hoy',
        vehicleType: 'TOYOTA_IPSUM',
        vehicleModel: 'Toyota Ipsum (A/C - 6 Asientos)',
        plate: 'RBT-3190',
        driverName: 'Carlos Suarez',
        driverPhone: '+591 73298102',
        driverRating: 4.7,
        pricePerSeat: 35.00,
        totalSeats: 6,
        occupiedSeats: [1],
      },
      {
        id: 'dep-rib-gua-1200',
        route: 'Riberalta ➔ Guayaramerín',
        time: '12:00 PM',
        date: 'Hoy',
        vehicleType: 'TOYOTA_NOAH',
        vehicleModel: 'Toyota Noah (A/C - 7 Asientos)',
        plate: 'RBT-2105',
        driverName: 'Oscar Vaca',
        driverPhone: '+591 77891234',
        driverRating: 4.8,
        pricePerSeat: 35.00,
        totalSeats: 7,
        occupiedSeats: [1, 2, 5],
      },
      {
        id: 'dep-rib-gua-1430',
        route: 'Riberalta ➔ Guayaramerín',
        time: '02:30 PM',
        date: 'Hoy',
        vehicleType: 'TOYOTA_IPSUM',
        vehicleModel: 'Toyota Ipsum (A/C - 6 Asientos)',
        plate: 'RBT-5542',
        driverName: 'Roberto Pinto',
        driverPhone: '+591 72345678',
        driverRating: 4.9,
        pricePerSeat: 35.00,
        totalSeats: 6,
        occupiedSeats: [],
      },
      {
        id: 'dep-rib-gua-1700',
        route: 'Riberalta ➔ Guayaramerín',
        time: '05:00 PM',
        date: 'Hoy',
        vehicleType: 'TOYOTA_NOAH',
        vehicleModel: 'Toyota Noah (A/C - 7 Asientos)',
        plate: 'RBT-9011',
        driverName: 'Jorge Mercado',
        driverPhone: '+591 75678901',
        driverRating: 5.0,
        pricePerSeat: 35.00,
        totalSeats: 7,
        occupiedSeats: [3],
      },
    ];

    if (isFirebaseConfigured()) {
      try {
        const departuresRef = collection(db, 'terminal_departures');
        const snap = await getDocs(departuresRef);

        if (!snap.empty) {
          return snap.docs.map((docSnap) => ({
            id: docSnap.id,
            ...docSnap.data(),
          })) as TerminalDeparture[];
        }

        // Seed initial departures to Cloud Firestore
        for (const dep of defaultDepartures) {
          try {
            await setDoc(doc(db, 'terminal_departures', dep.id), {
              ...dep,
              createdAt: serverTimestamp(),
            });
          } catch (e) {
            console.warn('Could not seed departure doc due to rules:', e);
          }
        }
        return defaultDepartures;
      } catch (err) {
        console.warn('Firestore terminal_departures query error:', err);
        return defaultDepartures;
      }
    }

    return defaultDepartures;
  },

  /**
   * Book seat for a Noah / Ipsum trip to Guayaramerín in Cloud Firestore
   */
  async bookTerminalSeat(
    departure: TerminalDeparture, 
    seatNumber: number, 
    user: UserProfile
  ): Promise<TerminalBooking> {
    const bookingId = 'book-' + Date.now();
    const newBooking: TerminalBooking = {
      id: bookingId,
      departureId: departure.id,
      passengerId: user.id,
      passengerName: user.name,
      passengerPhone: user.phone,
      seatNumber,
      route: departure.route,
      time: departure.time,
      date: departure.date,
      vehicleModel: departure.vehicleModel,
      plate: departure.plate,
      driverName: departure.driverName,
      driverPhone: departure.driverPhone,
      price: departure.pricePerSeat,
      status: 'CONFIRMED',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    if (isFirebaseConfigured()) {
      try {
        // Save booking in Firestore
        await setDoc(doc(db, 'terminal_bookings', bookingId), {
          ...newBooking,
          createdAt: serverTimestamp(),
        });

        // Update occupied seats array in departure doc
        const updatedOccupied = [...departure.occupiedSeats, seatNumber];
        await updateDoc(doc(db, 'terminal_departures', departure.id), {
          occupiedSeats: updatedOccupied,
          updatedAt: serverTimestamp(),
        });
      } catch (err: any) {
        console.warn('Firestore bookTerminalSeat notice:', err?.message || err);
      }
    }

    return newBooking;
  },

  /**
   * Listen to real-time seat bookings for a user
   */
  subscribeToUserBookings(userId: string, callback: (bookings: TerminalBooking[]) => void) {
    if (isFirebaseConfigured() && userId) {
      try {
        const q = query(collection(db, 'terminal_bookings'), where('passengerId', '==', userId));
        return onSnapshot(
          q,
          (snapshot) => {
            const bookings = snapshot.docs.map(docSnap => ({
              id: docSnap.id,
              ...docSnap.data()
            })) as TerminalBooking[];
            callback(bookings);
          },
          (err) => {
            console.warn('Firestore terminal_bookings listener notice:', err?.message || err);
            callback([]);
          }
        );
      } catch (e) {
        console.warn('Error setting up terminal_bookings listener:', e);
        callback([]);
      }
    }
    callback([]);
    return () => {};
  },

  /**
   * Request private door-to-door car trip to Guayaramerín
   */
  async requestExpresoRide(
    user: UserProfile, 
    pickupAddress: string, 
    destinationAddress: string, 
    departureDate: string, 
    departureTime: string
  ): Promise<TerminalExpreso> {
    const expresoId = 'exp-' + Date.now();
    const newExpreso: TerminalExpreso = {
      id: expresoId,
      passengerId: user.id,
      passengerName: user.name,
      passengerPhone: user.phone,
      pickupAddress: pickupAddress || 'Domicilio en Riberalta',
      destinationAddress: destinationAddress || 'Guayaramerín Centro',
      departureDate: departureDate || 'Hoy',
      departureTime: departureTime || 'Ahora',
      vehicleType: 'TOYOTA_NOAH',
      price: 250.00,
      status: 'ACCEPTED',
      driverName: 'Don Grover Soliz (Auto Expreso A/C)',
      driverPhone: '+591 71298456',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    if (isFirebaseConfigured()) {
      try {
        await setDoc(doc(db, 'terminal_expresos', expresoId), {
          ...newExpreso,
          createdAt: serverTimestamp(),
        });
      } catch (err: any) {
        console.warn('Firestore requestExpresoRide notice:', err?.message || err);
      }
    }

    return newExpreso;
  },

  /**
   * Send package encomienda Riberalta ↔ Guayaramerín
   */
  async sendEncomienda(
    user: UserProfile,
    recipientName: string,
    recipientPhone: string,
    packageDescription: string,
    origin: string,
    destination: string,
    deliveryAddress: string
  ): Promise<TerminalEncomienda> {
    const trackingCode = 'ENC-' + Math.floor(1000 + Math.random() * 9000);
    const encomiendaId = 'enc-' + Date.now();

    const newEncomienda: TerminalEncomienda = {
      id: encomiendaId,
      trackingCode,
      senderId: user.id,
      senderName: user.name,
      senderPhone: user.phone,
      recipientName: recipientName || 'Destinatario',
      recipientPhone: recipientPhone || '+591 70000000',
      packageDescription: packageDescription || 'Paquete / Sobre',
      origin: origin || 'Riberalta',
      destination: destination || 'Guayaramerín',
      deliveryAddress: deliveryAddress || 'Terminal Guayaramerín',
      price: 20.00,
      status: 'EN_TRANSITO',
      driverName: 'Chofer Juan Carlos (Noah RBT-3912)',
      driverPhone: '+591 71123456',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    if (isFirebaseConfigured()) {
      try {
        await setDoc(doc(db, 'terminal_encomiendas', encomiendaId), {
          ...newEncomienda,
          createdAt: serverTimestamp(),
        });
      } catch (err: any) {
        console.warn('Firestore sendEncomienda notice:', err?.message || err);
      }
    }

    return newEncomienda;
  },

  /**
   * Listen to real-time encomiendas for user
   */
  subscribeToEncomiendas(userId: string, callback: (encomiendas: TerminalEncomienda[]) => void) {
    if (isFirebaseConfigured() && userId) {
      try {
        const q = query(collection(db, 'terminal_encomiendas'), where('senderName', '==', userId));
        return onSnapshot(
          q,
          (snapshot) => {
            const encs = snapshot.docs.map(docSnap => ({
              id: docSnap.id,
              ...docSnap.data()
            })) as TerminalEncomienda[];
            callback(encs);
          },
          (err) => {
            console.warn('Firestore terminal_encomiendas listener notice:', err?.message || err);
            callback([]);
          }
        );
      } catch (e) {
        console.warn('Error setting up terminal_encomiendas listener:', e);
        callback([]);
      }
    }
    callback([]);
    return () => {};
  },
};
