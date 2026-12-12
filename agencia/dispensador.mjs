// Dispensador: regala USDC de testnet a cada detective (una sola vez por cuenta),
// para que 50 personas no tengan que pasar por el captcha del faucet.
// Protecciones: código del taller, una vez por cuenta, tope global, límite por IP
// y la cuenta tiene que existir con trustline de USDC antes de recibir.
import express from "express";
import { cuentaExiste, saldoUsdc, pagarUsdc, keypairDesde, errorStellar, explorer, horizon } from "../scripts/lib.mjs";
import { Networks, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { estado, guardar, evento } from "./store.mjs";

const MONTO = process.env.DISPENSADOR_MONTO || "0.1";
const MAX = Number(process.env.DISPENSADOR_MAX || 70);
const CODIGO = (process.env.CODIGO_TALLER || "").trim().toUpperCase();
const POR_IP_HORA = Number(process.env.DISPENSADOR_POR_IP_HORA || 80); // todo el auditorio comparte IP
const XLM_RESPALDO = "5"; // si Friendbot falla, el dispensador crea la cuenta con 5 XLM

const kp = process.env.DISPENSADOR_SECRET ? keypairDesde(process.env.DISPENSADOR_SECRET) : null;

// Una sola transacción a la vez: la cuenta del dispensador tiene un único número de secuencia.
let cola = Promise.resolve();
const enFila = (fn) => {
  const p = cola.then(fn, fn);
  cola = p.catch(() => {});
  return p;
};

const enCurso = new Set(); // cuentas con un envío en vuelo (solo en memoria)
const porIp = new Map(); // ip -> [timestamps]
function ipExcedida(ip) {
  const ahora = Date.now();
  const lista = (porIp.get(ip) || []).filter((t) => ahora - t < 3600_000);
  porIp.set(ip, lista);
  if (lista.length >= POR_IP_HORA) return true;
  lista.push(ahora);
  return false;
}

function validar(req, res) {
  if (!kp) return res.status(503).json({ error: "El dispensador no está configurado. Avísale al facilitador." }), null;
  const cuenta = String(req.body?.cuenta || "").trim();
  const codigo = String(req.body?.codigo || "").trim().toUpperCase();
  if (!StrKey.isValidEd25519PublicKey(cuenta)) return res.status(400).json({ error: "La cuenta no es válida: debe ser una dirección pública G..." }), null;
  if (CODIGO && codigo !== CODIGO) return res.status(403).json({ error: "Código del taller incorrecto. Pídelo al facilitador." }), null;
  if (ipExcedida(req.ip)) return res.status(429).json({ error: "Demasiados pedidos desde esta red. Espera un rato." }), null;
  return cuenta;
}

export const dispensador = express.Router();

dispensador.get("/dispensador", async (_req, res) => {
  const acc = kp ? await cuentaExiste(kp.publicKey()).catch(() => null) : null;
  res.json({ monto: Number(MONTO), entregados: Object.keys(estado.dispensador).length, maximo: MAX, saldo: saldoUsdc(acc) });
});

// Respaldo de Friendbot: crea la cuenta con un poco de XLM (para la reserva y la trustline).
dispensador.post("/dispensador/xlm", async (req, res) => {
  const cuenta = validar(req, res);
  if (!cuenta) return;
  try {
    const r = await enFila(async () => {
      if (await cuentaExiste(cuenta)) return { yaExistia: true };
      const acc = await horizon.loadAccount(kp.publicKey());
      const tx = new TransactionBuilder(acc, { fee: "1000", networkPassphrase: Networks.TESTNET })
        .addOperation(Operation.createAccount({ destination: cuenta, startingBalance: XLM_RESPALDO }))
        .setTimeout(60)
        .build();
      tx.sign(kp);
      return { tx: (await horizon.submitTransaction(tx)).hash };
    });
    evento("dispensador_xlm", { cuenta, ...r });
    res.json({ ok: true, ...r });
  } catch (e) {
    res.status(502).json({ error: `No se pudo crear la cuenta: ${errorStellar(e)}` });
  }
});

dispensador.post("/dispensador", async (req, res) => {
  const cuenta = validar(req, res);
  if (!cuenta) return;
  const previo = estado.dispensador[cuenta];
  if (previo?.tx) return res.status(409).json({ error: "Esta cuenta ya recibió su USDC.", tx: previo.tx, explorer: explorer.tx(previo.tx) });
  if (enCurso.has(cuenta)) return res.status(409).json({ error: "Ya hay un envío en curso para esta cuenta. Espera unos segundos." });
  if (Object.keys(estado.dispensador).length + enCurso.size >= MAX) return res.status(410).json({ error: "El dispensador llegó a su tope. Avísale al facilitador." });

  enCurso.add(cuenta); // se marca ANTES de cualquier await: así dos pedidos simultáneos no pasan los dos
  try {
    const acc = await cuentaExiste(cuenta).catch(() => null);
    if (!acc) return res.status(400).json({ error: "Tu cuenta todavía no existe en testnet. Corre de nuevo pnpm setup:cuenta." });
    if (saldoUsdc(acc) === null) return res.status(400).json({ error: "Tu cuenta no tiene trustline de USDC. Corre de nuevo pnpm setup:cuenta." });
    const tx = await enFila(() => pagarUsdc(kp, cuenta, MONTO));
    estado.dispensador[cuenta] = { tx, monto: Number(MONTO), hora: new Date().toISOString() };
    guardar();
    evento("dispensador", { cuenta, tx, monto: Number(MONTO) });
    res.json({ ok: true, monto: Number(MONTO), tx, explorer: explorer.tx(tx) });
  } catch (e) {
    res.status(502).json({ error: `El envío falló: ${errorStellar(e)}. Intenta de nuevo en unos segundos.` });
  } finally {
    enCurso.delete(cuenta);
  }
});
