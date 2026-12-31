async function api(a, corps) {
  const r = await fetch("/api/data?a=" + a, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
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
    el("h3", a.titre, c); el("p", "Lire l’article", c);
  });
}
async function graphe(id, heures) {
  const zone = $(id);
  if (!zone) return;
  const data = (await api("stats").catch(() => ({})))[heures === 24 ? "g24" : "g7"];
  if (!data || data.length < 2) return void (zone.textContent = "Les données arrivent bientôt.");
  const debut = Date.now() - heures * 36e5, max = Math.max(5, ...data.map(d => d.joueurs));
  const pts = data.map(d => `${(Date.parse(d.moment) - debut) / (heures * 36e5) * 600},${150 - d.joueurs / max * 140}`).join(" ");
  zone.innerHTML = `<svg viewBox="0 0 600 155" width="100%"><path d="M0 150H600M0 10H600" stroke="#333"/><polyline points="${pts}" fill="none" stroke="#a446f0" stroke-width="3"/></svg>`;
  el("small", `Maximum de l’échelle : ${max} joueurs · dernières ${heures === 24 ? "24 heures" : "7 journées"}`, zone);
}
actus();
graphe("#g24", 24);
graphe("#g7", 168);
