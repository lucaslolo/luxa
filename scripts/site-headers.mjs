// En-têtes de `_headers` appliqués à toutes les pages (règle `/*`), dans le
// format de Cloudflare. Utilisé par le serveur de développement, pour que les
// tests s'exécutent avec les mêmes protections qu'en production.
import { readFileSync } from "node:fs";

export function siteHeaders() {
  const lines = readFileSync(
    new URL("../_headers", import.meta.url),
    "utf8",
  ).split(/\r?\n/);
  const headers = {};
  let rule = null;
  for (const line of lines) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rule = line.trim();
      continue;
    }
    if (rule !== "/*") continue;
    const [, name, value] = line.match(/^\s+([^:\s]+):\s*(.+?)\s*$/);
    headers[name] = value;
  }
  return headers;
}
