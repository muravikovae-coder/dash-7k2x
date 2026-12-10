// Cloudflare Worker «mastol-push» — приём и хранение push-подписок телефона.
// Бесплатный тариф Cloudflare Workers (100 000 запросов/день) достаточен с запасом.
// Привязать KV-namespace SUBS и переменную AUTH_SECRET (Settings → Variables).
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,X-Auth",
};

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    const auth = request.headers.get("X-Auth") === env.AUTH_SECRET;
    const json = (obj, code = 200) =>
      new Response(JSON.stringify(obj), { status: code, headers: { ...CORS, "Content-Type": "application/json" } });

    // Подписка с телефона (страница пульта). Ключ публичный в странице, секрет не нужен —
    // подписка бесполезна без VAPID-приватного ключа, который хранится только у агента.
    if (url.pathname === "/subscribe" && request.method === "POST") {
      const sub = await request.json();
      if (!sub || !sub.endpoint) return json({ error: "bad subscription" }, 400);
      const id = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint));
      const key = [...new Uint8Array(id)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
      await env.SUBS.put("sub:" + key, JSON.stringify(sub));
      return json({ ok: true });
    }

    // Список подписок — только для агента (по секрету)
    if (url.pathname === "/subscriptions" && request.method === "GET") {
      if (!auth) return json({ error: "unauthorized" }, 401);
      const list = await env.SUBS.list({ prefix: "sub:" });
      const out = [];
      for (const k of list.keys) {
        const v = await env.SUBS.get(k.name);
        if (v) out.push(JSON.parse(v));
      }
      return json({ subscriptions: out });
    }

    // Удаление мёртвых подписок — только для агента
    if (url.pathname === "/unsubscribe" && request.method === "POST") {
      if (!auth) return json({ error: "unauthorized" }, 401);
      const { endpoints = [] } = await request.json();
      const list = await env.SUBS.list({ prefix: "sub:" });
      let removed = 0;
      for (const k of list.keys) {
        const v = await env.SUBS.get(k.name);
        if (v && endpoints.includes(JSON.parse(v).endpoint)) {
          await env.SUBS.delete(k.name);
          removed++;
        }
      }
      return json({ removed });
    }

    return json({ error: "not found" }, 404);
  },
};
