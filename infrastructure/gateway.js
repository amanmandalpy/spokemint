/**
 * Spokemint Single-Port HTTP + WebSocket Reverse Gateway
 * Usage: node infrastructure/gateway.js
 * Binds 0.0.0.0:8080 -> forwards /api/*, /admin/*, /static/*, /ws/* to 127.0.0.1:8010
 * and everything else to Next.js at 127.0.0.1:3000.
 * Allows LAN testers and a single Cloudflare HTTPS tunnel to serve Website, REST API, and WS together.
 */
const http = require("http");
const net = require("net");

const LISTEN_PORT = Number(process.env.GATEWAY_PORT || 8080);
const BACKEND_HOST = process.env.BACKEND_HOST || "127.0.0.1";
const BACKEND_PORT = Number(process.env.BACKEND_PORT || 8010);
const FRONTEND_HOST = process.env.FRONTEND_HOST || "127.0.0.1";
const FRONTEND_PORT = Number(process.env.FRONTEND_PORT || 3000);

function isBackendPath(urlPath = "/") {
  return (
    urlPath.startsWith("/api/") ||
    urlPath === "/admin" ||
    urlPath.startsWith("/admin/") ||
    urlPath.startsWith("/static/") ||
    urlPath.startsWith("/ws/")
  );
}

const server = http.createServer((req, res) => {
  const targetPort = isBackendPath(req.url) ? BACKEND_PORT : FRONTEND_PORT;
  const targetHost = isBackendPath(req.url) ? BACKEND_HOST : FRONTEND_HOST;

  const headers = { ...req.headers };
  if (!headers["x-forwarded-host"] && req.headers.host) {
    headers["x-forwarded-host"] = req.headers.host;
  }
  const peerIp = (req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : "").replace(/^::ffff:/, "");
  if (peerIp) {
    headers["x-forwarded-for"] = peerIp;
  }
  delete headers["cf-connecting-ip"];

  const proxyReq = http.request(
    {
      hostname: targetHost,
      port: targetPort,
      path: req.url,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on("error", (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json" });
    }
    res.end(JSON.stringify({ detail: "Upstream gateway error", error: err.message }));
  });

  req.pipe(proxyReq, { end: true });
});

server.on("upgrade", (req, clientSocket, head) => {
  const useBackend = isBackendPath(req.url);
  const targetPort = useBackend ? BACKEND_PORT : FRONTEND_PORT;
  const targetHost = useBackend ? BACKEND_HOST : FRONTEND_HOST;

  const upstream = net.connect(targetPort, targetHost, () => {
    let rawHeaders = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      rawHeaders += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    }
    rawHeaders += "\r\n";
    upstream.write(rawHeaders);
    if (head && head.length > 0) {
      upstream.write(head);
    }
    clientSocket.pipe(upstream);
    upstream.pipe(clientSocket);
  });

  upstream.on("error", () => clientSocket.destroy());
  clientSocket.on("error", () => upstream.destroy());
});

server.listen(LISTEN_PORT, "0.0.0.0", () => {
  console.log(`Spokemint Gateway listening on http://0.0.0.0:${LISTEN_PORT} -> API/WS:${BACKEND_PORT}, Web:${FRONTEND_PORT}`);
});
