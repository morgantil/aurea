# ADR-009 · Interfaz con Vite en lugar de Next.js

**Estado**: aceptado · Noviembre 2026
**Decisores**: ARBET（decisión de implementación, reversible）

## Contexto

El manual de arquitectura fija **Next.js** para la interfaz. Al implementar el paso 0.10 dentro
del monorepo, `next build` falló de forma reproducible por el sistema de módulos:

```
File is CommonJS module because 'apps/web/package.json' does not have field "type"
  imported via '../../app/login/page.js' from '.next/types/app/login/page.ts'
```

Y con `"type": "module"` en el paquete, el mismo error invertido:

```
File is ECMAScript module because 'apps/web/package.json' has field "type" with value "module"
```

El origen es el paso de chequeo de tipos de Next, que genera `.next/types/app/**/page.ts` e importa
`page.js`; convive mal con un monorepo que usa `NodeNext` y `verbatimModuleSyntax`. Se probaron
cuatro variantes (con y sin `type: module` en el paquete y en la raíz, limpieza de `.next`).

## Decisión

La aplicación web usa **Vite + React** con enrutado mínimo por estado.

La interfaz sigue siendo una aplicación de una sola página que habla con la API por `/api/*`, con
proxy en desarrollo: el navegador ve un solo origen, sin CORS ni cookies cruzadas.

## Consecuencias

**Se gana**: build reproducible en 1,65 s, paquete de **61,85 kB gzip**, y cero fricción con el
monorepo. La prueba de concepto de la agenda ya había medido 58 fps de arrastre con este stack.

**Se pierde**: renderizado en servidor y las ventajas de rutas de Next. Para un panel interno
autenticado no es una pérdida real; el contenido es privado y no necesita SEO.

**Se asume**: si en el futuro se necesita SSR —por ejemplo, un portal público de reservas—, la
decisión se revisa. La interfaz consume contratos HTTP, así que cambiar el marco no toca el backend.

## Cuándo se revisa

- Si aparece la necesidad de SSR, SEO o rutas anidadas complejas.
- Si el número de pantallas crece y el enrutado por estado deja de alcanzar: en ese momento entra un
  router (la opción natural es TanStack Router o React Router, no Next).

## Lo que no cambia

El resto del manual sigue vigente: TypeScript estricto, contratos primero, la lógica de negocio en
la API, y la interfaz como capa de presentación sin reglas de negocio.
