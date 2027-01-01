const IP="91.197.6.16:26147", DISCORD="https://discord.gg/cmh3sZFDpM";
const msg=document.getElementById("message");
let attente;
function dire(t){msg.textContent=t;clearTimeout(attente);attente=setTimeout(()=>msg.textContent="",3000)}
document.querySelectorAll(".ip").forEach(b=>b.onclick=async()=>{
  try{await navigator.clipboard.writeText(IP);dire("IP copiée : "+IP)}catch{dire("IP : "+IP)}});
document.querySelectorAll(".etape").forEach(e=>e.onclick=e.onfocus=()=>
  document.querySelectorAll(".etape").forEach(x=>x.classList.toggle("actif",x===e)));
document.querySelectorAll(".postuler").forEach(b=>b.onclick=()=>DISCORD?location.href=DISCORD:dire("Les candidatures ouvrent bientôt sur Discord."));
if(DISCORD)document.querySelectorAll(".discord").forEach(p=>p.innerHTML=`<a href="${DISCORD}">Rejoindre le Discord</a>`);
const s=document.getElementById("statut");
if(s)fetch("https://api.mcsrvstat.us/3/"+IP).then(r=>r.json()).then(d=>s.textContent=d.online?`En ligne : ${d.players.online} / ${d.players.max} joueurs`:"Serveur hors ligne pour le moment").catch(()=>s.textContent="Statut indisponible");
if(s)setInterval(()=>fetch("https://api.mcsrvstat.us/3/"+IP).then(r=>r.json()).then(d=>s.textContent=d.online?`En ligne : ${d.players.online} / ${d.players.max} joueurs`:"Serveur hors ligne pour le moment").catch(()=>{}),60000);
const co=document.querySelector(".connexion");
if(co)fetch("/api/espace?a=session").then(r=>r.json()).then(u=>{if(!u.nom)return;
 co.href="mon-espace.html";co.textContent="";const i=document.createElement("img");i.src=u.avatar;i.alt="";co.append(i,u.nom);co.classList.add("profil")}).catch(()=>{});
