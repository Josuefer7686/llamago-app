---
trigger: always_on
description: Memoria persistente, estilo de trabajo, reglas de oro y contexto operativo de LlamaGO (Riberalta y Santa Cruz, Bolivia).
---

# Memoria y Reglas del Proyecto — LlamaGO

> Fuente técnica detallada del proyecto: `CLAUDE.md` en la raíz del repo (mantener siempre actualizado).
> Dueño: **Fernando (Josué Fernando Maita)**.

## 1. Estilo de Trabajo y Comunicación
- Habla en **español claro, informal y corto**, sin jerga técnica innecesaria.
- Entrega cosas **terminadas, completas y verificadas**. Di siempre de forma honesta qué verificaste y qué NO verificaste.
- **Diseño no genérico:** identidad negro + dorado pulido, animaciones con intención. Usa las skills de diseño instaladas (`impeccable`, `design-taste-frontend`, `emil-design-eng`, `mobile-native`, `apple-design`, `gestures`, `animate`, `choreograph`, `break-ui`).
- **Regla global de diseño adaptable (PWA y app nativa):** toda pantalla, modal, sheet, header y tarjeta debe verse completa y sin deformarse en cualquier celular (corto, largo, ancho o angosto, desde 320px). Los modales/sheets SIEMPRE se renderizan por encima de todo (`createPortal` + `z-[999]`, `max-h-[86dvh]`, `flex-col` con cuerpo scrolleable y `pb-safe`) para que nunca queden cortados ni tapados por otras capas.
- **Simplicidad extrema:** usuarios poco técnicos en Riberalta → menos pasos, palabras claras, botones grandes.
- **Cero rastros de "RiberGO":** nunca reintroducir el nombre viejo en código, textos, imágenes ni docs (solo el username interno de Telegram `@RiberGoBot` no se puede cambiar; nombre visible "LlamaGO Admin Bot").
- **Antes de borrar datos reales de producción o enviar mensajes a usuarios reales, pregunta siempre al dueño.**
- **APKs locales:** una vez subida una APK a GitHub Releases, borrar siempre las `.apk` locales del Escritorio y de `llamago_flutter/build/app/outputs/flutter-apk/` para no llenar el disco, salvo que el dueño pida conservarlas.

## 2. Infraestructura y Flujo de Despliegue
- **Repo:** `github.com/Josuefer7686/llamago-app`, rama `main`. Cada `git push origin main` despliega automáticamente a producción en Vercel (`https://llamago.vercel.app`, proyecto `llamago`).
- **Firebase:** proyecto `llamago-bo` (Firestore en São Paulo; Auth con Google y correo/contraseña `@llamago.bo`; SMS sin activar).
- **Clave local de sesión:** `llamago-session-v1`. `lib/appVersion.ts`: `DATA_EPOCH = 4`, `MAINTENANCE = false`.
- **Checklist por cada cambio en la app:**
  1. `npx tsc --noEmit` y `npx eslint <archivos>` limpios.
  2. Subir versión del service worker en `public/sw.js` (`CACHE_NAME = 'llamago-v4.xx'`, actual `llamago-v4.51`) y actualizar `CLAUDE.md`.
  3. Nunca subir tokens, llaves ni `.env*`.
  4. Scripts temporales con `firebase-admin` leyendo `FIREBASE_SERVICE_ACCOUNT_B64` de `.env.local` (borrar el script temporal y datos de prueba al terminar).
- **Consultas de Firestore:** solo igualdad y filtrar en memoria (evita requerir índices compuestos).
- **Reglas de Firestore:** `node scripts/publish-rules.mjs` publica `firestore.rules`; `npm run test:rules` corre las 32 pruebas (requiere Java).
- **Prueba cerrada aislada ("hagamos una prueba"):** `npm run test:closed` corre el flujo end-to-end contra el Emulador local de Firestore (sin tocar producción ni molestar a usuarios reales; requiere Java).
- **Mantenimiento BD:** `node scripts/db-maintenance.mjs counts | backup | wipe --yes <col> | reset-all --yes`. `node scripts/seed-delivery.mjs [--remove]` maneja los 4 negocios demo. `node scripts/seed-rewards.mjs` siembra recompensas.

## 3. Reglas de Negocio y Seguridad (NO ROMPER)
- **Dinero y billetera:** el saldo SOLO lo acredita el servidor (webhook Telegram o rutas admin/servidor). El cliente jamás puede subir `walletBalance` ni `freeTripsRemaining`. QR de recarga: `public/qr-recarga.png` (Banco Unión/Yasta, monto 0, QR sin alterar). Comisión LlamaGO: **Bs 1 por viaje/entrega**.
- **Telegram solo avisa** (verificaciones, solicitudes de negocios, SOS, premios); la aprobación humana de conductores y negocios se hace en `/admin` (recargas de billetera siguen por webhook con verificación estricta de `X-Telegram-Bot-Api-Secret-Token` y `TELEGRAM_ADMIN_CHAT_ID`).
- **Roles inmutables:** un usuario elige Pasajero o Conductor una sola vez. El cambio de vehículo del conductor vive solo en `ProfileView`, nunca en `DriverHome`.
- **Verificación de conductores:** entra solo con identidad `APPROVED` y ≥1 vehículo `APPROVED`. Aprobación final humana en `/admin → Seguridad`.
- **Tarifas actuales:**
  - **Riberalta (por km de calle, fijo):** Mototaxi `Bs 3 + 1/km (mín 5)`, Auto `Bs 5 + 3/km (mín 10)`, Motocar `Bs 15 + 3/km (mín 25)`, Remolcada `Bs 15 fija`. Sin multa por cancelación. Recojo lejano: >1 km suma `+0,50/km` (máx Bs 3, 100 % al conductor). Destino escrito a mano → taxímetro GPS del conductor.
  - **Santa Cruz (por minutos, fijo):** `system_config/fares_SANTA_CRUZ`, Mototaxi `4 + 0,50/min (mín 6)`, Auto `5 + 0,65/min (mín 8)` con 5 categorías (`Ahorro`, `Estándar`, `Rápido`, `Confort`, `Premium`). Sin motocar ni remolcada.
- **Delivery (2 en 1: Comida | Tiendas):** sin carrito visible (botón "Pedir" → "Confirma tu pedido"; tiendas 1 toque si sin opciones). **100 % prepago por QR** (`AWAITING_PAYMENT` → comprobante al bot Telegram Admin → al aprobar pasa a `PLACED` y se lanza a repartidores). El repartidor **no paga en el local, no cobra al cliente y nunca ve el precio de los productos** (solo su ganancia de envío); su pago se transfiere a su **QR personal de delivery** guardado en su billetera. Envío `4 Bs + 1 Bs/km (mín 6, máx 30)`. Promo de bienvenida: 5 primeros pedidos a mitad de envío; la otra mitad (máx Bs 10) se acredita al repartidor como **crédito de billetera** (solo comisiones, no efectivo; nunca subsidiar en efectivo). Planes de publicidad semanales: Destacado Bs 10 / Premium Bs 20 (cobro manual).
- **Prueba local Linux obligatoria (cuota Shorebird):** todo cambio de Flutter se compila y prueba primero localmente en Linux Desktop con 2 ventanas simultáneas (Pasajero + Conductor/Delivery) usando el puente local (`scripts/local-delivery-dev-server.mjs`) **antes** de lanzar parches OTA en Shorebird (cuota de 5.000 actualizaciones gratis).
- **Portal de negocios (`/restaurante`):** registro propio con cookie `rg_rest` (no Firebase Auth). El dueño ve "estará publicado próximamente"; **NUNCA decirle que las fotos se mejoran con IA**.
- **Recompensas de conductores:** solo para conductores (el pasajero no ve nada). Invitación **solo por link** (`?ref=CODIGO`, sin códigos manuales) para conseguir pasajeros. Puntos solo para niveles con premios físicos entregados a mano (no canjeables). Todo premio lo da el servidor (`lib/rewardsServer.ts`).

## 4. Trampas Operativas Conocidas
- **Cuota de Firestore:** el 4 dic 2026 se cayó al agotar las 50.000 lecturas gratis/día. Dueño ya hizo prepago $30 + tiene crédito $300 en Google Cloud, pero falta activar plan Blaze en Firebase y reducir lecturas pesadas (presencia cada 60 s, mapa en vivo cada 10 s, `onSnapshot` varios).
- **Google Maps:** clave `NEXT_PUBLIC_GOOGLE_MAPS_KEY` ya en `.env.local`, pero APIs sin activar y tema **pausado** por pedido del dueño (no retomar salvo que él lo pida). Nunca guardar datos de Google en Firestore.
- **Service Worker (`public/sw.js`):** jamás cachear ni interceptar `/api/*` ni peticiones POST.
- **`pkill -f`:** puede matar el propio shell; matar procesos solo por PID.
- **Riesgos conocidos aceptados por ahora:** comisión de viajes urbanos y calificaciones aún se escriben desde el cliente.
