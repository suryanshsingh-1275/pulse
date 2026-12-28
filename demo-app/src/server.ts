import express from "express";
import { initPulse, normalizeQueryShape } from "pulse-monitor";

const pulse = initPulse({
  apiKey: process.env.PULSE_API_KEY!,
  endpoint: process.env.PULSE_ENDPOINT,
  flushIntervalMs: 2000,
  captureUncaught: false,
  ignorePaths: ["/health"],
  debug: true,
});
pulse.instrumentFetch();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const downstreamPort = Number(process.env.DOWNSTREAM_PORT ?? 5001);
const app = express();
app.use(express.json());
app.use(pulse.middleware());

app.get("/health", (_req, res) => res.json({ ok: true }));

app.get("/api/ok", (_req, res) => res.json({ status: "fine" }));

app.get("/api/users/:id", async (req, res) => {
  await sleep(20 + Math.random() * 80);
  res.json({ id: req.params.id, name: "Demo User" });
});

app.get("/api/slow", async (_req, res) => {
  await sleep(800 + Math.random() * 1700);
  pulse.log("warn", "slow endpoint hit", { took: "high" });
  res.json({ status: "slow but ok" });
});

app.get("/api/db-delay", async (_req, res) => {
  const t = 300 + Math.random() * 600;
  await sleep(t);
  pulse.recordDbEvent({
    collection: "orders",
    operation: "find",
    queryShape: `orders.find(${normalizeQueryShape({ status: "pending", userId: "u_123" })})`,
    durationMs: t,
    poolActive: 3,
    poolAvailable: 7,
    poolWaiting: 0,
  });
  const downstream = await fetch(`http://localhost:${downstreamPort}/downstream/orders`).then((r) => r.json()).catch(() => ({ items: 0 }));
  pulse.log("info", "simulated db query", { query: "find orders", durationMs: Math.round(t), downstream });
  res.json({ rows: 42, downstream });
});

app.get("/api/boom", () => {
  throw new Error("Payment gateway timeout");
});

app.get("/api/boom-type", () => {
  throw new TypeError("Cannot read properties of undefined (reading 'total')");
});

app.post("/api/login", (req, res) => {
  // password is redacted by the SDK before leaving this process
  pulse.log("info", "login attempt", { email: req.body?.email, password: req.body?.password });
  res.json({ ok: true });
});

// 404s for unknown routes are recorded as "(unmatched)"
app.use(pulse.errorHandler());
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(500).json({ error: err.message });
});

const port = Number(process.env.PORT ?? 5000);
app.listen(port, () => console.log(`demo-app on http://localhost:${port}`));

// Downstream service for distributed tracing
const downstream = express();
downstream.use(pulse.middleware());
downstream.get("/downstream/orders", async (_req, res) => {
  const dbMs = 80 + Math.random() * 220;
  await sleep(dbMs);
  pulse.recordDbEvent({
    collection: "order_items",
    operation: "aggregate",
    queryShape: `order_items.aggregate(${normalizeQueryShape([{ $match: { orderId: "123" } }])})`,
    durationMs: dbMs,
  });
  res.json({ items: 5 });
});
downstream.listen(downstreamPort, () => console.log(`downstream service on http://localhost:${downstreamPort}`));