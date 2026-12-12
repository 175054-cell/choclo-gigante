// pnpm setup:cuenta [codigo_del_taller]
// Crea tu cuenta de detective en Stellar testnet y la deja lista para pagar:
//   1. Genera tu par de claves (pública G..., secreta S...) y guarda la secreta en .env.
//   2. Pide XLM de prueba a Friendbot (para la reserva mínima de la cuenta).
//   3. Crea la trustline de USDC (el permiso para tener USDC).
//   4. Pide 0.1 USDC de testnet al dispensador de la Agencia.
// Si lo corres de nuevo, reutiliza tu cuenta: no pierdes nada.
import { existsSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import {
  ROOT, c, step, ok, info, fail, ask, explorer, agenciaUrl, setEnvValues, keypairDesde,
  friendbot, cuentaExiste, saldoUsdc, asegurarTrustline, errorStellar, sleep,
} from "./lib.mjs";

const ENV = join(ROOT, ".env");
if (!existsSync(ENV)) copyFileSync(join(ROOT, ".env.example"), ENV);

// ─── 1. Claves ──────────────────────────────────────────────────────────────
step("1. Tus claves de Stellar");
let kp = process.env.PAYER_SECRET ? keypairDesde(process.env.PAYER_SECRET) : null;
if (kp) {
  ok("Ya tenías cuenta: la reutilizamos.");
} else {
  kp = Keypair.random();
  setEnvValues(ENV, { PAYER_SECRET: kp.secret() });
  ok("Cuenta nueva creada y clave secreta guardada en .env");
}
console.log(`  Tu dirección pública (esta sí la puedes compartir): ${c.bold(kp.publicKey())}`);
info("La clave secreta (S...) es como la contraseña de tu billetera: está en .env y nunca se sube a GitHub.");

// ─── 2. XLM de prueba ───────────────────────────────────────────────────────
step("2. Activar la cuenta con XLM de prueba (Friendbot)");
info("En Stellar una cuenta existe cuando tiene un mínimo de XLM. Friendbot regala XLM de testnet.");
const pedirAgencia = async (ruta, body) => {
  const r = await fetch(`${agenciaUrl()}${ruta}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  return { status: r.status, datos: await r.json().catch(() => ({})) };
};

let codigo = process.argv[2] || process.env.CODIGO_TALLER;
const pedirCodigo = async () => {
  if (!codigo) codigo = await ask("Código del taller (te lo dice el facilitador)");
  return codigo;
};

if (await friendbot(kp.publicKey())) {
  ok("Cuenta activa en testnet");
} else {
  info("Friendbot no respondió. Probamos con el respaldo de la Agencia...");
  const r = await pedirAgencia("/dispensador/xlm", { cuenta: kp.publicKey(), codigo: await pedirCodigo() });
  if (r.status !== 200) fail(`No se pudo activar la cuenta: ${r.datos.error ?? r.status}`, "Espera un minuto y corre de nuevo: pnpm setup:cuenta");
  ok("Cuenta activada por la Agencia");
}

// ─── 3. Trustline ───────────────────────────────────────────────────────────
step("3. Trustline de USDC");
info("Una trustline es el permiso que tu cuenta da para poder tener un activo. Sin ella no puedes recibir USDC.");
try {
  const h = await asegurarTrustline(kp);
  ok(h ? `Trustline creada · ${explorer.tx(h)}` : "Ya tenías la trustline.");
} catch (e) {
  fail(`No se pudo crear la trustline: ${errorStellar(e)}`, "Corre de nuevo: pnpm setup:cuenta");
}

// ─── 4. USDC del dispensador ────────────────────────────────────────────────
step("4. USDC de testnet del dispensador");
let acc = await cuentaExiste(kp.publicKey());
if (saldoUsdc(acc) >= 0.04) {
  ok(`Ya tienes ${saldoUsdc(acc)} USDC: no hace falta pedir más.`);
} else {
  const r = await pedirAgencia("/dispensador", { cuenta: kp.publicKey(), codigo: await pedirCodigo() });
  if (r.status === 200) {
    setEnvValues(ENV, { CODIGO_TALLER: codigo });
    ok(`Recibiste ${r.datos.monto} USDC · ${r.datos.explorer}`);
  } else if (r.status === 409) {
    ok(r.datos.error);
  } else {
    fail(`El dispensador dijo: ${r.datos.error ?? r.status}`, "Revisa el código y corre de nuevo: pnpm setup:cuenta");
  }
  for (let i = 0; i < 5 && !(saldoUsdc(acc) > 0); i++) {
    await sleep(1500);
    acc = await cuentaExiste(kp.publicKey());
  }
}

console.log(`\n${c.green("✔ Listo, detective.")} Tienes ${c.bold(`${saldoUsdc(acc)} USDC`)} para investigar.`);
console.log(`  Mira tu cuenta en el explorador: ${explorer.account(kp.publicKey())}`);
console.log(`  Siguiente paso: abre ${c.bold("agente/mi-detective.js")} y completa los 3 TODO.`);
