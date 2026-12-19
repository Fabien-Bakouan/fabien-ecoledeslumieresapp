// Envoie les notifications Web Push. Appelée seulement par la base (en-tête x-push-secret).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
let cfg: { secret: string; vapid_public: string; vapid_private: string; subject: string } | null = null;

async function config() {
  if (cfg) return cfg;
  const { data, error } = await sb.rpc("push_config");
  if (error || !data) throw new Error("config: " + (error?.message || "absente"));
  cfg = data;
  webpush.setVapidDetails(cfg!.subject, cfg!.vapid_public, cfg!.vapid_private);
  return cfg!;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  let c;
  try { c = await config(); } catch (e) { console.error(e); return new Response("config", { status: 500 }); }
  if (req.headers.get("x-push-secret") !== c.secret) return new Response("Forbidden", { status: 403 });
  const p = await req.json().catch(() => null);
  if (!p || !Array.isArray(p.user_ids) || !p.user_ids.length) return Response.json({ ok: 0 });
  const { data: subs, error } = await sb.from("push_subscriptions").select("endpoint,p256dh,auth").in("user_id", p.user_ids);
  if (error) { console.error(error); return new Response("db", { status: 500 }); }
  const payload = JSON.stringify({ title: p.title || "École des Lumières", body: p.body || "", url: p.url || "#/accueil", tag: p.tag || undefined });
  const dead: string[] = []; const errors: (number | string)[] = []; let ok = 0;
  await Promise.all((subs || []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: "high" });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) dead.push(s.endpoint);
      else { errors.push(code || String((e as Error).message || e)); console.error("push", code, (e as { body?: string }).body || e); }
    }
  }));
  if (dead.length) await sb.from("push_subscriptions").delete().in("endpoint", dead);
  return Response.json({ ok, dead: dead.length, errors });
});
