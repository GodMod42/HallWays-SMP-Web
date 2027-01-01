import { randomBytes } from "node:crypto";
import { sql, base, signe, egal, admin, limite, texte } from "./data.js";
let pret;
const tables = () => pret ??= Promise.all([
  sql`create table if not exists joueurs(uuid text primary key, nom text, argent text, points text, temps text, team text, maj timestamptz)`,
  sql`create table if not exists codes(code text primary key, uuid text, expire timestamptz)`,
  sql`create table if not exists debans(id serial primary key, cree_le timestamptz default now(), discord_id text, discord text, date_ban text, staff text, type text, raison text, retour text, confiance text, statut text default 'En attente', reponse text)`
]).catch(e => { pret = null; throw e; });
const jeton = (type, valeur) => { const c = Buffer.from(JSON.stringify({ type, valeur, exp: Date.now() + 7 * 864e5 })).toString("base64url"); return `${c}.${signe(c)}`; };
function lireJeton(req, nom) {
  const [c, s] = (req.headers.cookie?.match(new RegExp(`(?:^|; )${nom}=([^;]+)`))?.[1] || "").split(".");
  if (!process.env.ADMIN_PASSWORD || !c || !egal(s || "", signe(c))) return null;
  const j = JSON.parse(Buffer.from(c, "base64url"));
  return j.type === nom && j.exp > Date.now() ? j.valeur : null;
}
const cookie = (nom, v, age = 604800) => `${nom}=${v}; Max-Age=${age}; Path=/api; HttpOnly; Secure; SameSite=Lax`;
async function discord(chemin, options) {
  const r = await fetch("https://discord.com/api/v10" + chemin, options);
  if (!r.ok) throw new Error("Discord " + r.status);
  return r.json();
}
async function mp(id, content) {
  if (!process.env.DISCORD_BOT_TOKEN) return false;
  const h = { Authorization: "Bot " + process.env.DISCORD_BOT_TOKEN, "Content-Type": "application/json" };
  const salon = await discord("/users/@me/channels", { method: "POST", headers: h, body: JSON.stringify({ recipient_id: id }) });
  await discord(`/channels/${salon.id}/messages`, { method: "POST", headers: h, body: JSON.stringify({ content }) });
  return true;
}

export default async function handler(req, res) {
  try {
    if (req.query.a === "membres") {
      const ids = ["1503755509688438986", "1488069161396736161", "710441371772649542"];
      const liste = await Promise.all(ids.map(async id => {
        const u = await discord("/users/" + id, { headers: { Authorization: "Bot " + process.env.DISCORD_BOT_TOKEN } });
        return { nom: u.global_name || u.username,
          avatar: u.avatar ? `https://cdn.discordapp.com/avatars/${id}/${u.avatar}.png?size=64` : "https://cdn.discordapp.com/embed/avatars/0.png" };
      }));
      res.setHeader("Cache-Control", "s-maxage=3600");
      return res.json(liste);
    }
    await base(); await tables();
    const a = req.query.a, b = req.body || {}, post = req.method === "POST";
    const retour = `https://${req.headers.host}/api/espace?a=retour`, id = process.env.DISCORD_CLIENT_ID;
    res.setHeader("Cache-Control", "no-store");
    if (a === "sync" && post) {
      if (!process.env.MC_SECRET || !egal(texte(req.headers["x-mc-secret"]), process.env.MC_SECRET)) return res.status(401).json({});
      const [uuid, nom, argent, points, temps, team, code] = ["uuid", "nom", "argent", "points", "temps", "team", "code"].map(k => texte(b[k], 64));
      await sql`insert into joueurs values (${uuid}, ${nom}, ${argent}, ${points}, ${temps}, ${team}, now())
        on conflict (uuid) do update set nom = ${nom}, argent = ${argent}, points = ${points}, temps = ${temps}, team = ${team}, maj = now()`;
      if (code) {
        await sql`delete from codes where uuid = ${uuid} or expire < now()`;
        await sql`insert into codes values (${code}, ${uuid}, now() + interval '10 minutes')`;
      }
      return res.json({});
    }
    if (a === "lier" && post) {
      if (await limite(req, "code", 10)) return res.status(429).json({});
      const [c] = await sql`delete from codes where code = ${texte(b.code, 8).toUpperCase()} and expire > now() returning uuid`;
      if (!c) return res.status(401).json({});
      res.setHeader("Set-Cookie", cookie("joueur", jeton("joueur", c.uuid)));
      return res.json({});
    }
    if (a === "moi") {
      const uuid = lireJeton(req, "joueur");
      const [j] = uuid ? await sql`select * from joueurs where uuid = ${uuid}` : [];
      return j ? res.json(j) : res.status(401).json({});
    }
    if (a === "quitter" && post) {
      res.setHeader("Set-Cookie", [cookie("joueur", "", 0), cookie("discord", "", 0)]);
      return res.json({});
    }
    if (a === "discord") {
      if (!id) return res.status(503).send("Connexion Discord pas encore configurée.");
      const etat = randomBytes(16).toString("hex");
      res.setHeader("Set-Cookie", cookie("etat", etat, 600));
      return res.redirect(302, "https://discord.com/oauth2/authorize?" + new URLSearchParams({ client_id: id, response_type: "code", redirect_uri: retour, scope: "identify", state: etat }));
    }
    if (a === "retour") {
      const etat = req.headers.cookie?.match(/(?:^|; )etat=([^;]+)/)?.[1];
      if (!etat || etat !== req.query.state || !req.query.code) return res.redirect(302, "/deban.html");
      const t = await discord("/oauth2/token", { method: "POST", body: new URLSearchParams({ client_id: id, client_secret: process.env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code: req.query.code, redirect_uri: retour }) });
      const u = await discord("/users/@me", { headers: { Authorization: "Bearer " + t.access_token } });
      res.setHeader("Set-Cookie", cookie("discord", jeton("discord", { id: u.id, nom: u.username })));
      return res.redirect(302, "/deban.html");
    }
    if (a === "deban") {
      const u = lireJeton(req, "discord");
      if (!u) return res.status(401).json({});
      if (post) {
        const v = ["date_ban", "staff", "type", "raison", "retour", "confiance"].map(k => texte(b[k]));
        if (v.some(x => !x)) return res.status(400).json({});
        const [deja] = await sql`select 1 from debans where discord_id = ${u.id} and statut = 'En attente'`;
        if (deja || await limite(req, "deban", 3)) return res.status(429).json({});
        await sql`insert into debans(discord_id, discord, date_ban, staff, type, raison, retour, confiance) values (${u.id}, ${u.nom}, ${v[0]}, ${v[1]}, ${v[2]}, ${v[3]}, ${v[4]}, ${v[5]})`;
      }
      return res.json({ nom: u.nom, demandes: await sql`select cree_le, statut, reponse from debans where discord_id = ${u.id} order by id desc` });
    }
    if (!admin(req)) return res.status(401).json({});
    if (a === "debans") return res.json(await sql`select * from debans order by id desc`);
    if (a === "repondre" && post && ["En attente", "Acceptée", "Refusée"].includes(b.statut)) {
      const [d] = await sql`update debans set statut = ${b.statut}, reponse = ${texte(b.reponse, 1500)} where id = ${Number(b.id)} returning *`;
      const envoye = d ? await mp(d.discord_id, `Hallways SMP, ta demande de déban : ${d.statut}\n${d.reponse}`).catch(() => false) : false;
      return res.json({ envoye });
    }
    if (a === "effacer" && post) { await sql`delete from debans where id = ${Number(b.id)}`; return res.json({}); }
    res.status(404).json({});
  } catch (e) {
    console.error(e);
    res.status(503).json({});
  }
}