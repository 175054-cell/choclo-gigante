// Las dos acciones del detective, compartidas por el modo manual y el agente con IA:
// comprar (una pista o un interrogatorio) y acusar. Aquí se cuida el presupuesto:
// NUNCA se paga algo que no quepa en lo que te queda.
import { agenciaUrl, c, fail } from "../../scripts/lib.mjs";
import { crearComprador } from "./x402.js";
import { libreta, cargarDetective, miCuenta } from "./registro.js";
import { narrar, narrarResultado, mostrarContenido, usdc } from "./consola.js";

export async function crearInvestigacion() {
  const kp = miCuenta();
  const detective = await cargarDetective();
  const libro = libreta(kp.publicKey());
  const comprador = crearComprador(kp.secret());

  let catalogo;
  try {
    catalogo = await fetch(`${agenciaUrl()}/catalogo`, { signal: AbortSignal.timeout(15_000) }).then((r) => r.json());
  } catch (e) {
    fail(`No pude abrir el catálogo de la Agencia: ${e.message}`, "Revisa tu internet y corre pnpm check.");
  }

  const restante = () => Math.max(0, Math.round((detective.presupuesto - libro.gastado()) * 1e7) / 1e7);
  const precioDe = (ruta) => {
    const todo = [...catalogo.pistas, ...catalogo.interrogatorios];
    return todo.find((x) => x.endpoint === `GET ${ruta}`)?.precio;
  };

  async function comprar(ruta) {
    const previa = libro.datos.compras.find((x) => x.ruta === ruta);
    if (previa) {
      console.log(`  ${c.dim("Ya lo compraste antes: no se paga dos veces.")}`);
      mostrarContenido(previa.contenido);
      return { pagado: false, repetida: true, datos: previa.contenido };
    }
    const precio = precioDe(ruta);
    if (precio === undefined) return { pagado: false, rechazado: `"${ruta}" no está en el catálogo` };
    const tope = Math.min(detective.maxPorCompra, restante());
    if (precio > tope + 1e-9) {
      const r = { pagado: false, rechazado: `cuesta ${usdc(precio)} y tu límite ahora es ${usdc(tope)}` };
      narrarResultado(r);
      return r;
    }
    const t0 = Date.now();
    const r = await comprador.pedir("GET", ruta, { maxMonto: tope, avisar: narrar });
    narrarResultado(r, (Date.now() - t0) / 1000);
    if (r.pagado) {
      libro.anotarCompra({ ruta, monto: r.monto, tx: r.tx, contenido: r.datos });
      mostrarContenido(r.datos);
    }
    return r;
  }

  async function acusar(sospechoso) {
    const previas = libro.datos.acusaciones;
    if (previas.some((a) => a.acierto)) return { pagado: false, rechazado: "Ya resolviste el caso. ¡No hace falta acusar de nuevo!" };
    if (previas.length >= catalogo.acusar.maxIntentos) return { pagado: false, rechazado: "Ya usaste tus 2 intentos de acusación." };
    if (!catalogo.sospechosos.some((s) => s.id === sospechoso)) return { pagado: false, rechazado: `"${sospechoso}" no es un sospechoso` };

    // Pregunta gratis a la Agencia cuántos intentos te quedan, antes de firmar nada.
    const intentos = await fetch(`${agenciaUrl()}/acusar/intentos/${kp.publicKey()}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (intentos && intentos.quedan <= 0) return { pagado: false, rechazado: "La Agencia dice que ya no te quedan intentos." };

    const t0 = Date.now();
    const body = { sospechoso, detective: detective.nombre, placa: detective.placa };
    const r = await comprador.pedir("POST", "/acusar", { body, maxMonto: restante(), avisar: narrar });
    if (r.status === 404) {
      return { pagado: false, rechazado: "La Agencia todavía no abre las acusaciones. Espera la señal del facilitador." };
    }
    const motivos = {
      sin_intentos: "La Agencia dice que ya usaste tus 2 intentos. No se cobró nada.",
      caso_resuelto: "La Agencia dice que ya resolviste el caso. No se cobró nada.",
    };
    if (!r.pagado && motivos[r.datos?.error]) return { pagado: false, rechazado: motivos[r.datos.error] };
    narrarResultado(r, (Date.now() - t0) / 1000);
    if (r.pagado) {
      libro.anotarAcusacion({ sospechoso, monto: r.monto, tx: r.tx, acierto: !!r.datos?.acierto, intento: r.datos?.intento, puesto: r.datos?.puesto ?? null });
      console.log(`\n  ${r.datos?.acierto ? c.green("🎉 " + r.datos.mensaje) : c.red("❌ " + (r.datos?.mensaje ?? "No era."))}\n`);
    }
    return r;
  }

  return { kp, detective, libro, catalogo, restante, comprar, acusar };
}
