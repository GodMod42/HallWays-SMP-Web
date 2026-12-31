async function api(a, corps) {
  const r = await fetch("/api/data?a=" + a, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  if (!r.ok) throw r.status;
  return r.json();
}
const $ = s => document.querySelector(s);
const el = (t, texte, parent) => { const e = document.createElement(t); e.textContent = texte; parent?.append(e); return e; };

async function actus() {
  if (!$("#actus")) return;
  const data = await api("articles").catch(() => []);
  data.forEach(a => {
    const d = el("details", "", $("#actus"));
    el("summary", a.titre + " · " + new Date(a.cree_le).toLocaleDateString("fr-FR"), d);
    el("p", a.contenu, d);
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
