// ═══════════════════════════════════════════════════════════════════════════
//  🕵️  TU DETECTIVE
//  Este es el ÚNICO archivo que editas. Completa los 3 TODO y haz el commit 1
//  (en la terminal de este mismo Codespace):
//
//    git add agente/mi-detective.js
//    git commit -m "Mi detective: <tu nombre de detective>"
//    git push
// ═══════════════════════════════════════════════════════════════════════════

export default {
  // ─── TODO 1: nombre y placa ────────────────────────────────────────────────
  // Ponle nombre a tu detective y elige un número de placa (lo verás en el ranking).
  nombre: "Detective Sin Nombre",
  placa: "000",

  // ─── TODO 2: personalidad (prompt de sistema) ──────────────────────────────
  // Así piensa y habla tu agente. El "prompt de sistema" son las instrucciones
  // base que el modelo de IA lee antes de cada decisión. Dale carácter:
  // ¿desconfiado? ¿tacaño? ¿intuitivo? ¿habla como abuelita cusqueña?
  personalidad: `Eres un detective de la feria de Cusco. Piensas paso a paso
y no acusas a nadie sin pruebas.`,

  // ─── TODO 3: estrategia de gasto ───────────────────────────────────────────
  // presupuesto: lo máximo que tu agente puede gastar en TODO el caso (tope: 0.04 USDC).
  // maxPorCompra: lo máximo que acepta pagar por UNA sola compra.
  // estrategia: la regla que el agente sigue para decidir qué comprar.
  // Ojo: comprar todo el catálogo cuesta más de 0.04. Si gastas sin pensar,
  // te quedas sin plata para acusar (acusar cuesta 0.01).
  presupuesto: 0.04,
  maxPorCompra: 0.02,
  estrategia: `Empieza por las pistas baratas. Antes de comprar algo, pregúntate
qué sospechoso podría descartar. Guarda siempre 0.01 USDC para acusar.`,
};
