// GET /api/team-list — người (Idea/designer) gán theo từng tháng mỗi shop
import { json, unauthorized } from '../_lib.js';
import { requireTlAuth } from '../_tl.js';

export async function onRequestGet({ request, env }) {
  if (!(await requireTlAuth(request, env))) return unauthorized();
  const { results } = await env.KH_DB.prepare(
    `SELECT shop, ym, ideas, designers, idea_count, designer_count FROM team_month`
  ).all();
  let config = {};
  try {
    const cfg = await env.KH_DB.prepare(`SELECT k, v FROM app_config`).all();
    (cfg.results || []).forEach(r => { config[r.k] = r.v; });
  } catch {}
  return json({ success: true, team: results || [], config });
}
