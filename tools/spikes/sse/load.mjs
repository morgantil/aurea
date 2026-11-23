/**
 * Cliente de carga para el spike 0.2-F.
 *
 * Abre N conexiones SSE repartidas entre dos instancias, emite eventos y mide
 * latencia de entrega, memoria y reconexión con Last-Event-ID.
 *
 * Uso: node tools/spikes/sse/load.mjs [conexiones] [eventos]
 */
import http from "node:http";
import pg from "pg";

const CONNECTIONS = Number(process.argv[2] ?? 2000);
const EVENTS = Number(process.argv[3] ?? 60);
const PORTS = [4101, 4102];
const TENANTS = 20;
const BRANCHES = 4;

const PG = {
  host: "127.0.0.1",
  port: 5432,
  database: "aurea",
  user: "aurea_app",
  password: "dev_app_cambiar",
};

const agent = new http.Agent({ keepAlive: true, maxSockets: CONNECTIONS + 50 });

function getPort(index) {
  return PORTS[index % PORTS.length];
}

async function stats(port) {
  const res = await fetch(`http://127.0.0.1:${port}/stats`);
  return res.json();
}

function openStream({ port, tenant, branch, lastEventId }) {
  return new Promise((resolve, reject) => {
    const headers = { accept: "text/event-stream" };
    if (lastEventId !== undefined) headers["last-event-id"] = String(lastEventId);

    const req = http.get(
      {
        host: "127.0.0.1",
        port,
        path: `/events?tenant=${tenant}&branch=${branch}`,
        headers,
        agent,
      },
      (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`status ${res.statusCode}`));
          return;
        }
        const stream = { req, res, port, tenant, branch, received: [], closed: false };
        let buffer = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          buffer += chunk;
          let index = buffer.indexOf("\n\n");
          while (index !== -1) {
            const frame = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            const dataLine = frame.split("\n").find((l) => l.startsWith("data: "));
            if (dataLine) {
              try {
                const parsed = JSON.parse(dataLine.slice(6));
                // la marca de llegada se toma al recibir, no al analizar
                stream.received.push({ ...parsed, __at: Date.now() });
              } catch {
                /* ignorar */
              }
            }
            index = buffer.indexOf("\n\n");
          }
        });
        stream.close = () => {
          stream.closed = true;
          req.destroy();
        };
        resolve(stream);
      },
    );
    req.on("error", (error) => {
      if (!reject.length) reject(error);
    });
    setTimeout(() => resolve(null), 5000);
  });
}

async function waitFor(port, expected, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const s = await stats(port);
    if (s.connections >= expected) return s;
    await new Promise((r) => setTimeout(r, 100));
  }
  return stats(port);
}

const db = new pg.Client(PG);
await db.connect();
await db.query(`
  CREATE TABLE IF NOT EXISTS spike_sse_event (
    id bigserial PRIMARY KEY,
    tenant text NOT NULL,
    branch text NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )
`);

console.log(`abriendo ${CONNECTIONS} conexiones SSE en ${PORTS.join(" y ")}...`);
const streams = [];
const connectStart = Date.now();
const batches = [];
for (let i = 0; i < CONNECTIONS; i += 100) {
  batches.push(
    Promise.all(
      Array.from({ length: Math.min(100, CONNECTIONS - i) }, (_, k) => {
        const index = i + k;
        const port = getPort(index);
        const tenant = `t${index % TENANTS}`;
        const branch = `b${index % BRANCHES}`;
        return openStream({ port, tenant, branch });
      }),
    ),
  );
}
for (const batch of await Promise.all(batches)) {
  for (const stream of batch) if (stream) streams.push(stream);
}
const connectMs = Date.now() - connectStart;
console.log(`${streams.length} conexiones abiertas en ${connectMs} ms`);

const perPort = PORTS.map((p) => streams.filter((s) => s.port === p).length);
const statsBefore = await Promise.all(PORTS.map((p) => stats(p)));
console.log(`por instancia: ${PORTS.map((p, i) => `${p}=${perPort[i]}`).join(" ")}`);
console.log(`memoria antes: ${statsBefore.map((s) => `${s.port}:${s.rssMb}MB`).join(" ")}`);

// ---------------------------------------------------------------- emisión
const latencies = [];
const sentById = new Map();

console.log(`emitiendo ${EVENTS} eventos...`);
for (let n = 0; n < EVENTS; n++) {
  const tenant = `t${n % TENANTS}`;
  const branch = `b${n % BRANCHES}`;
  const { rows } = await db.query(
    "INSERT INTO spike_sse_event (tenant, branch, payload) VALUES ($1, $2, $3) RETURNING id",
    [tenant, branch, { tipo: "turno.creado", n }],
  );
  const id = Number(rows[0].id);
  const payload = { tenant, branch, id, sentAt: Date.now(), n };
  sentById.set(id, payload.sentAt);
  await db.query("SELECT pg_notify('aurea_events', $1)", [JSON.stringify(payload)]);
  await new Promise((r) => setTimeout(r, 25));
}

await new Promise((r) => setTimeout(r, 3000));

for (const stream of streams) {
  for (const event of stream.received) {
    const sentAt = sentById.get(event.id);
    if (sentAt !== undefined && typeof event.__at === "number") latencies.push(event.__at - sentAt);
  }
}

latencies.sort((a, b) => a - b);
const pct = (p) =>
  latencies[Math.min(latencies.length - 1, Math.ceil((p / 100) * latencies.length) - 1)] ?? null;

const statsAfter = await Promise.all(PORTS.map((p) => stats(p)));
console.log(`memoria despues: ${statsAfter.map((s) => `${s.port}:${s.rssMb}MB`).join(" ")}`);
console.log(
  JSON.stringify(
    {
      conexiones: streams.length,
      conexionesPorInstancia: PORTS.map((p, i) => ({ port: p, conexiones: perPort[i] })),
      aperturaMs: connectMs,
      eventosEmitidos: EVENTS,
      entregasRecibidas: latencies.length,
      latenciaMs: { p50: pct(50), p95: pct(95), p99: pct(99), max: latencies.at(-1) ?? null },
      memoriaMb: statsAfter.map((s) => s.rssMb),
    },
    null,
    2,
  ),
);

// ---------------------------------------------------------------- reconexion
const victima = streams.find((s) => s.received.length > 0) ?? streams[0];
const ultimoId = victima.received.at(-1)?.id;
console.log(`reconexion: cortando una conexion y reabriendo desde Last-Event-ID=${ultimoId ?? 0}`);
victima.close();
await new Promise((r) => setTimeout(r, 300));

const tenant = victima.tenant;
const branch = victima.branch;
const antes = victima.received.length;

const { rows } = await db.query(
  "INSERT INTO spike_sse_event (tenant, branch, payload) VALUES ($1, $2, $3) RETURNING id",
  [tenant, branch, { tipo: "turno.creado", reconexion: true }],
);
const nuevoId = Number(rows[0].id);
await db.query("SELECT pg_notify('aurea_events', $1)", [
  JSON.stringify({ tenant, branch, id: nuevoId, sentAt: Date.now() }),
]);

const reabierta = await openStream({
  port: victima.port,
  tenant,
  branch,
  lastEventId: ultimoId ?? 0,
});
await new Promise((r) => setTimeout(r, 1500));

console.log(
  JSON.stringify(
    {
      recibidosAntesDeCortar: antes,
      eventoNuevoId: nuevoId,
      recibidosAlReconectar: reabierta?.received.length ?? 0,
      reenvioCorrecto: (reabierta?.received ?? []).some((e) => e.id === nuevoId),
    },
    null,
    2,
  ),
);

for (const stream of streams) stream.close();
reabierta?.close();
agent.destroy();
await db.end();
process.exit(0);
