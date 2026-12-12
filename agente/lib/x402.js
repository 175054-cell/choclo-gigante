// Cliente x402 del detective (el "comprador").
// Hace el baile completo de x402 paso a paso, para que veas cada parte:
//   1. Pide el recurso sin pagar → la Agencia responde 402 con el precio.
//   2. Revisa que el precio quepa en lo que estás dispuesto a pagar.
//   3. Firma la autorización de pago (auth entry) con tu clave. No gastas XLM.
//   4. Repite el pedido con la firma. El facilitador liquida en Stellar (~5 s) y recibes el recurso.
import { x402Client, x402HTTPClient } from "@x402/fetch";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { CONFIG, agenciaUrl } from "../../scripts/lib.mjs";

const DECIMALES_USDC = 1e7; // USDC en Stellar usa 7 decimales

export function crearComprador(secret) {
  const signer = createEd25519Signer(secret, CONFIG.red);
  const client = new x402Client().register("stellar:*", new ExactStellarScheme(signer, { url: CONFIG.rpcUrl }));
  const http = new x402HTTPClient(client);

  /**
   * Pide un recurso de la Agencia y lo paga si hace falta.
   * @param {string} metodo  "GET" o "POST"
   * @param {string} ruta    p. ej. "/pista/2"
   * @param {object} [opts]  { body, maxMonto, alCotizar(monto) → false para no pagar, avisar(evento) }
   */
  async function pedir(metodo, ruta, { body, maxMonto = Infinity, alCotizar, avisar = () => {} } = {}) {
    const url = agenciaUrl() + ruta;
    const init = {
      method: metodo,
      headers: body ? { "content-type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    };

    const r1 = await fetch(url, init);
    if (r1.status !== 402) {
      return { pagado: false, status: r1.status, datos: await r1.json().catch(() => null) };
    }

    const cuerpo402 = await r1.json().catch(() => undefined);
    const requerido = http.getPaymentRequiredResponse((n) => r1.headers.get(n), cuerpo402);
    const oferta = requerido.accepts.find((a) => a.network === CONFIG.red) ?? requerido.accepts[0];
    const monto = Number(oferta.amount) / DECIMALES_USDC;
    avisar({ tipo: "402", monto, payTo: oferta.payTo });

    if (monto > maxMonto + 1e-9) {
      return { pagado: false, status: 402, rechazado: `Cuesta ${monto} USDC y tu tope es ${maxMonto}` };
    }
    if (alCotizar && (await alCotizar(monto)) === false) {
      return { pagado: false, status: 402, rechazado: "Decidiste no pagar" };
    }

    const payload = await client.createPaymentPayload(requerido);
    avisar({ tipo: "firmado", monto });

    const r2 = await fetch(url, { ...init, headers: { ...init.headers, ...http.encodePaymentSignatureHeader(payload) } });
    const datos = await r2.json().catch(() => null);
    let liquidacion;
    try {
      liquidacion = http.getPaymentSettleResponse((n) => r2.headers.get(n));
    } catch {
      liquidacion = undefined;
    }
    const exito = r2.ok && liquidacion?.success !== false;
    return { pagado: exito, status: r2.status, monto, tx: liquidacion?.transaction, datos };
  }

  return { direccion: signer.address, pedir };
}
