// pnpm agencia:setup [culpable]
// Prepara todo lo del facilitador (se puede repetir sin miedo: reutiliza lo que ya existe):
//   1. Cuenta de la Agencia (payTo: recibe los pagos) con trustline de USDC.
//   2. Cuenta del dispensador (regala USDC a los participantes) con trustline de USDC.
//   3. Sal del culpable, código del taller y token de admin.
//   4. Si pasas el culpable (p. ej. `pnpm agencia:setup kapchi`), guarda su hash en agencia/caso.json.
//   5. Escribe agencia/.env.railway con las variables para pegar en Railway (Raw Editor).
import { createHash, randomBytes, randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import {
  ROOT, c, step, ok, info, fail, explorer, readEnvFile, setEnvValues, friendbot,
  cuentaExiste, saldoUsdc, asegurarTrustline, keypairDesde, errorStellar,
} from "../scripts/lib.mjs";

const ENV = join(ROOT, "agencia", ".env");
const ENV_RAILWAY = join(ROOT, "agencia", ".env.railway");
const CASO = join(ROOT, "agencia", "caso.json");

if (!existsSync(CASO)) fail("No existe agencia/caso.json (el caso real).", "Cópialo desde tu carpeta privada: nunca se sube a git.");

const env = readEnvFile(ENV);
const nuevos = {};

async function prepararCuenta(nombre, secretKey) {
  step(`Cuenta ${nombre}`);
  let kp = env[secretKey] && keypairDesde(env[secretKey]);
  if (!kp) {
    kp = Keypair.random();
    nuevos[secretKey] = kp.secret();
    info("Cuenta nueva creada.");
  }
  if (!(await friendbot(kp.publicKey()))) fail(`Friendbot no fondeó la cuenta ${nombre}.`, "Espera un minuto y repite pnpm agencia:setup.");
  ok(`Existe en testnet con XLM: ${kp.publicKey()}`);
  try {
    const h = await asegurarTrustline(kp);
    ok(h ? `Trustline de USDC creada: ${explorer.tx(h)}` : "Ya tenía trustline de USDC.");
  } catch (e) {
    fail(`No se pudo crear la trustline (${nombre}): ${errorStellar(e)}`);
  }
  const acc = await cuentaExiste(kp.publicKey());
  info(`Saldo USDC: ${saldoUsdc(acc)}  ·  ${explorer.account(kp.publicKey())}`);
  return kp;
}

const agencia = await prepararCuenta("de la Agencia (payTo)", "AGENCIA_SECRET");
const dispensador = await prepararCuenta("del dispensador", "DISPENSADOR_SECRET");

step("Secretos del juego");
const sal = env.SAL_CULPABLE || (nuevos.SAL_CULPABLE = randomBytes(16).toString("hex"));
if (!env.CODIGO_TALLER) nuevos.CODIGO_TALLER = `CUSCO-${randomInt(100, 1000)}`;
if (!env.ADMIN_TOKEN) nuevos.ADMIN_TOKEN = randomBytes(18).toString("base64url");
nuevos.AGENCIA_PUBLIC = agencia.publicKey();
setEnvValues(ENV, nuevos, join(ROOT, "agencia", ".env.example"));
const final = readEnvFile(ENV);
ok(`agencia/.env actualizado. Código del taller: ${c.bold(final.CODIGO_TALLER)}`);

const culpable = process.argv[2];
const caso = JSON.parse(readFileSync(CASO, "utf8"));
if (culpable) {
  if (!caso.sospechosos.some((s) => s.id === culpable)) fail(`"${culpable}" no es un sospechoso del caso.`);
  caso.culpableHash = createHash("sha256").update(culpable + sal).digest("hex");
  writeFileSync(CASO, JSON.stringify(caso, null, 2) + "\n");
  ok("Hash del culpable guardado en agencia/caso.json (sha256(culpable + sal)).");
} else if (!caso.culpableHash) {
  console.log(`  ${c.yellow("!")} Aún no hay culpable. Repite con: pnpm agencia:setup <id_del_culpable>`);
}

step("Variables para Railway");
const railway = {
  FACILITATOR_URL: final.FACILITATOR_URL || "https://x402.org/facilitator",
  AGENCIA_PUBLIC: final.AGENCIA_PUBLIC,
  DISPENSADOR_SECRET: final.DISPENSADOR_SECRET,
  DISPENSADOR_MONTO: final.DISPENSADOR_MONTO || "0.1",
  DISPENSADOR_MAX: final.DISPENSADOR_MAX || "70",
  CODIGO_TALLER: final.CODIGO_TALLER,
  SAL_CULPABLE: final.SAL_CULPABLE,
  ADMIN_TOKEN: final.ADMIN_TOKEN,
  DATA_DIR: "/data",
  CASO_JSON_B64: readFileSync(CASO).toString("base64"),
};
writeFileSync(ENV_RAILWAY, Object.entries(railway).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
ok("Escrito agencia/.env.railway (no se sube a git). Pégalo en Railway → Variables → Raw Editor.");

step("Siguiente paso manual");
console.log(`  Fondea el DISPENSADOR con USDC de testnet en ${c.cyan("https://faucet.circle.com")} (red: Stellar Testnet):`);
console.log(`  ${c.bold(dispensador.publicKey())}`);
