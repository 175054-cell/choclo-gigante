// POST /acusar: máximo 2 intentos por cuenta pagadora, y el 3.º se rechaza ANTES de cobrar.
//
// Cómo se logra sin cobrar de más (x402 2.34.0, verificado en el código del paquete):
//   1. El facilitador verifica la firma y nos dice quién paga (VerifyResponse.payer).
//   2. Hook onAfterVerify: si esa cuenta ya usó sus intentos (o ya acertó), abortamos → no hay cobro.
//      Si no, reservamos el intento (así dos pedidos simultáneos no se cuelan).
//   3. El handler responde. El middleware SOLO liquida si la respuesta es < 400.
//   4. Hook onAfterSettle: el intento queda confirmado con la hora de liquidación (ordena el ranking).
//      Si el pago se cancela o falla, la reserva se libera.
import { createHash } from "node:crypto";
import { decodePaymentSignatureHeader } from "@x402/core/http";
import { estado, guardar, evento } from "./store.mjs";

export function crearAcusar({ caso, sal, pagadorDesdePayload }) {
  const MAX = caso.acusar.maxIntentos;
  const listo = Boolean(sal && caso.culpableHash);
  const reservas = new Map(); // cuenta → intentos en vuelo
  const pendientes = new Map(); // cuenta → resultado que el handler calculó, a confirmar al liquidar
  const ids = new Set(caso.sospechosos.map((s) => s.id));

  const confirmadas = (cuenta) => estado.acusaciones[cuenta] ?? [];
  const usados = (cuenta) => confirmadas(cuenta).length + (reservas.get(cuenta) ?? 0);
  const resolvio = (cuenta) => confirmadas(cuenta).some((a) => a.acierto);
  const liberar = (cuenta) => {
    const n = (reservas.get(cuenta) ?? 0) - 1;
    if (n > 0) reservas.set(cuenta, n);
    else reservas.delete(cuenta);
  };
  const esAcusar = (ctx) =>
    String(ctx.transportContext?.request?.path ?? "").startsWith("/acusar") ||
    String(ctx.paymentPayload?.resource?.url ?? "").endsWith("/acusar");
  const pagador = (ctx) => ctx.result?.payer || ctx.verifyResult?.payer || pagadorDesdePayload(ctx.paymentPayload);

  function ranking() {
    const filas = [];
    let fallidos = 0;
    for (const [cuenta, lista] of Object.entries(estado.acusaciones)) {
      fallidos += lista.filter((a) => !a.acierto).length;
      const ok = lista.find((a) => a.acierto);
      if (!ok) continue;
      // Solo cuenta lo gastado hasta acertar (incluidas las acusaciones). Lo comprado después no suma ni resta.
      const hastaAcertar = estado.compras.filter((x) => x.cuenta === cuenta && (x.hora <= ok.hora || x.tx === ok.tx));
      const gasto = hastaAcertar.reduce((s, x) => s + x.monto, 0);
      // Pistas o interrogatorios comprados antes de acertar: así no se premia a quien adivinó.
      const investigo = hastaAcertar.filter((x) => x.ruta !== "/acusar").length;
      filas.push({ cuenta, nombre: ok.detective, placa: ok.placa, intento: ok.intento, hora: ok.hora, gasto: Math.round(gasto * 1e7) / 1e7, investigo, tx: ok.tx });
    }
    filas.sort((a, b) => a.intento - b.intento || a.hora.localeCompare(b.hora));
    filas.forEach((f, i) => (f.puesto = i + 1));
    // Detective eficiente: resolvió con al menos una compra de información, gastando lo menos posible hasta acertar.
    const eficientes = filas
      .filter((f) => f.investigo > 0)
      .sort((a, b) => a.gasto - b.gasto || a.hora.localeCompare(b.hora))
      .slice(0, 5);
    return { ranking: filas, eficientes, intentosFallidos: fallidos, actualizado: new Date().toISOString() };
  }

  /** Puesto que tendría alguien que acierta ahora en el intento `intento`. */
  function puestoProvisional(intento) {
    const r = ranking().ranking;
    return r.filter((f) => f.intento <= intento).length + 1;
  }

  function instalarHooks(resourceServer) {
    resourceServer.onAfterVerify(async (ctx) => {
      if (!esAcusar(ctx)) return;
      const cuenta = pagador(ctx);
      if (!cuenta) return { abort: true, reason: "pagador_desconocido", message: "No se pudo identificar la cuenta que paga." };
      if (resolvio(cuenta)) return { abort: true, reason: "caso_resuelto", message: "Ya resolviste el caso: no se cobra otra acusación." };
      if (usados(cuenta) >= MAX) return { abort: true, reason: "sin_intentos", message: `Ya usaste tus ${MAX} intentos. No se cobró nada.` };
      reservas.set(cuenta, (reservas.get(cuenta) ?? 0) + 1);
    });

    const cancelar = async (ctx) => {
      if (!esAcusar(ctx)) return;
      const cuenta = pagador(ctx);
      if (cuenta && reservas.has(cuenta)) liberar(cuenta);
      pendientes.delete(cuenta);
    };
    resourceServer.onVerifiedPaymentCanceled(cancelar);
    resourceServer.onSettleFailure(cancelar);

    resourceServer.onAfterSettle(async (ctx) => {
      if (!esAcusar(ctx)) return;
      const cuenta = pagador(ctx);
      const p = pendientes.get(cuenta);
      pendientes.delete(cuenta);
      liberar(cuenta);
      if (!p) return;
      const registro = { ...p, tx: ctx.result.transaction, hora: new Date().toISOString() };
      (estado.acusaciones[cuenta] ??= []).push(registro);
      guardar();
      evento("acusacion", { cuenta, ...registro });
    });
  }

  function instalarRutasLibres(app) {
    app.get("/acusar/intentos/:cuenta", (req, res) => {
      const cuenta = req.params.cuenta;
      res.json({ cuenta, usados: confirmadas(cuenta).length, quedan: Math.max(0, MAX - usados(cuenta)), resuelto: resolvio(cuenta), abierto: listo });
    });
    app.get("/ranking", (_req, res) => res.json(ranking()));
  }

  function handler(req, res) {
    if (!listo) return res.status(503).json({ error: "Las acusaciones aún no están abiertas. No se cobró nada." });
    let cuenta;
    try {
      cuenta = pagadorDesdePayload(decodePaymentSignatureHeader(req.get("PAYMENT-SIGNATURE")));
    } catch {
      cuenta = undefined;
    }
    if (!cuenta) return res.status(400).json({ error: "No se pudo leer tu pago." });
    const sospechoso = String(req.body?.sospechoso ?? "").trim().toLowerCase();
    if (!ids.has(sospechoso)) return res.status(400).json({ error: `"${sospechoso}" no es un sospechoso. No se cobró nada.` });
    if (resolvio(cuenta) || confirmadas(cuenta).length >= MAX) return res.status(409).json({ error: "Sin intentos disponibles. No se cobró nada." });

    const intento = confirmadas(cuenta).length + 1;
    const acierto = createHash("sha256").update(sospechoso + sal).digest("hex") === caso.culpableHash;
    const detective = String(req.body?.detective ?? "").slice(0, 40) || undefined;
    const placa = String(req.body?.placa ?? "").slice(0, 10) || undefined;
    pendientes.set(cuenta, { sospechoso, acierto, intento, detective, placa });

    const quedan = MAX - intento;
    const puesto = acierto ? puestoProvisional(intento) : null;
    const mensaje = acierto
      ? `¡Correcto! Resolviste el caso en el intento ${intento}. Vas en el puesto ${puesto} del ranking.`
      : quedan > 0
        ? `No era ${sospechoso}. Te queda ${quedan} intento: piensa bien antes de usarlo.`
        : `No era ${sospechoso}. Ya no te quedan intentos.`;
    res.json({ acierto, intento, quedan, puesto, mensaje });
  }

  return { instalarHooks, instalarRutasLibres, handler, ranking };
}
