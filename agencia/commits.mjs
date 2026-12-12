// pnpm agencia:commits — revisa los forks del repo: commits 1, 2 y 3 y su puesto en el ranking.
// Usa la API pública de GitHub. Sin token tienes 60 consultas por hora; con muchos forks, pasa uno:
//   PowerShell:  $env:GITHUB_TOKEN = (gh auth token); pnpm agencia:commits
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { c, step, fail, ok, agenciaUrl, ROOT } from "../scripts/lib.mjs";

const REPO = process.env.REPO_TALLER ?? "eduruizhipolito/choclo-gigante";
const headers = { accept: "application/vnd.github+json", "user-agent": "choclo-gigante-taller" };
if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function gh(ruta) {
  const r = await fetch(`${process.env.GITHUB_API ?? "https://api.github.com"}${ruta}`, { headers });
  if (r.status === 403 || r.status === 429) fail("GitHub limitó las consultas.", "Pasa un token: $env:GITHUB_TOKEN = (gh auth token)");
  if (!r.ok) return null;
  return r.json();
}

const forks = [];
for (let pagina = 1; ; pagina++) {
  const lote = await gh(`/repos/${REPO}/forks?per_page=100&page=${pagina}`);
  if (!lote?.length) break;
  forks.push(...lote);
  if (lote.length < 100) break;
}
const ranking = await fetch(`${agenciaUrl()}/ranking`).then((r) => r.json()).catch(() => ({ ranking: [], eficientes: [] }));
const puestoDe = new Map(ranking.ranking.map((f) => [f.cuenta, f.puesto]));
const eficienteDe = new Map(ranking.eficientes.map((f, i) => [f.cuenta, i + 1]));

step(`Forks de ${REPO}: ${forks.length}`);
const filas = [];
for (const f of forks) {
  const commits = (await gh(`/repos/${f.full_name}/commits?per_page=50&sha=${f.default_branch}`)) ?? [];
  // Fecha (UTC) del primer commit con ese inicio de mensaje, o "" si no lo tiene
  const fecha = (prefijo) =>
    commits
      .filter((x) => x.commit.message.trim().toLowerCase().startsWith(prefijo.toLowerCase()))
      .map((x) => x.commit.committer?.date ?? x.commit.author?.date ?? "")
      .sort()[0] ?? "";
  // El informe dice qué cuenta de Stellar usó el detective (así se cruza con el ranking)
  const informe = await fetch(`${process.env.GITHUB_RAW ?? "https://raw.githubusercontent.com"}/${f.full_name}/${f.default_branch}/INFORME_DETECTIVE.md`)
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
  const cuenta = informe.match(/\bG[A-Z2-7]{55}\b/)?.[0];
  filas.push({
    usuario: f.owner.login,
    fork: f.html_url,
    f1: fecha("Mi detective:"),
    f2: fecha("Caso cerrado:"),
    f3: fecha("Detective eficiente:"),
    puesto: cuenta ? puestoDe.get(cuenta) : undefined,
    eficiente: cuenta ? eficienteDe.get(cuenta) : undefined,
    cuenta,
  });
}

for (const f of filas) [f.c1, f.c2, f.c3] = [!!f.f1, !!f.f2, !!f.f3];

step("Resumen");
const n = (cond) => filas.filter(cond).length;
console.log(`  Forks: ${c.bold(filas.length)}`);
console.log(`  Con commit 1: ${c.bold(n((f) => f.c1))}`);
console.log(`  Con commits 1 y 2: ${c.bold(c.green(n((f) => f.c1 && f.c2)))}`);
console.log(`  Con commit 3: ${c.bold(n((f) => f.c3))}`);
console.log(`  Resolvieron el caso (según su informe): ${c.bold(n((f) => f.puesto))}`);

step("Detalle");
const si = (b) => (b ? c.green("✔") : c.dim("·"));
filas.sort((a, b) => (a.puesto ?? 999) - (b.puesto ?? 999));
console.log(c.dim("  C1 = Mi detective · C2 = Caso cerrado · C3 = Detective eficiente"));
for (const f of filas) {
  const premio = f.c1 && f.c2 ? c.green("entra a premios") : c.yellow("le faltan commits");
  const rk = f.puesto ? `puesto ${f.puesto}` : "sin acierto";
  const ef = f.eficiente ? ` · eficiente #${f.eficiente}${f.c3 ? "" : c.yellow(" (sin commit 3)")}` : "";
  console.log(`  ${si(f.c1)} ${si(f.c2)} ${si(f.c3)}  ${f.usuario.padEnd(22)} ${rk}${ef} · ${premio}${f.cuenta ? "" : c.dim(" · sin informe")}`);
}

// CSV para el reporte (agencia/data/ está fuera de git: tiene usuarios de GitHub)
const csv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const cols = ["usuario", "fork", "commit1", "commit2", "commit3", "cuenta_stellar", "puesto", "eficiente", "entra_a_premios"];
const lineas = [cols.join(",")].concat(
  filas.map((f) => [f.usuario, f.fork, f.f1, f.f2, f.f3, f.cuenta, f.puesto, f.eficiente, f.c1 && f.c2 ? "si" : "no"].map(csv).join(",")),
);
const dir = join(ROOT, "agencia", "data");
mkdirSync(dir, { recursive: true });
const archivo = join(dir, `commits-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`);
writeFileSync(archivo, "\uFEFF" + lineas.join("\n") + "\n"); // BOM: Excel abre bien las tildes
console.log("");
ok(`CSV guardado: ${archivo}`);
