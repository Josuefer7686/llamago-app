/** Versión visible de LlamaGO. */
export const APP_VERSION = '3.0';

/**
 * Época de los datos. Súbela cuando se borre la base de datos entera: todos los
 * teléfonos cierran sesión y muestran el aviso de reinicio.
 */
export const DATA_EPOCH = 4;

/**
 * Modo mantenimiento: si es true, TODOS (pasajeros y conductores) ven un aviso a pantalla completa
 * y no pueden usar la app. Para apagarlo: ponlo en false y haz push.
 */
export const MAINTENANCE = false;
