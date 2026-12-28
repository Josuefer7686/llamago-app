import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { sendPush } from '@/lib/push';
import { pushRideBoost, pushRideWave } from '@/lib/dispatchServer';
import { trackRideDoc } from '@/lib/rewardsServer';

export const runtime = 'nodejs';

const TXT: Record<string, (r: any) => { title: string; body: string }> = {
  GOING_TO_PASSENGER: (r) => ({ title: '¡Conductor en camino! 🛵', body: `${r.driverName || 'Tu conductor'} aceptó tu viaje y va a buscarte.` }),
  TRIP_STARTED: () => ({ title: 'Viaje en curso', body: 'Tu viaje comenzó. ¡Buen camino!' }),
  COMPLETED: () => ({ title: 'Llegaste a tu destino ✅', body: 'Gracias por viajar con LlamaGO. ¿Cómo estuvo tu viaje?' }),
};

const snippet = (t: unknown) => String(t || '').replace(/\s+/g, ' ').slice(0, 110);

/**
 * El cliente avisa "pasó algo en mi viaje". El servidor NO confía en lo que diga: lee el viaje/mensaje real,
 * comprueba que quien llama participa y decide a quién avisar y qué decir (una sola vez por cambio).
 */
export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  const db = getAdminDb();
  if (!db) return NextResponse.json({ ok: false }, { status: 503 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const event = String(body?.event || '');
  const id = String(body?.id || '').slice(0, 120);
  if (!id) return NextResponse.json({ ok: false }, { status: 400 });

  try {
    if (event === 'ride_chat' || event === 'ride_new' || event === 'ride_wave' || event === 'ride_update' || event === 'ride_arrived' || event === 'ride_boost' || event === 'ride_call') {
      const ref = db.collection('rides').doc(id);
      const ride = (await ref.get()).data();
      if (!ride) return NextResponse.json({ ok: false }, { status: 404 });
      const isPassenger = ride.passengerId === uid, isDriver = ride.driverId === uid;
      if (!isPassenger && !isDriver) return NextResponse.json({ ok: false }, { status: 403 });

      // Llamada de voz entrante: SOLO permitida durante un viaje activo (en camino, esperando o en curso)
      if (event === 'ride_call') {
        const st = String(ride.status || '');
        const activeStatuses = new Set(['GOING_TO_PASSENGER', 'DRIVER_ARRIVED', 'TRIP_STARTED', 'IN_PROGRESS']);
        if (!activeStatuses.has(st)) return NextResponse.json({ ok: true, skipped: true });
        const target = isDriver ? ride.passengerId : ride.driverId;
        if (!target) return NextResponse.json({ ok: true, skipped: true });
        const callerName = isDriver
          ? String(ride.driverName || 'Tu conductor LlamaGO')
          : String(ride.passengerName || 'Tu pasajero LlamaGO');
        const sent = await sendPush([target], {
          title: `📞 Llamada entrante de ${callerName}`,
          body: 'Toca para contestar tu llamada dentro de LlamaGO.',
          tag: `call-${id}`,
          urgent: true,
          pushType: 'ride_call',
          extraData: { rideId: id, callerName },
        });
        return NextResponse.json({ ok: true, sent });
      }

      if (event === 'ride_arrived') {
        if (!isDriver || ride.status !== 'GOING_TO_PASSENGER') return NextResponse.json({ ok: true, skipped: true });
        if (ride.pushArrived === true) return NextResponse.json({ ok: true, skipped: true });
        await ref.update({
          pushArrived: true,
          driverArrivedAtMs: typeof ride.driverArrivedAtMs === 'number' ? ride.driverArrivedAtMs : Date.now(),
        });
        const driverName = String(ride.driverName || 'Tu conductor');
        const vehicle = String(ride.motorcycle || '');
        const sent = await sendPush([ride.passengerId], {
          title: '🛵 ¡Tu conductor ya está afuera!',
          body: `${driverName}${vehicle ? ` (${vehicle})` : ''} llegó al punto de recojo. Sal a encontrarlo.`,
          tag: `arrived-${id}`,
          urgent: false,
          pushType: 'driver_arrived',
          dataOnly: true,
          extraData: { rideId: id, driverName, vehicle },
        });
        return NextResponse.json({ ok: true, sent });
      }

      // Nueva solicitud y cada oleada siguiente: avisa por cercanía (ver lib/dispatch.ts)
      if (event === 'ride_new' || event === 'ride_wave') {
        if (!isPassenger || ride.status !== 'SEARCHING_DRIVER' || ride.driverId) return NextResponse.json({ ok: true, skipped: true });
        if (event === 'ride_new') { if (ride.pushNew) return NextResponse.json({ ok: true, skipped: true }); await ref.update({ pushNew: true }); }
        const r = await pushRideWave(db, id, ride);
        return NextResponse.json({ ok: true, ...r });
      }

      // El pasajero subió el precio (Price Boost): avisar a todos los conductores
      if (event === 'ride_boost') {
        if (!isPassenger || ride.status !== 'SEARCHING_DRIVER' || ride.driverId) return NextResponse.json({ ok: true, skipped: true });
        const r = await pushRideBoost(db, id, ride);
        return NextResponse.json({ ok: true, ...r });
      }

      if (event === 'ride_update') {
        const status = String(ride.status);
        // Recompensas: puntos, misiones y viajes gratis por invitados (se cuenta una sola vez por viaje)
        if (status === 'COMPLETED') {
          await trackRideDoc(db, id, ride);
        }
        if (ride.lastPushStatus === status) return NextResponse.json({ ok: true, skipped: true });
        let target = '', msg: { title: string; body: string } | null = null;
        if (status === 'CANCELLED') {
          if (isPassenger && ride.driverId) {
            target = ride.driverId;
            msg = { title: 'Viaje cancelado', body: 'El pasajero canceló el viaje.' };
          }
          else if (isDriver) { target = ride.passengerId; msg = { title: 'Viaje cancelado', body: 'El conductor canceló el viaje.' }; }
        } else if (TXT[status] && isDriver) {
          target = ride.passengerId; msg = TXT[status](ride);
        }
        if (!target || !msg) return NextResponse.json({ ok: true, skipped: true });
        await ref.update({ lastPushStatus: status });
        const sent = await sendPush([target], { ...msg, tag: `ride-${id}`, urgent: true });
        return NextResponse.json({ ok: true, sent });
      }

      // ride_chat
      const mid = String(body?.messageId || '').slice(0, 120);
      let m = mid ? (await ref.collection('messages').doc(mid).get()).data() : null;
      if (!m && mid) { await new Promise((r) => setTimeout(r, 900)); m = (await ref.collection('messages').doc(mid).get()).data(); }
      if (!m || (m.sender === 'DRIVER') !== isDriver) return NextResponse.json({ ok: false }, { status: 403 });
      const target = isDriver ? ride.passengerId : ride.driverId;
      const name = isDriver ? (ride.driverName || 'Tu conductor') : (ride.passengerName || 'Tu pasajero');
      const sent = await sendPush([target], { title: name, body: snippet(m.text), tag: `chat-${id}`, urgent: true });
      return NextResponse.json({ ok: true, sent });
    }

    if (event === 'delivery_chat') {
      const ref = db.collection('delivery_orders').doc(id);
      const o = (await ref.get()).data();
      if (!o || (o.customerId !== uid && o.driverId !== uid)) return NextResponse.json({ ok: false }, { status: 403 });
      const mid = String(body?.messageId || '').slice(0, 120);
      const m = mid ? (await ref.collection('messages').doc(mid).get()).data() : null;
      if (!m || m.senderId !== uid) return NextResponse.json({ ok: false }, { status: 403 });
      const toCustomer = o.driverId === uid;
      const sent = await sendPush([toCustomer ? o.customerId : o.driverId], {
        title: toCustomer ? (o.driverName || 'Tu repartidor') : (o.customerName || 'Tu cliente'), body: snippet(m.text), tag: `dchat-${id}`, urgent: true,
      });
      return NextResponse.json({ ok: true, sent });
    }
  } catch (e) {
    console.warn('push/event', e);
  }
  return NextResponse.json({ ok: false }, { status: 400 });
}
