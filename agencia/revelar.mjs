// pnpm agencia:revelar — para el cierre del taller (solo el facilitador).
// Muestra quién era el culpable, el podio, el detective más eficiente y cifras del caso.
// Lee el ranking público de la Agencia y la sal desde agencia/.env.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, c, step, fail, agenciaUrl, explorer } from "../scripts/lib.mjs";

const caso = JSON.parse(readFileSync(join(ROOT, "agencia", "caso.json"), "utf8"));
const sal = process.env.SAL_CULPABLE;
if (!sal) fail("Falta SAL_CULPABLE en agencia/.env");
const culpable = caso.sospechosos.find((s) => createHash("sha256").update(s.id + sal).digest("hex") === caso.culpableHash);
if (!culpable) fail("Ningún sospechoso coincide con culpableHash. ¿Corriste pnpm agencia:setup <culpable>?");

const datos = await fetch(`${agenciaUrl()}/ranking`).then((r) => r.json()).catch((e) => fail(`No pude leer /ranking: ${e.message}`));
const salud = await fetch(`${agenciaUrl()}/salud`).then((r) => r.json()).catch(() => ({}));

step("🌽 El Caso del Choclo Gigante: la revelación");
console.log(`\n  La culpable es... ${c.bold(c.magenta(culpable.nombre))} (${culpable.id})`);
console.log(`  ${c.dim(culpable.porQue)}`);

step("🏆 Podio");
const medallas = ["🥇", "🥈", "🥉"];
datos.ranking.slice(0, 3).forEach((f, i) =>
  console.log(`  ${medallas[i]} ${c.bold(f.nombre ?? "Detective")} (placa ${f.placa ?? "?"}) · intento ${f.intento} · gastó ${f.gasto} USDC · ${explorer.tx(f.tx)}`),
);
if (!datos.ranking.length) console.log(c.dim("  Nadie resolvió el caso."));

step("💡 Detective eficiente (investigó y gastó lo menos posible hasta acertar)");
console.log(c.dim("  Para el premio, revisa además que tenga el commit 3 en su fork."));
if (!datos.eficientes.length) console.log(c.dim("  Nadie todavía."));
for (const f of datos.eficientes.slice(0, 3)) console.log(`  · ${f.nombre ?? "Detective"} (placa ${f.placa ?? "?"}): ${f.gasto} USDC`);

step("📊 Cifras");
console.log(`  Detectives que resolvieron: ${datos.ranking.length}`);
console.log(`  Acusaciones fallidas: ${datos.intentosFallidos}`);
console.log(`  Pagos x402 liquidados en Stellar: ${salud.compras ?? "?"}`);
console.log(`\n  Todos los pagos son públicos: ${explorer.account(process.env.AGENCIA_PUBLIC ?? "")}`);
