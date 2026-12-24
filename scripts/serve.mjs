// Serveur statique de développement pour LUXA FIT (aucune dépendance).
//
//   npm run serve            → http://localhost:4173
//   PORT=8080 npm run serve  → autre port
//
// Reproduit le comportement d'un hébergeur statique : `/` sert index.html et une
// adresse inconnue renvoie 404.html avec le statut 404. Écoute uniquement en
// local et refuse tout chemin qui sortirait du dossier du projet.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeaders } from "./site-headers.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || "127.0.0.1";
// Mêmes en-têtes de sécurité qu'en production (`_headers`, règle `/*`).
const HEADERS = siteHeaders();

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

// Jamais servis, même s'ils sont dans le dossier.
const BLOCKED =
  /^(\.git|\.github|\.vscode|node_modules|supabase|scripts|tests|test-results|playwright-report)(\/|$)|(^|\/)\.[^/]/;

async function resolveFile(urlPath) {
  let relative;
  try {
    relative = decodeURIComponent(urlPath).replace(/^\/+/, "");
  } catch {
    return null;
  }
  if (relative === "" || relative.endsWith("/")) relative += "index.html";
  if (BLOCKED.test(relative)) return null;

  const absolute = normalize(join(ROOT, relative));
  if (!absolute.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return null;

  try {
    const info = await stat(absolute);
    if (info.isDirectory()) return resolveFile(`/${relative}/`);
    return info.isFile() ? absolute : null;
  } catch {
    return null;
  }
}

function send(response, status, file, method) {
  response.writeHead(status, {
    "Content-Type":
      TYPES[extname(file).toLowerCase()] || "application/octet-stream",
    "Cache-Control": "no-store",
    ...HEADERS,
  });
  if (method === "HEAD") return response.end();
  createReadStream(file).pipe(response);
}

const server = createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const { pathname } = new URL(request.url, "http://localhost");
  const file = await resolveFile(pathname);
  if (file) return send(response, 200, file, request.method);

  const notFound = await resolveFile("/404.html");
  if (notFound) return send(response, 404, notFound, request.method);
  response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Introuvable");
});

server.listen(PORT, HOST, () => {
  console.log(`LUXA FIT servi sur http://localhost:${PORT}`);
});
