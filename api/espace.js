import { randomBytes } from "node:crypto";
import { sql, base, limite, texte } from "./data.js";
import { egal, cookie, jeton, session, discord, bot, admin, forum } from "../lib/auth.js";
let pret;
const tables = () => pret ??= (async () => {
  await sql`create table if not exists joueurs(uuid text primary key, nom text, argent text, points text, temps text, team text, maj timestamptz)`;
  await sql`alter table joueurs add column if not exists inventaire text`;
  await sql`create table if not exists codes(code text primary key, uuid text, expire timestamptz)`;
  await sql`create table if not exists liens(discord_id text primary key, uuid text)`;
  await sql`create table if not exists debans(id serial primary key, cree_le timestamptz default now(), discord_id text, discord text, date_ban text, staff text, type text, raison text, retour text, confiance text, statut text default 'En attente', reponse text)`;
  await sql`create table if not exists messages(id serial primary key, deban_id int, auteur text, texte text, cree_le timestamptz default now())`;
})().catch(e => { pret = null; throw e; });
const avatar = (id, h) => h ? `https://cdn.discordapp.com/avatars/${id}/${h}.png?size=64` : "https://cdn.discordapp.com/embed/avatars/0.png";
async function mp(id, content) {
  if (!process.env.DISCORD_BOT_TOKEN) return;
  try {
    const salon = await discord("/users/@me/channels", { method: "POST", headers: bot(), body: JSON.stringify({ recipient_id: id }) });
    await discord(`/channels/${salon.id}/messages`, { method: "POST", headers: bot(), body: JSON.stringify({ content: content.slice(0, 2000) }) });
  } catch (e) { console.error(e.message); }
}
const avecMessages = async debans => {
  const m = await sql`select * from messages where deban_id = any(${debans.map(d => d.id)}) order by id`;
  return debans.map(d => ({ ...d, messages: m.filter(x => x.deban_id === d.id) }));
};

export default async function handler(req, res) {
  try {
    const a = req.query.a, b = req.body || {}, post = req.method === "POST";
    res.setHeader("Cache-Control", "no-store");
    if (a === "membres") {
      const ids = ["1503755509688438986", "1488069161396736161", "710441371772649542"];
      const liste = await Promise.all(ids.map(id => discord("/users/" + id, { headers: bot() })
        .then(u => ({ nom: u.global_name || u.username, avatar: avatar(id, u.avatar) })).catch(() => null)));
      res.setHeader("Cache-Control", "s-maxage=3600");
      return res.json(liste.filter(Boolean));
    }
    const client = process.env.DISCORD_CLIENT_ID, retour = `https://${req.headers.host}/api/espace?a=retour`;
    if (a === "discord") {
      if (!client) return res.status(503).send("Connexion Discord pas encore configurée.");
      const etat = randomBytes(16).toString("hex") + (req.query.vers === "deban" ? ".deban" : ".mon-espace");
      res.setHeader("Set-Cookie", cookie("etat", etat, 600));
      return res.redirect(302, "https://discord.com/oauth2/authorize?" + new URLSearchParams({ client_id: client, response_type: "code", redirect_uri: retour, scope: "identify", state: etat }));
    }
    if (a === "retour") {
      const etat = req.headers.cookie?.match(/(?:^|; )etat=([^;]+)/)?.[1];
      if (!etat || etat !== req.query.state || !req.query.code) return res.redirect(302, "/index.html");
      const t = await discord("/oauth2/token", { method: "POST", body: new URLSearchParams({ client_id: client, client_secret: process.env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code: req.query.code, redirect_uri: retour }) });
      const u = await discord("/users/@me", { headers: { Authorization: "Bearer " + t.access_token } });
      res.setHeader("Set-Cookie", cookie("discord", jeton({ id: u.id, nom: u.global_name || u.username, avatar: avatar(u.id, u.avatar) })));
      return res.redirect(302, etat.endsWith(".deban") ? "/deban.html" : "/mon-espace.html");
    }
    if (a === "quitter" && post) {
      res.setHeader("Set-Cookie", cookie("discord", "", 0));
      return res.json({});
    }
    const u = session(req);
    if (a === "session") return res.json(u ? { nom: u.nom, avatar: u.avatar } : {});
    await base(); await tables();
    if (a === "sync" && post) {
      if (!process.env.MC_SECRET || !egal(texte(req.headers["x-mc-secret"]), process.env.MC_SECRET)) return res.status(401).json({});
      const [uuid, nom, argent, points, temps, team, code] = ["uuid", "nom", "argent", "points", "temps", "team", "code"].map(k => texte(b[k], 64));
      const inv = texte(b.inventaire, 4000);
      await sql`insert into joueurs(uuid, nom, argent, points, temps, team, inventaire, maj) values (${uuid}, ${nom}, ${argent}, ${points}, ${temps}, ${team}, ${inv}, now())
        on conflict (uuid) do update set nom = ${nom}, argent = ${argent}, points = ${points}, temps = ${temps}, team = ${team}, inventaire = ${inv}, maj = now()`;
      if (code) {
        await sql`delete from codes where uuid = ${uuid} or expire < now()`;
        await sql`insert into codes values (${code}, ${uuid}, now() + interval '10 minutes')`;
      }
      return res.json({});
    }
    if (!u) return res.status(401).json({});
    if (a === "lier" && post) {
      if (await limite(req, "code", 10)) return res.status(429).json({});
      const [c] = await sql`delete from codes where code = ${texte(b.code, 8).toUpperCase()} and expire > now() returning uuid`;
      if (!c) return res.status(400).json({});
      await sql`insert into liens values (${u.id}, ${c.uuid}) on conflict (discord_id) do update set uuid = ${c.uuid}`;
      return res.json({});
    }
    const mes = () => sql`select * from debans where discord_id = ${u.id} order by id desc`.then(avecMessages);
    if (a === "moi") {
      const [joueur] = await sql`select j.* from joueurs j join liens l on l.uuid = j.uuid where l.discord_id = ${u.id}`;
      const candidatures = await sql`select cree_le, poste, statut from candidatures where discord_id = ${u.id} order by id desc`;
      return res.json({ nom: u.nom, avatar: u.avatar, admin: await admin(req), joueur: joueur || null, candidatures, debans: await mes() });
    }
    if (a === "deban") {
      if (post) {
        const v = ["date_ban", "staff", "type", "raison", "retour", "confiance"].map(k => texte(b[k], 1000));
        if (v.some(x => !x)) return res.status(400).json({});
        const [deja] = await sql`select 1 from debans where discord_id = ${u.id} and statut = 'En attente'`;
        if (deja || await limite(req, "deban", 3)) return res.status(429).json({});
        await sql`insert into debans(discord_id, discord, date_ban, staff, type, raison, retour, confiance) values (${u.id}, ${u.nom}, ${v[0]}, ${v[1]}, ${v[2]}, ${v[3]}, ${v[4]}, ${v[5]})`;
        await forum(process.env.DISCORD_WEBHOOK_DEBAN, `Déban · ${u.nom}`,
          `<@${u.id}>\n**Date du ban :** ${v[0]}\n**Staff :** ${v[1]}\n**Type :** ${v[2]}\n**Raison :** ${v[3].slice(0, 500)}\n**Retour :** ${v[4].slice(0, 500)}\n**Confiance :** ${v[5].slice(0, 500)}\nRépondre : https://${req.headers.host}/admin.html`);
      }
      return res.json({ nom: u.nom, demandes: await mes() });
    }
    if (a === "message" && post && texte(b.texte)) {
      const staff = b.staff === true && await admin(req);
      const [d] = await sql`select * from debans where id = ${Number(b.id)}`;
      if (!d || (!staff && (d.discord_id !== u.id || d.statut !== "En attente"))) return res.status(403).json({});
      if (!staff && await limite(req, "message", 20)) return res.status(429).json({});
      await sql`insert into messages(deban_id, auteur, texte) values (${d.id}, ${staff ? "Staff" : u.nom}, ${texte(b.texte, 1500)})`;
      if (staff) await mp(d.discord_id, `Hallways SMP, message du staff sur ta demande de déban :\n${texte(b.texte, 1500)}`);
      return res.json({});
    }
    if (!(await admin(req))) return res.status(403).json({});
    if (a === "debans") return res.json(await sql`select * from debans order by id desc`.then(avecMessages));
    if (a === "repondre" && post && ["En attente", "Acceptée", "Refusée"].includes(b.statut)) {
      const [d] = await sql`update debans set statut = ${b.statut} where id = ${Number(b.id)} returning *`;
      if (d) await mp(d.discord_id, `Hallways SMP, ta demande de déban : ${d.statut}`);
      return res.json({});
    }
    if (a === "effacer" && post) {
      await sql`delete from messages where deban_id = ${Number(b.id)}`;
      await sql`delete from debans where id = ${Number(b.id)}`;
      return res.json({});
    }
    res.status(404).json({});
  } catch (e) {
    console.error(e);
    res.status(503).json({});
  }
}
