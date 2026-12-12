// pnpm agencia:commits — revisa los forks del repo: commits 1, 2 y 3 y su puesto en el ranking.
// Muestra un resumen, el detalle por persona y guarda un CSV para el reporte.
// Usa la API de GitHub. Sin token tienes 60 consultas por hora; con muchos forks, pasa uno:
//   PowerShell:  $env:GITHUB_TOKEN = (gh auth token); pnpm agencia:commits
// En vivo, la Agencia hace lo mismo sola si tiene GITHUB_TOKEN (ver /tablero/commits.html).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { c, step, fail, ok, agenciaUrl, ROOT } from "../scripts/lib.mjs";
import { crearSeguidor, resumir, cruzarConRanking } from "./github.mjs";

const seguidor = crearSeguidor();
const crudas = await seguidor.leer().catch((e) => fail(e.message, "Pasa un token: $env:GITHUB_TOKEN = (gh auth token)"));
const ranking = await fetch(`${agenciaUrl()}/ranking`).then((r) => r.json()).catch(() => ({}));
const filas = cruzarConRanking(crudas, ranking);
const r = resumir(filas);

step(`Forks de ${seguidor.repo}`);
console.log(`  Forks: ${c.bold(r.forks)}`);
console.log(`  Con commit 1: ${c.bold(r.commit1)}`);
console.log(`  Con commits 1 y 2: ${c.bold(c.green(r.commits1y2))}`);
console.log(`  Con commit 3: ${c.bold(r.commit3)}`);
console.log(`  Resolvieron el caso (según su informe): ${c.bold(filas.filter((f) => f.puesto).length)}`);

step("Detalle");
const si = (v) => (v ? c.green("✔") : c.dim("·"));
filas.sort((a, b) => (a.puesto ?? 999) - (b.puesto ?? 999));
console.log(c.dim("  C1 = Mi detective · C2 = Caso cerrado · C3 = Detective eficiente"));
for (const f of filas) {
  const premio = f.premios ? c.green("entra a premios") : c.yellow("le faltan commits");
  const rk = f.puesto ? `puesto ${f.puesto}` : "sin acierto";
  const ef = f.eficiente ? ` · eficiente #${f.eficiente}${f.f3 ? "" : c.yellow(" (sin commit 3)")}` : "";
  console.log(`  ${si(f.f1)} ${si(f.f2)} ${si(f.f3)}  ${f.usuario.padEnd(22)} ${rk}${ef} · ${premio}${f.cuenta ? "" : c.dim(" · sin informe")}`);
}

// CSV para el reporte (agencia/data/ está fuera de git: tiene usuarios de GitHub)
const csv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const cols = ["usuario", "fork", "commit1", "commit2", "commit3", "cuenta_stellar", "puesto", "eficiente", "entra_a_premios"];
const lineas = [cols.join(",")].concat(
  filas.map((f) => [f.usuario, f.fork, f.f1, f.f2, f.f3, f.cuenta, f.puesto, f.eficiente, f.premios ? "si" : "no"].map(csv).join(",")),
);
const dir = join(ROOT, "agencia", "data");
mkdirSync(dir, { recursive: true });
const archivo = join(dir, `commits-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`);
writeFileSync(archivo, "﻿" + lineas.join("\n") + "\n"); // BOM: Excel abre bien las tildes
console.log("");
ok(`CSV guardado: ${archivo}`);
