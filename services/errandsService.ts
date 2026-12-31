'use client';

import {
  addDoc,
  collection,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { ERRAND_ACTIVE_STATUSES, type ErrandStatus } from '@/lib/errands';

export interface OpenErrandWeb {
  id: string;
  category: string;
  categoryLabel: string;
  description: string;
  estimatedBudgetBs?: number | null;
  storeName: string;
  storePlace?: { lat?: number | null; lng?: number | null; name?: string; isOpenLocation?: boolean };
  isOpenLocation: boolean;
  deliveryName: string;
  deliveryPlace?: { lat: number; lng: number; name?: string };
  baseFeeBs: number;
  passengerId: string;
  passengerName: string;
  region?: string;
  createdAtMs: number;
}

export interface ErrandOrderWeb {
  id: string;
  category: string;
  categoryLabel: string;
  description: string;
  estimatedBudgetBs?: number | null;
  preferredVehicle?: 'MOTOTAXI' | 'BICI';
  storePlace: { lat?: number | null; lng?: number | null; name: string; isOpenLocation?: boolean };
  deliveryPlace: { lat: number; lng: number; name: string };
  passengerId: string;
  passengerName: string;
  passengerPhone?: string;
  driverId: string;
  driverName?: string;
  driverPhone?: string;
  driverVehicleType?: string;
  arrivalPhoto?: string;
  status: ErrandStatus;
  baseFeeBs: number;
  currentTotalBs: number;
  extraToCollectBs?: number;
  baseReceiptImg?: string;
  arrivedAtPlaceMs?: number;
  waitMinutes?: number;
  waitFeeBs?: number;
  createdAtMs: number;
}

export interface ErrandMessageWeb {
  id: string;
  senderId: string;
  senderRole: 'PASSENGER' | 'DRIVER' | 'SYSTEM';
  type?: string;
  text: string;
  imageData?: string;
  createdAtMs: number;
}

export async function errandsApi(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<{ ok: boolean; error?: string; order?: ErrandOrderWeb }> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return { ok: false, error: 'Vuelve a iniciar sesión.' };
    const res = await fetch('/api/errands', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, ...payload }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      return { ok: false, error: json.error || 'No se pudo completar. Intenta otra vez.' };
    }
    return json;
  } catch {
    return { ok: false, error: 'Sin conexión. Intenta otra vez.' };
  }
}

export const errandsService = {
  subscribeOpenErrands(cb: (list: OpenErrandWeb[]) => void, onErr?: () => void): Unsubscribe {
    return onSnapshot(
      collection(db, 'errand_open'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OpenErrandWeb, 'id'>) }))
          .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
        cb(list);
      },
      () => onErr?.(),
    );
  },

  subscribeDriverActiveErrand(
    uid: string,
    cb: (order: ErrandOrderWeb | null) => void,
    onErr?: () => void,
  ): Unsubscribe {
    const q = query(collection(db, 'errand_orders'), where('driverId', '==', uid));
    return onSnapshot(
      q,
      (snap) => {
        const orders = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ErrandOrderWeb, 'id'>) }))
          .filter((o) => ERRAND_ACTIVE_STATUSES.includes(o.status))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        cb(orders[0] || null);
      },
      () => onErr?.(),
    );
  },

  subscribePassengerActiveErrand(
    uid: string,
    cb: (order: ErrandOrderWeb | null) => void,
    onErr?: () => void,
  ): Unsubscribe {
    const q = query(collection(db, 'errand_orders'), where('passengerId', '==', uid));
    return onSnapshot(
      q,
      (snap) => {
        const orders = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ErrandOrderWeb, 'id'>) }))
          .filter((o) => ERRAND_ACTIVE_STATUSES.includes(o.status))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        cb(orders[0] || null);
      },
      () => onErr?.(),
    );
  },

  subscribeMessages(
    errandId: string,
    cb: (msgs: ErrandMessageWeb[]) => void,
    onErr?: () => void,
  ): Unsubscribe {
    return onSnapshot(
      collection(db, 'errand_orders', errandId, 'messages'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ErrandMessageWeb, 'id'>) }))
          .sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
        cb(list);
      },
      () => onErr?.(),
    );
  },

  async sendMessage(
    errandId: string,
    senderRole: 'PASSENGER' | 'DRIVER',
    text: string,
  ): Promise<boolean> {
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) return false;
      await addDoc(collection(db, 'errand_orders', errandId, 'messages'), {
        senderId: uid,
        senderRole,
        type: 'TEXT',
        text: text.trim().slice(0, 320),
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      void errandsApi('notify_chat', { errandId, msgType: 'TEXT', text: text.trim().slice(0, 160) });
      return true;
    } catch {
      return false;
    }
  },

  async sendReceiptImage(
    errandId: string,
    senderRole: 'PASSENGER' | 'DRIVER',
    imageData: string,
    caption = '🧾 Comprobante de pago enviado',
  ): Promise<boolean> {
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) return false;
      await addDoc(collection(db, 'errand_orders', errandId, 'messages'), {
        senderId: uid,
        senderRole,
        type: 'RECEIPT',
        text: caption,
        imageData,
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
      });
      if (senderRole === 'PASSENGER') {
        void errandsApi('submit_base_receipt', { errandId, imageData });
      }
      void errandsApi('notify_chat', { errandId, msgType: 'RECEIPT', text: caption });
      return true;
    } catch {
      return false;
    }
  },
};
