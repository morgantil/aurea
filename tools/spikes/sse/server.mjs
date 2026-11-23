/**
 * Spike 0.2-F — servidor SSE con LISTEN/NOTIFY.
 *
 * Una instancia de Fastify que:
 *  - expone /events?tenant=..&branch=.. como SSE
 *  - escucha NOTIFY de Postgres y reparte a los suscriptores del canal
 *  - guarda un historial corto por canal para reenviar desde Last-Event-ID
 *  - expone /stats para medir conexiones y memoria
 *
 * Levantar dos instancias en puertos distintos demuestra que el reparto no depende
 * de la instancia: cualquier nodo recibe el NOTIFY de la base.
 */
import Fastify from "fastify";
import pg from "pg";

const PORT = Number(process.env.PORT ?? 4001);
const HISTORY = Number(process.env.HISTORY ?? 500);
const PG = {
  host: "127.0.0.1",
  port: 5432,
  database: "aurea",
  user: "aurea_app",
  password: "dev_app_cambiar",
};

const subscribers = new Map(); // canal -> Set<{ res, branch, tenant }>
const historyByChannel = new Map();
let delivered = 0;

const app = Fastify({ logger: false, disableRequestLogging: true });

function channelOf(tenant, branch) {
  return `${tenant}:${branch}`;
}

function send(res, event) {
  res.write(`id: ${event.id}\n`);
  res.write("event: appointment\n");
  res.write(`data: ${JSON.stringify(event.data)}\n\n`);
  delivered += 1;
}

function remember(channel, event) {
  const list = historyByChannel.get(channel) ?? [];
  list.push(event);
  if (list.length > HISTORY) list.shift();
  historyByChannel.set(channel, list);
}

function dispatch(channel, event) {
  remember(channel, event);
  const set = subscribers.get(channel);
  if (!set) return;
  for (const entry of set) send(entry.res, event);
}

app.get("/health", async () => ({ ok: true, port: PORT }));

app.get("/stats", async () => {
  const channels = [...subscribers.entries()].map(([channel, set]) => ({
    channel,
    connections: set.size,
  }));
  return {
    port: PORT,
    connections: channels.reduce((acc, c) => acc + c.connections, 0),
    channels,
    delivered,
    rssMb: +(process.memoryUsage().rss / 1024 / 1024).toFixed(1),
    uptimeS: +process.uptime().toFixed(1),
  };
});

app.get("/events", (request, reply) => {
  const { tenant, branch } = request.query;
  if (!tenant || !branch) {
    reply.code(400).send({ error: "tenant y branch son obligatorios" });
    return;
  }
  const channel = channelOf(tenant, branch);
  const lastId = Number(request.headers["last-event-id"] ?? 0);

  reply.raw.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });
  reply.raw.write(": conectado\n\n");

  // reenvío de lo perdido
  const replayed = (historyByChannel.get(channel) ?? []).filter((event) => event.id > lastId);
  for (const event of replayed) send(reply.raw, event);

  const entry = { res: reply.raw, tenant, branch, since: lastId };
  const set = subscribers.get(channel) ?? new Set();
  set.add(entry);
  subscribers.set(channel, set);

  const heartbeat = setInterval(() => reply.raw.write(": ping\n\n"), 15000);

  request.raw.on("close", () => {
    clearInterval(heartbeat);
    set.delete(entry);
    if (set.size === 0) subscribers.delete(channel);
  });
});

const listener = new pg.Client(PG);
await listener.connect();
await listener.query("LISTEN aurea_events");
listener.on("notification", (message) => {
  if (!message.payload) return;
  try {
    const parsed = JSON.parse(message.payload);
    const channel = channelOf(parsed.tenant, parsed.branch);
    dispatch(channel, { id: parsed.id, data: parsed });
  } catch {
    // un payload inválido no puede tumbar el reparto
  }
});

await app.listen({ port: PORT, host: "127.0.0.1" });
console.log(`sse escuchando en 127.0.0.1:${PORT}`);
