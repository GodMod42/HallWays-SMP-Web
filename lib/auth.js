import { createHash, createHmac, timingSafeEqual } from "node:crypto";
export const ROLE_ADMIN = "1588602134105169920";
const cle = () => process.env.DISCORD_CLIENT_SECRET || "";
const signe = x => createHmac("sha256", cle()).update(x).digest("hex");
export const egal = (a, b) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
export const cookie = (nom, v, age = 604800) => `${nom}=${v}; Max-Age=${age}; Path=/api; HttpOnly; Secure; SameSite=Lax`;
export const jeton = u => { const c = Buffer.from(JSON.stringify({ ...u, exp: Date.now() + 7 * 864e5 })).toString("base64url"); return `${c}.${signe(c)}`; };
export function session(req) {
  const [c, s] = (req.headers.cookie?.match(/(?:^|; )discord=([^;]+)/)?.[1] || "").split(".");
  if (!cle() || !c || !egal(s || "", signe(c))) return null;
  const u = JSON.parse(Buffer.from(c, "base64url"));
  return u.exp > Date.now() ? u : null;
}
export async function discord(chemin, options) {
  const r = await fetch("https://discord.com/api/v10" + chemin, options);
  if (!r.ok) throw new Error("Discord " + r.status);
  return r.json();
}
export const bot = () => ({ Authorization: "Bot " + process.env.DISCORD_BOT_TOKEN, "Content-Type": "application/json" });
let serveur;
export async function admin(req) {
  const u = session(req);
  if (!u) return false;
  try {
    serveur ??= process.env.DISCORD_GUILD_ID || (await discord("/invites/cmh3sZFDpM")).guild.id;
    const m = await discord(`/guilds/${serveur}/members/${u.id}`, { headers: bot() });
    return m.roles.includes(ROLE_ADMIN);
  } catch (e) { console.error(e.message); return false; }
}
export async function forum(url, titre, contenu) {
  if (!url) return;
  await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ thread_name: titre.slice(0, 100), content: contenu.slice(0, 2000), allowed_mentions: { parse: [] } }) }).catch(e => console.error(e.message));
}
