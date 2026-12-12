// Cliente mínimo para un LLM con API compatible con OpenAI (Groq o Google AI Studio).
// Sin SDK: un POST a /chat/completions con fetch.
import { sleep } from "../../scripts/lib.mjs";

const PROVEEDORES = {
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    modelo: "openai/gpt-oss-20b",
    key: () => process.env.GROQ_API_KEY,
    jsonMode: true,
    dondeKey: "https://console.groq.com/keys",
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    modelo: "gemini-3.5-flash-lite",
    key: () => process.env.GEMINI_API_KEY,
    jsonMode: false,
    dondeKey: "https://aistudio.google.com/apikey",
  },
};

export class ErrorLLM extends Error {}

export function configLLM() {
  const nombre = (process.env.LLM_PROVIDER || "groq").trim().toLowerCase();
  const p = PROVEEDORES[nombre];
  if (!p) throw new ErrorLLM(`LLM_PROVIDER="${nombre}" no existe. Usa "groq" o "gemini" en tu .env.`);
  const key = p.key();
  if (!key) throw new ErrorLLM(`Falta tu API key de ${nombre} en .env. Créala gratis en ${p.dondeKey}`);
  return {
    proveedor: nombre,
    modelo: process.env.LLM_MODEL?.trim() || p.modelo,
    baseUrl: (process.env.LLM_BASE_URL?.trim() || p.baseUrl).replace(/\/+$/, ""),
    key,
    jsonMode: p.jsonMode,
  };
}

/** Saca el primer objeto JSON del texto del modelo (a veces lo envuelve en ```json ... ```). */
export function extraerJson(texto) {
  if (!texto) return null;
  const limpio = texto.replace(/```(?:json)?/gi, "");
  const ini = limpio.indexOf("{");
  const fin = limpio.lastIndexOf("}");
  if (ini < 0 || fin <= ini) return null;
  try {
    return JSON.parse(limpio.slice(ini, fin + 1));
  } catch {
    return null;
  }
}

/** Llama al modelo y devuelve el JSON de su respuesta. Reintenta si hay límite de uso (429). */
export async function pensar(cfg, mensajes, { avisar = () => {} } = {}) {
  let usarJsonMode = cfg.jsonMode;
  for (let intento = 1; intento <= 4; intento++) {
    const body = { model: cfg.modelo, messages: mensajes, temperature: 0.3 };
    body[cfg.proveedor === "gemini" ? "max_tokens" : "max_completion_tokens"] = 2000;
    if (usarJsonMode) body.response_format = { type: "json_object" };

    let r;
    try {
      r = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      if (intento === 4) throw new ErrorLLM(`No pude conectar con ${cfg.proveedor}: ${e.message}`);
      await sleep(2000 * intento);
      continue;
    }

    if (r.status === 429 || r.status >= 500) {
      const espera = Math.min(Number(r.headers.get("retry-after")) || 5 * intento, 30);
      avisar(`${cfg.proveedor} pidió una pausa (${r.status}). Espero ${espera} s y reintento...`);
      await sleep(espera * 1000);
      continue;
    }
    const j = await r.json().catch(() => ({}));
    if (r.status === 400 && usarJsonMode && /response_format|json/i.test(JSON.stringify(j))) {
      usarJsonMode = false; // el modelo no soporta modo JSON: seguimos sin él
      continue;
    }
    if (r.status === 401 || r.status === 403) throw new ErrorLLM(`Tu API key de ${cfg.proveedor} no fue aceptada. Revisa .env.`);
    if (!r.ok) throw new ErrorLLM(`${cfg.proveedor} respondió ${r.status}: ${j?.error?.message ?? JSON.stringify(j).slice(0, 200)}`);

    const texto = j.choices?.[0]?.message?.content ?? "";
    const datos = extraerJson(texto);
    if (datos) return datos;
    if (intento === 4) throw new ErrorLLM("El modelo no respondió con JSON válido.");
    mensajes = [...mensajes, { role: "assistant", content: texto }, { role: "user", content: "Responde SOLO con el objeto JSON pedido, sin texto extra." }];
  }
  throw new ErrorLLM(`${cfg.proveedor} sigue ocupado. Intenta en un minuto o usa pnpm agente:manual.`);
}
