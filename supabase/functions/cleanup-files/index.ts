// Efface du stockage les fichiers qui ne servent plus (corbeille private.file_trash). Appelée par la base chaque heure.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const { data: cfg, error: e1 } = await sb.rpc("push_config");
  if (e1 || !cfg) return new Response("config", { status: 500 });
  if (req.headers.get("x-push-secret") !== cfg.secret) return new Response("Forbidden", { status: 403 });
  let removed = 0; const errors: string[] = [];
  for (let round = 0; round < 10; round++) {
    const { data: items, error } = await sb.rpc("take_file_trash");
    if (error) { errors.push(error.message); break; }
    if (!items || !items.length) break;
    const byBucket: Record<string, string[]> = {};
    for (const it of items) (byBucket[it.bucket] ||= []).push(it.path);
    for (const [bucket, paths] of Object.entries(byBucket)) {
      const r = await sb.storage.from(bucket).remove(paths);
      if (r.error) errors.push(`${bucket}: ${r.error.message}`); else removed += (r.data || []).length;
    }
    if (items.length < 500) break;
  }
  return Response.json({ removed, errors });
});
