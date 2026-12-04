import { auth } from '@/lib/firebase';

/** Latido de presencia: avisa al servidor que esta persona tiene la app abierta. Falla en silencio. */
export async function sendPresence(role: 'DRIVER' | 'PASSENGER', region: string, loc?: { lat: number; lng: number } | null) {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    await fetch('/api/presence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ role, region, lat: loc?.lat, lng: loc?.lng }),
      keepalive: true,
    });
  } catch { /* sin conteo */ }
}
