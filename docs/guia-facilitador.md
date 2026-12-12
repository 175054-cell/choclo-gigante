# 🎙️ Guía del facilitador: El Caso del Choclo Gigante

Para quien corre la **Agencia de Pistas** (el vendedor x402) y el **dispensador** de USDC. Los participantes nunca corren nada de `agencia/`.

> Esta guía es pública como el repo. **No contiene la solución.** El caso real (`agencia/caso.json`), la sal del culpable, el código del taller y el token de administración viven solo en tu laptop (`agencia/.env`, ignorado por Git) y en las variables de Railway.

---

## 1. Piezas

| Pieza | Dónde corre | Qué hace |
|---|---|---|
| Agencia (`agencia/server.mjs`) | Railway, con un volumen en `/data` | Vende pistas e interrogatorios con x402, recibe acusaciones, publica `/ranking` y `/tablero` |
| Dispensador (`agencia/dispensador.mjs`) | Dentro de la Agencia | Envía 0.1 USDC a cada participante que da el código del taller |
| Facilitador x402 | `https://x402.org/facilitator` (público, sin API key) | Verifica la firma, paga la comisión y envía el pago a Stellar |
| Agente del participante (`agente/`) | Codespace de cada fork | Compra, razona y acusa |

Respaldo del facilitador, también sin API key: `https://testnet.agentsmith.xyz/facilitator` (variable `FACILITATOR_URL` en Railway).

## 2. Preparación (una vez)

1. Instala dependencias: `pnpm install` (Node 22.12 o superior).
2. Escribe el caso real en `agencia/caso.json` (parte de `agencia/caso.ejemplo.json`).
3. Crea cuentas, trustlines, sal, código del taller y token:
   ```powershell
   pnpm agencia:setup <id-del-culpable>
   ```
   Es idempotente: si lo corres de nuevo, reusa las cuentas. Escribe `agencia/.env` (local) y `agencia/.env.railway` (para copiar a Railway).
4. Fondea el dispensador con USDC de testnet. El faucet de Circle sirve, pero también puedes comprar USDC con XLM en el DEX de testnet (eso hace `pnpm agencia:humo` con una cuenta desechable). Cuenta 0.1 USDC por participante, más un margen.
5. Prueba en local:
   ```powershell
   pnpm agencia:dev
   pnpm agencia:humo
   ```

## 3. Railway

```powershell
railway login
railway link
railway up -s agencia --ci
```

- Variables del servicio: las de `agencia/.env.railway`, más `GITHUB_TOKEN` para seguir los commits en vivo (sección 3b) (`AGENCIA_PUBLIC`, `DISPENSADOR_SECRET`, `CODIGO_TALLER`, `CASO_JSON_B64`, `SAL_CULPABLE`, `ADMIN_TOKEN`, `FACILITATOR_URL`, `DATA_DIR=/data`).
- **Volumen** montado en `/data`: ahí viven compras, acusaciones y el registro del dispensador. Sobrevive a los redeploys.
- En Git Bash, los valores que empiezan con `/` se rompen. Usa `MSYS_NO_PATHCONV=1 railway variables --set DATA_DIR=/data`, o PowerShell.
- Salud: `GET /salud` → `{ ok, red, compras, cobrado }`.
- Si cambias `agencia/caso.json`, regenera `CASO_JSON_B64` (lo hace `pnpm agencia:setup`) y vuelve a cargarlo en Railway.

## 3b. Commits en vivo (GITHUB_TOKEN)

Con un token de GitHub, la Agencia revisa los forks cada 2 minutos (`AVANCE_SEGUNDOS`) y:

- el **tablero** muestra 4 contadores: forks, con commit 1, con commits 1 y 2, y con commit 3. No muestra usuarios;
- **`/tablero/commits.html`** (pide tu `ADMIN_TOKEN`) muestra el detalle por persona: usuario, hora de cada commit, puesto en el ranking y si entra a premios. Tiene un botón para consultar GitHub en el momento y otro para descargar el CSV.

Solo relee los commits de un fork cuando recibió un push nuevo, así que gasta pocas consultas.

**Crear el token** (1 minuto): GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token. Repository access: **Public repositories (read-only)**. No le agregues permisos. Ponle vencimiento de 7 días.

**Cargarlo en Railway** (Railway reinicia la Agencia solo):
```powershell
railway variables -s agencia --set GITHUB_TOKEN=<tu-token>
```

## 4. Antes del taller (checklist)

- [ ] `pnpm agencia:humo` contra Railway pasa (2 pagos reales).
- [ ] El dispensador tiene USDC suficiente (`GET /dispensador`).
- [ ] `config/caso.json` apunta a la URL de Railway y el repo público está actualizado.
- [ ] Probaste un fork completo: `check` → `setup:cuenta` → commit 1 y push → `agente:investigar` (o `agente:manual`) → `caso:cerrar` → commit 2 → push.
- [ ] **Antes de las 10:15:** no subas más cambios al repo; los forks toman lo que haya en ese momento.
- [ ] **Justo antes de abrir:** deja el ranking en cero (borra tus pruebas; guarda una copia en el servidor):
  ```powershell
  pnpm agencia:reiniciar
  ```
- [ ] Abre el tablero en el proyector: `https://<tu-agencia>/tablero/`
- [ ] En tu laptop, abre `https://<tu-agencia>/tablero/commits.html` con tu `ADMIN_TOKEN` y confirma que dice "GitHub consultado a las ..."
- [ ] Ten a mano el código del taller (está en `agencia/.env`, `CODIGO_TALLER`). Es el mismo para todos.

## 5. Durante el taller

| Hora | Qué pasa | Qué haces |
|---|---|---|
| 10:15 - 10:30 | Fork, Codespaces, `check`, `setup:cuenta` | Dicta el código del taller. Si Friendbot falla, el dispensador crea la cuenta con XLM propio |
| 10:30 - 10:50 | `mi-detective.js` → commit 1 y push | Explica el prompt de sistema y por qué el presupuesto no alcanza para todo. A las 10:50 corre `pnpm agencia:commits` para ver quién va |
| 11:05 - 12:05 | El agente investiga y acusa | Tablero proyectado. A mitad de camino, lanza la pregunta de la sección 6 |
| 12:05 - 12:20 | `caso:cerrar` → commit 2 (y 3) | Recuerda el `git push` |
| 12:20 - 1:00 | Revelación y cierre | Sección 7 |

### Problemas comunes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| `setup:cuenta`: código incorrecto | Typo | El código no distingue mayúsculas. Que lo repita |
| `setup:cuenta`: "ya recibió USDC" | Corrió dos veces con la misma cuenta | Está bien: ya tiene su 0.1 |
| Dispensador responde 429 | Muchas personas tras la misma IP (wifi del local) | El límite es 80 por IP por hora; si hace falta, sube la variable `DISPENSADOR_POR_IP_HORA` en Railway |
| El agente con IA da 429 | Límite gratuito del LLM (Groq: 30 pedidos por minuto, por organización) | El agente espera y reintenta solo. Si no avanza: `pnpm agente:manual` |
| Pagos que tardan o fallan | Facilitador caído | Cambia `FACILITATOR_URL` al respaldo en Railway |
| `git push` rechazado | Codespace abierto desde el repo original | Que abra el Codespace desde su fork y copie `agente/mi-detective.js` |

## 6. Momento "Detective Hacker"

Todos los pagos van a la cuenta de la Agencia y son públicos en Stellar Expert. Quien mire esa cuenta ve qué compraron los demás y en qué orden. Pregúntale a la sala: *¿qué significa esto para la privacidad de los pagos de un agente en producción?*

El tablero no muestra qué compró cada quien, a propósito: la idea es que lo descubran en la blockchain. Quien lo use y te lo cuente gana **"Detective Hacker"** (lo decides tú).

## 7. Revelación y premios

```powershell
pnpm agencia:revelar
```

Muestra al culpable, el podio con links a Stellar Expert, los detectives más eficientes y las cifras del caso.

```powershell
$env:GITHUB_TOKEN = (gh auth token); pnpm agencia:commits
```

Revisa cada fork: ✔ en commit 1, 2 y 3, su puesto en el ranking (cruza la cuenta `G...` de su `INFORME_DETECTIVE.md`) y si entra a premios. Arriba muestra el resumen (forks, con commit 1, con 1 y 2, con 3) y guarda un CSV en `agencia/data/` (ignorado por Git) con usuario, fork, fecha de cada commit, cuenta y puesto: es tu evidencia para el reporte. Puedes correrlo las veces que quieras durante el taller.

Solo ve **forks** públicos del repo. Quien copie el repo sin hacer fork, lo borre o lo haga privado, o cambie el inicio del mensaje del commit, no aparece: recuérdalo en voz alta en cada commit.

| Premio | Regla |
|---|---|
| Podio | Orden de `/ranking`: primero quien acertó en el intento 1; entre iguales, quien liquidó antes. **Con commits 1 y 2 en el fork.** |
| Detective eficiente | Investigó (al menos una compra antes de acertar) y gastó lo menos posible **hasta acertar**. Con commit 3 en el fork |
| Detective Hacker | Descubrió y usó la información pública de la blockchain (tu criterio) |

Cierra recorriendo un pago en Stellar Expert: abre un link del podio y muestra el emisor, el receptor (la Agencia), el monto en USDC y que la comisión la pagó otra cuenta (el facilitador).

## 8. Comandos del facilitador

| Comando | Qué hace |
|---|---|
| `pnpm agencia:setup [culpable]` | Cuentas, trustlines, sal, código, token y `.env` |
| `pnpm agencia:dev` | Agencia en local (puerto 4021) |
| `pnpm agencia:humo` | Prueba de humo: 2 pagos reales con una cuenta desechable |
| `pnpm agencia:reiniciar` | Ranking y compras en cero (con copia en el servidor) |
| `pnpm agencia:revelar` | Culpable, podio, eficientes y cifras |
| `pnpm agencia:commits` | Revisión de commits en los forks |

`AGENCIA_URL=<url>` delante de cualquier comando lo apunta a otra Agencia (por ejemplo, tu local).
