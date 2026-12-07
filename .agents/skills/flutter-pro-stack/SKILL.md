---
name: flutter-pro-stack
description: Orquestador principal de Flutter. Úsala SIEMPRE al crear, modificar o refactorizar pantallas UI, widgets, arquitectura o lógica de negocio en Dart/Flutter.
---

# Flujo de Ejecución Obligatorio

Antes de escribir o modificar código en Flutter, debes combinar **ambos estándares** instalados en el entorno:

## 1. Fase de Arquitectura y Lógica (`flutter/skills`)
- Aplica los patrones oficiales de las skills de `flutter/skills` instaladas en `.agents/skills/`.
- **Separación de capas:** Mantén la lógica de negocio y estado estrictamente fuera de los widgets.
- **Rendimiento:** Prioriza constructores `const`, evita métodos que devuelvan `Widget` (extrae clases `StatelessWidget`/`ConsumerWidget`) y maneja estados asíncronos explícitos (`loading`, `data`, `error`).

## 2. Fase de Diseño Visual (`flutter-improve-design`)
- Consulta y aplica las directrices de la skill `flutter-improve-design` instalada en `.agents/skills/`.
- **Cero diseño genérico:** Usa el sistema de temas (`Theme.of(context).colorScheme` y `textTheme`), jerarquía tipográfica clara, espaciados consistentes y micro-interacciones fluidas.
- **Responsividad:** Asegura adaptación perfecta a móviles evitando cualquier `RenderFlex overflow`.

## 3. Cierre y Validación
- Al terminar de editar, ejecuta `dart analyze` en la terminal y corrige cualquier error o advertencia antes de entregar el resultado.
