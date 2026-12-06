// VeriGno UI — zero-dependency static server.
// Serves ui/index.html (and nothing else) on localhost so the page can be
// screenshotted and demoed. The page itself fetches live Onyx state
// CLIENT-SIDE from the user's browser (see index.html / ui/README.md);
// this server never calls the Onyx RPC and holds no keys.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname !== "/" && url.pathname !== "/index.html") {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("not found\n");
      return;
    }
    const html = await readFile(path.join(dir, "index.html"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
  } catch (e) {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("error: " + e.message + "\n");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`VeriGno UI at http://127.0.0.1:${PORT}/`);
});
