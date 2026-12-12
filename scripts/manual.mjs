// pnpm agente:manual — Plan B: tú eres el cerebro del detective.
// Eliges qué comprar desde la terminal. El pago x402 es exactamente el mismo que usa el agente con IA.
// Atajo: puedes pasar las opciones de una vez, p. ej.  pnpm agente:manual 1 2 a kapchi s
import { c, step, ask, explorer } from "./lib.mjs";
import { crearInvestigacion } from "../agente/lib/investigacion.js";
import { usdc } from "../agente/lib/consola.js";

const guion = process.argv.slice(2);
const preguntar = async (texto) => (guion.length ? guion.shift() : await ask(texto));

const inv = await crearInvestigacion();
const { detective, libro, catalogo, restante } = inv;

step(`${detective.nombre} (placa ${detective.placa}) · modo manual`);
console.log(`  Cuenta: ${inv.kp.publicKey()}`);
console.log(`  ${c.dim(catalogo.historia)}`);
if (detective.sinConfigurar) console.log(`  ${c.yellow("!")} Aún no completas los TODO de agente/mi-detective.js (tu nombre de detective).`);

const opciones = [
  ...catalogo.pistas.map((p) => ({ ruta: `/pista/${p.id}`, etiqueta: `Pista ${p.id} · ${p.titulo} — ${p.descripcion}`, precio: p.precio })),
  ...catalogo.interrogatorios.map((i) => ({ ruta: `/interrogar/${i.sospechoso}`, etiqueta: `Interrogar a ${i.nombre}`, precio: i.precio })),
];

function menu() {
  console.log(`\n${c.bold("Presupuesto:")} gastaste ${usdc(libro.gastado())} · te quedan ${c.green(usdc(restante()))}`);
  opciones.forEach((o, n) => {
    const hecho = libro.compro(o.ruta) ? c.green(" ✔ comprado") : o.precio > restante() + 1e-9 ? c.red(" (no alcanza)") : "";
    console.log(`  ${String(n + 1).padStart(2)}) ${o.etiqueta}  ${c.dim(usdc(o.precio))}${hecho}`);
  });
  const acusaciones = libro.datos.acusaciones;
  const estadoAcusar = acusaciones.some((a) => a.acierto)
    ? c.green(" ✔ caso resuelto")
    : acusaciones.length >= catalogo.acusar.maxIntentos
      ? c.red(" (sin intentos)")
      : catalogo.acusar.precio > restante() + 1e-9
        ? c.red(" (no alcanza)")
        : c.dim(` · te quedan ${catalogo.acusar.maxIntentos - acusaciones.length} intento(s)`);
  console.log(`   a) Acusar a un sospechoso  ${c.dim(usdc(catalogo.acusar.precio))}${estadoAcusar}`);
  console.log(`   v) Ver lo que ya sabes`);
  console.log(`   s) Salir`);
}

function verLibreta() {
  if (!libro.datos.compras.length) return console.log(c.dim("  Todavía no compraste nada."));
  for (const x of libro.datos.compras) {
    const t = x.contenido?.texto ?? x.contenido?.testimonio;
    console.log(`  • ${c.bold(x.ruta)} (${usdc(x.monto)}): ${t}`);
  }
}

while (true) {
  menu();
  const op = String(await preguntar("\n¿Qué hacemos, detective?")).trim().toLowerCase();
  if (op === "s" || op === "") break;
  if (op === "v") {
    verLibreta();
    continue;
  }
  if (op === "a") {
    console.log(`  Sospechosos: ${catalogo.sospechosos.map((s) => `${c.bold(s.id)} (${s.nombre})`).join(", ")}`);
    const quien = String(await preguntar("¿A quién acusas? (escribe el id)")).trim().toLowerCase();
    if (!quien) continue;
    step(`Acusando a ${quien}`);
    const r = await inv.acusar(quien);
    if (r.rechazado && !r.pagado) console.log(`  ${c.yellow("!")} ${r.rechazado}`);
    if (r.pagado) {
      const razon = await preguntar("En una línea: ¿por qué la/lo acusaste? (va a tu informe)");
      if (razon) libro.anotarRazon(`Acusé a ${quien}: ${razon}`);
    }
    continue;
  }
  const o = opciones[Number(op) - 1];
  if (!o) {
    console.log(c.yellow("  No entendí esa opción."));
    continue;
  }
  step(`Comprando ${o.ruta}`);
  await inv.comprar(o.ruta);
}

console.log(`\nGastaste ${c.bold(usdc(libro.gastado()))}. Tu cuenta en el explorador: ${explorer.account(inv.kp.publicKey())}`);
console.log(`Cuando termines: ${c.bold("pnpm caso:ranking")} y después ${c.bold("pnpm caso:cerrar")}`);
