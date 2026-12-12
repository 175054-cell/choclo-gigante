// pnpm agencia:humo  — prueba de humo del facilitador.
// Crea una cuenta DESECHABLE, le consigue un poco de USDC de testnet (DEX de testnet)
// y compra /pista/1 e /interrogar/kapchi con x402. Usa AGENCIA_URL si está definida.
import { Keypair } from "@stellar/stellar-sdk";
import { c, step, ok, info, fail, explorer, friendbot, asegurarTrustline, comprarUsdcConXlm, errorStellar, agenciaUrl } from "../scripts/lib.mjs";
import { crearComprador } from "../agente/lib/x402.js";

const RUTAS = (process.argv.slice(2).length ? process.argv.slice(2) : ["/pista/1", "/interrogar/kapchi"]);

step(`Agencia: ${agenciaUrl()}`);
const cat = await fetch(`${agenciaUrl()}/catalogo`).then((r) => r.json()).catch((e) => fail(`No responde /catalogo: ${e.message}`));
ok(`/catalogo responde: ${cat.pistas.length} pistas, ${cat.interrogatorios.length} interrogatorios, cobra a ${cat.cobraA}`);

step("Cuenta desechable");
const kp = Keypair.random();
info(kp.publicKey());
if (!(await friendbot(kp.publicKey()))) fail("Friendbot no respondió.");
ok("Fondeada con XLM (Friendbot)");
try {
  await asegurarTrustline(kp);
  ok("Trustline de USDC creada");
  const h = await comprarUsdcConXlm(kp, "0.05");
  ok(`0.05 USDC conseguidos en el DEX de testnet: ${explorer.tx(h)}`);
} catch (e) {
  fail(`Preparando la cuenta: ${errorStellar(e)}`);
}

const comprador = crearComprador(kp.secret());
for (const ruta of RUTAS) {
  step(`GET ${ruta}`);
  const t0 = Date.now();
  const r = await comprador.pedir("GET", ruta, {
    maxMonto: 0.03,
    avisar: (e) => info(e.tipo === "402" ? `402 recibido: cuesta ${e.monto} USDC` : `pago firmado (${e.monto} USDC)`),
  });
  if (!r.pagado) fail(`No se pudo comprar (status ${r.status}): ${JSON.stringify(r.datos ?? r.rechazado)}`);
  ok(`Pagado en ${((Date.now() - t0) / 1000).toFixed(1)} s · ${explorer.tx(r.tx)}`);
  console.log(`  ${c.magenta(JSON.stringify(r.datos))}`);
}

step("La Agencia registró las compras");
const compras = await fetch(`${agenciaUrl()}/compras/${kp.publicKey()}`).then((r) => r.json());
for (const x of compras.compras) info(`${x.ruta}  ${x.monto} USDC  ${x.tx?.slice(0, 12)}…`);
if (compras.compras.length !== RUTAS.length) fail(`Se esperaban ${RUTAS.length} compras registradas y hay ${compras.compras.length}.`);
ok("Todo bien 🌽");
