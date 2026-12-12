// pnpm caso:ranking — muestra el ranking público de la Agencia (es gratis).
import { c, step, agenciaUrl, keypairDesde } from "./lib.mjs";

const r = await fetch(`${agenciaUrl()}/ranking`).catch(() => null);
if (!r || r.status === 404) {
  console.log(c.yellow("El ranking todavía no está abierto. Vuelve a intentarlo cuando el facilitador lo anuncie."));
  process.exit(0);
}
const { ranking = [], intentosFallidos = 0 } = await r.json();
const yo = process.env.PAYER_SECRET ? keypairDesde(process.env.PAYER_SECRET)?.publicKey() : null;

step("🏆 Ranking de detectives");
if (!ranking.length) console.log(c.dim("  Nadie resolvió el caso todavía. ¿Serás la primera persona?"));
for (const x of ranking) {
  const linea = `  ${String(x.puesto).padStart(2)}. ${x.nombre ?? "Detective"} · intento ${x.intento} · gastó ${x.gasto} USDC · ${x.cuenta.slice(0, 6)}…${x.cuenta.slice(-4)}`;
  console.log(x.cuenta === yo ? c.green(`${linea}  ← tú`) : linea);
}
if (intentosFallidos) console.log(c.dim(`\n  Acusaciones fallidas hasta ahora: ${intentosFallidos}`));
