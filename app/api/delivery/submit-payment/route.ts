import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { verifyCaller } from '@/lib/safety';
import { bs, type DeliveryOrder } from '@/lib/delivery';
import {
  TELEGRAM_ADMIN_CHAT_ID,
  TELEGRAM_TOKEN,
  escapeMarkdown,
  telegramApi,
} from '@/lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_RECEIPT_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(req: NextRequest) {
  try {
    const uid = await verifyCaller(req);
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'Inicia sesión de nuevo.' }, { status: 401 });
    }

    if (!TELEGRAM_TOKEN || !TELEGRAM_ADMIN_CHAT_ID) {
      return NextResponse.json(
        { ok: false, error: 'El servicio de verificación QR no está disponible por ahora.' },
        { status: 503 }
      );
    }

    const db = getAdminDb();
    if (!db) {
      return NextResponse.json({ ok: false, error: 'Servicio no disponible.' }, { status: 503 });
    }

    const formData = await req.formData();
    const orderId = String(formData.get('orderId') || '').trim().slice(0, 80);
    const file = formData.get('receipt') as File | Blob | null;

    if (!orderId || !/^del-[A-Za-z0-9-]+$/.test(orderId)) {
      return NextResponse.json({ ok: false, error: 'Pedido inválido.' }, { status: 400 });
    }
    if (!file || file.size === 0) {
      return NextResponse.json({ ok: false, error: 'Adjunta la foto del comprobante QR.' }, { status: 400 });
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json({ ok: false, error: 'La foto es demasiado grande (máx. 8 MB).' }, { status: 413 });
    }
    if (file.type && !file.type.startsWith('image/')) {
      return NextResponse.json({ ok: false, error: 'El comprobante debe ser una imagen.' }, { status: 400 });
    }

    const ref = db.collection('delivery_orders').doc(orderId);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ ok: false, error: 'No encontramos tu pedido.' }, { status: 404 });
    }
    const order = snap.data() as DeliveryOrder;
    if (order.customerId !== uid) {
      return NextResponse.json({ ok: false, error: 'No autorizado.' }, { status: 403 });
    }
    if (order.status !== 'AWAITING_PAYMENT') {
      return NextResponse.json({ ok: false, error: 'Este pedido ya fue verificado o cerrado.' }, { status: 400 });
    }

    const nowMs = Date.now();
    await ref.update({
      paymentStatus: 'VERIFYING',
      paymentRejectReason: '',
      paymentSubmittedAtMs: nowMs,
    });

    const dateStr = new Date(nowMs).toLocaleString('es-BO', {
      timeZone: 'America/La_Paz',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    const itemsLines = (order.items || [])
      .map((i) => `• ${i.qty}× ${escapeMarkdown(i.name)}${i.optionsLabel ? ` (${escapeMarkdown(i.optionsLabel)})` : ''}`)
      .join('\n');

    const feePaid = order.customerFee ?? order.deliveryFee;
    const feeLine = order.shippingPaidOnDelivery
      ? `🛵 Envío (al entregar): ~${bs(feePaid)}${order.promo ? ' _(-Bs 1 promo)_' : ''}`
      : `🛵 Envío: ${bs(feePaid)}${order.promo ? ' _(promo)_' : ''}`;
    const caption =
`🍔 *NUEVO PAGO QR DE DELIVERY*
━━━━━━━━━━━━━━━━━━━━━━━
🏪 *Local:* ${escapeMarkdown(order.restaurantName)}
👤 *Cliente:* ${escapeMarkdown(order.customerName)}
📱 *Teléfono:* \`${(order.customerPhone || 'sin tel').replace(/`/g, '')}\`
📍 *Entrega:* ${escapeMarkdown(order.address?.text || 'Ubicación exacta (GPS)')}${order.address?.reference ? ` (${escapeMarkdown(order.address.reference)})` : ''}
━━━━━━━━━━━━━━━━━━━━━━━
${itemsLines}
━━━━━━━━━━━━━━━━━━━━━━━
🍽️ Comida (QR): ${bs(order.subtotal)}
${feeLine}
💰 *TOTAL TRANSFERIDO:* *${bs(order.total)}*
⏰ *Hora:* \`${dateStr}\`
🔖 *Pedido:* \`${order.id}\`
━━━━━━━━━━━━━━━━━━━━━━━
⚠️ *Verifica en tu banco/Yasta que entró ${bs(order.total)} y aprueba para avisar a los repartidores.*`;

    const replyMarkup = {
      inline_keyboard: [
        [
          { text: `✅ Aprobar (${bs(order.total)}) y buscar moto`, callback_data: `del_approve:${order.id}` },
        ],
        [
          { text: '❌ Rechazar comprobante', callback_data: `del_reject:${order.id}` },
        ],
      ],
    };

    const tgForm = new FormData();
    tgForm.append('chat_id', TELEGRAM_ADMIN_CHAT_ID);
    tgForm.append('caption', caption);
    tgForm.append('parse_mode', 'Markdown');
    tgForm.append('photo', file, 'comprobante-delivery.jpg');
    tgForm.append('reply_markup', JSON.stringify(replyMarkup));

    const tgRes = await fetch(telegramApi('sendPhoto'), { method: 'POST', body: tgForm });
    const tgJson = await tgRes.json().catch(() => ({ ok: false }));
    if (!tgRes.ok || !tgJson.ok) {
      await ref.update({ paymentStatus: 'PENDING_QR' }).catch(() => {});
      return NextResponse.json(
        { ok: false, error: 'No pudimos enviar el comprobante al administrador. Intenta de nuevo.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('submit-payment error:', err);
    return NextResponse.json({ ok: false, error: 'Error al enviar el comprobante.' }, { status: 500 });
  }
}
