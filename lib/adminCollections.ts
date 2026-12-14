/**
 * Catálogo de colecciones que muestra el panel de administración, explicadas
 * en lenguaje sencillo. Es seguro importarlo desde el navegador (sin secretos).
 */

export type CollectionGroupId = 'seguridad' | 'personas' | 'viajes' | 'delivery' | 'mandados' | 'dinero' | 'sistema';

export interface AdminCollection {
  /** Identificador estable que usa la URL del panel */
  id: string;
  /** Ruta real en Firestore */
  path: string;
  /** 'group' lee la subcolección en todos los viajes a la vez */
  kind: 'collection' | 'group';
  label: string;
  /** Qué es, en una frase para alguien que no es técnico */
  description: string;
  group: CollectionGroupId;
}

export const GROUP_LABELS: Record<CollectionGroupId, string> = {
  seguridad: 'Seguridad',
  personas: 'Personas',
  viajes: 'Viajes',
  delivery: 'Delivery',
  mandados: 'Mandados',
  dinero: 'Dinero',
  sistema: 'Sistema',
};

export const ADMIN_COLLECTIONS: AdminCollection[] = [
  {
    id: 'driver_verifications', path: 'driver_verifications', kind: 'collection', group: 'seguridad',
    label: 'Verificación de conductores',
    description: 'Solicitudes de los conductores con su carnet, foto del vehículo y rostro en vivo. Ábrela para ver las fotos y aprobar o rechazar.',
  },
  {
    id: 'driver_vehicles', path: 'driver_vehicles', kind: 'collection', group: 'seguridad',
    label: 'Vehículos de conductores',
    description: 'Cada moto, motocar o auto que un conductor registra con su foto y modelo. Se aprueban uno por uno.',
  },
  {
    id: 'sos_alerts', path: 'sos_alerts', kind: 'collection', group: 'seguridad',
    label: 'Alertas SOS',
    description: 'Cada vez que un pasajero pulsa el botón SOS durante un viaje: quién es, con qué conductor va, dónde está y los últimos mensajes.',
  },
  {
    id: 'chat_reports', path: 'chat_reports', kind: 'collection', group: 'seguridad',
    label: 'Observaciones en el chat',
    description: 'Reportes de apodos ofensivos, malas palabras o acoso. Cada uno guarda el chat completo, los datos de la persona reportada y la fecha.',
  },
  {
    id: 'users', path: 'users', kind: 'collection', group: 'personas',
    label: 'Usuarios',
    description: 'Todas las personas registradas en LlamaGO: pasajeros y conductores, con su teléfono, calificación y saldo.',
  },
  {
    id: 'online_drivers', path: 'online_drivers', kind: 'collection', group: 'personas',
    label: 'Conductores conectados',
    description: 'Los conductores que están en línea ahora mismo y aparecen en el mapa. Si se desconectan, desaparecen de aquí.',
  },
  {
    id: 'driver_boxes', path: 'driver_boxes', kind: 'collection', group: 'personas',
    label: 'Cuaderno de conductores',
    description: 'La libreta de cada conductor: cuánto ganó hoy y en total, cuántos viajes hizo y sus calificaciones.',
  },
  {
    id: 'rides', path: 'rides', kind: 'collection', group: 'viajes',
    label: 'Pedidos de viaje',
    description: 'Cada viaje que pide un pasajero, desde que busca conductor hasta que termina o se cancela.',
  },
  {
    id: 'active_requests', path: 'active_requests', kind: 'collection', group: 'viajes',
    label: 'Pedidos esperando conductor',
    description: 'Copia rápida de los pedidos para que los conductores los vean al instante. Se borran al cancelarse.',
  },
  {
    id: 'trips_history', path: 'trips_history', kind: 'collection', group: 'viajes',
    label: 'Historial de viajes',
    description: 'Respaldo permanente de los viajes terminados. Aquí queda el registro aunque el pedido original se borre.',
  },
  {
    id: 'messages', path: 'messages', kind: 'group', group: 'viajes',
    label: 'Mensajes del chat',
    description: 'Lo que se escriben pasajero y conductor durante un viaje, de todos los viajes juntos.',
  },
  {
    id: 'delivery_orders', path: 'delivery_orders', kind: 'collection', group: 'delivery',
    label: 'Pedidos de delivery',
    description: 'Cada pedido de comida: qué pidió, de qué restaurante, a dónde va, quién lo lleva y en qué estado está. Los restaurantes y su menú se editan en "Restaurantes y menú".',
  },
  {
    id: 'wallet_recharges', path: 'wallet_recharges', kind: 'collection', group: 'dinero',
    label: 'Recargas de saldo',
    description: 'Solicitudes de los conductores para cargar saldo por QR. Pendientes esperan tu aprobación en Telegram.',
  },
  {
    id: 'errand_orders', path: 'errand_orders', kind: 'collection', group: 'mandados',
    label: 'Pedidos de mandados',
    description: 'Compras en mercado, farmacia o tienda, envíos rápidos y favores: estado en vivo, pago base por QR al conductor, reloj de espera y total final.',
  },
  {
    id: 'errand_messages', path: 'messages', kind: 'group', group: 'mandados',
    label: 'Mensajes y QR (todos)',
    description: 'Historial en tiempo real de los mensajes, QRs y comprobantes enviados en chats.',
  },
  {
    id: 'system_config', path: 'system_config', kind: 'collection', group: 'sistema',
    label: 'Configuración interna',
    description: 'Ajustes internos del sistema. Normalmente no necesitas tocar nada aquí.',
  },
];

export const findCollection = (id: string) => ADMIN_COLLECTIONS.find((c) => c.id === id);
