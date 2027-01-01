// Production entry for the Sinkur web app (used by the desktop launcher).
// - Binds to 127.0.0.1 unless SINKUR_LAN=1, and LAN requires SINKUR_AUTH_MODE=local (every request signed in).
// - Sets x-sinkur-client-ip from the socket and discards any value the browser sent, so the API can tell
//   requests from this computer apart from requests over the network.
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import next from "next";

const lan = process.env.SINKUR_LAN === "1";
if (lan && process.env.SINKUR_AUTH_MODE !== "local") {
  console.error("Refusing to listen on the network: set SINKUR_AUTH_MODE=local so every request needs a signed-in account.");
  process.exit(2);
}
const host = lan ? (process.env.SINKUR_LAN_HOST ?? "0.0.0.0") : "127.0.0.1";
const port = Number(process.env.PORT ?? 3000);
const app = next({ dev: false, dir: fileURLToPath(new URL(".", import.meta.url)), hostname: host, port });
const handle = app.getRequestHandler();
await app.prepare();
createServer((req, res) => {
  delete req.headers["x-sinkur-client-ip"];
  // The host the browser used; Next normalizes Host for middleware, and redirects must stay on the browser's host.
  req.headers["x-sinkur-host"] = req.headers.host ?? `${host}:${port}`;
  const addr = req.socket.remoteAddress ?? "";
  req.headers["x-sinkur-client-ip"] = addr.startsWith("::ffff:") ? addr.slice(7) : addr;
  void handle(req, res);
}).listen(port, host, () => console.log(`Sinkur web ready on http://${host === "0.0.0.0" ? "localhost" : host}:${port}${lan ? " (network access on)" : ""}`));
