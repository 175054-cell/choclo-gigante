// Estado persistente de la Agencia: compras, dispensador y acusaciones.
// Se guarda en DATA_DIR/estado.json (escritura atómica: archivo temporal + rename)
// y cada evento se agrega a DATA_DIR/eventos.jsonl (solo se agrega, nunca se borra).
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT } from "../scripts/lib.mjs";

const DIR = resolve(ROOT, process.env.DATA_DIR || "agencia/data");
const ESTADO = join(DIR, "estado.json");
const EVENTOS = join(DIR, "eventos.jsonl");

mkdirSync(DIR, { recursive: true });

const vacio = () => ({ compras: [], dispensador: {}, acusaciones: {} });
export const estado = existsSync(ESTADO) ? { ...vacio(), ...JSON.parse(readFileSync(ESTADO, "utf8")) } : vacio();

export function guardar() {
  const tmp = `${ESTADO}.tmp`;
  writeFileSync(tmp, JSON.stringify(estado, null, 2));
  renameSync(tmp, ESTADO);
}

export function evento(tipo, datos) {
  appendFileSync(EVENTOS, JSON.stringify({ t: new Date().toISOString(), tipo, ...datos }) + "\n");
}

export function registrarCompra(compra) {
  estado.compras.push(compra);
  guardar();
  evento("compra", compra);
}

/** Borra compras y acusaciones (guarda una copia antes). El registro del dispensador se mantiene. */
export function reiniciarJuego() {
  const copia = join(DIR, `estado-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(copia, JSON.stringify(estado, null, 2));
  estado.compras = [];
  estado.acusaciones = {};
  guardar();
  evento("reinicio", { copia });
  return copia;
}

export function comprasDe(cuenta) {
  return estado.compras.filter((x) => x.cuenta === cuenta);
}

export const rutaDatos = DIR;
