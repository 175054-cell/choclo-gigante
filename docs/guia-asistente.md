# 🕵️ Guía del asistente: El Caso del Choclo Gigante

Esta guía acompaña el [README](../README.md). El README te dice **qué** comandos correr; aquí te contamos **qué pasa por dentro** en cada paso, para que entiendas x402 usándolo.

> Todo pasa en **testnet**, la red de práctica de Stellar. Los USDC y XLM de aquí no tienen valor real.

---

## 0. La idea en una frase

Tu agente de IA tiene una billetera con unos centavos de USDC de prueba y le **compra información** a una API (la Agencia de Pistas). La API cobra cada respuesta con **x402**: un pago que el propio programa hace, sin tarjetas, sin cuentas de usuario y sin que tú apruebes cada compra.

## 1. Fork y Codespaces

- Un **fork** es tu copia del repo en tu cuenta de GitHub. Ahí vas a guardar tus cambios.
- Un **Codespace** es una computadora en la nube con VS Code, ya preparada con Node y pnpm. No instalas nada en tu laptop.
- Cuando el Codespace termina de abrirse, se instalan las dependencias solas (`pnpm install`).

Si abres el Codespace desde el repo original en vez de tu fork, al final no vas a poder hacer `git push`. Revisa que la URL diga **tu usuario**.

## 2. `pnpm check`: ¿todo listo?

Revisa la versión de Node, que estés en testnet y que la Agencia responda. Si te dice que falta `.env`, es normal: lo crea el siguiente paso.

## 3. `pnpm setup:cuenta`: tu billetera de detective

Aquí pasan cuatro cosas en Stellar testnet:

1. **Se crea un par de llaves.** La **clave pública** (empieza con `G`) es tu dirección, como un número de cuenta: la puedes compartir. La **clave secreta** (empieza con `S`) es la que firma: **nunca la compartas**. Se guarda en tu archivo `.env`, que Git ignora.
2. **Friendbot te regala XLM.** XLM es la moneda nativa de Stellar. Tu cuenta necesita un poco para existir. Friendbot es el "grifo" de testnet.
3. **Se abre una trustline a USDC.** En Stellar no puedes recibir cualquier activo: primero tu cuenta tiene que decir "confío en este USDC". Ese permiso es la **trustline**.
4. **El dispensador te manda 0.1 USDC.** Para eso pide el **código del taller** que dice el facilitador. Es una vez por cuenta.

Al final verás tu cuenta en **Stellar Expert**, el explorador público. Ábrelo: ahí se ve todo lo que hace tu cuenta.

## 4. `agente/mi-detective.js`: tu único archivo

Tiene 3 `TODO`:

| TODO | Qué decides | Por qué importa |
|---|---|---|
| 1. Nombre y placa | Cómo apareces en el ranking | Es tu identidad en el tablero |
| 2. Personalidad | El **prompt de sistema**: las instrucciones base que el modelo lee antes de cada decisión | Cambia cómo razona tu agente |
| 3. Estrategia de gasto | `presupuesto`, `maxPorCompra` y la regla para elegir qué comprar | Comprar todo cuesta más de 0.04 USDC. Si gastas sin pensar, no te alcanza para acusar |

Después haces el **commit 1** y el **push**, en la terminal del mismo Codespace. Un **commit** es una foto de tus cambios con un mensaje; el **push** la sube a tu fork en GitHub. Como el Codespace se abrió desde tu fork, ya tiene permiso para subir: no te pide usuario ni contraseña. Git guarda la historia del código; la blockchain guarda la historia de los pagos. En los dos solo se agrega.

Respeta el inicio del mensaje (`Mi detective:`, `Caso cerrado:`, `Detective eficiente:`): así el facilitador cuenta quién va terminando cada parte.

## 5. Un pago x402, paso a paso

Esto es lo que ves en la terminal cada vez que tu agente compra algo:

```
📨 La Agencia respondió 402 Payment Required: esto cuesta 0.002 USDC.
🖋  Firmaste la autorización de pago (auth entry).
⏳ El facilitador envía el pago a Stellar...
✅ Pago liquidado en Stellar en 5.1 s · https://stellar.expert/...
```

1. **Tu agente pide** `GET /pista/2` sin pagar.
2. **La Agencia responde `402 Payment Required`** con los detalles: cuánto cuesta, en qué activo (USDC), en qué red (`stellar:testnet`) y a qué cuenta pagar.
3. **Tu agente firma una autorización** (auth entry): "permito transferir 0.002 USDC de mi cuenta a la Agencia". No envía nada todavía, solo firma.
4. **Tu agente repite el pedido** con esa firma en un encabezado HTTP.
5. **La Agencia se la pasa al facilitador.** El facilitador revisa que la firma sea válida y que tengas saldo, arma la transacción, **paga la comisión en XLM** y la envía a Stellar.
6. **Stellar liquida el pago en unos 5 segundos.** La Agencia recién entonces te entrega la pista.

Por eso tu agente **no gasta XLM** al pagar: solo firma. Y si el pago falla, no recibes la pista ni te cobran.

Si pides algo que ya compraste, tu agente no vuelve a pagar: lo lee de su libreta (`.detective/`).

## 6. `pnpm agente:investigar`: el agente con IA

En cada turno, el agente le manda al modelo (Groq o Gemini) tu personalidad, tu estrategia, el catálogo con precios, lo que ya sabe y cuánto le queda. El modelo responde qué hacer: **comprar** algo, o **acusar** a alguien.

El programa **no confía a ciegas** en el modelo: revisa que lo que pide exista, que tenga precio, que no supere `maxPorCompra` ni tu presupuesto y que no lo haya comprado ya. Si algo no cuadra, se lo dice y le pide otra decisión.

**¿El LLM falla o te quedaste sin cuota?** Usa `pnpm agente:manual`. Tú eliges qué comprar y el pago x402 es exactamente el mismo.

## 7. Acusar

- Acusar cuesta **0.01 USDC** y tienes **2 intentos**.
- Acertar en el primer intento te pone por encima de quien acertó en el segundo. Entre iguales gana quien liquidó antes.
- La Agencia no guarda el nombre del culpable: guarda un **hash** (una huella que no se puede revertir). Compara el hash de tu acusación con ese.
- Si ya usaste tus 2 intentos o ya acertaste, la Agencia rechaza el pedido **antes de cobrar**.

## 8. Una pregunta para pensar: ¿quién ve tus pagos?

Todos los pagos van a la misma cuenta de la Agencia, y la blockchain es pública. Abre uno de tus pagos en Stellar Expert y mira a quién le pagaste. ¿Qué puedes saber de los otros detectives desde ahí?

Si lo descubres y lo usas, cuéntaselo al facilitador. Y piensa: ¿qué significa esto para un agente que paga cosas en producción?

## 9. `pnpm caso:cerrar` y el commit 2

Genera `INFORME_DETECTIVE.md` con:

- Tu nombre, placa y cuenta pública (G...).
- Cada compra con su precio y el link a Stellar Expert.
- El razonamiento resumido del agente.
- A quién acusaste, en qué intento y si acertaste.

**Nunca incluye tu clave secreta ni tu API key.** El comando lo revisa antes de guardar el archivo.

Después: **commit 2 y `git push`**. Sin el commit 2 en tu fork no entras a premios.

## 10. Reto extra: Detective eficiente

Gana quien resuelve el caso **investigando** (al menos una pista o interrogatorio) y gastando lo menos posible **hasta acertar**. Como cada cuenta resuelve el caso una sola vez, la estrategia se piensa **antes** de acusar. Para postular: deja tu estrategia en `mi-detective.js` con un comentario de por qué ahorra, corre `pnpm caso:cerrar` otra vez y haz el **commit 3** con push.

---

## Glosario rápido

| Término | En una línea |
|---|---|
| Testnet | Red de práctica de Stellar. Nada tiene valor real. |
| Clave pública (G...) | Tu dirección. Se puede compartir. |
| Clave secreta (S...) | La que firma. Nunca se comparte. |
| XLM | Moneda nativa de Stellar. Paga las comisiones. |
| USDC | Dólar digital (stablecoin). |
| Trustline | Permiso de tu cuenta para tener un activo, como USDC. |
| HTTP 402 | "Payment Required": el servidor te dice el precio antes de darte el recurso. |
| x402 | Protocolo para que un programa pague solo usando el 402. |
| Auth entry | La autorización de pago que firma tu agente. |
| Facilitador | Verifica la firma, paga la comisión y envía el pago a Stellar. |
| Liquidar | Que el pago quede registrado en la blockchain. |
| Hash | Huella de un dato. Sirve para comparar sin revelar el dato. |
| Prompt de sistema | Instrucciones base que el modelo de IA lee antes de responder. |
| Commit / push | Guardar una foto de tus cambios / subirla a tu fork en GitHub. |
