// Supabase Edge Function "claude"
// Leitet Anfragen der App an die Claude API weiter. Der API-Schlüssel liegt NUR hier
// als Secret ANTHROPIC_API_KEY – er gelangt nie in den Browser oder nach GitHub.

const ALLOWED_MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5"];
const MAX_TOKENS = 16000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Nur POST" });

  // 1) Nur angemeldete Nutzer deiner App
  const auth = req.headers.get("authorization") ?? "";
  const apikey = req.headers.get("apikey") ?? "";
  const userRes = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { Authorization: auth, apikey },
  });
  if (!userRes.ok) return json(401, { error: "Nicht angemeldet" });
  const user = await userRes.json();

  // Zugänge verbundener Programme (z. B. Claude über den MCP-Server) tragen eine client_id.
  // Sie dürfen nur lesen und hier kein API-Guthaben verbrauchen. Supabase hat das Token oben
  // schon geprüft, hier wird nur noch nachgesehen, für wen es ausgestellt ist.
  try {
    const teil = auth.replace(/^Bearer\s+/i, "").split(".")[1];
    const angaben = JSON.parse(atob(teil.replace(/-/g, "+").replace(/_/g, "/")));
    if (angaben.client_id) return json(403, { error: "Kein Zugriff für verbundene Programme" });
  } catch { return json(401, { error: "Nicht angemeldet" }); }

  // Optional: nur bestimmte E-Mail-Adressen zulassen (Secret ALLOWED_EMAILS, kommagetrennt)
  const allowed = (Deno.env.get("ALLOWED_EMAILS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(String(user.email ?? "").toLowerCase())) return json(403, { error: "Kein Zugriff" });

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json(500, { error: "ANTHROPIC_API_KEY fehlt (Supabase › Edge Functions › Secrets)" });

  // 2) Anfrage prüfen
  let body: { model?: string; max_tokens?: number; messages?: unknown; system?: string; tools?: unknown; tool_choice?: unknown };
  try { body = await req.json(); } catch { return json(400, { error: "Ungültige Anfrage" }); }
  const model = ALLOWED_MODELS.includes(String(body.model)) ? String(body.model) : ALLOWED_MODELS[1];
  if (!Array.isArray(body.messages)) return json(400, { error: "messages fehlt" });

  // Tool Use: Die App beschreibt Claude ihre Werkzeuge (Name, Beschreibung, JSON-Schema).
  // Claude führt sie NICHT selbst aus – es antwortet mit einem "tool_use"-Block, die App führt
  // das Werkzeug aus und schickt das Ergebnis als "tool_result" zurück. Hier wird nur durchgereicht.
  const tools = Array.isArray(body.tools) ? body.tools.slice(0, 20) : [];

  // 3) An Claude weiterleiten (Streaming)
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: Math.min(Number(body.max_tokens) || 4000, MAX_TOKENS),
      messages: body.messages,
      ...(body.system ? { system: body.system } : {}),
      ...(tools.length ? { tools } : {}),
      ...(tools.length && body.tool_choice ? { tool_choice: body.tool_choice } : {}),
      stream: true,
    }),
  });
  if (!r.ok) {
    const t = await r.text();
    let msg = t; try { msg = JSON.parse(t).error?.message ?? t; } catch { /* */ }
    return json(r.status === 429 || r.status === 529 ? 429 : 502, { error: msg });
  }
  return new Response(r.body, { headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
});
