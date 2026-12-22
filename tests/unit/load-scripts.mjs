// Charge des scripts navigateur du site (js/*.js, scripts classiques) dans un
// contexte Node isolé, pour tester leurs calculs sans navigateur. Aucun
// réseau, aucun stockage réel : localStorage est vide et en mémoire.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

// Renvoie l'objet `window` après exécution des scripts, dans l'ordre donné
// (le même que dans les pages).
export function loadScripts(...names) {
  const store = new Map();
  const window = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
  };
  const context = vm.createContext({
    window,
    console,
    document: {
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    CustomEvent: class CustomEvent {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
  });
  // Comme dans un navigateur : le stockage est aussi lisible par window.
  window.localStorage = context.localStorage;
  for (const name of names) {
    const file = `${ROOT}js/${name}.js`;
    vm.runInContext(readFileSync(file, "utf8"), context, { filename: file });
    // Le moteur des classements, lu aussi par le serveur, s'enregistre sur
    // globalThis : le même objet que window dans un navigateur, mais pas ici.
    for (const key of Object.keys(context))
      if (key.startsWith("Luxa")) window[key] = context[key];
  }
  return window;
}
