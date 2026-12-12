// Narración en español de cada pago x402, para que veas qué pasa por debajo.
import { c, explorer } from "../../scripts/lib.mjs";

export const usdc = (n) => `${Number(n.toFixed(7))} USDC`;

/** Callback `avisar` para comprador.pedir(): explica el 402 y la firma. */
export function narrar(evento) {
  if (evento.tipo === "402") {
    console.log(`  📨 La Agencia respondió ${c.yellow("402 Payment Required")}: esto cuesta ${c.bold(usdc(evento.monto))}.`);
  } else if (evento.tipo === "firmado") {
    console.log(`  ✍️  Firmaste la autorización de pago (auth entry). No gastas XLM: el facilitador paga la comisión.`);
    console.log(`  ⏳ El facilitador envía el pago a Stellar... (unos 5 segundos)`);
  }
}

/** Resumen después de un pedido pagado. */
export function narrarResultado(r, segundos) {
  if (r.pagado) {
    console.log(`  ✅ Pago liquidado en Stellar en ${segundos.toFixed(1)} s · ${c.cyan(explorer.tx(r.tx))}`);
  } else if (r.rechazado) {
    console.log(`  ${c.yellow("!")} No se pagó: ${r.rechazado}`);
  } else {
    console.log(`  ${c.red("✖")} Algo falló (status ${r.status}): ${r.datos?.error ?? JSON.stringify(r.datos)}`);
  }
}

export function mostrarContenido(datos) {
  const texto = datos?.texto ?? datos?.testimonio ?? datos?.mensaje ?? JSON.stringify(datos);
  const quien = datos?.nombre ? `${datos.nombre}: ` : datos?.titulo ? `${datos.titulo}: ` : "";
  console.log(`\n  ${c.magenta("🔎 " + quien)}${c.magenta(`"${texto}"`)}\n`);
}
