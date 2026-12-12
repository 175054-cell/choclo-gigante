// Utilidades compartidas por los scripts del taller y por la Agencia.
// Todo apunta a TESTNET: ningún script de este repo puede usar dinero real.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { Asset, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Carga tu .env (si existe) sin hacer ruido. Las variables ya definidas no se pisan.
const ENV_PARTICIPANTE = join(ROOT, ".env");
if (existsSync(ENV_PARTICIPANTE)) process.loadEnvFile(ENV_PARTICIPANTE);

export const CONFIG = JSON.parse(readFileSync(join(ROOT, "config", "caso.json"), "utf8"));

if (CONFIG.red !== "stellar:testnet" || CONFIG.networkPassphrase !== Networks.TESTNET) {
  throw new Error("Este taller solo funciona en testnet. Revisa config/caso.json.");
}

export const USDC = new Asset(CONFIG.usdc.codigo, CONFIG.usdc.emisor);
export const horizon = new Horizon.Server(CONFIG.horizonUrl);

/** URL de la Agencia: .env (AGENCIA_URL) gana sobre config/caso.json. */
export function agenciaUrl() {
  return (process.env.AGENCIA_URL || CONFIG.agenciaUrl).replace(/\/+$/, "");
}

// ─── Consola ────────────────────────────────────────────────────────────────

const paint = (code) => (s) => `\x1b[${code}m${s}\x1b[0m`;
export const c = {
  bold: paint(1),
  dim: paint(2),
  red: paint(31),
  green: paint(32),
  yellow: paint(33),
  blue: paint(34),
  magenta: paint(35),
  cyan: paint(36),
};

export function step(msg) {
  console.log(`\n${c.cyan("▶")} ${c.bold(msg)}`);
}

export function ok(msg) {
  console.log(`  ${c.green("✔")} ${msg}`);
}

export function info(msg) {
  console.log(`  ${c.dim(msg)}`);
}

export function fail(msg, hint) {
  console.error(`\n${c.red("✖")} ${msg}`);
  if (hint) console.error(`  ${c.dim(hint)}`);
  process.exit(1);
}

export const explorer = {
  account: (addr) => `${CONFIG.explorer}/account/${addr}`,
  tx: (hash) => `${CONFIG.explorer}/tx/${hash}`,
};

export async function ask(question, fallback) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`${question}${fallback ? c.dim(` (${fallback})`) : ""}: `)).trim();
  rl.close();
  return answer || fallback;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── Archivos .env ──────────────────────────────────────────────────────────

export function readEnvFile(path) {
  const out = {};
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** Escribe o reemplaza claves en un .env sin tocar las demás líneas ni los comentarios. */
export function setEnvValues(path, values, template) {
  let text = existsSync(path) ? readFileSync(path, "utf8") : template && existsSync(template) ? readFileSync(template, "utf8") : "";
  for (const [k, v] of Object.entries(values)) {
    const re = new RegExp(`^\\s*${k}\\s*=.*$`, "m");
    text = re.test(text) ? text.replace(re, `${k}=${v}`) : `${text.replace(/\n?$/, "\n")}${k}=${v}\n`;
  }
  writeFileSync(path, text);
}

// ─── Stellar (operaciones clásicas vía Horizon) ─────────────────────────────

export async function cuentaExiste(publicKey) {
  try {
    return await horizon.loadAccount(publicKey);
  } catch (e) {
    if (e?.response?.status === 404) return null;
    throw e;
  }
}

/** Pide XLM de prueba a Friendbot, con reintentos (con 50 personas a la vez puede tardar). */
export async function friendbot(publicKey, intentos = 4) {
  for (let i = 1; i <= intentos; i++) {
    if (await cuentaExiste(publicKey)) return true;
    try {
      const r = await fetch(`${CONFIG.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
      if (r.ok || (await cuentaExiste(publicKey))) return true;
    } catch {
      // red inestable: reintenta
    }
    await sleep(1500 * i);
  }
  return false;
}

export function saldoUsdc(account) {
  const b = account?.balances?.find((x) => x.asset_code === USDC.code && x.asset_issuer === USDC.issuer);
  return b ? Number(b.balance) : null; // null = no tiene trustline
}

async function enviar(keypair, ops) {
  const account = await horizon.loadAccount(keypair.publicKey());
  const builder = new TransactionBuilder(account, { fee: "1000", networkPassphrase: Networks.TESTNET });
  for (const op of ops) builder.addOperation(op);
  const tx = builder.setTimeout(60).build();
  tx.sign(keypair);
  return horizon.submitTransaction(tx);
}

/** Crea la trustline de USDC si no existe. Devuelve el hash o null si ya estaba. */
export async function asegurarTrustline(keypair) {
  const account = await horizon.loadAccount(keypair.publicKey());
  if (saldoUsdc(account) !== null) return null;
  const r = await enviar(keypair, [Operation.changeTrust({ asset: USDC })]);
  return r.hash;
}

export async function pagarUsdc(keypair, destino, monto) {
  const r = await enviar(keypair, [Operation.payment({ destination: destino, asset: USDC, amount: String(monto) })]);
  return r.hash;
}

/** Consigue `monto` USDC de testnet cambiando XLM en el DEX de testnet (respaldo del faucet de Circle). */
export async function comprarUsdcConXlm(keypair, monto, maxXlm = 50) {
  const r = await enviar(keypair, [
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: String(maxXlm),
      destination: keypair.publicKey(),
      destAsset: USDC,
      destAmount: String(monto),
      path: [],
    }),
  ]);
  return r.hash;
}

export function keypairDesde(secret) {
  try {
    return Keypair.fromSecret(secret);
  } catch {
    return null;
  }
}

/** Mensaje legible para errores de Horizon (result_codes). */
export function errorStellar(e) {
  const codes = e?.response?.data?.extras?.result_codes;
  return codes ? JSON.stringify(codes) : e?.message || String(e);
}
