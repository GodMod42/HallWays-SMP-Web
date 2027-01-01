async function api(a, corps, f = "data") {
  const r = await fetch(`/api/${f}?a=` + a, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  if (!r.ok) throw r.status;
  return r.json();
}
const $ = s => document.querySelector(s);
const el = (t, texte, parent) => { const e = document.createElement(t); e.textContent = texte; parent?.append(e); return e; };

function vignette(a, parent) {
  const v = el("div", "", parent); v.className = "vignette";
  const img = el("img", "", v); img.alt = "";
  img.src = a.image ? "/api/data?a=image&id=" + a.id : "logo-fixe.png";
  if (!a.image) v.classList.add("defaut");
}
async function actus() {
  if (!$("#actus")) return;
  const data = await api("articles").catch(() => []);
  if (!data.length) return el("p", "Aucun article pour le moment.", $("#actus"));
  data.forEach(a => {
    const c = el("a", "", $("#actus")); c.className = "article"; c.href = "article.html?id=" + a.id;
    vignette(a, c);
    el("h3", a.titre, c); el("p", "Lire l’article →", c);
  });
}

const heure = d => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const jour = d => new Date(d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
function courbe(zone, data, heures) {
  zone.replaceChildren();
  if (data.length < 2) return el("p", "Les données arrivent bientôt.", zone);
  const L = zone.clientWidth || 900, H = 300, g = 36, fin = Date.now(), debut = fin - heures * 36e5;
  const max = Math.ceil(Math.max(4, ...data.map(d => d.joueurs)) / 4) * 4;
  const x = d => g + Math.max(0, (Date.parse(d.moment) - debut) / (fin - debut)) * (L - g);
  const y = n => H - 24 - n / max * (H - 36);
  const legende = t => heures === 24 ? heure(t) : new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  let s = "";
  for (let i = 0; i <= 4; i++) s += `<line x1="${g}" x2="${L}" y1="${y(max * i / 4)}" y2="${y(max * i / 4)}"/><text x="0" y="${y(max * i / 4) + 4}">${max * i / 4}</text>`;
  const n = L < 500 ? 3 : 6;
  for (let i = 0; i < n; i++) s += `<text x="${g + (L - g) * i / n}" y="${H - 4}">${legende(debut + (fin - debut) * i / n)}</text>`;
  const pts = data.map(d => `${x(d).toFixed(1)},${y(d.joueurs).toFixed(1)}`).join(" L");
  zone.innerHTML = `<svg viewBox="0 0 ${L} ${H}" width="100%"><defs><linearGradient id="aire" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#a855f7" stop-opacity=".35"/><stop offset="1" stop-color="#a855f7" stop-opacity="0"/></linearGradient></defs>${s}
<path fill="url(#aire)" d="M${x(data[0])},${y(0)} L${pts} L${x(data.at(-1))},${y(0)}Z"/><path class="trait" d="M${pts}"/><line class="repere" y1="12" y2="${y(0)}"/><circle r="5"/></svg>`;
  const bulle = el("div", "", zone); bulle.className = "bulle";
  const svg = zone.querySelector("svg"), rep = svg.querySelector(".repere"), rond = svg.querySelector("circle");
  svg.onpointermove = e => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * L / r.width;
    const d = data.reduce((a, b) => Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a);
    zone.classList.add("survol");
    rep.setAttribute("x1", x(d)); rep.setAttribute("x2", x(d)); rond.setAttribute("cx", x(d)); rond.setAttribute("cy", y(d.joueurs));
    bulle.textContent = `${heures === 24 ? "" : jour(d.moment) + " · "}${heure(d.moment)} · ${d.joueurs} joueur${d.joueurs > 1 ? "s" : ""}`;
    bulle.style.left = Math.min(90, Math.max(10, x(d) / L * 100)) + "%";
  };
  svg.onpointerleave = () => zone.classList.remove("survol");
}

async function statistiques() {
  const zone = $("#g24");
  if (!zone) return;
  const data = await api("stats").catch(() => ({ g24: [], g7: [] }));
  let heures = 24;
  const dessiner = () => courbe(zone, heures === 24 ? data.g24 : data.g7, heures);
  dessiner();
  addEventListener("resize", dessiner);
  document.querySelectorAll("[data-h]").forEach(b => b.onclick = () => {
    heures = +b.dataset.h;
    document.querySelectorAll("[data-h]").forEach(o => o.classList.toggle("on", o === b));
    dessiner();
  });
  if (!$("#enligne")) return;
  if (data.g24.length) {
    const pic = data.g24.reduce((a, b) => b.joueurs > a.joueurs ? b : a);
    $("#pic").textContent = pic.joueurs;
    $("#pic-date").textContent = `${jour(pic.moment)} à ${heure(pic.moment)}`;
    $("#moyenne").textContent = Math.round(data.g24.reduce((t, d) => t + d.joueurs, 0) / data.g24.length);
    const parHeure = {};
    data.g7.forEach(d => (parHeure[new Date(d.moment).getHours()] ??= []).push(d.joueurs));
    const moy = l => l.reduce((a, b) => a + b, 0) / l.length;
    const top = Object.entries(parHeure).sort((a, b) => moy(b[1]) - moy(a[1]))[0];
    if (top && moy(top[1]) > 0) $("#pointe").textContent = top[0] + "h";
  }
  const direct = () => fetch("https://api.mcsrvstat.us/3/91.197.6.16:26147").then(r => r.json()).then(d => {
    $("#enligne").textContent = d.online ? d.players.online : 0;
    $("#places").textContent = d.online ? `sur ${d.players.max} places` : "serveur hors ligne";
  }).catch(() => $("#places").textContent = "statut indisponible");
  direct(); setInterval(direct, 60000);
}
actus();
statistiques();
