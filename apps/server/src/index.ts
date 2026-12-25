// Servidor do Estopim: serve o jogo (arquivos do cliente) e o multiplayer na mesma porta.
import express from "express";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineRoom, defineServer } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { WorldRoom } from "./WorldRoom.js";

const here = dirname(fileURLToPath(import.meta.url));
const clientDist = resolve(here, "../../client/dist");
const port = Number(process.env.PORT) || 2567;

const server = defineServer({
  transport: new WebSocketTransport(),
  greet: false,
  rooms: {
    world: defineRoom(WorldRoom),
  },
  express: (app) => {
    app.get("/health", (_req, res) => {
      res.json({ ok: true });
    });
    if (existsSync(clientDist)) app.use(express.static(clientDist));
  },
});

server.listen(port).then(() => {
  console.log(`Estopim no ar: http://localhost:${port}  (WebSocket na mesma porta)`);
  if (!existsSync(clientDist)) console.log("Cliente ainda não foi gerado. Use `npm run dev:client` ou `npm run build`.");
});
