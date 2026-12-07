import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { DATA_EPOCH } from '@/lib/appVersion';
import { regionAt, DEFAULT_REGION, type RegionId } from '@/lib/regions';
import { DriverData, ChatMessage, TripHistoryItem, INITIAL_TRIPS, RIBERALTA_CENTER, VehicleType } from '@/services/mockData';

export type { VehicleType };

export type UserRole = 'PASSENGER' | 'DRIVER';
export type AppView = 'SPLASH' | 'LOGIN' | 'REGISTER' | 'ROLE_SELECTION' | 'MAIN_APP';
export type PassengerRideState = 
  | 'IDLE' 
  | 'LOCATION_LOADING' 
  | 'LOCATION_READY' 
  | 'SELECTING_DESTINATION' 
  | 'CONFIRMING'
  | 'SEARCHING_DRIVER' 
  | 'NEGOTIATING'
  | 'DRIVER_FOUND' 
  | 'TRIP_STARTED' 
  | 'TRIP_COMPLETED';

export type DriverRideState = 
  | 'OFFLINE' 
  | 'ONLINE' 
  | 'RIDE_REQUEST' 
  | 'NEGOTIATING'
  | 'GOING_TO_PASSENGER' 
  | 'TRIP_STARTED' 
  | 'TRIP_COMPLETED';

export type LocationPoint = {
  lat: number;
  lng: number;
  name?: string;
  address?: string;
  heading?: number;
  speed?: number;
  isCustom?: boolean;
  id?: string;
};

export type UserProfile = {
  id: string;
  name: string;
  phone: string;
  email: string;
  avatar?: string;
  rating?: number | null;
  ratingsCount?: number;
  trips: number;
  role: UserRole;
  // Driver specific
  vehicleType?: VehicleType;
  motorcycle?: string;
  plate?: string;
  verified?: boolean;
  walletBalance?: number; // Balance in BOB (e.g. 10.00, 20.00, 50.00 BOB)
  deliveryPayoutQr?: string; // QR personal de vigencia larga solo para recibir pagos de delivery
  accountNumber?: string; // Digital Card Account No (e.g. RBT-4820-9182)
  hasCompletedDriverTutorial?: boolean;
  freeTripsRemaining?: number; // 5 viajes de regalo sin comisión en su primera bienvenida
  hasSelectedRole?: boolean; // True si ya seleccionó su rol de manera permanente
};

export type ServiceType = 'MOTOTAXI' | 'MOTOCAR' | 'TAXI_AUTO' | 'REMOLCADA';
export type PaymentMethodType = 'CASH' | 'QR';
export type PaymentStatusType = 'PENDING' | 'WAITING_DRIVER_CONFIRM' | 'CONFIRMED';

export interface PendingRechargeState {
  id: string;
  amount: number;
  submittedAtMs: number;
}

export interface WalletNotificationItem {
  id: string;
  title: string;
  message: string;
  amount: number;
  newBalance: number;
  date: string;
  time: string;
  rechargeId: string;
  read: boolean;
  status: 'APPROVED' | 'REJECTED';
}

export interface ActiveTripInfo {
  id: string;
  pickup: LocationPoint;
  destination: LocationPoint;
  price: number;
  proposedPrice?: number;
  priceOfferedBy?: 'PASSENGER' | 'DRIVER';
  fareAgreed?: boolean;
  /** Categoría del auto pedida (Santa Cruz): ECO / STANDARD / FAST / COMFORT / PREMIUM */
  tier?: string;
  distanceKm: number;
  durationMin: number;
  driver?: DriverData;
  passengerId?: string;
  passengerName?: string;
  passengerPhone?: string;
  passengerRating?: number;
  serviceType?: ServiceType;
  paymentMethod?: PaymentMethodType;
  paymentStatus?: PaymentStatusType;
  status?: string;
  /** Taxímetro (destino sin punto en el mapa): tarifa guardada al pedir */
  meter?: { start: number; perKm: number; min: number; surge: number };
  /** Km medidos por el GPS del conductor desde que empezó el viaje */
  meterKm?: number;
  /** Hora en que el pasajero pidió (para las oleadas de aviso) */
  createdAtMs?: number;
  /** Solo en el teléfono del conductor: qué tan cerca está del pasajero al recibir la solicitud */
  dispatch?: { km: number | null; tier: 'golden' | 'near' | 'normal'; eta: number | null };
}

export interface TerminalDeparture {
  id: string;
  route: string;
  time: string;
  date: string;
  vehicleType: 'TOYOTA_NOAH' | 'TOYOTA_IPSUM';
  vehicleModel: string;
  plate: string;
  driverName: string;
  driverPhone: string;
  driverRating: number;
  pricePerSeat: number;
  totalSeats: number;
  occupiedSeats: number[];
}

export interface TerminalBooking {
  id: string;
  departureId: string;
  passengerId: string;
  passengerName: string;
  passengerPhone: string;
  seatNumber: number;
  route: string;
  time: string;
  date: string;
  vehicleModel: string;
  plate: string;
  driverName: string;
  driverPhone: string;
  price: number;
  status: 'CONFIRMED' | 'CANCELLED';
  createdAt: string;
}

export interface TerminalExpreso {
  id: string;
  passengerId: string;
  passengerName: string;
  passengerPhone: string;
  pickupAddress: string;
  destinationAddress: string;
  departureDate: string;
  departureTime: string;
  vehicleType: 'TOYOTA_NOAH' | 'TOYOTA_IPSUM';
  price: number;
  status: 'PENDING' | 'ACCEPTED' | 'COMPLETED';
  driverName?: string;
  driverPhone?: string;
  createdAt: string;
}

export interface TerminalEncomienda {
  id: string;
  trackingCode: string;
  senderId?: string;
  senderName: string;
  senderPhone: string;
  recipientName: string;
  recipientPhone: string;
  packageDescription: string;
  origin: string;
  destination: string;
  deliveryAddress: string;
  price: number;
  status: 'EN_TERMINAL' | 'EN_TRANSITO' | 'ENTREGADO';
  driverName?: string;
  driverPhone?: string;
  createdAt: string;
}

export interface UserPreferences {
  paymentMethod: 'CASH' | 'QR' | 'CARD';
  notifications: {
    rideUpdates: boolean;
    promotions: boolean;
    securityAlerts: boolean;
    sounds: boolean;
  };
  settings: {
    units: 'km' | 'mi';
    hapticFeedback: boolean;
    darkMode: boolean;
  };
}

interface AppState {
  // Navigation & View
  currentView: AppView;
  setCurrentView: (view: AppView) => void;
  activeTab: 'HOME' | 'DELIVERY' | 'TRIPS' | 'MESSAGES' | 'PROFILE' | 'INCOME' | 'REWARDS';
  setActiveTab: (tab: 'HOME' | 'DELIVERY' | 'TRIPS' | 'MESSAGES' | 'PROFILE' | 'INCOME' | 'REWARDS') => void;

  // Auth & Role
  user: UserProfile | null;
  role: UserRole | null;
  pendingRegisterPhone: string;
  setPendingRegisterPhone: (phone: string) => void;
  loginUser: (user: UserProfile, targetView?: AppView) => void;
  setRole: (role: UserRole) => void;
  logout: () => void;
  /** Aviso de "reinicio de LlamaGO" tras un borrado general de datos */
  resetNotice: boolean;
  forceReset: () => void;
  dismissResetNotice: () => void;

  // User Preferences & Functional Settings
  preferences: UserPreferences;
  setPaymentMethod: (method: 'CASH' | 'QR' | 'CARD') => void;
  toggleNotification: (key: keyof UserPreferences['notifications']) => void;
  toggleSetting: (key: keyof UserPreferences['settings']) => void;

  // Location
  currentLocation: LocationPoint | null;
  setCurrentLocation: (loc: LocationPoint | null) => void;
  /** Región detectada por GPS (se guarda en el teléfono) */
  regionId: RegionId;
  /** Categoría del auto del conductor (Santa Cruz): normal, confort o premium. Se guarda en el teléfono y se copia al conectarse. */
  autoClass: 'STANDARD' | 'COMFORT' | 'PREMIUM';
  setAutoClass: (c: 'STANDARD' | 'COMFORT' | 'PREMIUM') => void;
  destination: LocationPoint | null;
  setDestination: (loc: LocationPoint | null) => void;
  gpsPermission: 'prompt' | 'granted' | 'denied';
  setGpsPermission: (status: 'prompt' | 'granted' | 'denied') => void;
  mapRecenterTrigger: number;
  triggerMapRecenter: () => void;

  // Passenger Ride Flow
  passengerState: PassengerRideState;
  setPassengerState: (state: PassengerRideState) => void;
  assignedDriver: DriverData | null;
  setAssignedDriver: (driver: DriverData | null) => void;

  // Driver Ride Flow
  driverState: DriverRideState;
  setDriverState: (state: DriverRideState) => void;
  /** True cuando el conductor tocó "Conectarme" y no tocó "Desconectar" (sobrevive al cierre de la app) */
  driverOnlineWanted: boolean;
  driverOnlineSince: number | null;
  setDriverOnlineWanted: (wanted: boolean) => void;
  pendingRequest: ActiveTripInfo | null;
  setPendingRequest: (req: ActiveTripInfo | null) => void;

  // Shared Active Trip Details
  activeTrip: ActiveTripInfo | null;
  setActiveTrip: (trip: ActiveTripInfo | null) => void;

  // Real-time Online Drivers on Map
  onlineDrivers: DriverData[];
  setOnlineDrivers: (drivers: DriverData[]) => void;
  selectedDriverId: string | null;
  setSelectedDriverId: (id: string | null) => void;

  // Chat
  chatMessages: ChatMessage[];
  addChatMessage: (msg: ChatMessage) => void;
  setChatMessages: (msgs: ChatMessage[]) => void;
  clearChat: () => void;

  // Trips History
  tripsHistory: TripHistoryItem[];
  addTripToHistory: (trip: TripHistoryItem) => void;
  /** Chats que el usuario ocultó de su lista (solo en este teléfono) */
  hiddenChatIds: string[];
  hideChat: (id: string) => void;

  // PWA Prompt
  showPwaModal: boolean;
  setShowPwaModal: (show: boolean) => void;
  deferredPwaPrompt: any;
  setDeferredPwaPrompt: (prompt: any) => void;

  // Active Transport Mode & Service Selection
  activeTransportMode: 'URBAN_MOTOTAXI' | 'TERMINAL_INTERPROVINCIAL';
  setActiveTransportMode: (mode: 'URBAN_MOTOTAXI' | 'TERMINAL_INTERPROVINCIAL') => void;
  urbanServiceType: ServiceType;
  /** Categoría elegida para autos (Santa Cruz); null = sin categoría */
  rideTier: 'ECO' | 'STANDARD' | 'FAST' | 'COMFORT' | 'PREMIUM' | null;
  setRideTier: (t: 'ECO' | 'STANDARD' | 'FAST' | 'COMFORT' | 'PREMIUM' | null) => void;
  setUrbanServiceType: (type: ServiceType) => void;

  // Wallet Management
  topUpWallet: (amount: number) => void;
  setHasCompletedDriverTutorial: (completed: boolean) => void;
  deductWalletCommission: (amount: number) => void;
  decrementFreeTrips: () => void;
  updateUserProfile: (data: Partial<UserProfile>) => void;

  // Wallet Recharge Notifications & Background Tracking
  pendingRecharge: PendingRechargeState | null;
  setPendingRecharge: (recharge: PendingRechargeState | null) => void;
  walletNotifications: WalletNotificationItem[];
  addWalletNotification: (notif: WalletNotificationItem) => void;
  markWalletNotificationRead: (id: string) => void;
  clearWalletNotifications: () => void;

  // Reset current ride
  resetRide: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      currentView: 'SPLASH',
      setCurrentView: (view) => set({ currentView: view }),
      activeTab: 'HOME',
      setActiveTab: (tab) => set({ activeTab: tab }),

      user: null,
      role: 'PASSENGER',
      pendingRegisterPhone: '',
      setPendingRegisterPhone: (phone) => set({ pendingRegisterPhone: phone }),
      loginUser: (user, targetView = 'MAIN_APP') => {
        // Driver wallet starts strictly with real balance (0 BOB if new). 5 free gift rides only if new driver.
        const updatedUser: UserProfile = {
          ...user,
          walletBalance: typeof user.walletBalance === 'number' ? user.walletBalance : 0.00,
          accountNumber: user.accountNumber || `RBT-4820-${Math.floor(1000 + Math.random() * 9000)}`,
          freeTripsRemaining: typeof user.freeTripsRemaining === 'number' ? user.freeTripsRemaining : (user.role === 'DRIVER' ? 5 : 0),
        };
        set({ user: updatedUser, role: updatedUser.role || 'PASSENGER', currentView: targetView, activeTab: 'HOME' });
      },
      updateUserProfile: (data) => set((state) => ({
        user: state.user ? { ...state.user, ...data } : null,
      })),
      setRole: (role) => set({ role, activeTab: 'HOME' }),
      resetNotice: false,
      forceReset: () => set({
        user: null, role: null, currentView: 'LOGIN', passengerState: 'IDLE', driverState: 'OFFLINE',
        driverOnlineWanted: false, driverOnlineSince: null,
        activeTrip: null, assignedDriver: null, selectedDriverId: null, chatMessages: [],
        tripsHistory: [], hiddenChatIds: [], walletNotifications: [], pendingRecharge: null, resetNotice: true,
      }),
      dismissResetNotice: () => set({ resetNotice: false }),
      logout: () => set({ 
        user: null, 
        role: null, 
        currentView: 'LOGIN', 
        passengerState: 'IDLE', 
        driverState: 'OFFLINE',
        driverOnlineWanted: false,
        driverOnlineSince: null,
        activeTrip: null,
        assignedDriver: null,
        selectedDriverId: null,
        chatMessages: [],
      }),

      preferences: {
        paymentMethod: 'CASH',
        notifications: {
          rideUpdates: true,
          promotions: true,
          securityAlerts: true,
          sounds: true,
        },
        settings: {
          units: 'km',
          hapticFeedback: true,
          darkMode: true,
        },
      },

      setPaymentMethod: (method) => set((state) => ({
        preferences: { ...state.preferences, paymentMethod: method }
      })),

      toggleNotification: (key) => set((state) => ({
        preferences: {
          ...state.preferences,
          notifications: {
            ...state.preferences.notifications,
            [key]: !state.preferences.notifications[key]
          }
        }
      })),

      toggleSetting: (key) => set((state) => ({
        preferences: {
          ...state.preferences,
          settings: {
            ...state.preferences.settings,
            [key]: !state.preferences.settings[key]
          }
        }
      })),

      currentLocation: {
        lat: RIBERALTA_CENTER.lat,
        lng: RIBERALTA_CENTER.lng,
        name: 'Plaza Principal (Riberalta)',
        address: 'Centro, Riberalta, Bolivia',
      },
      regionId: DEFAULT_REGION,
      autoClass: 'STANDARD',
      setAutoClass: (c) => set({ autoClass: c }),
      // Si el GPS cae dentro de una región conocida, la app cambia de región sola (mapa, nombre arriba, lugares)
      setCurrentLocation: (loc) => {
        const r = loc && loc.name !== 'Plaza Principal (Riberalta)' ? regionAt(loc.lat, loc.lng) : null;
        set(r ? { currentLocation: loc, regionId: r } : { currentLocation: loc });
      },
      destination: null,
      setDestination: (loc) => set({ destination: loc }),
      gpsPermission: 'prompt',
      setGpsPermission: (status) => set({ gpsPermission: status }),
      mapRecenterTrigger: 0,
      triggerMapRecenter: () => set((state) => ({ mapRecenterTrigger: state.mapRecenterTrigger + 1 })),

      passengerState: 'IDLE',
      setPassengerState: (pState) => set({ passengerState: pState }),
      assignedDriver: null,
      setAssignedDriver: (driver) => set({ assignedDriver: driver }),

      driverState: 'OFFLINE',
      setDriverState: (dState) => set({ driverState: dState }),
      driverOnlineWanted: false,
      driverOnlineSince: null,
      setDriverOnlineWanted: (wanted) => set({ driverOnlineWanted: wanted, driverOnlineSince: wanted ? Date.now() : null }),
      pendingRequest: null,
      setPendingRequest: (req) => set({ pendingRequest: req }),

      activeTrip: null,
      setActiveTrip: (trip) => set({ activeTrip: trip }),

      onlineDrivers: [],
      setOnlineDrivers: (drivers) => set({ onlineDrivers: drivers }),
      selectedDriverId: null,
      setSelectedDriverId: (id) => set({ selectedDriverId: id }),

      chatMessages: [],
      addChatMessage: (msg) => set((state) => ({ chatMessages: [...state.chatMessages, msg] })),
      setChatMessages: (msgs) => set({ chatMessages: msgs }),
      clearChat: () => set({ chatMessages: [] }),

      tripsHistory: [],
      addTripToHistory: (trip) => set((state) => ({
        tripsHistory: [trip, ...state.tripsHistory.filter((t) => t.id !== trip.id)]
      })),

      hiddenChatIds: [],
      hideChat: (id) => set((state) => ({ hiddenChatIds: [...new Set([...state.hiddenChatIds, id])] })),

      showPwaModal: false,
      setShowPwaModal: (show) => set({ showPwaModal: show }),

      deferredPwaPrompt: null,
      setDeferredPwaPrompt: (prompt) => set({ deferredPwaPrompt: prompt }),

      activeTransportMode: 'URBAN_MOTOTAXI',
      setActiveTransportMode: (mode) => set({ activeTransportMode: mode }),
      urbanServiceType: 'MOTOTAXI',
      rideTier: null,
      setRideTier: (t) => set({ rideTier: t }),
      setUrbanServiceType: (type) => set({ urbanServiceType: type }),

      topUpWallet: (amount) => set((state) => {
        if (!state.user) return {};
        const newBal = (state.user.walletBalance || 0) + amount;
        return { user: { ...state.user, walletBalance: newBal } };
      }),
      setHasCompletedDriverTutorial: (completed) => set((state) => {
        if (!state.user) return {};
        return { user: { ...state.user, hasCompletedDriverTutorial: completed } };
      }),
      deductWalletCommission: (amount) => set((state) => {
        if (!state.user) return {};
        const newBal = Math.max(0, (state.user.walletBalance || 0) - amount);
        return { user: { ...state.user, walletBalance: newBal } };
      }),
      decrementFreeTrips: () => set((state) => {
        if (!state.user) return {};
        const remaining = Math.max(0, (state.user.freeTripsRemaining || 0) - 1);
        return { user: { ...state.user, freeTripsRemaining: remaining } };
      }),

      // Wallet Recharge Notifications & Tracking
      pendingRecharge: null,
      setPendingRecharge: (recharge) => set({ pendingRecharge: recharge }),
      walletNotifications: [],
      addWalletNotification: (notif) => set((state) => ({
        walletNotifications: [notif, ...state.walletNotifications.filter((n) => n.id !== notif.id)]
      })),
      markWalletNotificationRead: (id) => set((state) => ({
        walletNotifications: state.walletNotifications.map((n) => n.id === id ? { ...n, read: true } : n)
      })),
      clearWalletNotifications: () => set({ walletNotifications: [] }),

      resetRide: () => set({
        passengerState: 'IDLE',
        driverState: get().driverState === 'OFFLINE' ? 'OFFLINE' : 'ONLINE',
        destination: null,
        assignedDriver: null,
        activeTrip: null,
        pendingRequest: null,
        chatMessages: [],
        selectedDriverId: null,
      }),
    }),
    {
      name: 'llamago-session-v1',
      version: DATA_EPOCH,
      // Un teléfono con datos de una época anterior (antes del reinicio) arranca limpio y con el aviso
      migrate: (persisted: any, fromVersion: number) =>
        fromVersion < DATA_EPOCH
          ? {
              ...persisted,
              user: null, role: null, currentView: 'LOGIN', tripsHistory: [], hiddenChatIds: [],
              walletNotifications: [], pendingRecharge: null, resetNotice: true,
            }
          : persisted,
      storage: createJSONStorage(() => (typeof window !== 'undefined' ? localStorage : ({} as any))),
      partialize: (state) => ({
        user: state.user,
        role: state.role,
        currentView: state.user ? (state.currentView === 'SPLASH' ? 'MAIN_APP' : state.currentView) : state.currentView,
        regionId: state.regionId,
        autoClass: state.autoClass,
        driverOnlineWanted: state.driverOnlineWanted,
        driverOnlineSince: state.driverOnlineSince,
        activeTrip: state.activeTrip,
        driverState: (state.driverState === 'GOING_TO_PASSENGER' || state.driverState === 'TRIP_STARTED') ? state.driverState : 'OFFLINE',
        passengerState: (state.passengerState === 'SEARCHING_DRIVER' || state.passengerState === 'DRIVER_FOUND' || state.passengerState === 'TRIP_STARTED' || state.passengerState === 'TRIP_COMPLETED') ? state.passengerState : 'IDLE',
        preferences: state.preferences,
        tripsHistory: state.tripsHistory,
        hiddenChatIds: state.hiddenChatIds,
        resetNotice: state.resetNotice,
        pendingRecharge: state.pendingRecharge,
        walletNotifications: state.walletNotifications,
      }),
    }
  )
);
