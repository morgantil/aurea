# HU-112 · Conciliación con Mercado Pago también por credencial propia (COB-07)

| Campo         | Valor |
| ------------- | ----- |
| **Módulo**    | COB   |
| **Prioridad** | Must  |
| **Estado**    | lista |

## Propósito

`COB-07` (conciliación con Mercado Pago) solo cubría la cuenta compartida de la plataforma:
`reconcilePayments` llamaba únicamente a `getPaymentPort().listApprovedPayments(...)` — el
puerto del token global. Desde `COB-01`/`HU-062`, un negocio puede configurar su propia
credencial de Mercado Pago; sus pagos aprobados nunca entraban a la conciliación, porque viven
en una cuenta de Mercado Pago distinta a la compartida.

## Decisión de diseño

No hace falta ninguna decisión nueva: `paymentPortForToken` (la fábrica de puertos por
credencial) y `allActiveCredentials` (todas las credenciales propias activas, con su
`tenantId`) ya existen desde `HU-062`, y ya se usan juntas en `fetchPaymentAcrossCredentials`
para resolver a qué negocio corresponde un aviso de pago. `reconcilePayments` reutiliza
exactamente lo mismo: además de los pagos aprobados de la cuenta compartida, pide los de cada
credencial propia activa, y los suma a la misma lista antes de buscar huecos — el resto de la
lógica (comparar contra `payments.payment_intent`, clasificar `missing`/`status_mismatch`) no
cambia, porque ya era agnóstica de qué cuenta de Mercado Pago informó el pago.

## Gherkin

```gherkin
Escenario: un pago aprobado en la credencial propia de un negocio también se conciliar
  Dado un negocio con su propia credencial de Mercado Pago activa
  Y un pago aprobado en esa cuenta sin su intento de pago correspondiente
  Cuando se ejecuta la conciliación del período
  Entonces ese pago aparece como hueco, igual que si hubiera sido de la cuenta compartida

Escenario: la conciliación sigue cubriendo la cuenta compartida
  Cuando se ejecuta la conciliación
  Entonces los pagos de la cuenta compartida siguen revisándose igual que antes
```

## Qué se construye

- **`packages/modules/payments/src/application/payment.ts`**: `reconcilePayments` pide los
  pagos aprobados del período a la cuenta compartida **y** a cada credencial propia activa
  (`allActiveCredentials`/`paymentPortForToken`), antes de buscar huecos contra
  `payments.payment_intent`.

## Supuestos

- No se deduplica entre cuentas: en la práctica, un pago de la cuenta propia de un negocio nunca
  aparece también en la cuenta compartida (son cuentas de Mercado Pago distintas) — no hay
  solapamiento real que deduplicar.

## Cómo verificar

```bash
pnpm --filter api test -- --run payments.test.ts
pnpm verify
```

## Criterios de aceptación

- [x] Un pago aprobado en la credencial propia de un negocio se incluye en la conciliación.
- [x] La conciliación de la cuenta compartida sigue funcionando igual que antes.
- [x] `pnpm verify` completo en verde salvo la deuda ya conocida.

## Fuera de alcance

- Deduplicar pagos que aparezcan en más de una cuenta: no ocurre en la práctica, ver Supuestos.
