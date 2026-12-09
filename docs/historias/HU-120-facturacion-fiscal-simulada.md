# HU-120 · Configuración fiscal y emisión de comprobante contra el adaptador simulado (COB-08, COB-09)

| Campo         | Valor               |
| ------------- | ------------------- |
| **Módulo**    | org / crm / finance |
| **Prioridad** | Must                |
| **Estado**    | lista               |

## Propósito

La auditoría de `COB` había marcado `COB-08`/`09`/`10` (facturación fiscal AFIP) como bloqueadas
por completo. Al revisarlas de nuevo (el usuario preguntó "¿el resto se puede desarrollar?"), se
encontró que lo bloqueado es específicamente el **adaptador real** de AFIP (necesita CUIT y
certificado reales; ni siquiera se puede armar el ticket de acceso WSAA sin ellos) — no la
lógica de negocio. Esta historia construye `COB-08` (configuración fiscal) y `COB-09` (emisión
de comprobante) contra el adaptador ya simulado (`FakeFiscal`), mismo criterio que ya se usó con
Mercado Pago y Twilio: real si hay credenciales, simulado si no, nunca al revés.

## Lo que ya existía y no se sabía (o no se había mirado)

- `app.legal_entity` ya tiene `tax_id` y `tax_condition` por entidad legal — exactamente lo que
  pide `COB-08` para "identificador fiscal" y "condición impositiva". Nunca se construyó nada
  encima.
- `app.branch.fiscal_point` ya existe (se captura al crear una sucursal) pero **nunca se leyó
  desde ningún lado** — es "punto de venta", la otra pieza de `COB-08`. Mismo patrón que ya se
  vio con `token_hash`/`reply.error` en historias anteriores: una columna construida, nunca
  conectada.
- `crm.patient.tax_id` también existe, separado de `document` (DNI) — el único lugar del
  proyecto que mencionaba facturación (`integrations.issueFiscal`, el scaffold genérico que el
  usuario pidió dejar para el final) usaba `document` por error. Esta historia no toca ese
  scaffold; usa el campo correcto desde cero.
- Lo único que faltaba de verdad para `COB-08` era el certificado y su vencimiento.

## Qué se construye

- **`packages/modules/org/migrations/0004-certificado-fiscal.sql`**: `app.legal_entity` gana
  `certificate_expires_at date` (nullable: sin certificado configurado, no se puede facturar).
- **`packages/modules/org/src/domain/org.ts`**: `CertificateStatus` (`"sin_certificado" |
  "vigente" | "por_vencer" | "vencido"`), `certificateStatus(expiresAt, noticeDays, asOf?)` y
  `canIssueInvoice(status)` — mismo patrón ya probado que `lotStatus`/`isLotExpired` de
  `inventory` (`HU-101`), con "sin certificado" como estado adicional.
- **`packages/modules/org/src/application/org.ts`**: `setCertificateExpiry(context,
  legalEntityId, expiresAt)`; `listLegalEntities` ahora devuelve también
  `certificateExpiresAt` y el estado calculado.
- **`packages/modules/crm/src/application/patient.ts`**: `patientTaxId(context, patientId)` —
  función mínima y dedicada (no se extendió `getPatient`, para no tocar su forma de respuesta ya
  usada en otros lados).
- **`packages/modules/finance/migrations/0014-comprobante-fiscal.sql`**: `finance.fiscal_invoice`
  (sale_id, branch_id, legal_entity_id, provider_number, cae, total_minor, issued_at) — una fila
  solo existe si se emitió con éxito; no hay estados "pendiente"/"rechazado" todavía, eso es
  `COB-10`, fuera de esta historia.
- **`packages/modules/finance/src/application/fiscal-invoice.ts`** (puerto propio de `finance`,
  no el scaffold genérico de `integrations` — mismo criterio que ya separó `payments` de
  `integrations` para Mercado Pago):
  - `FiscalPort`/`FakeFiscalProvider` (idéntica forma a la de `integrations`, pero dueña de
    `finance`: no se comparte código entre los dos, a propósito, siguiendo el patrón ya usado).
  - `issueFiscalInvoice(context, saleId)`: carga la venta, su sucursal y la entidad legal de esa
    sucursal (`legal_entity_id`); si `certificateStatus` es `vencido` o `sin_certificado`,
    rechaza con `PRECONDITION_FAILED` ("sin certificado vigente no se emite", `COB-08`); si no,
    llama al puerto fiscal con el `tax_id` del cliente (`crm.patientTaxId`), guarda el resultado
    y publica el evento.
  - `getFiscalInvoiceForSale`, `listFiscalInvoicesForPatient` — "consultable desde su cuenta"
    (`COB-09`).
- **Rutas** (`packages/modules/finance/src/interface/routes.ts`): `POST
  /v1/finance/sales/:id/fiscal-invoice` (emitir, permiso nuevo `finance.fiscal_invoice.write`),
  `GET /v1/finance/patients/:id/fiscal-invoices` (listar, `finance.fiscal_invoice.read`).

## Gherkin

```gherkin
Escenario: sin certificado configurado, no se emite
  Dada una entidad legal sin certificado configurado
  Cuando se intenta emitir el comprobante de una venta de esa sucursal
  Entonces se rechaza con un motivo claro

Escenario: con el certificado vencido, tampoco se emite
  Dada una entidad legal con certificado vencido
  Cuando se intenta emitir
  Entonces se rechaza igual que sin certificado

Escenario: con certificado vigente, se emite y queda vinculado
  Dada una entidad legal con certificado vigente
  Cuando se emite el comprobante de una venta
  Entonces queda con número y CAE, vinculado a la venta y consultable desde la cuenta del cliente

Escenario: el certificado por vencer todavía permite emitir
  Dada una entidad legal cuyo certificado vence dentro del aviso previo configurado
  Cuando se emite un comprobante
  Entonces se emite igual — el aviso es para actuar antes, no un bloqueo
```

## Supuestos

- La emisión es una acción explícita (esta ruta), no automática al cobrar o convertir una venta.
  Decidir **cuándo** facturar automáticamente (¿al cobrar? ¿al convertir la venta?) es una
  decisión de producto que nadie pidió todavía — automatizarlo sin esa decisión sería inventar
  un comportamiento. Queda anotado en `pendientes.md`.
- El aviso de vencimiento (`"se avisa con antelación"`) se satisface exponiendo el estado
  calculado en `listLegalEntities` — no se construye ninguna notificación (correo, aviso en
  pantalla): eso es una integración de `comms` aparte, no pedida por `COB-08`.
- Sin `tax_id` en el cliente, se factura igual (consumidor final) — la lógica de tipos de
  comprobante (A/B/C según condición impositiva del cliente) no está pedida por `COB-09` y
  queda fuera: el campo del cliente se manda tal cual al puerto fiscal.
- `COB-10` (cola de reintentos, _Should_) queda fuera de esta historia — es una pieza aparte,
  con su propia decisión de diseño (qué cuenta como "pendiente de reintentar", cómo no duplicar
  el número).

## Cómo verificar

```bash
pnpm --filter @aurea/module-org test
pnpm --filter @aurea/module-finance test
pnpm --filter api test -- --run finance.test.ts org.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] `certificateStatus` distingue sin certificado, vigente, por vencer y vencido.
- [x] Sin certificado vigente, `issueFiscalInvoice` rechaza.
- [x] Con certificado vigente o por vencer, emite y guarda número/CAE vinculados a la venta.
- [x] El comprobante se puede listar desde la cuenta del cliente.
- [x] `pnpm verify` completo en verde.

## Fuera de alcance

- `COB-10` (cola de reintentos): historia aparte.
- El adaptador real de AFIP: bloqueado por falta de CUIT/certificado reales, documentado en
  `pendientes.md` desde antes.
- Automatizar cuándo se factura.
- Tipos de comprobante (A/B/C) según condición impositiva del cliente.
