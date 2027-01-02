// Pages Functions «mastol-push» — приём и хранение push-подписок телефона.
// Роуты: POST /api/push/subscribe · GET /api/push/subscriptions (X-Auth) · POST /api/push/unsubscribe (X-Auth)
// KV: binding SUBS · secret: AUTH_SECRET (задаются в настройках Pages-проекта).
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,X-Auth",
};
const json = (obj, code = 200) =>
  new Response(JSON.stringify(obj), { status: code, headers: { ...CORS, "Content-Type": "application/json" } });

async function keyOf(endpoint) {
  const id = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return "sub:" + [...new Uint8Array(id)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export async function onRequestOptions() {
  return new Response(null, { headers: CORS });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const tail = url.pathname.split("/").pop();

  // Отписка — только для агента (одна или список)
  if (tail === "unsubscribe") {
    if (request.headers.get("X-Auth") !== env.AUTH_SECRET) return json({ error: "unauthorized" }, 401);
    const body = await request.json();
    const eps = body.endpoints || (body.endpoint ? [body.endpoint] : []);
    if (!eps.length) return json({ error: "bad request" }, 400);
    for (const ep of eps) await env.SUBS.delete(await keyOf(ep));
    return json({ ok: true, removed: eps.length });
  }

  // Подписка с телефона. Секрет не нужен: подписка бесполезна без VAPID-приватного ключа агента.
  if (tail === "subscribe") {
    const sub = await request.json();
    if (!sub || !sub.endpoint) return json({ error: "bad subscription" }, 400);
    await env.SUBS.put(await keyOf(sub.endpoint), JSON.stringify(sub));
    return json({ ok: true });
  }

  return json({ error: "not found" }, 404);
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (!url.pathname.endsWith("/subscriptions")) return json({ error: "not found" }, 404);
  if (request.headers.get("X-Auth") !== env.AUTH_SECRET) return json({ error: "unauthorized" }, 401);
  const list = await env.SUBS.list({ prefix: "sub:" });
  const out = [];
  for (const k of list.keys) {
    const v = await env.SUBS.get(k.name);
    if (v) out.push(JSON.parse(v));
  }
  return json({ subscriptions: out });
}
