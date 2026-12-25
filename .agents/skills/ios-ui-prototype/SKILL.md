---
name: ios-ui-prototype
description: Flujo completo para diseñar, construir y verificar visualmente interfaces puras estilo iOS en Next.js (sin lógica de backend) a partir de mockups o prompts de Google Flow. Úsala cuando el usuario pida crear o rediseñar una interfaz gráfica, solo la UI ("sin lógica todavía"), con efectos iOS (cargas, toasts tipo Dynamic Island, switches, sheets y transiciones fluidas), o cuando suba capturas/zip de pantallas para clonarlas tal cual.
---

# Prototipado UI Puro estilo iOS (Next.js)

Procedimiento probado para entregar **interfaces hermosas, fieles al diseño aprobado, fluidas en cualquier dispositivo y visualmente verificadas en un navegador real**, sin tocar producción ni escribir lógica de servidor hasta que el usuario lo pida.

## Cuándo usar esta skill
- El usuario pide **solo la interfaz** ("sin lógica todavía", "solo la carita linda", "con un modelo más avanzado conectamos después").
- El usuario pide **prompts para Google Flow** antes de construir la UI.
- El usuario entrega imágenes o un `.zip` con mockups generados y pide replicarlos tal cual con efectos estilo iOS.

---

## Flujo paso a paso

### Paso 1 — Revisar el proyecto sin tocar producción
- Inspeccionar las pantallas/APIs existentes para respetar nombres, flujos y reglas de negocio del proyecto.
- Revisar `package.json`, `globals.css` y componentes compartidos ya instalados (ej. `motion`, `lucide-react`, `IosSpinner`, `IosToast`, `IosModal`).
- **Nunca modificar rutas productivas** mientras sea solo prototipo: crear una ruta aislada (por ejemplo `app/<nombre>-ui/` + `components/<nombre>-ui/`).

### Paso 2 — Si aún no hay diseño: Prompts para Google Flow
- Entregar un **bloque de estilo maestro** (proporción vertical `9:16`, paleta exacta negro + acento, tipografía, radios, botones grandes, cero saturación).
- Escribir **1 prompt por pantalla**, pieza por pieza de arriba hacia abajo, con textos reales en español claro y cotidiano.
- Definir la navegación mínima posible (ej. máximo 4 pestañas limpias en barra inferior).

### Paso 3 — Preparar los recursos visuales reales
- Si el usuario sube un `.zip` o capturas de Google Flow:
  - Extraer en el directorio scratch y **inspeccionar TODAS las pantallas** con `read_file`.
  - Recortar miniaturas limpias (productos, logos) en `public/<nombre>-ui/` con Python/PIL y verificar el contacto en una hoja de prueba para evitar bordes negros o artefactos.
  - Si alguna imagen está tapada por otro elemento (ej. portada con logo superpuesto), generar una versión limpia sin texto ni UI superpuesta.

### Paso 4 — Arquitectura modular (solo UI, lista para conectar)
Organizar así para que luego sea trivial conectar el backend:
```text
app/<nombre>-ui/
  layout.tsx         # 100dvh, viewportFit: 'cover', sin tap highlight ni overscroll
  page.tsx           # Monta el componente raíz

components/<nombre>-ui/
  mockData.ts        # Datos visuales de ejemplo (cero fetch, cero Auth, cero Firebase)
  IosPrimitives.tsx  # Piezas reutilizables estilo iOS
  screens/*.tsx      # Una pantalla por archivo, fiel al mockup
  <Nombre>App.tsx    # Shell + barra inferior glass + panel de vista previa
```

### Paso 5 — Primitivas y pulido estilo iOS obligatorio
Implementar usando `motion` (animando solo `transform` y `opacity`, envuelto en `<MotionConfig reducedMotion="user">`):
1. **Botones táctiles (`IosButton`)**: feedback inmediato en press (`whileTap={{ scale: 0.97 }}`), altura cómoda ≥52px, brillo sutil en botón primario.
2. **Switch físico (`IosSwitch`)**: resorte con rebote suave, glow sutil en estado activo, accesible (`role="switch"`, `aria-checked`).
3. **Carga estilo iOS (`IosLoadingHud`)**: overlay frosted glass oscuro (`backdrop-blur`) con spinner radial de 12 paletas y mensaje corto.
4. **Mensaje tipo Dynamic Island (`IosToast`)**: entra con resorte desde arriba, `backdrop-blur-2xl`, fondo casi opaco (`~98%`) para que no se transparente el texto detrás, y **deslizable hacia arriba para cerrar**.
5. **Action Sheet (`IosSheet`)**: desliza desde abajo con tirador (grab handle), backdrop blur, arrastrable para cerrar.
6. **Controles segmentados (`layoutId`)**: píldora deslizante animada con resorte para selectores (ej. `Restaurante | Tienda`, `7 | 30 | 90 días`).
7. **Barra inferior glassmorphic**: `backdrop-filter: blur(26px) saturate(180%)` con punto indicador `layoutId` animado.
8. **Reglas mobile-native**:
   - `font-size: 16px` mínimo en inputs (evita zoom automático en iOS).
   - `-webkit-tap-highlight-color: transparent` y `touch-manipulation`.
   - `100dvh` y `env(safe-area-inset-*)`.
   - En escritorio (`lg:`): teléfono centrado con **panel lateral de vista previa** para saltar entre todas las pantallas y probar botones de *Mensaje iOS* / *Carga iOS*.
   - En móvil (`< lg`): **botón flotante discreto** abajo a la derecha (sin tapar headers ni zonas de foto) que abre un sheet para cambiar de pantalla.

### Paso 6 — Verificación técnica y visual obligatoria
1. Correr `npx tsc --noEmit && npx eslint app/<nombre>-ui components/<nombre>-ui` → **0 errores**.
2. Levantar `npx next dev -p 3005` en segundo plano.
3. Abrir `http://localhost:3005/<nombre>-ui` en el **subagente `browser`**:
   - Revisar errores de consola y que todas las imágenes carguen.
   - Recorrer **todas las pantallas** y probar al menos un toast/banner y una carga iOS.
   - Revisar recortes de texto (`ellipsis`), solapamientos con el toast, elementos que quedan cortados por el fold en pantallas simples y espaciado inferior.
4. Corregir cada detalle encontrado, re-correr `tsc`/`eslint` y tomar **captura final limpia**.

### Paso 7 — Entrega clara y honesta
- Responder en español claro, corto e informal.
- Mostrar la ruta local de vista previa y un resumen breve de las pantallas + efectos iOS incluidos.
- Aclarar siempre qué es **solo UI (datos de ejemplo)** y qué **queda listo para conectar cuando el usuario lo pida**.
