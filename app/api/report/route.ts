import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebaseAdmin';
import { notifyAdmin, verifyCaller } from '@/lib/safety';

export const runtime = 'nodejs';

interface RecentMsg {
  sender?: string;
  text?: string;
  hasImage?: boolean;
  time?: string;
}

export async function POST(req: NextRequest) {
  const uid = await verifyCaller(req);
  const isDev = process.env.NODE_ENV === 'development';
  const body = (await req.json().catch(() => ({}))) as {
    service?: string;
    refId?: string;
    reason?: string;
    details?: string;
    reporterName?: string;
    reporterRole?: string;
    reporterPhone?: string;
    otherName?: string;
    recentMessages?: RecentMsg[];
    simulated?: boolean;
  };

  if (!uid && !isDev) {
    return NextResponse.json({ ok: false, error: 'Inicia sesión para enviar un reporte.' }, { status: 401 });
  }

  const reason = String(body.reason || '').trim().slice(0, 120);
  if (!reason) {
    return NextResponse.json({ ok: false, error: 'Selecciona un motivo de reporte.' }, { status: 400 });
  }

  const service = ['TAXI', 'DELIVERY', 'MANDADO'].includes(String(body.service))
    ? String(body.service)
    : 'CHAT';
  const refId = String(body.refId || 'sin-id').trim().slice(0, 80);
  const details = String(body.details || '').trim().slice(0, 400);
  const otherName = String(body.otherName || 'Contraparte').trim().slice(0, 80);
  const simulated = Boolean(body.simulated) || (!uid && isDev);

  const db = getAdminDb();
  let reporterName = String(body.reporterName || 'Usuario').trim().slice(0, 80);
  let reporterRole = String(body.reporterRole || '').trim().slice(0, 20);
  let reporterPhone = String(body.reporterPhone || '').trim().slice(0, 30);

  if (uid && db) {
    const snap = await db.collection('users').doc(uid).get().catch(() => null);
    const u = snap?.data();
    if (u) {
      reporterName = String(u.name || reporterName).slice(0, 80);
      reporterRole = String(u.role || reporterRole).slice(0, 20);
      reporterPhone = String(u.phone || reporterPhone).slice(0, 30);
    }
  }

  const msgs = Array.isArray(body.recentMessages) ? body.recentMessages.slice(-8) : [];
  const chatLines = msgs.length
    ? msgs
        .map((m) => {
          const who = String(m.sender || 'Chat').slice(0, 24);
          const txt = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
          const imgTag = m.hasImage ? ' [📷 Foto]' : '';
          return `• ${who}: ${txt || '(solo imagen)'}${imgTag}`;
        })
        .join('\n')
    : '• (Sin mensajes recientes en el chat)';

  if (db && !simulated) {
    await db
      .collection('reports')
      .add({
        service,
        refId,
        reason,
        details,
        reporterUid: uid || 'dev-tester',
        reporterName,
        reporterRole,
        reporterPhone,
        otherName,
        recentMessages: msgs,
        status: 'OPEN',
        createdAtMs: Date.now(),
        createdAt: FieldValue.serverTimestamp(),
      })
      .catch(() => {});
  }

  const headerTag = simulated ? '🧪 [SIMULACRO DEV] REPORTE DE CHAT' : '🚨 REPORTE DE CHAT · LLAMAGO';
  const telegramText = [
    headerTag,
    `Servicio: ${service} (#${refId})`,
    `Reporta: ${reporterName}${reporterRole ? ` (${reporterRole})` : ''}${reporterPhone ? ` · ${reporterPhone}` : ''}`,
    `Contra: ${otherName}`,
    `Motivo: ${reason}`,
    details ? `Detalle: ${details}` : null,
    '',
    'Últimos mensajes del chat:',
    chatLines,
  ]
    .filter(Boolean)
    .join('\n');

  await notifyAdmin(telegramText);

  return NextResponse.json({ ok: true, simulated });
}
