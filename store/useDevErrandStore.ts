'use client';

import { create } from 'zustand';
import type { ErrandCategory, ErrandStatus } from '@/lib/errands';
import type { DeliveryVehicleChoice } from '@/components/shared/DeliveryVehiclePicker';

export interface ErrandChatMsg {
  id: string;
  senderRole: 'PASSENGER' | 'DRIVER' | 'SYSTEM';
  senderName: string;
  msgType?: 'TEXT' | 'QR' | 'RECEIPT' | 'PHOTO' | 'SYSTEM';
  text: string;
  imageData?: string;
  time: string;
  createdAtMs: number;
}

export interface DevErrandState {
  id: string;
  vehicle: DeliveryVehicleChoice;
  category: ErrandCategory;
  description: string;
  storeName: string;
  openStore: boolean;
  deliveryAddress: string;
  deliveryLat: number;
  deliveryLng: number;
  budgetBs: number | null;
  status: ErrandStatus;
  baseFeeBs: number;
  waitMinutes: number;
  waitFeeBs: number;
  passengerName: string;
  driverName: string;
  driverVehicle: DeliveryVehicleChoice;
  driverRating: number;
  driverQr?: string;
  receiptImg?: string;
  arrivalPhoto?: string;
  unreadForPassenger: number;
  unreadForDriver: number;
  createdAtMs: number;
}

interface Store {
  errand: DevErrandState | null;
  messages: ErrandChatMsg[];
  openErrandChatRequested: boolean;
  requestOpenErrandChat: (v: boolean) => void;
  createDevErrand: (input: {
    vehicle: DeliveryVehicleChoice;
    category: ErrandCategory;
    description: string;
    storeName: string;
    openStore: boolean;
    deliveryAddress: string;
    deliveryLat: number;
    deliveryLng: number;
    budgetBs: number | null;
    passengerName: string;
  }) => void;
  driverAccept: (driverName: string, driverVehicle: DeliveryVehicleChoice, driverQr?: string) => void;
  submitReceipt: (senderRole: 'PASSENGER' | 'DRIVER', senderName: string, receiptDataUrl: string) => void;
  approveBaseQr: () => void;
  driverArriveWithPhoto: (photoDataUrl: string) => void;
  driverAddExtraStop: (itemName: string, placeName: string) => void;
  driverStartDelivering: () => void;
  driverComplete: () => void;
  cancelDevErrand: () => void;
  advanceWaitMinutes: (addMin: number) => void;
  sendMessage: (senderRole: 'PASSENGER' | 'DRIVER', senderName: string, text: string, imageData?: string) => void;
  markRead: (viewerRole: 'PASSENGER' | 'DRIVER') => void;
}

const fmtTime = () =>
  new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false });

export const useDevErrandStore = create<Store>((set) => ({
  errand: null,
  messages: [],
  openErrandChatRequested: false,
  requestOpenErrandChat: (v) => set({ openErrandChatRequested: v }),

  createDevErrand: (input) => {
    const baseFeeBs = input.vehicle === 'BICI' ? 8 : 12;
    const now = Date.now();
    const id = `dev-err-${now.toString().slice(-5)}`;
    set({
      errand: {
        id,
        vehicle: input.vehicle,
        category: input.category,
        description: input.description,
        storeName: input.storeName,
        openStore: input.openStore,
        deliveryAddress: input.deliveryAddress,
        deliveryLat: input.deliveryLat,
        deliveryLng: input.deliveryLng,
        budgetBs: input.budgetBs,
        status: 'SEARCHING_DRIVER',
        baseFeeBs,
        waitMinutes: 0,
        waitFeeBs: 0,
        passengerName: input.passengerName || 'Pasajero Tester',
        driverName: '',
        driverVehicle: input.vehicle,
        driverRating: 4.9,
        unreadForPassenger: 0,
        unreadForDriver: 0,
        createdAtMs: now,
      },
      messages: [
        {
          id: `sys-${now}`,
          senderRole: 'SYSTEM',
          senderName: 'LlamaGO',
          msgType: 'SYSTEM',
          text: `Mandado creado (${input.vehicle === 'BICI' ? 'Bicicleta · Base Bs 8' : 'Mototaxi · Base Bs 12'}).`,
          time: fmtTime(),
          createdAtMs: now,
        },
      ],
    });
  },

  driverAccept: (driverName, driverVehicle, driverQr) =>
    set((st) => {
      if (!st.errand) return st;
      const now = Date.now();
      const qrImg = driverQr || '/qr-recarga.png';
      const qrText = st.errand.budgetBs
        ? `💳 Paga aquí todo el presupuesto que pusiste (Bs ${st.errand.budgetBs}). El servicio del mandado se paga al entregar. Descarga el QR y sube tu comprobante aquí en el chat.`
        : `💳 Este es mi QR personal. Cualquier gasto que acordemos para tu mandado puedes pagarlo aquí y subir tu comprobante en este chat.`;
      return {
        errand: {
          ...st.errand,
          status: 'AWAITING_BASE_QR',
          driverName,
          driverVehicle,
          driverQr: qrImg,
          unreadForPassenger: st.errand.unreadForPassenger + 1,
        },
        messages: [
          ...st.messages,
          {
            id: `drv-qr-${now}`,
            senderRole: 'DRIVER',
            senderName: driverName,
            msgType: 'QR',
            text: qrText,
            imageData: qrImg,
            time: fmtTime(),
            createdAtMs: now,
          },
        ],
      };
    }),

  submitReceipt: (senderRole, senderName, receiptDataUrl) =>
    set((st) => {
      if (!st.errand) return st;
      const now = Date.now();
      const nextStatus: ErrandStatus =
        senderRole === 'PASSENGER' && st.errand.status === 'AWAITING_BASE_QR'
          ? 'VERIFYING_BASE'
          : st.errand.status;
      return {
        errand: {
          ...st.errand,
          status: nextStatus,
          receiptImg: receiptDataUrl,
          unreadForDriver: senderRole === 'PASSENGER' ? st.errand.unreadForDriver + 1 : st.errand.unreadForDriver,
          unreadForPassenger: senderRole === 'DRIVER' ? st.errand.unreadForPassenger + 1 : st.errand.unreadForPassenger,
        },
        messages: [
          ...st.messages,
          {
            id: `rcpt-${now}`,
            senderRole,
            senderName,
            msgType: 'RECEIPT',
            text: '🧾 Comprobante de pago enviado',
            imageData: receiptDataUrl,
            time: fmtTime(),
            createdAtMs: now,
          },
        ],
      };
    }),

  approveBaseQr: () =>
    set((st) => {
      if (!st.errand) return st;
      const now = Date.now();
      return {
        errand: {
          ...st.errand,
          status: 'GOING_TO_PLACE',
          unreadForPassenger: st.errand.unreadForPassenger + 1,
        },
        messages: [
          ...st.messages,
          {
            id: `sys-qr-${now}`,
            senderRole: 'SYSTEM',
            senderName: 'LlamaGO',
            msgType: 'SYSTEM',
            text: '✅ Comprobante verificado. El repartidor va rumbo a la tienda.',
            time: fmtTime(),
            createdAtMs: now,
          },
        ],
      };
    }),

  driverArriveWithPhoto: (photoDataUrl) =>
    set((st) => {
      if (!st.errand) return st;
      const now = Date.now();
      const t = fmtTime();
      return {
        errand: {
          ...st.errand,
          status: 'AT_PLACE',
          arrivalPhoto: photoDataUrl,
          unreadForPassenger: st.errand.unreadForPassenger + 1,
        },
        messages: [
          ...st.messages,
          {
            id: `drv-photo-${now}`,
            senderRole: 'DRIVER',
            senderName: st.errand.driverName || 'Repartidor',
            msgType: 'PHOTO',
            text: '📍 Llegué a la tienda',
            imageData: photoDataUrl,
            time: t,
            createdAtMs: now,
          },
        ],
      };
    }),

  driverAddExtraStop: (itemName, placeName) =>
    set((st) => {
      if (!st.errand) return st;
      const now = Date.now();
      const cleanItem = itemName.trim();
      const cleanPlace = placeName.trim();
      const text = cleanPlace
        ? `🛍️ Otra parada: Estoy yendo a comprar ${cleanItem} a ${cleanPlace}.`
        : `🛍️ Otra parada: Estoy yendo a comprar ${cleanItem} a otra tienda.`;
      return {
        errand: {
          ...st.errand,
          storeName: cleanPlace ? `${st.errand.storeName} + ${cleanPlace}` : st.errand.storeName,
          unreadForPassenger: st.errand.unreadForPassenger + 1,
        },
        messages: [
          ...st.messages,
          {
            id: `drv-stop-${now}`,
            senderRole: 'DRIVER',
            senderName: st.errand.driverName || 'Repartidor',
            msgType: 'TEXT',
            text,
            time: fmtTime(),
            createdAtMs: now,
          },
        ],
      };
    }),

  driverStartDelivering: () =>
    set((st) => {
      if (!st.errand) return st;
      const now = Date.now();
      return {
        errand: {
          ...st.errand,
          status: 'DELIVERING',
          unreadForPassenger: st.errand.unreadForPassenger + 1,
        },
        messages: [
          ...st.messages,
          {
            id: `drv-del-${now}`,
            senderRole: 'DRIVER',
            senderName: st.errand.driverName || 'Repartidor',
            msgType: 'TEXT',
            text: '¡Listo! Ya compré todo, voy en camino donde ti.',
            time: fmtTime(),
            createdAtMs: now,
          },
        ],
      };
    }),

  driverComplete: () =>
    set((st) => {
      if (!st.errand) return st;
      const now = Date.now();
      return {
        errand: {
          ...st.errand,
          status: 'DELIVERED',
        },
        messages: [
          ...st.messages,
          {
            id: `sys-done-${now}`,
            senderRole: 'SYSTEM',
            senderName: 'LlamaGO',
            msgType: 'SYSTEM',
            text: '✅ Mandado entregado con éxito.',
            time: fmtTime(),
            createdAtMs: now,
          },
        ],
      };
    }),

  cancelDevErrand: () => set({ errand: null, messages: [], openErrandChatRequested: false }),

  advanceWaitMinutes: (addMin) =>
    set((st) => {
      if (!st.errand || st.errand.status !== 'AT_PLACE') return st;
      const nextMin = st.errand.waitMinutes + addMin;
      const billable = Math.max(0, nextMin - 5);
      const waitFeeBs = Math.min(10, Math.floor(billable / 3));
      return {
        errand: { ...st.errand, waitMinutes: nextMin, waitFeeBs },
      };
    }),

  sendMessage: (senderRole, senderName, text, imageData) =>
    set((st) => {
      if (!st.errand) return st;
      const now = Date.now();
      return {
        errand: {
          ...st.errand,
          unreadForPassenger: senderRole === 'DRIVER' ? st.errand.unreadForPassenger + 1 : st.errand.unreadForPassenger,
          unreadForDriver: senderRole === 'PASSENGER' ? st.errand.unreadForDriver + 1 : st.errand.unreadForDriver,
        },
        messages: [
          ...st.messages,
          {
            id: `msg-${now}-${Math.random().toString(36).slice(2, 5)}`,
            senderRole,
            senderName,
            msgType: imageData ? 'PHOTO' : 'TEXT',
            text,
            imageData,
            time: fmtTime(),
            createdAtMs: now,
          },
        ],
      };
    }),

  markRead: (viewerRole) =>
    set((st) => {
      if (!st.errand) return st;
      return {
        errand: {
          ...st.errand,
          unreadForPassenger: viewerRole === 'PASSENGER' ? 0 : st.errand.unreadForPassenger,
          unreadForDriver: viewerRole === 'DRIVER' ? 0 : st.errand.unreadForDriver,
        },
      };
    }),
}));
