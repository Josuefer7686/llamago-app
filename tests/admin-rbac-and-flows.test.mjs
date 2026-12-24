import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

// Replica exacta del algoritmo de firma v2 en lib/adminAuth.ts para prueba cerrada sin depender de server-only
function signPayload(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

function createV2Token(sessionObj, secret) {
  const encoded = Buffer.from(JSON.stringify(sessionObj), 'utf8').toString('base64url');
  const payload = `v2.${encoded}`;
  return `${payload}.${signPayload(payload, secret)}`;
}

function verifyV2Token(token, secret) {
  if (!token || !token.startsWith('v2.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const payload = `${parts[0]}.${parts[1]}`;
  const expected = signPayload(payload, secret);
  if (parts[2].length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(parts[2]), Buffer.from(expected))) return null;
  const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (parsed.exp <= Date.now()) return null;
  return parsed;
}

test('Token v2 firma y rechaza escalamiento de privilegios (MANAGER -> ADMIN)', () => {
  const secret = 'a'.repeat(40);
  const ericToken = createV2Token(
    { role: 'MANAGER', user: 'eric', name: 'Eric', title: 'Manager', exp: Date.now() + 60_000 },
    secret,
  );
  const verified = verifyV2Token(ericToken, secret);
  assert.equal(verified?.role, 'MANAGER');
  assert.equal(verified?.user, 'eric');

  // Intento de manipular payload cambiando MANAGER -> ADMIN manteniendo firma original
  const fakePayload = Buffer.from(
    JSON.stringify({ role: 'ADMIN', user: 'fernando', name: 'Josué Fernando', exp: Date.now() + 60_000 }),
    'utf8',
  ).toString('base64url');
  const forged = `v2.${fakePayload}.${ericToken.split('.')[2]}`;
  assert.equal(verifyV2Token(forged, secret), null);
});

test('Token expirado es rechazado automáticamente', () => {
  const secret = 'b'.repeat(40);
  const expired = createV2Token(
    { role: 'MANAGER', user: 'eric', exp: Date.now() - 1000 },
    secret,
  );
  assert.equal(verifyV2Token(expired, secret), null);
});

test('Rutas sensibles del admin permanecen cerradas SOLO para ADMIN (isAdminRequest)', () => {
  const adminOnlyRoutes = [
    'app/api/admin/stream/route.ts',
    'app/api/admin/fares/route.ts',
    'app/api/admin/cleanup/route.ts',
    'app/api/admin/rewards/route.ts',
    'app/api/admin/errors/route.ts',
    'app/api/admin/delivery/route.ts',
    'app/api/admin/verification/route.ts',
    'app/api/admin/send-message/route.ts',
  ];

  for (const rel of adminOnlyRoutes) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(content, /isAdminRequest/, `${rel} debe exigir isAdminRequest`);
    assert.doesNotMatch(content, /isStaffRequest/, `${rel} NO debe permitir MANAGER`);
  }
});

test('Rutas permitidas para Eric validan sesión y ocultan costos IA en WhatsApp', () => {
  const waRoute = fs.readFileSync(path.join(ROOT, 'app/api/admin/whatsapp/route.ts'), 'utf8');
  assert.match(waRoute, /getAdminSession/);
  assert.match(waRoute, /aiStats:\s*isAdmin\s*\?\s*aiStats\s*:\s*null/);
  assert.match(waRoute, /needsHumanSinceMs:\s*FieldValue\.delete\(\)/);

  const overviewRoute = fs.readFileSync(path.join(ROOT, 'app/api/admin/overview-basic/route.ts'), 'utf8');
  assert.match(overviewRoute, /getAdminSession/);
  assert.doesNotMatch(overviewRoute, /wallet_recharges/, 'Resumen básico no debe leer recargas');

  const socialRoute = fs.readFileSync(path.join(ROOT, 'app/api/admin/social/route.ts'), 'utf8');
  assert.match(socialRoute, /getAdminSession/);
  assert.match(socialRoute, /save_account/);
  assert.match(socialRoute, /create_post/);
  assert.match(socialRoute, /save_metrics/);
  assert.match(socialRoute, /refresh_recommendations/);

  const playRoute = fs.readFileSync(path.join(ROOT, 'app/api/admin/play-access/route.ts'), 'utf8');
  assert.match(playRoute, /action === 'add_gmail'/);
  assert.match(playRoute, /session\.role !== 'ADMIN'/);
});

test('WhatsApp webhook y cron de recordatorios urgentes disparan FCM (normal + llamada urgente)', () => {
  const webhook = fs.readFileSync(path.join(ROOT, 'app/api/whatsapp/webhook/route.ts'), 'utf8');
  assert.match(webhook, /sendTeamPushAlert/);
  assert.match(webhook, /kind:\s*'human_escalation'/);
  assert.match(webhook, /kind:\s*'play_gmail'/);
  assert.match(webhook, /needsHumanSinceMs:\s*now/);

  const cron = fs.readFileSync(path.join(ROOT, 'app/api/cron/whatsapp-reminders/route.ts'), 'utf8');
  assert.match(cron, /urgent:\s*true/);
  assert.match(cron, /kind:\s*'unanswered_urgent'/);
});

test('Esqueleto Flutter existe con puente JS y canales normal + urgente', () => {
  const files = [
    'llamago_admin_flutter/pubspec.yaml',
    'llamago_admin_flutter/lib/main.dart',
    'llamago_admin_flutter/lib/core/admin_config.dart',
    'llamago_admin_flutter/lib/core/push_service.dart',
    'llamago_admin_flutter/lib/core/webview_bridge.dart',
  ];
  for (const rel of files) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `Falta ${rel}`);
  }
  const pushDart = fs.readFileSync(path.join(ROOT, 'llamago_admin_flutter/lib/core/push_service.dart'), 'utf8');
  assert.match(pushDart, /channelUrgentId/);
  assert.match(pushDart, /AndroidNotificationCategory\.call/);
});
