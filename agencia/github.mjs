// Seguimiento de los forks del repo del taller en GitHub: quién hizo los commits 1, 2 y 3.
// Lo usan la Agencia (consulta periódica para el tablero) y pnpm agencia:commits.
//
// Para no gastar consultas, guarda cada fork en memoria y solo vuelve a leer sus commits
// cuando GitHub dice que recibió un push nuevo (campo pushed_at).

export const PREFIJOS = { f1: "Mi detective:", f2: "Caso cerrado:", f3: "Detective eficiente:" };

export function crearSeguidor({
  repo = process.env.REPO_TALLER ?? "eduruizhipolito/choclo-gigante",
  token = process.env.GITHUB_TOKEN,
  api = process.env.GITHUB_API ?? "https://api.github.com",
} = {}) {
  const headers = { accept: "application/vnd.github+json", "user-agent": "choclo-gigante-taller" };
  if (token) headers.authorization = `Bearer ${token}`;
  const cache = new Map(); // full_name -> { pushed_at, fila }

  async function gh(ruta, extra = {}) {
    const r = await fetch(`${api}${ruta}`, { headers: { ...headers, ...extra } });
    if (r.status === 403 || r.status === 429) {
      const e = new Error(token ? "GitHub limitó las consultas" : "GitHub limitó las consultas: falta GITHUB_TOKEN");
      e.limite = true;
      throw e;
    }
    if (r.status === 401) throw new Error("GITHUB_TOKEN inválido o vencido");
    if (!r.ok) return null;
    return extra.accept ? r.text() : r.json();
  }

  // Commits del repo original: todos los forks los heredan, así que no cuentan como del participante
  let delOriginal = new Set();
  async function leerOriginal() {
    const shas = new Set();
    for (let pagina = 1; pagina <= 10; pagina++) {
      const lote = (await gh(`/repos/${repo}/commits?per_page=100&page=${pagina}`)) ?? [];
      lote.forEach((x) => shas.add(x.sha));
      if (lote.length < 100) break;
    }
    delOriginal = shas;
  }

  async function leerFork(f) {
    const todos = (await gh(`/repos/${f.full_name}/commits?per_page=50&sha=${f.default_branch}`)) ?? [];
    const commits = todos.filter((x) => !delOriginal.has(x.sha));
    // Fecha (UTC) del primer commit con ese inicio de mensaje (sin importar mayúsculas), o ""
    const fecha = (prefijo) =>
      commits
        .filter((x) => x.commit.message.trim().toLowerCase().startsWith(prefijo.toLowerCase()))
        .map((x) => x.commit.committer?.date ?? x.commit.author?.date ?? "")
        .sort()[0] ?? "";
    const fila = { usuario: f.owner.login, fork: f.html_url, f1: fecha(PREFIJOS.f1), f2: fecha(PREFIJOS.f2), f3: fecha(PREFIJOS.f3) };
    // El informe trae la cuenta de Stellar del detective (para cruzarla con el ranking)
    if (fila.f2) {
      const informe = await gh(`/repos/${f.full_name}/contents/INFORME_DETECTIVE.md?ref=${f.default_branch}`, {
        accept: "application/vnd.github.raw",
      }).catch(() => "");
      fila.cuenta = informe?.match(/\bG[A-Z2-7]{55}\b/)?.[0];
    }
    return fila;
  }

  /** Lee todos los forks y devuelve una fila por fork. Lanza error si GitHub no responde. */
  async function leer() {
    await leerOriginal();
    const forks = [];
    for (let pagina = 1; ; pagina++) {
      const lote = await gh(`/repos/${repo}/forks?per_page=100&page=${pagina}&sort=oldest`);
      if (!lote?.length) break;
      forks.push(...lote);
      if (lote.length < 100) break;
    }
    const filas = [];
    for (const f of forks) {
      const previo = cache.get(f.full_name);
      if (previo && previo.pushed_at === f.pushed_at && previo.original === delOriginal.size) {
        filas.push(previo.fila);
        continue;
      }
      const fila = await leerFork(f);
      cache.set(f.full_name, { pushed_at: f.pushed_at, original: delOriginal.size, fila });
      filas.push(fila);
    }
    return filas;
  }

  return { repo, leer, conToken: !!token };
}

/** Cuenta cuántos forks llevan cada commit. */
export function resumir(filas) {
  const n = (cond) => filas.filter(cond).length;
  return {
    forks: filas.length,
    commit1: n((f) => f.f1),
    commits1y2: n((f) => f.f1 && f.f2),
    commit3: n((f) => f.f3),
  };
}

/** Agrega puesto y "eficiente" del ranking a cada fila, usando la cuenta de su informe. */
export function cruzarConRanking(filas, ranking) {
  const puestoDe = new Map((ranking.ranking ?? []).map((f) => [f.cuenta, f.puesto]));
  const eficienteDe = new Map((ranking.eficientes ?? []).map((f, i) => [f.cuenta, i + 1]));
  return filas.map((f) => ({
    ...f,
    puesto: f.cuenta ? puestoDe.get(f.cuenta) : undefined,
    eficiente: f.cuenta ? eficienteDe.get(f.cuenta) : undefined,
    premios: !!(f.f1 && f.f2),
  }));
}
