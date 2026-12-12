// pnpm check — revisa que tu entorno esté listo. No cambia nada, solo mira.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, CONFIG, c, step, ok, info, agenciaUrl, keypairDesde, cuentaExiste, saldoUsdc, explorer } from "./lib.mjs";

let problemas = 0;
const mal = (msg, ayuda) => {
  problemas++;
  console.log(`  ${c.red("✖")} ${msg}`);
  if (ayuda) console.log(`    ${c.dim(ayuda)}`);
};
const aviso = (msg, ayuda) => {
  console.log(`  ${c.yellow("!")} ${msg}`);
  if (ayuda) console.log(`    ${c.dim(ayuda)}`);
};

step("Herramientas");
const [mayor, menor] = process.versions.node.split(".").map(Number);
if (mayor > 22 || (mayor === 22 && menor >= 12)) ok(`Node ${process.versions.node}`);
else mal(`Node ${process.versions.node}: se necesita 22.12 o más`, "En Codespaces ya viene la versión correcta.");
if (existsSync(join(ROOT, "node_modules", "@x402", "fetch"))) ok("Dependencias instaladas");
else mal("Faltan las dependencias", "Corre: pnpm install");

step("La Agencia de Pistas");
info(agenciaUrl());
try {
  const r = await fetch(`${agenciaUrl()}/salud`, { signal: AbortSignal.timeout(10_000) });
  const s = await r.json();
  if (s.ok && s.red === CONFIG.red) ok(`Responde y trabaja en ${s.red}`);
  else mal("La Agencia respondió algo raro", JSON.stringify(s));
} catch (e) {
  mal("No se pudo conectar con la Agencia", `${e.message}. Revisa tu internet o avísale al facilitador.`);
}

step("Tu archivo .env (aquí viven tus claves; nunca se sube a GitHub)");
if (!existsSync(join(ROOT, ".env"))) {
  aviso("Todavía no tienes .env", "Es normal al empezar: pnpm setup:cuenta lo crea.");
} else {
  const kp = process.env.PAYER_SECRET ? keypairDesde(process.env.PAYER_SECRET) : null;
  if (!process.env.PAYER_SECRET) aviso("Todavía no tienes cuenta de detective", "Corre: pnpm setup:cuenta");
  else if (!kp) mal("PAYER_SECRET no es una clave secreta válida (debe empezar con S)", "Borra esa línea del .env y corre pnpm setup:cuenta");
  else {
    ok(`Tu cuenta pública: ${kp.publicKey()}`);
    const acc = await cuentaExiste(kp.publicKey()).catch(() => null);
    const usdc = saldoUsdc(acc);
    if (!acc) mal("Tu cuenta no existe en testnet", "Corre: pnpm setup:cuenta");
    else if (usdc === null) mal("Tu cuenta no tiene trustline de USDC", "Corre: pnpm setup:cuenta");
    else if (usdc < 0.04) aviso(`Tienes ${usdc} USDC: menos que el presupuesto del caso (0.04)`, "Corre: pnpm setup:cuenta");
    else ok(`Tienes ${usdc} USDC de testnet · ${explorer.account(kp.publicKey())}`);
  }

  const proveedor = (process.env.LLM_PROVIDER || "groq").toLowerCase();
  const key = proveedor === "gemini" ? process.env.GEMINI_API_KEY : process.env.GROQ_API_KEY;
  if (key) ok(`API key de ${proveedor} configurada (para pnpm agente:investigar)`);
  else aviso(`Sin API key de ${proveedor}`, "La necesitas para el agente con IA. Sin ella puedes jugar con: pnpm agente:manual");
}

console.log();
if (problemas) {
  console.log(c.red(`Hay ${problemas} problema(s) por resolver. Lee los mensajes de arriba.`));
  process.exit(1);
}
console.log(c.green("¡Todo listo, detective! 🌽"));
