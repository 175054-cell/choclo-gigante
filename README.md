# 🌽 El Caso del Choclo Gigante

Taller práctico del **Stellar AI Lab - Cusco**. Todo pasa en **testnet**, la red de práctica de Stellar: aquí el dinero no tiene valor real.

La noche antes de la gran feria, a las 10:15 p.m., desapareció del almacén **el choclo más grande de la temporada**. La organización contrató a los mejores detectives de la ciudad: **tu agente de IA**.

Tu agente tiene una billetera con un poco de USDC de prueba. Para investigar, le compra pistas a la **Agencia de Pistas**, una API que cobra cada respuesta con **x402**. Con un presupuesto de **0.04 USDC** no puede comprarlo todo: tiene que pensar qué comprar.

> Todos los personajes y lugares son ficticios.

## Palabras nuevas (léelas una vez, vuelven todo el rato)

| Término | Qué es |
|---|---|
| **HTTP 402** | Código de respuesta "Payment Required". El servidor te dice "esto cuesta X" antes de darte el recurso. |
| **x402** | Protocolo que usa el 402 para que un programa pague solo: recibe el precio, firma el pago y vuelve a pedir el recurso. |
| **USDC** | Dólar digital (stablecoin). Aquí usamos USDC de testnet, que no vale nada. |
| **Trustline** | Permiso que tu cuenta de Stellar da para poder recibir un activo, como USDC. Sin trustline no puedes tener USDC. |
| **Firma / auth entry** | Tu agente no envía la transacción: firma una autorización ("permito transferir 0.002 USDC a la Agencia"). Esa firma es la auth entry. |
| **Facilitador** | Servicio que toma tu firma, arma la transacción, paga la comisión en XLM y la envía a Stellar. Por eso tu agente **no necesita XLM** para pagar. |
| **Stellar Expert** | Explorador público de la blockchain. Ahí cualquiera puede ver cada pago. |
| **Commit / push** | Commit es guardar una foto de tus cambios en Git. Push es subir esas fotos a tu fork en GitHub. |

## Si algo falla

| Problema | Qué hacer |
|---|---|
| `pnpm check` no conecta con la Agencia | Revisa tu internet. Si sigue, avísale al facilitador. |
| `setup:cuenta` dice que el código es incorrecto | Pide el código del taller de nuevo y repite `pnpm setup:cuenta`. Tu cuenta no se pierde. |
| El agente con IA da error de API key o de límite | Usa `pnpm agente:manual`: el pago y los commits funcionan igual. |
| `git push` pide permisos o dice "Permission denied" | Asegúrate de estar en el Codespace de **tu fork**, no del repo original. |
| `git commit` pide tu nombre o correo | En Codespaces no debería pasar. Si pasa: `git config user.name "Tu Nombre"` y `git config user.email "tu@correo"`, y repite el commit. |

> Nunca compartas tu archivo `.env`: tiene tu clave secreta (S...) y tu API key. Ya está en `.gitignore`.

## Pasos

1. **Haz fork** de este repo (botón *Fork*, arriba a la derecha).
2. En tu fork: botón verde **Code → Codespaces → Create codespace on main**. Espera a que termine de instalar (1-2 min).
3. Revisa que todo esté listo:
   ```bash
   pnpm check
   ```
4. Crea tu cuenta de detective en testnet. El facilitador te dirá el **código del taller**.
   ```bash
   pnpm setup:cuenta
   ```
5. Abre `agente/mi-detective.js` y completa los 3 `TODO`: nombre y placa, personalidad y estrategia de gasto.

   **Límites de la estrategia de gasto (TODO 3).** Tu agente no puede saltárselos: el motor revisa cada compra antes de pagar.

   | Qué | Valor | Qué pasa |
   |---|---|---|
   | `presupuesto` | Máximo **0.04 USDC** | Si pones más, se usa 0.04. Comprar todo el catálogo cuesta 0.0536: no te alcanza para todo |
   | `maxPorCompra` | Lo que tú quieras, hasta tu presupuesto | Una compra más cara se rechaza. Ojo: la pista 5 cuesta **0.02**; si pones menos, tu agente nunca la podrá comprar |
   | Reserva para acusar | **0.01 USDC** | El motor no deja gastar esa parte en pistas: siempre te queda para acusar |
   | Pasos | **10** por corrida | Cada decisión es un paso, aunque el motor la rechace. En el último paso tu agente solo puede acusar |

   Precios del catálogo: pistas de 0.001 a 0.003 (la pista 5, 0.02) e interrogatorios de 0.0051 a 0.0055. Acusar cuesta 0.01 y tienes 2 intentos.
6. **Commit 1 y push a tu fork.** Se hace en la misma terminal del Codespace: tu fork ya tiene permiso para recibir tus cambios.
   ```bash
   git add agente/mi-detective.js
   git commit -m "Mi detective: <tu nombre de detective>"
   git push
   ```
   Cambia `<tu nombre de detective>` por el nombre que pusiste (por ejemplo `"Mi detective: Inspector Chala"`). El mensaje tiene que empezar igual, con `Mi detective:`: así el facilitador ve que ya terminaste esta parte.
7. Investiga con el agente de IA:
   ```bash
   pnpm agente:investigar
   ```
   Si al final dice que tu agente **no acusó**, córrelo de nuevo: sigue con lo que ya compró (no paga dos veces) y tiene 10 pasos nuevos. O acusa tú con el modo manual.

   ¿Sin API key del LLM o algo falla? Usa el **modo manual**: tú eliges qué comprar y el pago x402 funciona igual.
   ```bash
   pnpm agente:manual
   ```
8. Mira el ranking:
   ```bash
   pnpm caso:ranking
   ```
9. Cierra el caso. Esto genera `INFORME_DETECTIVE.md` con tus compras y los links a Stellar Expert:
   ```bash
   pnpm caso:cerrar
   ```
10. **Commit 2 y push a tu fork** (el paso más importante: sin esto no entras a premios). `pnpm caso:cerrar` te muestra estos comandos con tu nombre ya puesto:
    ```bash
    git add INFORME_DETECTIVE.md
    git commit -m "Caso cerrado: <tu nombre de detective>"
    git push
    ```
    Revisa en GitHub que tus commits estén en **tu fork**.
11. **Reto extra (opcional, premio "Detective eficiente"):** este premio es para quien resuelve el caso **investigando** (al menos una pista o interrogatorio) y gastando lo menos posible **hasta acertar**. Adivinar sin comprar nada no cuenta. Como cada cuenta resuelve el caso una sola vez, si quieres competir piensa tu estrategia de gasto (TODO 3) **antes** de acusar. Para postular, deja en `agente/mi-detective.js` la estrategia que usaste, con un comentario de por qué ahorra, corre de nuevo `pnpm caso:cerrar` y haz el commit 3 y push:
    ```bash
    git add agente/mi-detective.js INFORME_DETECTIVE.md
    git commit -m "Detective eficiente: <tu nombre de detective>"
    git push
    ```
