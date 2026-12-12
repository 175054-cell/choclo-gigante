// La Agencia de Pistas: una API que cobra cada respuesta con x402 en Stellar testnet.
// La corre SOLO el facilitador (pnpm agencia:dev en local, pnpm agencia:start en Railway).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import { paymentMiddleware } from "@x402/express";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { ExactStellarScheme } from "@x402/stellar/exact/server";
import { getAddressCredentials } from "@x402/stellar";
import { Address, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { ROOT, CONFIG } from "../scripts/lib.mjs";
import { estado, registrarCompra, comprasDe, rutaDatos, reiniciarJuego } from "./store.mjs";
import { dispensador } from "./dispensador.mjs";
import { crearAcusar } from "./acusar.mjs";
import { crearSeguidor, resumir, cruzarConRanking } from "./github.mjs";

// ─── Configuración ──────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT || 4021);
const NETWORK = CONFIG.red; // "stellar:testnet"
const PAY_TO = process.env.AGENCIA_PUBLIC;
const FACILITATOR_URL = process.env.FACILITATOR_URL || "https://x402.org/facilitator";

function cargarCaso() {
  if (process.env.CASO_JSON_B64) return JSON.parse(Buffer.from(process.env.CASO_JSON_B64, "base64").toString("utf8"));
  const archivo = join(ROOT, "agencia", "caso.json");
  if (existsSync(archivo)) return JSON.parse(readFileSync(archivo, "utf8"));
  throw new Error("Falta el caso: define CASO_JSON_B64 o crea agencia/caso.json");
}

const caso = cargarCaso();
if (!PAY_TO?.startsWith("G")) throw new Error("Falta AGENCIA_PUBLIC (la cuenta G... que cobra). Corre pnpm agencia:setup.");

const pistas = new Map(caso.pistas.map((p) => [p.id, p]));
const interrogatorios = new Map(caso.interrogatorios.map((i) => [i.id, i]));
const sospechosos = new Map(caso.sospechosos.map((s) => [s.id, s]));

// ─── x402: servidor de recursos + facilitador ───────────────────────────────

const facilitator = new HTTPFacilitatorClient({ url: FACILITATOR_URL });
const resourceServer = new x402ResourceServer(facilitator).register(NETWORK, new ExactStellarScheme());

const cobro = (precio, description) => ({
  accepts: { scheme: "exact", price: `$${precio}`, network: NETWORK, payTo: PAY_TO },
  description,
  mimeType: "application/json",
});

const rutasPagadas = {};
for (const p of caso.pistas) rutasPagadas[`GET /pista/${p.id}`] = cobro(p.precio, `Pista ${p.id}: ${p.titulo}`);
for (const i of caso.interrogatorios) {
  rutasPagadas[`GET /interrogar/${i.id}`] = cobro(i.precio, `Interrogar a ${sospechosos.get(i.id)?.nombre ?? i.id}`);
}

/** Dirección G... de quien firmó el pago, leída de la auth entry de la transacción. */
export function pagadorDesdePayload(paymentPayload) {
  try {
    const tx = TransactionBuilder.fromXDR(paymentPayload.payload.transaction, Networks.TESTNET);
    for (const op of tx.operations) {
      for (const auth of op.auth ?? []) {
        // stellar-sdk 17.5 entrega objetos planos ({ type, addressV2: { address } });
        // versiones anteriores, objetos XDR con métodos. Aceptamos las dos formas.
        const cred = typeof auth.credentials === "function" ? auth.credentials() : auth.credentials;
        let sc = cred?.addressV2?.address ?? (typeof cred?.address === "object" ? (cred.address.address ?? cred.address) : undefined);
        if (!sc) sc = getAddressCredentials(cred)?.address();
        if (sc) return Address.fromScAddress(sc).toString();
      }
    }
  } catch {
    // payload inesperado: sin pagador
  }
  return undefined;
}

// /acusar: precio fijo, 2 intentos por cuenta (ver agencia/acusar.mjs)
rutasPagadas["POST /acusar"] = cobro(caso.acusar.precio, "Acusar a un sospechoso (máx. 2 intentos)");
const acusar = crearAcusar({ caso, sal: process.env.SAL_CULPABLE, pagadorDesdePayload });
acusar.instalarHooks(resourceServer);

// Después de cada pago liquidado en Stellar: anotamos quién compró qué.
resourceServer.onAfterSettle(async (ctx) => {
  const ruta = ctx.transportContext?.request?.path ?? ctx.paymentPayload.resource?.url ?? "?";
  registrarCompra({
    cuenta: ctx.result.payer || pagadorDesdePayload(ctx.paymentPayload) || "desconocida",
    ruta,
    monto: Number(ctx.requirements.amount) / 1e7,
    tx: ctx.result.transaction,
    hora: new Date().toISOString(),
  });
});

// ─── App ────────────────────────────────────────────────────────────────────

const app = express();
app.set("trust proxy", true); // Railway pone un proxy delante: así vemos la IP real
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Expose-Headers", "PAYMENT-REQUIRED, PAYMENT-RESPONSE");
  next();
});

// Rutas gratis (van antes del middleware de pago)
app.get("/", (_req, res) =>
  res.json({ agencia: caso.titulo, mensaje: "Bienvenido, detective. Empieza por GET /catalogo (es gratis).", catalogo: "/catalogo" }),
);

app.get("/salud", (_req, res) =>
  res.json({
    ok: true,
    red: NETWORK,
    compras: estado.compras.length,
    cobrado: Math.round(estado.compras.reduce((s, x) => s + x.monto, 0) * 1e7) / 1e7,
  }),
);

// Tablero para proyectar (solo lee /ranking y /salud)
app.use("/tablero", express.static(join(ROOT, "frontend")));

app.get("/catalogo", (_req, res) =>
  res.json({
    caso: caso.titulo,
    historia: caso.historia,
    red: NETWORK,
    moneda: "USDC (testnet)",
    cobraA: PAY_TO,
    presupuestoTope: CONFIG.presupuestoTope,
    sospechosos: caso.sospechosos,
    pistas: caso.pistas.map(({ id, titulo, precio, descripcion }) => ({
      endpoint: `GET /pista/${id}`, id, titulo, precio: Number(precio), descripcion,
    })),
    interrogatorios: caso.interrogatorios.map(({ id, precio }) => ({
      endpoint: `GET /interrogar/${id}`, sospechoso: id, nombre: sospechosos.get(id)?.nombre, precio: Number(precio),
    })),
    acusar: { endpoint: "POST /acusar", precio: Number(caso.acusar.precio), maxIntentos: caso.acusar.maxIntentos, body: { sospechoso: "<id>" } },
  }),
);

app.get("/compras/:cuenta", (req, res) => res.json({ cuenta: req.params.cuenta, compras: comprasDe(req.params.cuenta) }));

app.use(dispensador);

// Rutas solo para el facilitador: piden el ADMIN_TOKEN en el encabezado Authorization.
const esAdmin = (req) => !!process.env.ADMIN_TOKEN && req.get("authorization") === `Bearer ${process.env.ADMIN_TOKEN}`;

// Deja el ranking en cero antes del taller.
app.post("/admin/reiniciar", (req, res) => {
  if (!esAdmin(req)) return res.status(401).json({ error: "No autorizado" });
  res.json({ ok: true, copia: reiniciarJuego() });
});

// ─── Avance de commits en los forks (solo si hay GITHUB_TOKEN) ───────────────
const seguidor = crearSeguidor();
const AVANCE_SEG = Number(process.env.AVANCE_SEGUNDOS || 120);
const avance = { activo: seguidor.conToken, filas: [], actualizado: null, error: null };
let leyendo = false;
async function actualizarAvance() {
  if (leyendo) return;
  leyendo = true;
  try {
    avance.filas = await seguidor.leer();
    avance.actualizado = new Date().toISOString();
    avance.error = null;
  } catch (e) {
    avance.error = e.message; // se mantienen los últimos datos buenos
    console.warn(`⚠️  Avance de commits: ${e.message}`);
  } finally {
    leyendo = false;
  }
}
if (avance.activo) {
  actualizarAvance();
  setInterval(actualizarAvance, AVANCE_SEG * 1000).unref();
}
// Público (tablero): solo contadores, sin usuarios
app.get("/avance", (_req, res) =>
  res.json({ activo: avance.activo, actualizado: avance.actualizado, error: avance.error, cadaSegundos: AVANCE_SEG, ...resumir(avance.filas) }),
);
// Privado: detalle por persona, cruzado con el ranking
app.get("/admin/avance", (req, res) => {
  if (!esAdmin(req)) return res.status(401).json({ error: "No autorizado" });
  const filas = cruzarConRanking(avance.filas, acusar.ranking());
  res.json({ activo: avance.activo, actualizado: avance.actualizado, error: avance.error, cadaSegundos: AVANCE_SEG, repo: seguidor.repo, ...resumir(filas), filas });
});
app.post("/admin/avance/actualizar", async (req, res) => {
  if (!esAdmin(req)) return res.status(401).json({ error: "No autorizado" });
  if (!avance.activo) return res.status(400).json({ error: "Falta GITHUB_TOKEN en la Agencia" });
  await actualizarAvance();
  res.json({ ok: !avance.error, error: avance.error, actualizado: avance.actualizado });
});
acusar.instalarRutasLibres(app);

// A partir de aquí, las rutas listadas en rutasPagadas responden 402 hasta que llegue un pago válido.
app.use(paymentMiddleware(rutasPagadas, resourceServer));

app.get("/pista/:id", (req, res) => {
  const p = pistas.get(req.params.id);
  if (!p) return res.status(404).json({ error: "Esa pista no existe. Revisa GET /catalogo." });
  res.json({ pista: p.id, titulo: p.titulo, texto: p.texto });
});

app.get("/interrogar/:id", (req, res) => {
  const i = interrogatorios.get(req.params.id);
  if (!i) return res.status(404).json({ error: "Ese sospechoso no existe. Revisa GET /catalogo." });
  res.json({ sospechoso: i.id, nombre: sospechosos.get(i.id)?.nombre, testimonio: i.texto });
});

app.post("/acusar", acusar.handler);

app.listen(PORT, () => {
  console.log(`🌽 Agencia de Pistas escuchando en el puerto ${PORT}`);
  console.log(`   Red: ${NETWORK} · Cobra a: ${PAY_TO}`);
  console.log(`   Facilitador: ${FACILITATOR_URL}`);
  console.log(`   Datos: ${rutaDatos}`);
});
