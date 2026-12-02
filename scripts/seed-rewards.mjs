#!/usr/bin/env node
/**
 * Recompensas de conductores: carga la configuración por defecto y las misiones de ejemplo
 * (solo si no existen). Lo mismo hace el botón «Cargar misiones de ejemplo» del panel.
 *
 *   node scripts/seed-rewards.mjs
 */
import { readFileSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
}
const account = JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_B64, 'base64').toString());
const db = getFirestore(initializeApp({ credential: cert(account), projectId: account.project_id }));

// Copia de DEFAULT_REWARDS_CONFIG y SAMPLE_MISSIONS (lib/rewards.ts)
const CONFIG = {
  referral: { active: true, endsAtMs: null, freeTrips: 2, points: 20, minTripBs: 5, maxPerDay: 10 },
  pointsPerRide: 5,
  pointsPerDelivery: 5,
  levels: [
    { id: 'BRONCE', name: 'Bronce', min: 0, prize: '' },
    { id: 'PLATA', name: 'Plata', min: 1500, prize: 'Vale de gasolina Bs 20' },
    { id: 'ORO', name: 'Oro', min: 4000, prize: 'Aceite para tu moto (1 litro)' },
    { id: 'PLATINO', name: 'Platino', min: 7500, prize: 'Chaleco oficial LlamaGO' },
    { id: 'DIAMANTE', name: 'Diamante', min: 12000, prize: 'Mochila térmica de delivery LlamaGO' },
  ],
};
const MISSIONS = [
  { title: 'Invita 3 pasajeros nuevos', description: 'Que se registren con tu link y hagan su primer viaje.', type: 'REFERRALS', target: 3, period: 'WEEKLY', rewardFreeTrips: 1, rewardPoints: 15, active: true, order: 1 },
  { title: 'Completa 20 viajes esta semana', description: 'Viajes terminados en LlamaGO.', type: 'RIDES', target: 20, period: 'WEEKLY', rewardFreeTrips: 2, rewardPoints: 10, active: true, order: 2 },
  { title: 'Completa 5 entregas de delivery', description: 'Pedidos entregados al cliente.', type: 'DELIVERIES', target: 5, period: 'WEEKLY', rewardFreeTrips: 0, rewardPoints: 10, active: true, order: 3 },
  { title: 'Tus primeros 10 viajes', description: 'Una sola vez, para empezar con todo.', type: 'RIDES', target: 10, period: 'ONCE', rewardFreeTrips: 2, rewardPoints: 10, active: true, order: 4 },
];

const cfgRef = db.doc('system_config/rewards');
if (!(await cfgRef.get()).exists) { await cfgRef.set({ ...CONFIG, updatedAtMs: Date.now() }); console.log('Configuración creada.'); }
else console.log('La configuración ya existía (no se tocó).');

const existing = await db.collection('reward_missions').limit(1).get();
if (existing.empty) {
  const batch = db.batch();
  MISSIONS.forEach((m) => batch.set(db.collection('reward_missions').doc(), { ...m, updatedAtMs: Date.now() }));
  await batch.commit();
  console.log(`${MISSIONS.length} misiones creadas.`);
} else console.log('Ya había misiones (no se tocaron).');
process.exit(0);
