import { neon } from "@neondatabase/serverless";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
export let sql;
let pret;
export async function base() {
  sql ??= neon(process.env.DATABASE_URL || process.env.POSTGRES_URL);
  pret ??= Promise.all([
    sql`create table if not exists articles(id serial primary key, cree_le timestamptz default now(), titre text, contenu text)`,
    sql`create table if not exists candidatures(id serial primary key, cree_le timestamptz default now(), poste text, pseudo text, discord text, age int, disponibilites text, experience text, motivations text, lien text)`,
    sql`create table if not exists releves(moment timestamptz default now(), joueurs int)`,
    sql`create table if not exists essais(ip text, type text, moment timestamptz default now())`
  ])
    .then(() => sql`alter table candidatures add column if not exists nom text, add column if not exists prenom text, add column if not exists email text, add column if not exists telephone text, add column if not exists cv text`)
    .then(() => sql`alter table articles add column if not exists image text`)
    .then(() => sql`alter table candidatures add column if not exists statut text default 'En attente'`)
    .catch(e => { pret = null; throw e; });
  await pret;
}
const mdp = () => process.env.ADMIN_PASSWORD || "";
export const signe = x => createHmac("sha256", mdp()).update(x).digest("hex");
export const egal = (a, b) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
export function admin(req) {
  const [exp, s] = (req.headers.cookie?.match(/session=([^;]+)/)?.[1] || "").split(".");
  return mdp() !== "" && Number(exp) > Date.now() && egal(s || "", signe(exp));
}
export async function limite(req, type, max) {
  const ip = req.headers["x-real-ip"] || "?";
  await sql`delete from essais where moment < now() - interval '1 hour'`;
  await sql`insert into essais(ip, type) values (${ip}, ${type})`;
  const [{ n }] = await sql`select count(*)::int n from essais where ip = ${ip} and type = ${type}`;
  return n > max;
}
const cookie = (res, v, age) => res.setHeader("Set-Cookie", `session=${v}; Max-Age=${age}; Path=/api; HttpOnly; Secure; SameSite=Strict`);
export const texte = (v, max = 2000) => typeof v === "string" ? v.trim().slice(0, max) : "";

async function relever() {
  const [r] = await sql`select 1 from releves where moment > now() - interval '10 minutes' limit 1`;
  if (r) return;
  const rep = await fetch("https://api.mcsrvstat.us/3/91.197.6.16:26147", { headers: { "User-Agent": "HallwaysSMP" } });
  if (!rep.ok) return;
  const d = await rep.json();
  await sql`insert into releves(joueurs) values (${d.players?.online || 0})`;
  await sql`delete from releves where moment < now() - interval '8 days'`;
}

export default async function handler(req, res) {
  try {
    await base();
    const a = req.query.a, b = req.body || {}, post = req.method === "POST";
    res.setHeader("Cache-Control", "no-store");
    if (a === "stats") {
      await relever().catch(() => {});
      const g24 = await sql`select moment, joueurs from releves where moment > now() - interval '24 hours' order by moment`;
      const g7 = await sql`select to_timestamp(floor(extract(epoch from moment)/3600)*3600) moment, max(joueurs) joueurs from releves where moment > now() - interval '7 days' group by 1 order by 1`;
      return res.json({ g24, g7 });
    }
    if (a === "articles") return res.json(await sql`select id, cree_le, titre, contenu, image is not null as image from articles order by id desc limit 30`);
    if (a === "lire" || a === "image") {
      const [x] = await sql`select * from articles where id = ${Number(req.query.id) || 0}`;
      if (!x || (a === "image" && !x.image)) return res.status(404).json({});
      if (a === "lire") return res.json({ ...x, image: !!x.image });
      res.setHeader("Content-Type", "image/jpeg");
      return res.send(Buffer.from(x.image, "base64"));
    }
    if (a === "postuler" && post) {
      const c = ["poste", "pseudo", "discord", "disponibilites", "experience", "motivations"].map(k => texte(b[k]));
      const age = Number(b.age);
      if (c.some(v => !v) || !Number.isInteger(age) || age < 13 || age > 99) return res.status(400).json({});
      const nom = texte(b.nom, 80), prenom = texte(b.prenom, 80), email = texte(b.email, 150), cv = typeof b.cv === "string" ? b.cv : "";
      if (!nom || !prenom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || b.accord !== "on") return res.status(400).json({});
      if (cv && (cv.length > 2800000 || !cv.startsWith("JVBERi"))) return res.status(400).json({});
      if (await limite(req, "candidature", 5)) return res.status(429).json({});
      await sql`insert into candidatures(poste, pseudo, discord, disponibilites, experience, motivations, age, lien, nom, prenom, email, telephone, cv) values (${c[0]}, ${c[1]}, ${c[2]}, ${c[3]}, ${c[4]}, ${c[5]}, ${age}, ${texte(b.lien, 200)}, ${nom}, ${prenom}, ${email}, ${texte(b.telephone, 30)}, ${cv})`;
      await sql`delete from candidatures where cree_le < now() - interval '6 months'`;
      return res.json({});
    }
    if (a === "login" && post) {
      if (await limite(req, "login", 8)) return res.status(429).json({});
      if (!mdp() || !egal(texte(b.password, 200), mdp())) return res.status(401).json({});
      const exp = String(Date.now() + 864e5);
      cookie(res, `${exp}.${signe(exp)}`, 86400);
      return res.json({});
    }
    if (!admin(req)) return res.status(401).json({});
    if (a === "logout") { cookie(res, "", 0); return res.json({}); }
    if (a === "cv") {
      const [c] = await sql`select cv from candidatures where id = ${Number(req.query.id)}`;
      if (!c?.cv) return res.status(404).json({});
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="cv-${Number(req.query.id)}.pdf"`);
      return res.send(Buffer.from(c.cv, "base64"));
    }
    if (a === "admin") await sql`delete from candidatures where cree_le < now() - interval '6 months'`;
    if (a === "admin") return res.json({
      articles: await sql`select id, cree_le, titre, contenu from articles order by id desc`,
      candidatures: await sql`select id, cree_le, poste, prenom, nom, email, telephone, pseudo, discord, age, disponibilites, experience, motivations, lien, statut, coalesce(cv, '') <> '' as a_un_cv from candidatures order by id desc` });
    if (a === "article" && post && texte(b.titre) && texte(b.contenu)) {
      const image = typeof b.image === "string" && b.image.startsWith("/9j/") && b.image.length < 2800000 ? b.image : null;
      await sql`insert into articles(titre, contenu, image) values (${texte(b.titre, 150)}, ${texte(b.contenu, 10000)}, ${image})`;
      return res.json({});
    }
    if (a === "statut" && post && ["En attente", "Acceptée", "Refusée"].includes(b.statut)) {
      await sql`update candidatures set statut = ${b.statut} where id = ${Number(b.id)}`;
      return res.json({});
    }
    if (a === "modifier" && post && texte(b.titre) && texte(b.contenu)) {
      const image = typeof b.image === "string" && b.image.startsWith("/9j/") && b.image.length < 2800000 ? b.image : null;
      await sql`update articles set titre = ${texte(b.titre, 150)}, contenu = ${texte(b.contenu, 10000)}, image = coalesce(${image}, image) where id = ${Number(b.id)}`;
      return res.json({});
    }
    if (a === "supprimer" && post) {
      if (b.type === "articles") await sql`delete from articles where id = ${Number(b.id)}`;
      else await sql`delete from candidatures where id = ${Number(b.id)}`;
      return res.json({});
    }
    res.status(404).json({});
  } catch (e) {
    console.error(e);
    res.status(503).json({});
  }
}
