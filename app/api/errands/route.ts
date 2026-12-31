import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import {
  acceptErrand,
  cancelErrand,
  completeErrand,
  createErrand,
  markAtPlace,
  markDelivering,
  notifyErrandChat,
  submitBaseReceipt,
  updateErrandLocation,
  verifyBaseReceipt,
} from '@/lib/errandsServer';
import type { ErrandCategory, ErrandChatType } from '@/lib/errands';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  const db = getAdminDb();
  if (!uid || !db) return NextResponse.json({ ok: false, error: 'Sesión no disponible.' }, { status: uid ? 503 : 401 });

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '');
  const errandId = String(body.errandId || '');

  try {
    if (action === 'create') {
      const order = await createErrand(db, uid, {
        category: body.category as ErrandCategory,
        description: body.description,
        estimatedBudgetBs: body.estimatedBudgetBs,
        preferredVehicle: body.preferredVehicle === 'BICI' ? 'BICI' : 'MOTOTAXI',
        storePlace: body.storePlace,
        deliveryPlace: body.deliveryPlace,
      });
      return NextResponse.json({ ok: true, order });
    }
    if (!errandId || errandId.includes('/')) {
      return NextResponse.json({ ok: false, error: 'Mandado inválido.' }, { status: 400 });
    }
    if (action === 'accept') {
      return NextResponse.json(await acceptErrand(db, uid, errandId));
    }
    if (action === 'submit_base_receipt') {
      return NextResponse.json(await submitBaseReceipt(db, uid, errandId, body.imageData));
    }
    if (action === 'verify_base_receipt') {
      return NextResponse.json(await verifyBaseReceipt(db, uid, errandId, Boolean(body.approved), body.reason));
    }
    if (action === 'mark_at_place') {
      return NextResponse.json(
        await markAtPlace(
          db,
          uid,
          errandId,
          body.proofPhoto,
          body.lat != null ? Number(body.lat) : undefined,
          body.lng != null ? Number(body.lng) : undefined,
        ),
      );
    }
    if (action === 'mark_delivering') {
      return NextResponse.json(await markDelivering(db, uid, errandId));
    }
    if (action === 'update_location') {
      return NextResponse.json(
        await updateErrandLocation(db, uid, errandId, Number(body.lat), Number(body.lng)),
      );
    }
    if (action === 'complete') {
      return NextResponse.json(await completeErrand(db, uid, errandId));
    }
    if (action === 'cancel') {
      return NextResponse.json(await cancelErrand(db, uid, errandId, body.reason));
    }
    if (action === 'notify_chat') {
      const msgType = (['TEXT', 'QR', 'RECEIPT', 'PHOTO', 'SYSTEM'].includes(body.msgType)
        ? body.msgType
        : 'TEXT') as ErrandChatType;
      return NextResponse.json(await notifyErrandChat(db, uid, errandId, msgType, body.text));
    }
    return NextResponse.json({ ok: false, error: 'Acción no reconocida.' }, { status: 400 });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message : 'No se pudo procesar el mandado.' },
      { status: 409 },
    );
  }
}
