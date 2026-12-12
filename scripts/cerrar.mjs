// pnpm caso:cerrar — escribe INFORME_DETECTIVE.md con tu investigación y te muestra
// los comandos de commit y push listos para copiar.
// El informe NUNCA incluye tu clave secreta ni tu API key: se revisa antes de escribirlo.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, c, step, ok, fail, ask, explorer, agenciaUrl } from "./lib.mjs";
import { libreta, cargarDetective, miCuenta } from "../agente/lib/registro.js";

const ARCHIVO = join(ROOT, "INFORME_DETECTIVE.md");
const git = (...a) => spawnSync("git", a, { cwd: ROOT, encoding: "utf8" });
const usdc = (n) => `${Number(Number(n).toFixed(7))} USDC`;

const kp = miCuenta();
const cuenta = kp.publicKey();
const detective = await cargarDetective();
const libro = libreta(cuenta);
const { compras, acusaciones, razonamiento } = libro.datos;

// La Agencia también anotó tus pagos: los usamos para no perder ninguno.
const enAgencia = await fetch(`${agenciaUrl()}/compras/${cuenta}`).then((r) => r.json()).then((j) => j.compras).catch(() => []);
for (const x of enAgencia) {
  const yaEsta = [...compras, ...acusaciones].some((y) => y.tx === x.tx);
  if (!yaEsta && x.ruta !== "/acusar") compras.push({ ruta: x.ruta, monto: x.monto, tx: x.tx, hora: x.hora });
}

step("Cerrando el caso");
if (detective.sinConfigurar) console.log(`  ${c.yellow("!")} Tu detective sigue llamándose "Detective Sin Nombre". Completa el TODO 1 de agente/mi-detective.js.`);
if (!compras.length && !acusaciones.length) fail("Todavía no compraste nada ni acusaste a nadie.", "Investiga primero: pnpm agente:investigar  (o pnpm agente:manual)");

let resumen = razonamiento.join("\n\n");
if (!resumen && process.stdin.isTTY) {
  resumen = await ask("En una o dos líneas: ¿cómo resolviste el caso?");
  if (resumen) libro.anotarRazon(resumen);
}

const gasto = [...compras, ...acusaciones].reduce((s, x) => s + (x.monto || 0), 0);
const final = acusaciones.at(-1);
const resultado = !final
  ? "Sin acusación todavía"
  : final.acierto
    ? `✅ Caso resuelto en el intento ${final.intento ?? acusaciones.length}${final.puesto ? ` · puesto ${final.puesto} del ranking` : ""}`
    : `❌ No acertó (${acusaciones.length} de 2 intentos usados)`;

const filas = [
  ...compras.map((x) => `| \`GET ${x.ruta}\` | ${usdc(x.monto)} | [ver pago](${explorer.tx(x.tx)}) |`),
  ...acusaciones.map((a) => `| \`POST /acusar\` → ${a.sospechoso} | ${usdc(a.monto)} | [ver pago](${explorer.tx(a.tx)}) |`),
];

const informe = `# 🕵️ Informe del detective: ${detective.nombre}

| | |
|---|---|
| **Detective** | ${detective.nombre} |
| **Placa** | ${detective.placa} |
| **Cuenta pública** | [\`${cuenta}\`](${explorer.account(cuenta)}) |
| **Presupuesto** | ${usdc(detective.presupuesto)} |
| **Gasto total** | ${usdc(gasto)} |
| **Sospechoso acusado** | ${final ? final.sospechoso : "—"} |
| **Resultado** | ${resultado} |

## Compras (cada una es un pago x402 público en Stellar testnet)

| Compra | Precio | Pago en Stellar Expert |
|---|---|---|
${filas.join("\n")}

## Razonamiento

${resumen || "_(sin razonamiento anotado)_"}

---
_Generado con \`pnpm caso:cerrar\`. Caso: El Caso del Choclo Gigante · Stellar AI Lab - Cusco · red: Stellar testnet._
`;

// Revisión de seguridad: ninguna clave puede terminar en el informe.
const secretos = [process.env.PAYER_SECRET, process.env.GROQ_API_KEY, process.env.GEMINI_API_KEY].filter(Boolean);
if (secretos.some((s) => informe.includes(s)) || /\bS[A-Z2-7]{55}\b/.test(informe)) {
  fail("El informe contenía algo parecido a una clave secreta. No se escribió.", "Avísale al facilitador.");
}
writeFileSync(ARCHIVO, informe);
ok(`INFORME_DETECTIVE.md listo: ${compras.length} compra(s), ${acusaciones.length} acusación(es), gasto ${usdc(gasto)}`);

// Git: que .env jamás esté en el repo, y qué commit te toca.
if (git("ls-files", "--error-unmatch", ".env").status === 0) {
  console.log(`\n  ${c.red("✖ ¡Tu .env está en git!")} Sácalo antes de hacer push:  git rm --cached .env`);
}
const historial = git("log", "--format=%s").stdout || "";
const nombre = detective.nombre;
const tieneCommit1 = historial.includes("Mi detective:");
const tieneCommit2 = historial.includes("Caso cerrado:");

step("Último paso: commit y push a tu fork");
if (!tieneCommit1) {
  console.log(`  ${c.yellow("!")} Todavía no veo tu commit 1. Hazlo primero:`);
  console.log(c.bold(`    git add agente/mi-detective.js\n    git commit -m "Mi detective: ${nombre}"\n    git push`));
}
if (!tieneCommit2) {
  console.log("  Commit 2 (copia y pega):");
  console.log(c.bold(`    git add INFORME_DETECTIVE.md\n    git commit -m "Caso cerrado: ${nombre}"\n    git push`));
} else {
  console.log("  Ya tienes el commit 2. Para el reto extra, commit 3 (copia y pega):");
  console.log(c.bold(`    git add agente/mi-detective.js INFORME_DETECTIVE.md\n    git commit -m "Detective eficiente: ${nombre}"\n    git push`));
}
console.log(`\n  ${c.dim("Git guarda la historia de tu código; Stellar, la de tus pagos. En los dos solo se agrega.")}`);
