// Modelo gratis incluido. La clave vive en Vercel, nunca en el navegador.
const URL_API = process.env.FREE_API_URL || "https://api.groq.com/openai/v1/chat/completions";
const MODEL = process.env.FREE_MODEL || "openai/gpt-oss-120b";
const hits = new Map(); // freno básico por IP; no sustituye a un límite persistente

module.exports = async function (req, res) {
  const key = process.env.FREE_API_KEY;
  const send = (code, body) => { res.statusCode = code; res.setHeader("content-type", "application/json"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(body)); };
  const fail = (code, message) => send(code, { error: { message } });
  if (req.method === "GET") return send(200, { ok: !!key });
  if (req.method !== "POST") return fail(405, "Método no permitido");
  if (!key) return fail(503, "El modelo gratis no está configurado");
  const origin = req.headers.origin;
  let host = "";
  try { host = origin ? new URL(origin).host : ""; } catch (e) {}
  if (host !== req.headers.host) return fail(403, "Origen no permitido");

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (recent.length >= 6) return fail(429, "Demasiadas consultas. Espera un minuto.");
  recent.push(now); hits.set(ip, recent);

  let body = req.body;
  try { if (typeof body === "string") body = JSON.parse(body); } catch (e) { return fail(400, "Petición no válida"); }
  const messages = ((body && body.messages) || []).slice(0, 4).map((m) => ({ role: m.role === "system" ? "system" : "user", content: String(m.content || "") }));
  const size = messages.reduce((n, m) => n + m.content.length, 0);
  if (!size || size > 24000) return fail(413, "La consulta es demasiado larga para el modelo gratis");

  try {
    const r = await fetch(URL_API, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body: JSON.stringify({ model: MODEL, messages, max_tokens: 2500 })
    });
    const data = await r.json();
    if (!r.ok) return fail(r.status, r.status === 429 ? "Se ha agotado el límite gratuito. Prueba más tarde." : "El proveedor del modelo ha fallado");
    send(200, data);
  } catch (e) {
    fail(502, "No se pudo contactar con el modelo gratis");
  }
};
