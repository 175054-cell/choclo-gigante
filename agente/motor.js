// ═══════════════════════════════════════════════════════════════════════════
//  MOTOR DEL AGENTE (no se edita: tu detective se configura en mi-detective.js)
//
//  En cada paso:
//    1. Le contamos al LLM qué hay en el catálogo, cuánto le queda y qué ya sabe.
//    2. El LLM responde un JSON: comprar algo o acusar a alguien, con su razón.
//    3. El motor VALIDA la decisión (que exista, que no se repita y que alcance
//       el presupuesto) y recién ahí paga con x402.
//  Se detiene al resolver el caso, al quedarse sin intentos o a los 10 pasos.
// ═══════════════════════════════════════════════════════════════════════════
import { CONFIG, c, step } from "../scripts/lib.mjs";
import { crearInvestigacion } from "./lib/investigacion.js";
import { configLLM, pensar, ErrorLLM } from "./lib/llm.js";
import { usdc } from "./lib/consola.js";

const FORMATO = `Responde SOLO con un objeto JSON, sin texto extra, con esta forma:
{"accion": "comprar" | "acusar", "endpoint": "GET /pista/2", "sospechoso": "<id>", "razon": "<una o dos frases en español>"}
- Para comprar: "accion": "comprar" y "endpoint" exactamente como aparece en el catálogo.
- Para acusar: "accion": "acusar" y "sospechoso" con el id (por ejemplo "chiriuchu").`;

function promptSistema(detective, catalogo) {
  return `${detective.personalidad}

Eres un agente detective que investiga "${catalogo.caso}". ${catalogo.historia}
Compras información a la Agencia de Pistas pagando en USDC con x402. Cada compra es un pago real (testnet) y público.
Reglas:
- Tu presupuesto total es ${detective.presupuesto} USDC y lo máximo que pagas por una compra es ${detective.maxPorCompra} USDC.
- Acusar cuesta ${catalogo.acusar.precio} USDC y solo tienes ${catalogo.acusar.maxIntentos} intentos. Acertar en el primero vale más.
- No puedes comprar dos veces lo mismo. Algunas pistas pueden ser engañosas: contrástalas con los testimonios.
- No adivines: acusa cuando las pruebas apunten a una sola persona.
Tu estrategia de gasto: ${detective.estrategia}

${FORMATO}`;
}

function estadoActual(inv, paso, maxPasos, avisos) {
  const { catalogo, libro, restante } = inv;
  const linea = (endpoint, precio, extra) => {
    const ruta = endpoint.replace(/^GET /, "");
    const marca = libro.compro(ruta) ? " [YA COMPRADO]" : precio > restante() + 1e-9 ? " [NO ALCANZA]" : "";
    return `- ${endpoint} · ${precio} USDC · ${extra}${marca}`;
  };
  const sabes = libro.datos.compras.map((x) => `- ${x.ruta}: ${x.contenido?.texto ?? x.contenido?.testimonio ?? "(sin texto)"}`);
  const acusaciones = libro.datos.acusaciones.map((a) => `- Acusaste a ${a.sospechoso}: ${a.acierto ? "ACERTASTE" : "NO era"}`);
  return `Paso ${paso} de ${maxPasos}. Te quedan ${restante()} USDC.
Sospechosos: ${catalogo.sospechosos.map((s) => `${s.id} (${s.nombre}: ${s.porQue})`).join("; ")}.
Catálogo:
${catalogo.pistas.map((p) => linea(p.endpoint, p.precio, `"${p.titulo}": ${p.descripcion}`)).join("\n")}
${catalogo.interrogatorios.map((i) => linea(i.endpoint, i.precio, `testimonio de ${i.nombre}`)).join("\n")}
- POST /acusar · ${catalogo.acusar.precio} USDC
Lo que ya sabes:
${sabes.length ? sabes.join("\n") : "- Nada todavía."}
${acusaciones.length ? `Acusaciones:\n${acusaciones.join("\n")}` : ""}
${avisos.length ? `Avisos del motor sobre tu paso anterior:\n${avisos.join("\n")}` : ""}
¿Qué haces ahora?`;
}

/** Revisa la decisión del LLM antes de pagar. Devuelve un texto de error o null si es válida. */
function validar(inv, d) {
  const { catalogo, libro, restante, detective } = inv;
  if (d?.accion === "comprar") {
    const endpoint = String(d.endpoint || "").trim();
    const item = [...catalogo.pistas, ...catalogo.interrogatorios].find((x) => x.endpoint === endpoint);
    if (!item) return `"${endpoint}" no está en el catálogo. Usa el endpoint exacto.`;
    if (libro.compro(endpoint.replace(/^GET /, ""))) return `Ya compraste ${endpoint}. Usa lo que ya sabes.`;
    if (item.precio > Math.min(detective.maxPorCompra, restante()) + 1e-9) {
      return `${endpoint} cuesta ${item.precio} USDC y no cabe en tu límite (te quedan ${restante()}, máximo por compra ${detective.maxPorCompra}).`;
    }
    return null;
  }
  if (d?.accion === "acusar") {
    if (!catalogo.sospechosos.some((s) => s.id === d.sospechoso)) return `"${d.sospechoso}" no es un id de sospechoso válido.`;
    if (catalogo.acusar.precio > restante() + 1e-9) return `No te alcanza para acusar (cuesta ${catalogo.acusar.precio}, te quedan ${restante()}).`;
    return null;
  }
  return `Acción "${d?.accion}" no válida: usa "comprar" o "acusar".`;
}

export async function investigar() {
  let llm;
  try {
    llm = configLLM();
  } catch (e) {
    console.log(`\n${c.red("✖")} ${e.message}`);
    console.log(`  ${c.dim("Mientras tanto puedes jugar con el Plan B: pnpm agente:manual")}`);
    process.exitCode = 1;
    return;
  }

  const inv = await crearInvestigacion();
  const { detective, catalogo, libro, restante } = inv;
  const maxPasos = CONFIG.maxPasosAgente;

  step(`${detective.nombre} (placa ${detective.placa}) investiga con ${llm.proveedor} · ${llm.modelo}`);
  console.log(`  Presupuesto: ${usdc(detective.presupuesto)} · ya gastado: ${usdc(libro.gastado())} · máximo por compra: ${usdc(detective.maxPorCompra)}`);
  if (detective.sinConfigurar) console.log(`  ${c.yellow("!")} Aún no completas los TODO de agente/mi-detective.js.`);

  const sistema = { role: "system", content: promptSistema(detective, catalogo) };
  let avisos = [];
  let acusacionCerrada = null; // a quién quiso acusar si la Agencia aún no abría /acusar

  for (let paso = 1; paso <= maxPasos; paso++) {
    if (libro.datos.acusaciones.some((a) => a.acierto)) break;
    if (libro.datos.acusaciones.length >= catalogo.acusar.maxIntentos) {
      console.log(`\n${c.yellow("!")} Ya usaste tus ${catalogo.acusar.maxIntentos} intentos de acusación.`);
      break;
    }

    step(`🧠 Paso ${paso}/${maxPasos} · pensando... (te quedan ${usdc(restante())})`);
    let d;
    try {
      d = await pensar(llm, [sistema, { role: "user", content: estadoActual(inv, paso, maxPasos, avisos) }], {
        avisar: (m) => console.log(`  ${c.dim(m)}`),
      });
    } catch (e) {
      if (!(e instanceof ErrorLLM)) throw e;
      console.log(`\n${c.red("✖")} ${e.message}`);
      console.log(`  ${c.dim("Tus compras están guardadas. Sigue a mano con: pnpm agente:manual")}`);
      process.exitCode = 1;
      return;
    }

    const quiere = d?.accion === "acusar" ? `acusar a ${d.sospechoso}` : `comprar ${d?.endpoint}`;
    console.log(`  💭 ${d?.razon ?? "(sin razón)"}`);
    console.log(`  👉 Decide: ${c.bold(quiere)}`);

    const error = validar(inv, d);
    avisos = [];
    if (error) {
      console.log(`  ${c.yellow("⛔ El motor no lo permite:")} ${error}`);
      avisos.push(error);
      continue;
    }

    libro.anotarRazon(`Paso ${paso} · ${quiere}: ${d.razon ?? ""}`);
    const r = d.accion === "acusar" ? await inv.acusar(d.sospechoso) : await inv.comprar(d.endpoint.replace(/^GET /, ""));
    if (!r.pagado) avisos.push(`No se pudo ${quiere}: ${r.rechazado ?? `status ${r.status}`}`);
    if (r.rechazado && d.accion === "acusar") console.log(`  ${c.yellow("!")} ${r.rechazado}`);
    if (r.rechazado?.includes("todavía no abre")) {
      acusacionCerrada = d.sospechoso;
      break;
    }
  }

  const final = libro.datos.acusaciones.at(-1);
  console.log(`\n${c.bold("Fin de la investigación.")} Gastaste ${usdc(libro.gastado())} de ${usdc(detective.presupuesto)}.`);
  if (final?.acierto) console.log(c.green("🎉 ¡Caso resuelto!"));
  else if (acusacionCerrada) {
    console.log(c.yellow(`Tu agente quiso acusar a ${acusacionCerrada}, pero la Agencia todavía no abre las acusaciones: no se cobró nada.`));
    console.log(c.yellow("Cuando el facilitador dé la señal, corre de nuevo pnpm agente:investigar: tu agente sigue con lo que ya sabe."));
  } else if (!final) console.log(c.yellow("Tu agente no acusó a nadie. Puedes seguir con pnpm agente:manual o ajustar tu estrategia."));
  console.log(`Siguiente paso: ${c.bold("pnpm caso:cerrar")}`);
}
