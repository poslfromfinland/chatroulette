const http = require("http");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const app = express();
app.disable("x-powered-by");
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/healthz", (_req, res) => res.send("ok"));

// ICE servers for the browser. STUN is built in; add a TURN server through
// environment variables (TURN_URL, TURN_USERNAME, TURN_CREDENTIAL) so that
// people behind strict NATs can connect too.
app.get("/config", (_req, res) => {
  const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
  if (process.env.TURN_URL) {
    iceServers.push({
      urls: process.env.TURN_URL.split(",").map((u) => u.trim()),
      username: process.env.TURN_USERNAME || "",
      credential: process.env.TURN_CREDENTIAL || "",
    });
  }
  res.set("Cache-Control", "no-store").json({ iceServers });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024 });

const clients = new Map(); // id -> ws
const waiting = new Map(); // id -> { avoid, until }
const partnerOf = new Map(); // id -> id

const send = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const blocked = (a, b) => {
  const w = waiting.get(a);
  return !!w && w.avoid === b && Date.now() < w.until;
};

function tryPair() {
  const ids = [...waiting.keys()]; // longest waiting first
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j];
      if (blocked(a, b) || blocked(b, a)) continue;
      waiting.delete(a); waiting.delete(b);
      partnerOf.set(a, b); partnerOf.set(b, a);
      send(clients.get(a), { t: "match", peer: b, init: true });
      send(clients.get(b), { t: "match", peer: a, init: false });
      return tryPair();
    }
  }
}

wss.on("connection", (ws) => {
  const id = crypto.randomBytes(6).toString("hex");
  clients.set(id, ws);
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  let count = 0;
  const resetTimer = setInterval(() => { count = 0; }, 1000);

  ws.on("message", (raw) => {
    if (++count > 80) return; // basic flood protection
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== "string") return;

    if (m.t === "free") {
      const w = waiting.get(id) || { avoid: null, until: 0 };
      if (typeof m.avoid === "string" && m.avoid !== w.avoid) {
        w.avoid = m.avoid; w.until = Date.now() + 15000;
      }
      partnerOf.delete(id);
      waiting.set(id, w);
      tryPair();
    } else if (m.t === "busy") {
      waiting.delete(id);
    } else if (m.t === "sig") {
      if (typeof m.to !== "string" || typeof m.s !== "string" || m.s.length > 32768) return;
      const target = clients.get(m.to);
      if (target) send(target, { t: "sig", peer: id, s: m.s });
    }
  });

  ws.on("close", () => {
    clearInterval(resetTimer);
    clients.delete(id);
    waiting.delete(id);
    const p = partnerOf.get(id);
    partnerOf.delete(id);
    if (p && clients.has(p) && partnerOf.get(p) === id) {
      send(clients.get(p), { t: "left", peer: id });
    }
  });
});

// Drop dead connections and keep idle sockets alive behind proxies.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, () => console.log("Listening on " + PORT));
