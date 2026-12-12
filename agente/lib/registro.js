// Libreta del detective: guarda en .detective/<cuenta>.json todo lo que compraste,
// lo que te respondieron y tus acusaciones. Con esto se arma INFORME_DETECTIVE.md.
// .detective/ está en .gitignore: es tu borrador, no se sube.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, CONFIG, fail, keypairDesde } from "../../scripts/lib.mjs";

const DIR = join(ROOT, ".detective");

export function libreta(cuenta) {
  const archivo = join(DIR, `${cuenta}.json`);
  const datos = existsSync(archivo)
    ? JSON.parse(readFileSync(archivo, "utf8"))
    : { cuenta, compras: [], acusaciones: [], razonamiento: [] };

  const guardar = () => {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(archivo, JSON.stringify(datos, null, 2));
  };

  return {
    datos,
    gastado: () =>
      Math.round([...datos.compras, ...datos.acusaciones].reduce((s, x) => s + (x.monto || 0), 0) * 1e7) / 1e7,
    compro: (ruta) => datos.compras.some((x) => x.ruta === ruta),
    anotarCompra(compra) {
      datos.compras.push({ ...compra, hora: new Date().toISOString() });
      guardar();
    },
    anotarAcusacion(acusacion) {
      datos.acusaciones.push({ ...acusacion, hora: new Date().toISOString() });
      guardar();
    },
    anotarRazon(texto) {
      datos.razonamiento.push(texto);
      guardar();
    },
  };
}

/** Carga agente/mi-detective.js y aplica los topes del caso. */
export async function cargarDetective() {
  const mod = await import(pathToFileURL(join(ROOT, "agente", "mi-detective.js")).href + `?t=${Date.now()}`);
  const d = { ...mod.default };
  const tope = CONFIG.presupuestoTope;
  d.presupuesto = Math.min(Number(d.presupuesto) || tope, tope);
  d.maxPorCompra = Math.min(Number(d.maxPorCompra) || d.presupuesto, d.presupuesto);
  d.sinConfigurar = !d.nombre || d.nombre === "Detective Sin Nombre";
  return d;
}

/** Tu cuenta, a partir de PAYER_SECRET del .env. */
export function miCuenta() {
  const kp = process.env.PAYER_SECRET ? keypairDesde(process.env.PAYER_SECRET) : null;
  if (!kp) fail("No encuentro tu cuenta de detective en .env.", "Corre primero: pnpm setup:cuenta");
  return kp;
}
