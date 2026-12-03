import { startServer } from "../src/server";

const dataDir = process.argv[2];
if (!process.send || !dataDir) throw new Error("Inicia este servidor con bun run test:e2e.");
const disconnected = new Promise<void>(resolve => process.once("disconnect", resolve));
const app = startServer({
  dataDir, port: 0,
  sourceTransport: async () => { throw new Error("Las pruebas de navegador no consultan fuentes externas."); },
});
try {
  if (process.connected) process.send(app.url);
  await disconnected;
} finally {
  await app.close();
}
