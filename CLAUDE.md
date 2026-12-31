# MANUAL DE CONTEXTO TÉCNICO Y ARQUITECTURA DE LLAMAGO APP
> **Documento maestro para Claude y asistentes de IA.**  
> Contiene la especificación completa del sistema, arquitectura, listado detallado de archivos, base de datos, flujos de usuario, integraciones y comandos operativos.

---

## 1. VISIÓN GENERAL DE LA APLICACIÓN

### ¿Qué es LlamaGO?
**LlamaGO** es una Progressive Web App (PWA) de transporte y logística diseñada específicamente para la ciudad de **Riberalta** y la ruta interprovincial **Riberalta ↔ Guayaramerín** (Departamento del Beni, Bolivia).

### Modalidades del Sistema
1. **Transporte Urbano en Riberalta:**
   - **Mototaxi:** El transporte más popular de Riberalta (precio base sugerido: 10 BOB). Opción de auxilio "remolcada con pie".
   - **Taxi Auto:** Transporte en vehículos de 4 ruedas (precio base en chat: 35 BOB). Sin opción de remolcada.
   - **Motocar:** Transporte de carga ligera o pasajeros en torito/motocarro (precio base en chat: 50 BOB). Sin opción de remolcada.
2. **Terminal Interprovincial (Riberalta ↔ Guayaramerín):**
   - Salidas programadas de vagonetas (Toyota Noah / Toyota Ipsum).
   - Selección interactiva de asientos en mapa 3D/2D del vehículo.
   - Contratación de "Expresos" privados puerta a puerta.
   - Envío y seguimiento de "Encomiendas" con código de rastreo.
3. **Billetera Digital del Conductor (Wallet):**
   - Sistema de saldo prepagado por QR (Yasta / Al Toque de Banco Unión / bancos bolivianos).
   - Verificación automatizada con Bot de Telegram (`@LlamaGoBot`) con botones de 1 toque `[ ✅ Aprobar ]` / `[ ❌ Rechazar ]`.
   - Experiencia háptica estilo Apple Pay, banner superior iOS Dynamic Island y canal oficial de soporte en mensajes.

---

## 2. STACK TECNOLÓGICO Y DEPENDENCIAS

| Capa | Tecnología | Versión / Detalle |
| :--- | :--- | :--- |
| **Framework Web** | Next.js (App Router) | `15.1.7` (React 19) |
| **Lenguaje** | TypeScript | `5.9.3` (Modo estricto) |
| **Estilos** | Tailwind CSS | `4.1.11` + tw-animate-css |
| **Animaciones** | Framer Motion (`motion`) | `12.23.24` |
| **Gestor de Estado** | Zustand + persist | `5.0.15` (Guardado en `localStorage` con clave `llamago-session-v1`) |
| **Base de Datos & Auth** | Google Cloud Firestore & Firebase Auth | `12.19.0` |
| **Mapas** | Leaflet + React-Leaflet | `1.9.4` con OpenStreetMap |
| **Audio** | Web Audio API nativa | Síntesis procedural en tiempo real (`AudioContext`), sin archivos MP3 pesados |
| **Hápticos** | Navigator Vibrate API | Patrones rítmicos estilo iOS (`[20, 40, 25, 45, 60]`) |
| **PWA & Offline** | Service Worker nativo | `public/sw.js` (Versión `llamago-v5.19`), red primero sin caché vieja de HTML/JS/CSS y bypass a `/api/*` |
| **Hosting & Deploy** | Firebase App Hosting + Hosting | Dominio oficial: `https://llamago-bo.web.app` (Backend `llamago` en `us-central1`, conectado a GitHub `origin/main`; migrado 100% desde Vercel + Shorebird Patch #10) |
| **Bot Telegram** | Telegram Bot API | `@LlamaGoBot` (token SOLO en variables de entorno, ver §6) |

---

## 3. ARQUITECTURA Y LISTADO EXHAUSTIVO DE ARCHIVOS

### 3.1. Raíz y Configuración
- [`package.json`](package.json): Dependencias, scripts (`dev`, `build`, `start`, `lint`).
- [`tsconfig.json`](tsconfig.json): Configuración de TypeScript con alias `@/*` apuntando a la raíz.
- [`next.config.ts`](next.config.ts): Configuración de Next.js, optimizaciones PWA e imágenes.
- [`firestore.rules`](firestore.rules): Reglas completas de seguridad para Cloud Firestore.
- [`firebase.json`](firebase.json): Configuración de proyecto Firebase.
- [`.env.local`](.env.local) / [`.env`](.env): Variables de entorno locales y tokens.

### 3.2. Directorio `app/` (Next.js App Router)
- [`app/page.tsx`](app/page.tsx): Punto de entrada principal. Controla el cambio de vistas de la máquina de estados: `SPLASH` -> `LOGIN` / `REGISTER` -> `ROLE_SELECTION` -> `MAIN_APP`. Registra el Service Worker y observa la sesión de Firebase Auth.
- [`app/layout.tsx`](app/layout.tsx): Layout raíz. Configura metatags de PWA, viewport móvil (`width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`), fuentes y tema oscuro.
- [`app/globals.css`](app/globals.css): Definición de tokens de diseño, colores institucionales (Gold Primary `#FFC61A`, Gold Light `#FFD84D`, Obsidian Background `#05080B`, Surface `#0B1116`, Surface-2 `#111920`), utilidades para iOS Safe Area (`pt-safe`, `pb-safe`) y scrollbars invisibles.
- [`app/not-found.tsx`](app/not-found.tsx): Página 404 personalizada con redirección a inicio.
- [`app/api/wallet/request-topup/route.ts`](app/api/wallet/request-topup/route.ts): **Ruta Serverless POST.** Recibe el FormData del comprobante de pago subido por el chofer, guarda la solicitud en Firestore (`wallet_recharges`), y envía inmediatamente la fotografía a Telegram con el caption formateado y los botones de aprobación rápida inline.
- [`app/api/wallet/telegram-webhook/route.ts`](app/api/wallet/telegram-webhook/route.ts): **Ruta Serverless POST.** Webhook oficial de Telegram. Procesa comandos de texto (`/start`) y clics en botones inline (`approve:rec-xxx`, `reject:rec-xxx`). Acredita atómicamente el saldo en `users/{driverId}.walletBalance`, actualiza Firestore y edita el mensaje en Telegram.

### 3.3. Directorio `components/views/` (Vistas Principales)
- [`SplashView.tsx`](components/views/SplashView.tsx): Pantalla de inicio con logo animado de LlamaGO, aura dorada y animación de carga.
- [`LoginView.tsx`](components/views/LoginView.tsx): Inicio de sesión con Google Popup o mediante Teléfono/Contraseña, teclado numérico y validación de credenciales.
- [`RegisterView.tsx`](components/views/RegisterView.tsx): Formulario de registro de nuevos usuarios (Nombre, teléfono boliviano +591, correo, avatar).
- [`RoleSelectionView.tsx`](components/views/RoleSelectionView.tsx): **Selección Permanente de Rol.** El usuario escoge una sola vez entre "Pasajero" o "Conductor". Si escoge Conductor, selecciona su vehículo inicial (Mototaxi, Taxi Auto o Motocar). Una vez elegido, no puede alternar roles.
- [`MainAppView.tsx`](components/views/MainAppView.tsx): Contenedor maestro de la aplicación una vez logueado. Monta la barra de navegación inferior, los modales de permisos de ubicación GPS, el banner de Toast de mensajes en carrera y el banner superior **Dynamic Island** para alertas de recarga de saldo.
- [`PassengerHome.tsx`](components/views/PassengerHome.tsx): Pantalla principal del pasajero: mapa interactivo con conductores en vivo, selector de servicio (Mototaxi/Auto/Motocar/Remolcada), fijación de origen y destino, caja de oferta de tarifa, negociación y seguimiento en tiempo real.
- [`DriverHome.tsx`](components/views/DriverHome.tsx): Pantalla principal del conductor: switch de conexión ONLINE/OFFLINE, radar de solicitudes entrantes, temporizador de 15 segundos con avisos sonoros/hápticos de urgencia, panel de carrera activa y chat.
- [`IncomeView.tsx`](components/views/IncomeView.tsx): Pantalla de ingresos y billetera del chofer. Tarjeta digital con saldo en BOB, desglose de ganancias de hoy vs histórico, botón de recarga QR y lista de viajes realizados.
- [`MessagesView.tsx`](components/views/MessagesView.tsx): Centro de mensajes. Incluye el canal oficial fijado **"Billetera & Finanzas LlamaGO"** (historial de comprobantes y recargas aprobadas), además del chat en vivo durante la carrera con mensajes predefinidos y teclado adaptativo.
- [`ProfileView.tsx`](components/views/ProfileView.tsx): Perfil de usuario, estadísticas de viajes, calificaciones en estrellas, configuración de sonido/hápticos, botón para choferes de "Cambiar tipo de vehículo" y cierre de sesión.
- [`TripsView.tsx`](components/views/TripsView.tsx): Historial detallado de carreras anteriores completadas, fechas, costos y conductores/pasajeros.

### 3.4. Directorio `components/modals/` (Ventanas Modales)
- [`QrTopupModal.tsx`](components/modals/QrTopupModal.tsx): Modal de recarga de saldo por QR. Selector de montos (10, 20, 50, 100 BOB), generación de QR dinámico, selector de archivo de comprobante, animación de confirmación estilo Apple Pay (`receiptSentChime` + `iosPaymentProcessing`), aros concéntricos pulsantes con checkmark SVG y escucha en tiempo real.
- [`DriverVehicleModal.tsx`](components/modals/DriverVehicleModal.tsx): Modal para que el conductor cambie su vehículo activo (Mototaxi, Motocar, Taxi Auto) desde su perfil, actualizando Firestore.
- [`DriverWalletTutorialModal.tsx`](components/modals/DriverWalletTutorialModal.tsx): Tutorial interactivo de bienvenida para nuevos conductores (explica las comisiones justas, los 5 viajes de regalo y cómo recargar).
- [`IosLocationPermissionModal.tsx`](components/modals/IosLocationPermissionModal.tsx): Modal estilo iOS que solicita de forma amigable el permiso de geolocalización GPS nativa.
- [`NegotiationChatModal.tsx`](components/modals/NegotiationChatModal.tsx): Modal flotante de contraoferta y negociación de tarifas entre pasajero y conductor.
- [`SmartPwaInstallModal.tsx`](components/modals/SmartPwaInstallModal.tsx): Modal inteligente que detecta si el usuario está en Android (evento `beforeinstallprompt`) o iOS Safari (guía paso a paso "Compartir -> Agregar al inicio").

### 3.5. Directorio `components/shared/` (Componentes Reutilizables)
- [`BottomNavigation.tsx`](components/shared/BottomNavigation.tsx): Barra de navegación inferior móvil con pestañas dinámicas según el rol (pasajero: Inicio, Delivery, Viajes, Mensajes, Mi cuenta; conductor: Inicio, Pedidos, Premios, Viajes, Ingresos, Perfil), con retroalimentación háptica.
- [`IosDynamicIslandNotification.tsx`](components/shared/IosDynamicIslandNotification.tsx): Banner flotante superior estilo Dynamic Island de iOS 18 para notificaciones de recarga de saldo aprobadas/rechazadas, deslizable para descartar con auto-cierre.
- [`IosMessageToast.tsx`](components/shared/IosMessageToast.tsx): Notificación flotante superior para nuevos mensajes de chat durante un viaje cuando el usuario no está en la pestaña de mensajes.
- [`IosModal.tsx`](components/shared/IosModal.tsx): Envoltorio base para modales con fondo difuminado, tirador superior para arrastrar y animaciones suaves de entrada/salida.
- [`IosSpinner.tsx`](components/shared/IosSpinner.tsx): Indicador de carga circular con las aspas clásicas de iOS.
- [`IosToastOverlay.tsx`](components/shared/IosToastOverlay.tsx): Overlay a pantalla completa con spinner o checkmark gigante para operaciones críticas.
- [`CustomNumericKeypad.tsx`](components/shared/CustomNumericKeypad.tsx): Teclado numérico táctil personalizado para montos o teléfonos con sonidos de tecleo procedurales.
- [`OtpPinInput.tsx`](components/shared/OtpPinInput.tsx): Entradas de casillas individuales para códigos SMS de verificación.
- [`PwaInstallBanner.tsx`](components/shared/PwaInstallBanner.tsx): Barra fija superior/inferior para invitar a instalar la app en el dispositivo.
- [`LlamaGoCard.tsx`](components/shared/LlamaGoCard.tsx): Tarjetas contenedoras con bordes de cristal y sombras obsidian.
- [`IosMapLoader.tsx`](components/shared/IosMapLoader.tsx): Placeholder de carga elegante para cuando el mapa de Leaflet se está montando en el navegador.

### 3.6. Directorio `components/passenger/` y `components/terminal/`
- [`BottomSheet.tsx`](components/passenger/BottomSheet.tsx): Panel inferior arrastrable (solo el asa arrastra; se esconde dejando el título y vibra en oleada). Contenido con scroll propio y botón principal fijo al pie.
- **Lugares** (`hooks/usePlaces.ts`, `lib/places.ts`, `lib/placesServer.ts`): TODOS viven en UN documento `system_config/places` (`items[]`, ~600, ~150 KB → la app los lee con 1 lectura vía `/api/places`, caché 15 s; el teléfono la renueva al abrir el buscador si pasó 1 min). Se editan en `/admin` → **Lugares del buscador** (`PlacesManager.tsx`: filtros, tipo, coordenadas escritas/pegadas con `lib/coords.ts`, mapa para marcar). Semilla: `data/places-seed.json` (OpenStreetMap `scripts/import-osm-places.mjs` + Overture `scripts/import-overture-places.py`) subida con `node scripts/seed-places.mjs --yes` (no pisa lo existente). NO copiar datos de Google Maps. Orden en el buscador: lo agregado a mano → locales → barrios → calles (`rank`). En el mapa salen con icono por tipo (`lib/placeIcons.ts`) desde zoom 16 (máx. 70, nombre desde zoom 17); tocar → "Ir aquí" (evento `llamago:go_place`).
- **Buscador sin resultados:** solo 2 botones: "Ir a «lo escrito»" (destino de texto → **taxímetro**) y "Elegir en el mapa" (punto exacto → precio fijo por km).
- **Taxímetro km = Bs** (`lib/fares.ts` `meterTariff/meterPrice`, `hooks/useTripMeter.ts`, `components/shared/TaxiMeter.tsx`): si el destino no tiene punto en el mapa (texto o "acordar en persona"), el viaje guarda `meter {start, perKm, min, surge}` al pedirlo y el precio se mide con el GPS del CONDUCTOR desde "Iniciar viaje" (filtra precisión > 40 m, tramos < 12 m y saltos > 130 km/h; guarda en localStorage por si recarga). El conductor escribe `meterKm`/`price` en `rides` cada ≤10 s; el pasajero ve el mismo contador en vivo. Al terminar, `completeDriverTrip` guarda el precio final y los km. La remolcada sigue con precio fijo.
- **Elegir en el mapa** ([`MapPicker.tsx`](components/passenger/MapPicker.tsx)): pin fijo al centro; el mapa avisa su centro con eventos `llamago:map_center*` (`MapCenterReporter` en `MapComponent`) y el nombre de la calle sale de Nominatim (OSM, gratis, 1 consulta por segundo).
- [`DestinationSearch.tsx`](components/passenger/DestinationSearch.tsx): Buscador con autocompletado sobre `RIBERALTA_DESTINATIONS` (45 lugares con coordenadas de OpenStreetMap y alias). Elegir un lugar muestra el botón **Ir**, que abre el panel de confirmación (`CONFIRMING`).
- [`ServicePicker.tsx`](components/passenger/ServicePicker.tsx): Selector de tipos de vehículos urbanos con iconos oficiales nativos.
- [`OfferStepper.tsx`](components/passenger/OfferStepper.tsx): Botón redondo con el precio y botones −/+ (de 1 en 1 hasta 20 Bs, luego de 5 en 5; 5–200 Bs). Se usa al confirmar y mientras se busca conductor (con radar).
- [`SafetyBanner.tsx`](components/passenger/SafetyBanner.tsx): Consejos de seguridad y verificación de placa del conductor.
- [`TerminalView.tsx`](components/terminal/TerminalView.tsx): Interfaz de la Terminal Interprovincial Riberalta ↔ Guayaramerín (Salidas, Expresos y Encomiendas).
- [`SeatPickerModal.tsx`](components/terminal/SeatPickerModal.tsx): Selector interactivo de asientos en vagonetas Noah / Ipsum.

- **Pulso de pasajeros/conductores en línea** (panel `/admin` → Resumen, `LiveBalance.tsx`): cada teléfono manda un latido cada 60 s con la pantalla visible (`services/presenceClient.ts` → `POST /api/presence`, desde `MainAppView`) a `presence/{uid}` y marca la hora en `presence_hours/{día-hora Bolivia}` (solo servidor, sin reglas para clientes). `GET /api/admin/pulse?region=` da en línea (últimos 3 min), pedidos esperando, promedio por hora de los últimos 7 días y viajes de hoy con «Primer/Segundo… viaje». Botones: WhatsApp (`wa.me/?text=` con el mensaje armado; el dueño elige el grupo) y `POST /api/admin/alert-drivers` (push a conductores de esa ciudad con avisos activados, máx. 1 cada 5 min; doc `system_config/driver_alert`). Al conductor, al terminar un viaje, le sale la felicitación del día (`lib/tripCount.ts`) y en Ingresos «Primer viaje hecho 🎉». El push solo llega a quien activó avisos (en iPhone la app debe estar instalada en inicio).

- **Pasajeros en línea para el conductor** (`GET /api/driver/passengers-online`, `hooks/usePassengersOnline.ts`, `PassengersLayer` en `MapComponent`, chip en `DriverHome`): el conductor (conectado o no, sin viaje activo) ve puntos azules de los pasajeros con la app abierta (últimos 3 min, su ciudad) y el texto «N pasajeros en línea». Sin nombres y con la ubicación redondeada a ~110 m (privacidad); solo responde a usuarios con rol DRIVER.
- **Errores de la app (depurador automático)** (`lib/errorReporter.ts`, `ErrorReporterInit` en `app/layout.tsx`, `app/error.tsx` + `global-error.tsx` → `CrashScreen`, `POST /api/errors`, `/admin` → `ErrorsView`, API `/api/admin/errors` GET/DELETE): el teléfono anota los últimos 30 pasos (toques por nombre de botón, pestañas, llamadas `/api` que fallan; NUNCA lo escrito en campos) y cuando hay un fallo (`error`, `unhandledrejection` o caída de React) lo manda solo a `client_errors` (solo servidor), agrupado por huella con contador, dispositivo, rol/estado y quién lo sufrió. La persona ve «Algo salió mal… ya avisamos» en vez del error de Next. Límites: 8 envíos por sesión, 10/min por IP, 30 KB.
- **Mapa en vivo** (`/admin` → `LiveMapView.tsx`/`LiveMap.tsx`, `GET /api/admin/live-map`): solo para mirar. Puntos con nombre de conductores (dorado) y pasajeros (azul) con la app abierta en los últimos 3 min, por ciudad, cada 10 s. El latido de presencia ahora manda también `lat/lng` (del GPS del teléfono) y se guarda en `presence/{uid}`; el conductor conectado usa su GPS de `online_drivers`. Quien aún no actualizó la app sale en la lista como «sin GPS».

- **Mensajes y pedidos** (`/admin` → `MessagesCenter.tsx`): (1) botón de prueba de notificación a una persona con avisos activados; (2) análisis de pedidos (`GET /api/admin/demand-report`: pedidos por hora, sin conductor, destinos, zonas de recogida de ~300 m, vehículo, quiénes se quedaron sin viaje con botón de WhatsApp; oculta por defecto los cancelados en <10 s, casi siempre pruebas); (3) envío de avisos push (`POST /api/admin/send-message`: audiencias `user`/`drivers`/`passengers`/`list`, plantillas «horas pico» y «ya hay conductores», solo a quien tiene push, 1 envío masivo cada 3 min por grupo, registro en `admin_messages`). `lib/adminMessaging.ts`.

- **Portal de negocios (marketplace gratis)** (`/restaurante`, `components/restaurant/`, APIs `/api/restaurant/{auth,me,report}`, admin `/api/admin/restaurant-requests` + `RestaurantRequests.tsx` = «Negocios nuevos»): restaurantes, tiendas, farmacias, licorerías, pulperías… se registran SOLOS (celular + contraseña; cuenta propia en `restaurant_accounts`, cookie `rg_rest` firmada con `ADMIN_SESSION_SECRET`, NO Firebase Auth para no mezclarse con la sesión de la app). Registro paso a paso que se guarda en cada paso (tipo → datos → ubicación con GPS/mapa → foto del local por fuera + logo o letrero → productos con tamaños/extras/salsas → enviar). Estados `restaurants.status`: DRAFT → PENDING → APPROVED/REJECTED (los negocios antiguos sin `status` cuentan como aprobados). Mientras no esté APPROVED `active:false` (la app solo lista `active==true`). Al enviar avisa por Telegram. El dueño solo ve «estará publicado próximamente»: NUNCA se le dice que se mejoran las fotos con IA. Fotos: documentos `restaurant_images/{r_<id>_cover|logo | i_<itemId>}` servidos por `/api/img/<clave>?v=` (caché larga) para que `restaurants`/`menu_items` queden livianos; `photoStates`/`photoState` = ORIGINAL|ENHANCED. En `/admin` → Negocios nuevos: Por revisar / Fotos por mejorar (descargar, subir la mejorada o marcar lista) / Todos, aprobar o pedir correcciones, restablecer contraseña (da una temporal para mandar por WhatsApp) y solicitudes de publicidad (`ad_requests`, «Ya cobré: activar» usa `setPlan`). Panel del dueño: Inicio (abierto/cerrado, pedidos en curso con sonido, solo el primer nombre del cliente), Productos (agotado/borrar/editar), Ganancias (solo entregados; 100 % del subtotal es suyo, sin comisión), Publicidad (explica y pide Destacado/Premium; el cobro sigue manual) y Mi negocio. Enlace «¿Tienes un negocio?» al final de la lista de Delivery. Pendiente: sin recuperar contraseña por sí solo (lo hace el admin), el dueño no acepta/rechaza pedidos (los toma el repartidor).

- **Avisos únicos a una persona** (`user_notices/{id}`, solo servidor; `GET/POST /api/notices`, `components/notices/NoticeHost.tsx` montado para pasajeros en `MainAppView`): recuadro que sale una vez al abrir la app. Tipo `RATE_DRIVER` = calificar a un conductor con estrellas y comentario (el servidor actualiza `driver_boxes`, `users.rating`, `trips_history`). Se crean con un script de servidor (no hay pantalla en el panel todavía).

### 3.6b. Panel de administración (`/admin`)
Visor en vivo de Firestore en español, solo para el dueño. **Lee por el servidor** (Admin SDK) porque las reglas cierran la base a los clientes.
- [`app/admin/`](app/admin): página y layout (noindex, pantalla completa). La app móvil vive en el grupo `app/(app)/`.
- [`app/api/admin/login`](app/api/admin/login/route.ts): contraseña → cookie `rg_admin` httpOnly, firmada, 12 h; 5 intentos por IP cada 10 min. [`lib/adminAuth.ts`](lib/adminAuth.ts).
- [`app/api/admin/stream`](app/api/admin/stream/route.ts): SSE en vivo por colección (`onSnapshot`, se reconecta cada 55 s); [`summary`](app/api/admin/summary/route.ts): conteos; [`names`](app/api/admin/names/route.ts): id → nombre (caché 5 min).
- [`lib/adminCollections.ts`](lib/adminCollections.ts): catálogo y descripciones de cada colección. Para añadir una colección nueva: agregarla aquí y sus columnas en [`components/admin/columns.tsx`](components/admin/columns.tsx).
- Solo lectura: el panel no escribe nada en la base de datos.

### 3.6c. Seguridad del pasajero y chats
- **SOS** ([`SosButton.tsx`](components/passenger/SosButton.tsx)): visible durante el viaje; aviso de 3 s solo con vibración (sin sonido, cancelable) y luego `POST /api/safety/sos` → documento en `sos_alerts` + aviso por Telegram al admin.
- **Reporte de chat** (`POST /api/safety/report`): el servidor copia el chat real, datos del reportado y fecha a `chat_reports` ("Observación en el chat"). Ambas colecciones son solo-servidor y se ven en `/admin` → Seguridad. Las rutas verifican el token de Firebase (`lib/safety.ts`).
- **Mensajes**: el canal "Billetera & Finanzas" es solo para conductores. El chat de un viaje terminado queda de solo lectura (también en `firestore.rules`); se borra de la lista con pulsación larga (`hiddenChatIds`, solo local).

### 3.6d. Verificación de conductores (identidad + vehículos)
- Al elegir "Soy conductor" ya no hay formulario de vehículo: el conductor entra a [`DriverVerificationGate.tsx`](components/driver/DriverVerificationGate.tsx) (envuelve `MainAppView`). **Primer registro (modo `full`)**: intro, elegir 1–3 vehículos (moto, motocar, auto; foto y modelo de cada uno), nombre completo + carnet, carnet anverso/reverso y rostro en vivo.
- **Vehículos adicionales (modo `vehicles`)**: desde Perfil → "Mis vehículos" ([`DriverVehicleModal.tsx`](components/modals/DriverVehicleModal.tsx)) solo pide foto y modelo (sin carnet ni rostro). Trabaja con un vehículo a la vez: `POST /api/driver/vehicles {action:'activate'}` fija `users.vehicleType/motorcycle` solo si está aprobado.
- Entra a la app quien tenga identidad `APPROVED` y ≥1 vehículo `APPROVED`. Estados de persona: `NONE/PENDING/APPROVED/REJECTED/BANNED` (`driver_verifications/{uid}`); vehículos en `driver_vehicles/{uid}_{TIPO}` con fotos en `driver_vehicle_photos`; rostro en `driver_media`, carnet en `driver_id_docs` (solo admin).
- Rostro: [`lib/faceEngine.ts`](lib/faceEngine.ts) (face-api.js desde jsDelivr, en el teléfono): giro de cabeza a un lado y al contrario + comparación con el carnet (distancia ≤ 0.6; tras 3 intentos fallidos pasa marcada "Revisar a mano"). No es infalible: **la aprobación final es humana**.
- **Panel `/admin` → Seguridad** (única parte con escritura, vía `/api/admin/verification`, lógica en `lib/driverVerification.ts`): aprobar (aprueba también los vehículos pendientes), rechazar con motivo, **segunda oportunidad** (borra todo el historial y permite registrarse de cero), **banear** (permanente hasta "Quitar baneo") y por vehículo aprobar/rechazar/borrar.
- **Telegram solo avisa** (texto, sin fotos ni botones) que hay una solicitud o vehículo nuevo; se revisa en el panel.
- El pasajero ve foto del vehículo (del tipo pedido), rostro, nombre completo y modelo ([`DriverIdentityCard.tsx`](components/driver/DriverIdentityCard.tsx)); solo los participantes del viaje pueden pedir esa tarjeta (`/api/driver/card`).
- Tutorial de bienvenida ([`DriverWalletTutorialModal.tsx`](components/modals/DriverWalletTutorialModal.tsx)): 5 pantallas animadas con simulador de comisión.
- Sin placa por ahora (en Riberalta casi no existen).

### 3.6e. Delivery (comida a domicilio)
- Pestaña **Delivery** del pasajero y **Pedidos** del conductor (5.ª pestaña de la barra inferior; punto/contador cuando hay algo nuevo). Atajo "¿Hambre? Pide delivery" en el inicio.
- Pasajero ([`components/delivery/`](components/delivery)): interruptor **Comida | Tiendas** (restaurantes y tiendas/pulperías; en una tienda, un producto sin opciones se pide con un toque) y lista con buscador y categorías → menú con fotos → hoja del producto (tamaño, extras, salsas, cantidad, instrucciones; se cierra arrastrando) → "Confirma tu pedido" en una sola pantalla, sin carrito aparte (efectivo por ahora) → seguimiento con mapa, estado, repartidor, chat, llamada y cancelación.
- Conductor: lista de pedidos por tomar (sonido al entrar uno), tomar → ir al restaurante → "Ya recogí" → "Entregué". Gana el costo de envío; paga 1 Bs de comisión (o descuenta un viaje de regalo) al entregar. Su ubicación llega al cliente cada 10 s.
- **Todo cambio de estado pasa por el servidor** ([`app/api/delivery/order`](app/api/delivery/order/route.ts), lógica en [`lib/deliveryServer.ts`](lib/deliveryServer.ts)): recalcula precios desde `menu_items`, valida, evita que dos repartidores tomen el mismo pedido y escribe `driver_boxes`. Envío = 4 Bs + 1 Bs/km de calle (mín. 6, máx. 30; [`lib/delivery.ts`](lib/delivery.ts)).
- **Publicidad y planes de restaurantes (por semana):** Destacado Bs 10 / Premium Bs 20 (`AD_PLANS` en `lib/delivery.ts`). Restaurante con plan vigente (`plan` + `planUntilMs`) sale con etiqueta "Patrocinado", primero en la lista, en el carrusel "Recomendados" (`components/delivery/Ads.tsx`) y en el atajo del inicio; Premium además en la tarjeta "Mientras esperas" (con "Pedir más tarde") y puede mandar 1 aviso al celular por semana (máx. 3 por persona; opt-out en Perfil). El cobro es manual (QR/transferencia): en `/admin` → Delivery → botón **Plan** se activa y queda registrado en `plan_payments`. Conteo de vistas/toques en `restaurant_stats` (`/api/delivery/ad`), pedidos que vinieron de un anuncio en `delivery_orders.adRef`; pestaña **Publicidad y resultados** del panel con informe copiable para WhatsApp. Sin pop-ups ni videos; siempre "Patrocinado".
- **Subir envío:** si nadie acepta tras 1 min, el cliente puede sumar +2/+5/+10 Bs (tope 20 Bs) que van 100 % al repartidor; se avisa de nuevo a todos (`tipOrder`).
- **Promoción de bienvenida:** los primeros 5 pedidos de cada cliente pagan la MITAD del envío (contador solo-servidor en `delivery_promos/{uid}`, `PROMO_*` en `lib/delivery.ts`). La otra mitad (máx. Bs 10 por pedido) no sale del bolsillo de LlamaGO: el repartidor la recibe como CRÉDITO en su billetera al entregar (no retirable; solo paga comisiones) y en esos pedidos no se le cobra comisión. Cancelar un pedido de promo devuelve el cupo. Después: envío normal y 1 Bs de comisión.
- Datos: `restaurants`, `menu_items`, `delivery_orders` (+ `messages`), `delivery_open` (copia pública sin teléfono ni dirección exacta, solo la leen conductores). Reglas en `firestore.rules` (32 pruebas).
- **Panel `/admin` → Delivery → Restaurantes y menú** ([`DeliveryManager.tsx`](components/admin/DeliveryManager.tsx), API `/api/admin/delivery`): alta/edición de restaurantes y platos con fotos, abierto/cerrado, agotado y cancelar pedidos en curso. Los de demostración (`demo: true`) se crean con `node scripts/seed-delivery.mjs` y se quitan con `--remove`.
- `node scripts/publish-rules.mjs` publica `firestore.rules` en el proyecto de `.env.local` sin abrir la consola.

### 3.6f. Recompensas de conductores (solo conductores; el pasajero no ve nada)
- **Invita pasajeros (misión principal):** cada conductor tiene su link `https://llamago.vercel.app/?ref=CODIGO` (WhatsApp, copiar o QR en la app). El pasajero que entra por el link queda como invitado al elegir "Pasajero" (`captureRefFromUrl` en `app/(app)/page.tsx` → `claimPendingRef` en `MainAppView`; sin campo de código). Cuando ese invitado termina su **primer viaje o pedido** (≥ precio mínimo), el conductor que lo invitó gana **2 viajes gratis** (`users.freeTripsRemaining` con `increment`, solo servidor) + 20 pts.
- **Puntos y niveles** (a propósito difíciles: premios físicos baratos y útiles, con 10 viajes/día ≈ 1.300 pts/mes): +5 por viaje, +5 por entrega, +20 por invitado, misiones 10–15 pts. Bronce 0 · Plata 1.500 (vale de gasolina Bs 20) · Oro 4.000 (aceite 1 L) · Platino 7.500 (chaleco) · Diamante 12.000 (mochila térmica de delivery). Sin casco (en Riberalta casi no se usa). Editable en el panel (se pueden agregar/quitar niveles). Al subir a un nivel con premio se crea `reward_prizes` PENDING y avisa por Telegram; se entrega a mano y se marca en el panel. Los puntos no se canjean.
- **Misiones** (`reward_missions`): RIDES / DELIVERIES / REFERRALS, semanales (se reinician el lunes, hora Bolivia) o una sola vez; premio en viajes gratis y/o puntos, automático.
- **Todo premio lo da el servidor** (`lib/rewardsServer.ts`): los viajes se cuentan en `/api/push/event` (`ride_update` COMPLETED, lee el viaje real) y las entregas en `deliverOrder`; `reward_events/{RIDE|DELIVERY}_{id}` evita contar dos veces. Anti-trampa: no a uno mismo, una vez por pasajero, solo pasajeros sin viajes previos, tope diario por conductor, precio mínimo, anular desde el panel.
- Datos: `system_config/rewards` (campaña, puntos, niveles), `driver_rewards/{uid}` (el conductor solo lee el suyo, en vivo), `referral_codes`, `referrals/{pasajero}`, `reward_events`, `reward_prizes` (solo servidor).
- App: `components/rewards/` (`RewardsCenter`, `RewardsHost` con aviso Dynamic Island y sincronía de viajes gratis, `RewardsEntryCard`). Es una **pestaña propia «Premios»** en la barra inferior del conductor (6 pestañas; puntito dorado si ganó algo nuevo), además de la tarjeta en **Ingresos** y el globito "N gratis" del inicio. No va en Perfil (el dueño la quiere bien visible). API: `GET /api/rewards/me`, `POST /api/rewards/referral`.
- Panel `/admin` → **Recompensas** (`RewardsManager`, `/api/admin/rewards`): campaña (activar/pausar, fecha fin, viajes por invitado, tope), niveles y premios, misiones, ranking con ± puntos, premios por entregar, invitados con "Anular". Semilla: `node scripts/seed-rewards.mjs`.

### 3.7. Directorio `components/map/`
- [`MapComponent.tsx`](components/map/MapComponent.tsx): Componente Leaflet con marcadores personalizados (pasajero, conductores cercanos, rutas trazadas y radio de búsqueda).
- [`MapView.tsx`](components/map/MapView.tsx): Envoltorio cliente con importación dinámica (`next/dynamic` con `ssr: false`) para evitar errores de compilación del objeto `window` en Next.js.

### 3.8. Directorio `store/`
- [`useAppStore.ts`](store/useAppStore.ts): **Cerebro del estado de LlamaGO.**
  - Tipos: `UserProfile`, `ActiveTripInfo`, `PendingRechargeState`, `WalletNotificationItem`, `ServiceType`, etc.
  - Estado: `user`, `role`, `currentView`, `activeTab`, `activeTrip`, `driverState`, `passengerState`, `pendingRecharge`, `walletNotifications`.
  - Acciones: `loginUser()`, `topUpWallet()`, `deductWalletCommission()`, `setPendingRecharge()`, `addWalletNotification()`, `resetRide()`.
  - Persistencia: Solo sincroniza claves esenciales en `localStorage` mediante `partialize`.

### 3.9. Directorio `services/`
- [`apiService.ts`](services/apiService.ts): Servicio de comunicación con Firebase Firestore y Auth:
  - Manejo de usuarios (`saveUserProfileFirestore`, `updateUserProfileFirestore`).
  - Solicitudes de carreras en tiempo real (`createRideRequest`, `listenToRideRequest`, `acceptRideRequest`, `cancelRideRequest`, `completeTrip`).
  - Chat en vivo (`sendMessage`, `subscribeToMessages`).
  - Casillero único del conductor (`getDriverBox`, `subscribeToDriverBox`, `addTripToDriverBox`).
  - Recargas de billetera (`submitRechargeRequest`, `subscribeToRecharge`, `topUpDriverWallet`).
  - Terminal interprovincial y encomiendas.
- [`mockData.ts`](services/mockData.ts): Datos geográficos de Riberalta (`RIBERALTA_CENTER`), conductores simulados para pruebas de radar y lista de puntos de interés.

### 3.10. Directorio `utils/` y `hooks/`
- [`utils/audio.ts`](utils/audio.ts): Síntesis de sonido Web Audio API (`driverIncomingRequest`, `driverUrgentWarning`, `driverCountdownTick`, `receiptSentChime`, `walletApprovedChime`, `keyTick`, etc.).
- [`utils/haptics.ts`](utils/haptics.ts): API de vibraciones táctiles (`selection`, `impact`, `heavy`, `success`, `notification`, `iosPaymentProcessing`, `walletApprovalSuccess`).
- [`utils/notifications.ts`](utils/notifications.ts): Controlador de Notificaciones Web nativas (`isSupported`, `requestPermission`, `sendNativeNotification`).
- [`utils/geo.ts`](utils/geo.ts) / [`utils/routing.ts`](utils/routing.ts): Cálculos de distancia por fórmula de Haversine y estimación de tiempos de viaje.
- [`utils/pwa.ts`](utils/pwa.ts): Detección de standalone PWA y helpers de instalación.
- [`hooks/useAutoLocation.ts`](hooks/useAutoLocation.ts): Hook de obtención y seguimiento GPS en tiempo real con `navigator.geolocation.watchPosition`.
- [`hooks/useWalletNotificationListener.ts`](hooks/useWalletNotificationListener.ts): Hook global que vigila `pendingRecharge` en Firestore y dispara sonido, hápticos, banner Dynamic Island y notificaciones nativas en segundo plano al aprobarse una recarga.
- [`public/sw.js`](public/sw.js): Service Worker para funcionamiento offline, instalación PWA y caché de activos críticos, protegiendo peticiones POST y rutas `/api/*`.

---

## 4. BASE DE DATOS: CLOUD FIRESTORE

### 4.1. Esquema de Colecciones

#### 1. `users/{userId}`
Perfiles de usuarios (Pasajeros y Choferes).
```json
{
  "id": "drv-firebase-uid",
  "name": "Josué Fernando Maita",
  "phone": "+59176868110",
  "email": "conductor@llamago.bo",
  "role": "DRIVER",
  "vehicleType": "MOTOTAXI",
  "motorcycle": "Honda Wave 110",
  "plate": "RBT-4820",
  "walletBalance": 45.00,
  "accountNumber": "RBT-4820-9182",
  "freeTripsRemaining": 5,
  "hasSelectedRole": true,
  "rating": 4.95,
  "trips": 124,
  "updatedAt": "Timestamp"
}
```

#### 2. `wallet_recharges/{rechargeId}`
Registro de solicitudes de recarga por QR.
```json
{
  "id": "rec-1793941732271",
  "driverId": "drv-firebase-uid",
  "driverName": "Josué Fernando",
  "driverPhone": "+59176868110",
  "vehicle": "MOTOTAXI - Honda Wave 110",
  "amount": 20.00,
  "currentBalance": 25.00,
  "status": "APPROVED", // "PENDING" | "APPROVED" | "REJECTED"
  "createdAtMs": 1793941732271,
  "formattedDate": "06/11/2026, 01:08:52",
  "approvedAtMs": 1793941780000
}
```

#### 3. `system_config/telegram_admin`
Configuración del Administrador que recibe las solicitudes en Telegram.
```json
{
  "chatId": "6344399294",
  "adminName": "Josué Fernando Maita Arteaga",
  "updatedAt": "Timestamp"
}
```

#### 4. `driver_boxes/{driverId}`
Casillero forense de ingresos diarios y acumulados del conductor.
```json
{
  "driverId": "drv-firebase-uid",
  "totalIncome": 380.00,
  "todayIncome": 95.00,
  "todayDate": "2026-11-06",
  "totalTrips": 22,
  "ratingsCount": 18,
  "ratingsSum": 90,
  "rating": 5.0,
  "trips": [
    {
      "id": "trip-01",
      "date": "Hoy",
      "time": "14:20",
      "pickup": "Mercado Central",
      "destination": "Barrio Los Tajibos",
      "price": 10,
      "passengerName": "María López"
    }
  ]
}
```

#### 5. `rides/{rideId}` y `active_requests/{requestId}`
Carreras urbanas activas en negociación o en curso.
```json
{
  "id": "ride-9921",
  "passengerId": "usr-pass-1",
  "passengerName": "Carlos Mendoza",
  "passengerPhone": "+59171123456",
  "driverId": "drv-firebase-uid",
  "serviceType": "MOTOTAXI",
  "pickup": { "lat": -11.0067, "lng": -66.0642, "name": "Plaza Principal" },
  "destination": { "lat": -11.0125, "lng": -66.0710, "name": "Hospital General" },
  "price": 10.00,
  "proposedPrice": 12.00,
  "priceOfferedBy": "DRIVER",
  "fareAgreed": true,
  "status": "IN_PROGRESS" // "SEARCHING" | "NEGOTIATING" | "ACCEPTED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"
}
```

#### 6. `rides/{rideId}/messages/{messageId}`
Chat en vivo entre pasajero y conductor dentro del viaje.

#### 7. `online_drivers/{driverId}`
Ubicación GPS viva de los conductores transmitiendo al mapa general.

#### 8. `terminal_departures`, `terminal_bookings`, `terminal_expresos`, `terminal_encomiendas`
Colecciones de viajes interprovinciales y paquetería entre Riberalta y Guayaramerín.

---

## 4b. CICLO DE VIDA DE LOS DATOS (evita datos "activos" fantasma)

- **Presencia de conductores:** `online_drivers/{id}.lastActive` se renueva con cada movimiento GPS y con un **latido cada 30 s** (`DriverHome` → `apiService.touchDriverPresence`). Si el conductor tiene avisos push activados (`backgroundPush: true`), su turno conectado se mantiene vivo en segundo plano y con la app cerrada hasta **8 horas** (`DRIVER_SHIFT_TTL_MS` / `BACKGROUND_SHIFT_TTL_MS`), recibiendo oleadas de viaje por push y reconectando automáticamente en `ONLINE` al reabrir (`driverOnlineWanted` en `useAppStore`). Sin avisos push, el mapa del pasajero lo oculta tras 2 min (`DRIVER_PRESENCE_TTL_MS`) y el servidor lo limpia tras 5 min.
- **Viajes:** al **cancelar**, el viaje queda como `CANCELLED` (con su chat) y se borra su copia de `active_requests`. Al **completar**, se actualiza `rides`, se escribe `trips_history` y se borra la copia de `active_requests`. Los pedidos activos sin movimiento por 3 h se marcan `CANCELLED` con `expired: true`.
- **Limpieza automática:** [`lib/cleanup.ts`](lib/cleanup.ts) (`runCleanup`) corre a diario (cron) y a pedido con el botón **Limpiar datos viejos** del panel. Nunca borra usuarios, historial, mensajes ni dinero.
- **Mantenimiento manual:** `node scripts/db-maintenance.mjs counts | backup | wipe --yes <colecciones> | reset-all --yes | reset-counters --yes`. `reset-all` borra TODO (usuarios y cuentas de Firebase Auth incluidas, menos `system_config`) con respaldo previo; después sube `DATA_EPOCH` en `lib/appVersion.ts` para que los teléfonos cierren sesión y muestren el aviso de reinicio. `wipe` hace respaldo previo en `backups/` (ignorada por git) y nunca borra `users`.

---

## 5. REGLAS DE NEGOCIO CRÍTICAS (NO MODIFICAR SIN PERMISO)

1. **Inmutabilidad de Rol:** Un usuario registrado como pasajero **NO puede convertirse en conductor** con la misma cuenta. Si intenta trabajar, la app le indica que debe registrarse con otra cuenta de conductor independiente.
2. **Ubicación del cambio de vehículo:** La pantalla de inicio del conductor (`DriverHome.tsx`) **debe mantenerse limpia y enfocada en el mapa y la aceptación de viajes**. El cambio entre Mototaxi, Taxi Auto o Motocar se realiza exclusivamente dentro de `ProfileView.tsx` ("Cambiar tipo de vehículo").
2a. **Tarifa POR DISTANCIA (km de calle), precio fijo (desde nov-2026)** ([`lib/fares.ts`](lib/fares.ts)): km = línea recta × 1,3. Mototaxi Bs 3 + 1/km (mín. 5), Taxi auto Bs 5 + 3/km (mín. 10), Motocar Bs 15 + 3/km (mín. 25), Remolcada fija Bs 15; redondeo a Bs entero HACIA ARRIBA (4,1 km cuesta más que 4,0 km). Sin destino conocido → mínimo. LlamaGO cobra 1 Bs de comisión. El pasajero NO sube ni baja el precio y ya no hay círculo de precio (solo texto). Delivery: envío = 4 + 1/km (mín. 6, máx. 30).
2b. **(Anterior, desactivado en la UI) Precio estilo inDrive:** el pasajero ofrece un precio y puede **subirlo/bajarlo en vivo mientras busca** (`apiService.updateRideOffer`, solo si nadie aceptó). El conductor ve el precio cambiar en la tarjeta de solicitud y **acepta por ese precio** (`apiService.acceptRide(rideId, driver, seenPrice)`, transacción: gana el primero y solo si el precio no cambió). Al aceptar pasa directo a `GOING_TO_PASSENGER`; el estado `NEGOTIATING` ya no se usa. El chat queda solo para coordinar. Si el destino lo escribió el pasajero (`destination.isCustom`), su app lo envía solo al chat cuando un conductor acepta.
2b-bis. **Aumentar precio / "Atraer más" (+1 Bs) — ACTIVO:** mientras el viaje está `SEARCHING_DRIVER` (después de confirmar y con destino elegido) el pasajero ve un botón dorado **+1 BOB · Atraer más** que sube el precio de 1 en 1 (tope `MAX_RIDE_OFFER = 200`). Es **solo aditivo** (no se baja) y se **suma** a la tarifa calculada; el aumento va completo al conductor (la comisión sigue en 1 Bs). Usa `apiService.updateRideOffer` (transacción: solo si nadie aceptó; guarda `boostStartPrice` con el precio original la primera vez) y el conductor ve el precio nuevo en vivo en la tarjeta (`DriverHome` resalta subida con `priceTrend`). Cada aumento (agrupado 1,2 s) dispara `pushEvent('ride_boost')` → `pushRideBoost` (`lib/dispatchServer.ts`) que avisa a los conductores que pueden servir el viaje (conectados y con avisos, sin tocar las oleadas) con "💰 Subieron el precio: Bs X (+N Bs de aumento)". Si el pedido se canceló o lo tomó otro y el conductor toca el aviso (`/?openRide=`), ve "El pedido ya fue cancelado." Delivery tiene el mismo +1 Bs en `OrderTracking.tsx` (sección "¿Quieres que lo tomen más rápido?", `tipOrder` acepta 1/2/5/10, tope 20 Bs) y sonido de moneda (`audio.coinChing()`). En Flutter: `PassengerViewModel.boostPrice()` + `PassengerRepository.updateRideOffer/notifyRideBoost`, botón en `_buildSearchingCard` y +1 Bs en la sección de propina del delivery.
2a-bis. **Tarifas editables y recojo lejano** ([`lib/fares.ts`](lib/fares.ts), `lib/faresServer.ts`, panel `/admin` → **Tarifas** `FaresManager`, API `/api/fares` público y `/api/admin/fares`): las tarifas de arriba son los VALORES POR DEFECTO; el dueño las cambia en el panel (`system_config/fares`; el precio de un viaje ya pedido no cambia). **Un cambio del panel llega al instante:** `/api/fares` responde sin caché (`no-store`) y `lib/faresServer.ts` cachea solo 5 s; la web pregunta cada 15 s (y al volver a la app) con `hooks/useFares.ts`, y el APK Flutter hace lo mismo cada 30 s con `PassengerRepository.refreshFares()` (`RegionFares`, mismas tarifas de fábrica si no hay internet). Además:
   - **Recojo lejano:** al aceptar, el conductor calcula los km de calle hasta el pasajero (`dispatch.km × 1,3`). Los primeros 1 km son gratis; desde ahí +Bs 0,50 por km, máx. Bs 3 (editable, pasos de 0,50). Se suma al precio (`rides.price = baseFare + pickupFee`; también `pickupKm`, `driverStart`, `acceptedAtMs`). Va ENTERO al conductor: la comisión sigue siendo 1 Bs fijo. El conductor lo ve antes de aceptar; el pasajero ve el aviso «puede sumar hasta Bs 3». En taxímetro se suma con `meterPrice(m, km, extra)`.
   - **Sin multa por cancelar (decisión del dueño, dic-2026):** se probó una multa pero no se pudo cerrar bien quién cobra sin manejar dinero, así que se quitó. Al pasajero con conductor asignado solo se le muestra un aviso de confirmación antes de cancelar («perdió su tiempo y su gasolina»; `cancelWarn` en `PassengerHome`). Si algún día se retoma: que sea traspaso billetera→billetera al terminar el siguiente viaje, nunca crédito inmediato (se abusa con cuentas falsas).
2g. **Regiones / cajones por ciudad (Riberalta y Santa Cruz)** ([`lib/regions.ts`](lib/regions.ts), `hooks/useRegion.ts`, `store.regionId`): el GPS decide la ciudad (`regionAt`: Riberalta radio 120 km, Santa Cruz radio 60 km; `setCurrentLocation` la cambia sola y se guarda en el teléfono para que el mapa abra bien). **No hay migración de base de datos: el "cajón" lo da la geografía** (`regionAt(lat,lng)` de cada cosa). Aislado por ciudad: solicitudes que ve el conductor (`DriverHome`), avisos al celular (`pushRideWave`), conductores en el mapa del pasajero, pedidos de delivery del repartidor, restaurantes (lista, inicio y buscador), zonas calientes (`/api/driver/hotspots?region=`), clima/lluvia (`useSurge`; el botón de lluvia del panel es solo de Riberalta), tarifas (documento propio) y lugares del buscador. Riberalta conserva todos sus datos y documentos de siempre (`system_config/fares`, `system_config/places`). Para sumar otra ciudad: una fila en `REGIONS`, tarifas en `DEFAULT_FARES_BY_REGION` y su archivo de lugares.
2h. **Santa Cruz de la Sierra** (misma app, ciudad grande, cobra por MINUTOS): 
   - **Tarifas** (`SANTA_CRUZ_FARES` en `lib/fares.ts`, documento `system_config/fares_SANTA_CRUZ`, editable en `/admin` → Tarifas con pestaña por ciudad): `mode:'MIN'`, precio = entrada + Bs/min × minutos estimados (`estMinutes` = km de calle ÷ velocidad media 20 km/h), Bs entero hacia arriba, con mínimo. Mototaxi Bs 4 + 0,50/min (mín. 6), Taxi auto Bs 5 + 0,65/min (mín. 8). Sin motocar ni remolcada. Referencia (tarifas públicas de Yango, dic-2026): Moto Bs 5 + 0,52/km + 0,35/min; Económico Bs 6 + 0,94/km + 0,50/min; ellos cobran 20–30 % al conductor, LlamaGO Bs 1. El taxímetro (destino escrito) usa el equivalente por km (Bs/min × 60 ÷ velocidad). Recojo lejano igual que Riberalta.
   - **Lugares** (`lib/sczPlaces.ts`, `hooks/useSczIndex.ts`, `public/places/santa-cruz.json`, generado con `node scripts/import-osm-santa-cruz.mjs`; OpenStreetMap, sin tocar Google): decenas de miles de locales, barrios y calles. Se descarga solo cuando el teléfono está en Santa Cruz. Orden: mejor coincidencia de nombre y, a igualdad, el MÁS CERCANO a quien busca (así el «Banco Ganadero» de tu zona sale primero); cada fila muestra tipo, calle/barrio y distancia. Se pueden buscar palabras de calle/barrio («farmacia equipetrol»). Lo que no aparezca se marca en el mapa o se escribe (taxímetro).
   - Pendiente: editar lugares de Santa Cruz desde el panel, restaurantes/Delivery de Santa Cruz, GPS propio con voz solo tiene calles de Riberalta (fuera usa servidores públicos), reemplazo del motocar, minutos reales (OSRM/tráfico) en vez de velocidad media, tutorial/textos de conductor de Santa Cruz.
2i. **Categorías del taxi auto (SOLO Santa Cruz; Riberalta `tiers:null`, intacta)** — copiado de Yango/Uber/InDrive (videos de MooY, dic-2026). El pasajero elige Mototaxi o auto en Ahorro ×0,9 / Estándar ×1 / Rápido ×1,15 / Confort ×1,2 / Premium ×1,4 (`FaresConfig.tiers`, editables y apagables en `/admin` → Tarifas → Santa Cruz; `TierPicker.tsx`, `store.rideTier`, `rides.tier`). Con 17 min: Ahorro 15 · Estándar 17 · Rápido 19 · Confort 20 · Premium 23 (moto 13); ~25 % bajo la competencia (moto 16–18, eco 21–22, confort 25–26, premium 27). Reparto (`lib/dispatch.ts`): Ahorro se ve tras 40 s, Rápido avanza las oleadas ×1,8, Confort/Premium solo para conductores con `autoClass` que lo permita (`classAllows`). `autoClass` se elige en Perfil (solo conductor de auto en SCZ), es DECLARADO por el conductor (no verificado), se copia a `online_drivers` al conectarse. Pushes con app cerrada solo a Riberalta y nunca Confort/Premium. No hecho: envíos de paquetes, reservas programadas, ajuste −/+ del pasajero, auto-aceptar, mascotas.
2d. **Reparto por oleadas (cercanos primero)** ([`lib/dispatch.ts`](lib/dispatch.ts)): una solicitud se ve primero a ≤1,2 km (0–20 s), luego ≤2,5 km (20–40 s), ≤4 km (40–60 s) y después todos. Cada teléfono de conductor lo calcula con su GPS (`rideVisibility`, re-evalúa cada 3 s) y ordena por cercanía; a ≤600 m sale "⚡ Oportunidad ideal" con alerta doble. Avisos al celular por la misma regla (`lib/dispatchServer.ts` `pushRideWave`, eventos `ride_new` + `ride_wave` que el pasajero dispara a los 20/40/60 s; `rides.pushedTo` evita repetir; en la última oleada también a conductores con la app cerrada). El pasajero ve en qué oleada va (`WaveStatus`).
2e. **Zonas calientes ("de caza")** ([`lib/hotspots.ts`](lib/hotspots.ts), `lib/hotspotsServer.ts`): cuadros de ~330 m con los pedidos de los últimos 45 días (viajes: recogida; delivery: restaurante), con más peso a la misma hora (±1 h), el mismo día de la semana y lo reciente (vida media 14 días). Con menos de 15 pedidos usa zonas típicas (mercado, plaza, terminal…). Conductor en línea: llamas 🔥 y círculos en el mapa + tarjeta "Zona de caza recomendada" (`HuntCard`, mezcla calor y cercanía, botón "Ir allá" a Google Maps) vía `/api/driver/hotspots` (caché 10 min). Panel `/admin` → **Demanda y zonas calientes** (`DemandManager`, `/api/admin/hotspots`): pedidos por hora, mapa de calor y ranking con filtros de periodo, hora y tipo.
2f. **GPS propio (navegación paso a paso, sin Google)** ([`lib/nav/router.ts`](lib/nav/router.ts), [`components/nav/NavigationScreen.tsx`](components/nav/NavigationScreen.tsx)): las calles de Riberalta (OpenStreetMap) viven en `public/roads/riberalta.json` (~150 KB comprimido; se rearma con `node scripts/build-road-graph.mjs`). El teléfono calcula la ruta MÁS RÁPIDA con A* (velocidad por tipo de calle, tierra más lenta, respeta sentido único y rotondas) en ~10 ms. `startNav({lat,lng,name,kind})` (`lib/nav/store.ts`) abre la pantalla: flecha y metros al próximo giro, voz en español (se puede silenciar), sigue al conductor, recalcula si se desvía > 45 m, pantalla siempre encendida y "¡Llegaste!". Se usa en: Zona de caza "Ir allá", "Navegar al pasajero", "Navegar al destino" (si tiene punto) y delivery (restaurante/cliente). Las líneas de ruta del mapa principal (`utils/routing.ts`) también usan este motor primero. Si OSM tiene una calle mal, se corrige en openstreetmap.org y se vuelve a correr el script.
2c. **Recargo por lluvia y noche** (`lib/surge.ts`, `hooks/useSurge.ts`): si llueve en Riberalta (Open-Meteo, cada 5 min) o es de 23:00 a 06:00 (hora Bolivia) el precio sugerido sube (+4 Bs mototaxi, +4 taxi auto, +8 motocar, por cada motivo; remolcada no) y el pasajero no puede ofrecer menos. Solo en el cliente. **Lluvia a mano:** en `/admin` → Resumen hay botones "Está lloviendo / Ya no llueve / Automático" (`/api/admin/weather`, guarda `system_config/weather`; lo forzado dura 6 h). Los teléfonos lo leen de `/api/weather` (público) cada 2 min.
3. **Precios Base (oferta inicial sugerida):**
   - **Mototaxi:** 10 BOB (admite opción de auxilio mecánico / remolcada con pie).
   - **Taxi Auto:** 35 BOB (NO admite remolcada con pie).
   - **Motocar:** 50 BOB (NO admite remolcada con pie).
4. **Verificación del Pago por QR:** El saldo **NUNCA se acredita automáticamente al subir una foto**. Debe viajar a Telegram, ser verificado por el administrador y approved mediante el webhook antes de sumarse a la billetera.
5. **Rutas `/api/*` y Service Worker:** `public/sw.js` **nunca debe cachear ni responder en peticiones a `/api/`**, evitando errores de `Request method 'POST' is unsupported`.

---

## 6. CREDENCIALES Y VARIABLES DE ENTORNO

| Variable | Valor / Descripción |
| :--- | :--- |
| **Dominio de Producción** | `https://llamago.vercel.app`  |
| **Repositorio GitHub** | `https://github.com/Josuefer7686/llamago-app.git` |
| **Rama principal** | `main` |
| **Telegram Bot Token** | `TELEGRAM_BOT_TOKEN` (solo en Vercel y `.env.local`; **nunca** en el código ni en este archivo) |
| **Telegram Admin Chat ID** | `TELEGRAM_ADMIN_CHAT_ID` (variable de entorno; solo este usuario puede aprobar recargas) |
| **Panel admin** | `ADMIN_PANEL_PASSWORD` (≥ 8 caracteres) y `ADMIN_SESSION_SECRET` (≥ 32; `openssl rand -hex 32`). Sin ellas `/admin` no deja entrar |
| **Limpieza diaria** | `CRON_SECRET` (16+ caracteres). Vercel Cron llama a `/api/cron/cleanup` cada día (ver `vercel.json`); sin el secreto responde 401 |
| **Firebase Admin** | `FIREBASE_SERVICE_ACCOUNT_B64` (JSON de cuenta de servicio en base64; solo servidor) |
| **Telegram Webhook Secret** | `TELEGRAM_WEBHOOK_SECRET` (cadena larga aleatoria; se registra con `secret_token` en `setWebhook`) |
| **Webhook URL** | `https://llamago.vercel.app/api/wallet/telegram-webhook` |
| **Firebase Project ID** | `llamago-bo` |
| **Firebase Auth Domain** | `llamago-bo.firebaseapp.com` |

---

## 7. COMANDOS OPERATIVOS DE DESARROLLO Y GITHUB

### Ejecución Local
```bash
# Instalar dependencias
npm install

# Correr en servidor de desarrollo local
npm run dev

# Verificar validez de tipos de TypeScript (sin compilar)
npx tsc --noEmit

# Compilar para producción (comprueba rutas y dependencias)
npm run build
```

### Flujo de Subida a GitHub y Despliegue en Vercel
Vercel está conectado directamente al repositorio de GitHub `Josuefer7686/llamago-app`. Cada vez que se hace un `push` a la rama `main`, Vercel compila y despliega en producción automáticamente:

```bash
# 1. Ver qué archivos han cambiado
git status

# 2. Agregar todos los cambios
git add .

# 3. Hacer el commit con un mensaje claro y descriptivo
git commit -m "feat: descripción de los cambios implementados"

# 4. Enviar a GitHub (dispara el despliegue en Vercel)
git push origin main
```

### Consultar o Reconfigurar el Webhook de Telegram
Las variables `TELEGRAM_BOT_TOKEN` y `TELEGRAM_WEBHOOK_SECRET` deben estar exportadas en tu terminal (nunca pegues el token en archivos versionados):
```bash
# Ver estado del Webhook
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"

# Registrar el Webhook con secret_token (Telegram lo enviará en la cabecera X-Telegram-Bot-Api-Secret-Token)
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://llamago.vercel.app/api/wallet/telegram-webhook" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

---

## 8. SEGURIDAD Y DINERO (LEER ANTES DE TOCAR LA BILLETERA)

- **El saldo lo acredita solo el servidor.** El webhook aprueba/rechaza en una transacción de Firestore (PENDING → APPROVED/REJECTED una sola vez) y suma con `increment()`. El cliente **nunca** escribe un saldo de recarga: lo lee con `apiService.fetchWalletBalance()`.
- **El webhook exige** la cabecera `X-Telegram-Bot-Api-Secret-Token` y que quien pulse el botón sea `TELEGRAM_ADMIN_CHAT_ID`. Monto y conductor salen del documento `wallet_recharges`, jamás del texto del mensaje.
- **`/api/wallet/request-topup`** valida montos permitidos (10/20/50/100 BOB), tamaño e imagen, y lee el saldo del servidor.
- **Comisiones** (`deductTripCommission`, `decrementDriverFreeTrips`) usan transacciones sobre el saldo real.
- **Reglas de Firestore (`firestore.rules`) cerradas.** Todo exige sesión; sin regla comodín. El saldo (`walletBalance`) y los viajes de regalo solo pueden **bajar** desde el cliente; subirlos es exclusivo del servidor. `wallet_recharges` y `system_config` son solo-servidor. El rol se elige una vez. Los viajes/chat solo los editan sus participantes. Hay 32 pruebas: `npm run test:rules` (necesita Java).
- **Firebase Admin (servidor):** `lib/firebaseAdmin.ts` lee la credencial de `FIREBASE_SERVICE_ACCOUNT_B64` (JSON de la cuenta de servicio en base64). Lo usan el webhook y `request-topup`, porque el Admin SDK ignora las reglas. Sin esa variable ambas rutas responden 503.
- **Riesgos que quedan (aceptados por ahora):** la comisión por viaje y las calificaciones se escriben desde el cliente (un conductor tramposo podría no descontarse la comisión o un pasajero manipular una calificación). Para blindarlo hay que moverlos a rutas de servidor.
- Nunca subas tokens, claves ni `.env*` al repositorio. Si se filtra un token, revócalo en @BotFather (`/revoke`).

- **Versión actual: 3.0** (`lib/appVersion.ts`: `APP_VERSION`, `DATA_EPOCH = 4`; SW `llamago-v4.83`; Flutter `1.0.19+20` + Shorebird Patch #9 con detección estricta de lluvia real (`precipitation >= 1.0 mm` o códigos WMO `61–67 / 81–82 / 95+`, manteniendo recargo `+Bs 4` / `+Bs 8`), sincronización rápida de `/api/weather` (CDN `15 s`, polling `30 s`, Open-Meteo `3 min`) y desglose `Incluye Bs X por lluvia/noche` bajo el precio en Web y Flutter; Patch #8 con velocímetro GPS real en km/h corregido desde m/s (`GpsSpeedometer`), píldora discreta para conductor e indicador tolerante de señal para pasajero `≤25 s En vivo / 26–65 s Conexión lenta / >65 s Sin señal reciente`; Mandados y Delivery integrados directo en el mapa de Inicio del conductor con alarma y rutas OSRM en vivo, tutorial pasajero/conductor actualizado sin los 5 viajes gratis —recarga mínima Bs 10—, promo de bienvenida de Delivery desactivada y Edición Navidad Pro con íconos PNG + nieve infinita Lottie; Nota Gradle/Shorebird: limpiar siempre `merged_jni_libs`/`merged_native_libs`/`stripped_native_libs` antes de compilar o parchear). Al abrir la app, si la cuenta guardada ya no existe en Firebase se cierra la sesión con el aviso de reinicio. Panel `/admin` incluye sección **Prueba Play Store** (`/admin#playtest`, `/api/admin/play-readiness`, `PlayReadinessView`: informe diario desde `presence_hours`, pasajeros/conductores/total, gráfica vs meta 12/día, filtro Play Store 1.0.15+ / 1.0.19 / Todos y estimación de probabilidad con caché de 60 s), bloque de versiones de app (`/api/admin/app-stats`, `AppVersionsCard`), notificaciones push Web + FCM nativo (`/api/admin/send-message`, `UnfinishedDrivers`) y frescura unificada de 3 min para conductores en línea. Delivery ahora es **100 % prepago por QR** (`AWAITING_PAYMENT` → `/api/delivery/submit-payment` → aprobación inline en Telegram webhook `del_approve` / `del_reject` + botón `wa.me` al restaurante; al entregar envía el `deliveryPayoutQr` personal del repartidor a Telegram); el repartidor solo ve su ganancia de envío y sube su QR personal en Billetera (`IncomeView` / `IncomeFullTab`). Admin `/admin` soporta pegar imágenes del portapapeles (`Ctrl+V` / botón Pegar), selector de horarios con botones y descripción de platos de hasta 400 caracteres. Flutter prueba primero en Linux Desktop con 2 ventanas (`scripts/local-delivery-dev-server.mjs`). Fix en `/api/presence` y `/api/push/fcm` (y envío de `platform`/`versionCode`/`appVersion` desde Flutter) para reflejar correctamente la versión de APK en `/admin`. `/api/driver/verify` evita falsos `0` cuando `faceDistance` es null; `/api/push/event` soporta `ride_arrived` (aviso silencioso FCM data-only para alerta de conductor afuera) y `hooks/useAutoLocation.ts` refina lecturas imprecisas (>35 m) con GPS de alta precisión. API `/api/driver/onboarding-draft` guarda borrador en la nube de registro de conductor. Bloqueo de APKs viejas (< `versionCode: 13`) con `clientVer >= 13` en Firestore (`online_drivers`/`rides`) + `middleware.ts` `426 Upgrade Required` para clientes `Dart/*` sin `x-app-version >= 13`. APIs `/api/delivery/catalog` (catálogo público) y `/api/app-version` (hot-config liviano prioritario + `apkSizeMb` y `highlights` dinámicos para la pantalla de actualización).

- **Marca LlamaGO:** proyecto de Firebase `llamago-bo` (Firestore en São Paulo, Auth con Google y correo/contraseña), correo interno del login por teléfono `@llamago.bo`, clave local de sesión `llamago-session-v1`, dominio `llamago.vercel.app`. El logo de `public/` es provisional (texto + pin) hasta tener el definitivo.

- **Ofertas de conductores (dic-2026):** `/api/ride-offers` recibe ofertas de Bs 1 por conductor y permite al pasajero aceptarlas o rechazarlas durante la búsqueda. La aceptación comprueba estado, disponibilidad y aprobación del conductor mediante transacción. La web muestra las ofertas; el APK requiere parche Shorebird. El recargo de recojo en Flutter lee `pickup` desde `/api/fares`. Los avisos de solicitudes se envían a todos los conductores compatibles de la ciudad sin límite de 60.

- **Bot IA de WhatsApp (dic-2026):** `lib/whatsappAi.ts` + `app/api/whatsapp/webhook/route.ts` (Meta Cloud API `v21.0` + Vertex AI `gemini-3-flash-preview` en `global` usando `FIREBASE_SERVICE_ACCOUNT_B64` vía JWT RS256 nativo, sin llaves extra; rol `roles/aiplatform.user` ya activado en `llamago-bo`, descuenta de los créditos Google Cloud). Incluye fast-path de 0 tokens (saludos, conductores en línea, link Play Store), memoria en `whatsapp_chats/{phone}`, instrucciones extra editables en `system_config/whatsapp_ai.instructions`, pausa de 2 h en modo humano y aviso al Telegram Admin Bot al escalar. Variables en Vercel: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, opcional `WHATSAPP_APP_SECRET`, `VERTEX_MODEL`, `VERTEX_LOCATION`.

- **Firebase App Hosting en producción (dic-2026):** Backend **`llamago`** (`us-central1`, `https://llamago--llamago-bo.us-central1.hosted.app`, puerta corta oficial **`https://llamago-bo.web.app`**) conectado a `Josuefer7686/llamago-app` (`main`). Config en `apphosting.yaml` + `.firebaserc` + 7 secretos en Google Secret Manager (`FIREBASE_SERVICE_ACCOUNT_B64`, `TELEGRAM_*`, `ADMIN_*`, `CRON_SECRET`). Se quitó `package-lock.json` de git para que Cloud Build (Node 24 / npm 11) use `npm install`. `firebase.json` incluye el `rewrite` de Hosting (`llamago-bo.web.app` → Cloud Run `llamago`, con `allUsers` → `roles/run.invoker`). `lib/sessionCookie.ts` empaqueta las sesiones de `/admin` y `/restaurante` dentro de `__session`, `app/restaurantes/page.tsx` redirige a `/restaurante`, y `app/(app)/layout.tsx` + `app/(app)/page.tsx` replican la redirección Android → `/descargar-apk` (iOS/desktop siguen en la PWA) — SW `llamago-v4.84`. Webhook de Telegram movido a `https://llamago-bo.web.app/api/wallet/telegram-webhook`. `vercel.json` redirige las páginas web de `llamago.vercel.app` hacia `https://llamago-bo.web.app` (dejando `/api/*` vivo para las APKs Android actuales hasta migrar `apiBase` vía Shorebird).

- **Smart QR `/ir` (v5.20, dic-2026):** `app/ir/route.ts` redirige 302 con `Cache-Control: no-store` según `User-Agent`: Android → Google Play Store (`bo.llamago.app`), iPhone/iPad/otros → PWA (`https://llamago-bo.web.app/`). Permite imprimir carteles QR físicos universales y, cuando salga iOS App Store, cambiar solo el destino sin reimprimir.
