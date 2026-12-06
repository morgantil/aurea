-- 0002 — El rol de plataforma también despacha el outbox.
--
-- `aurea_platform` ya tenía SELECT/INSERT/UPDATE sobre `events.outbox_event` (otorgado en
-- `platform/migrations/0002-platform.sql`, para el alta de negocio), pero nunca sobre
-- `events.inbox_event` — la tabla que `claimInbox` usa para marcar qué consumidor ya procesó
-- cada evento. El despachador del trabajador (`apps/worker/src/dispatcher.ts`) corre bajo este
-- rol: sin este grant, **ningún** evento se despacha nunca, para ningún manejador, en ningún
-- módulo — no es un problema nuevo de HU-077, es el mismo olvido de "un rol de plataforma sin
-- acceso a un esquema que necesita" que ya apareció cuatro veces antes (portal, payments, comms,
-- comms de nuevo), encontrado esta vez al correr el trabajador de punta a punta por primera vez.

GRANT SELECT, INSERT ON events.inbox_event TO aurea_platform;
