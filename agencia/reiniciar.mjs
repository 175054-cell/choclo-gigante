// pnpm agencia:reiniciar — deja el ranking y las compras en cero (guarda una copia en el servidor).
// Úsalo después de tus pruebas y antes de abrir el taller. Necesita ADMIN_TOKEN en agencia/.env.
import { c, fail, ok, agenciaUrl } from "../scripts/lib.mjs";

if (!process.env.ADMIN_TOKEN) fail("Falta ADMIN_TOKEN en agencia/.env");
const r = await fetch(`${agenciaUrl()}/admin/reiniciar`, {
  method: "POST",
  headers: { authorization: `Bearer ${process.env.ADMIN_TOKEN}` },
});
const j = await r.json().catch(() => ({}));
if (!r.ok) fail(`La Agencia respondió ${r.status}: ${j.error ?? ""}`);
ok(`Ranking y compras en cero en ${agenciaUrl()}`);
console.log(c.dim(`  Copia guardada en el servidor: ${j.copia}`));
