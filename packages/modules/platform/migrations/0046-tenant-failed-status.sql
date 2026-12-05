-- 0046 — `failed` nunca estuvo permitido en `platform.tenant.status`.
--
-- `provisionTenantComplete` (HU-005.1) marca un alta fallida como `failed` para que la consola
-- pueda distinguir "a medio hacer, hay que reintentar" de "creando, esperá". Pero el CHECK de
-- `0002-platform.sql` (ampliado por `0044-cierre-con-gracia.sql`) nunca incluyó ese valor: el
-- UPDATE fallaba en silencio (atrapado por el `.catch(() => undefined)` que solo cubre errores
-- de infraestructura, no de datos) y el negocio quedaba trabado en `provisioning` para siempre
-- — exactamente el síntoma que ya estaba anotado en `pendientes.md`, aunque con otra causa.

ALTER TABLE platform.tenant DROP CONSTRAINT IF EXISTS tenant_status_check;
ALTER TABLE platform.tenant
  ADD CONSTRAINT tenant_status_check
  CHECK (status IN ('provisioning', 'active', 'read_only', 'suspended', 'closing', 'closed', 'failed'));
