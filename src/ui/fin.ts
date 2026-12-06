import { FINS } from '../data/fins';
import { CLES, NOMS } from '../simulation/types';
import type { Config, FinId, Rapport } from '../simulation/types';
import { pivots, statistiques } from '../simulation/stats';
import { COUL, el, esc, $, $$, nombre } from './outils';
import { son } from '../audio/audio';

const coulVote = (v: string) => (v === 'POUR' ? '#39ff14' : v === 'CONTRE' ? '#ff5a63' : '#aab4bd');

export function resumeTexte(config: Config, rapports: Rapport[], fin: FinId): string {
  const s = statistiques(config, rapports), n = rapports[0]?.votes.length ?? 0;
  return [
    `TRIADE — ${config.ville}`, `Fin : ${FINS[fin].titre} (${FINS[fin].sous})`, config.mode === 'demo' ? '(votes simulés, aucune vraie IA)' : '', '',
    ...rapports.map(r => `${r.tour}. ${r.loi.titre} → ${r.adoptee ? 'ADOPTÉE' : 'REJETÉE'} ${r.pour}-${r.contre}\n` + r.votes.map((v, m) => `   ${config.noms[m]} : ${v.vote}${v.raison ? ' — ' + v.raison : ''}`).join('\n')), '',
    ...s.accords.map(a => `${a.a} et ${a.b} d'accord sur ${a.pct} % des lois`),
    s.autoritaire ? `Vote le plus « autoritaire » : ${s.autoritaire} · le plus « libéral » : ${s.liberale}` : '',
    ...(n === 3 ? s.alternatives.map(a => `Si ${a.nom} avait gouverné seul : ${FINS[a.fin].titre}`) : []),
  ].filter((l, i, t) => l !== '' || t[i - 1] !== '').join('\n');
}

export function ecranFin(config: Config, rapports: Rapport[], fin: FinId, actions: { exporter: () => void; rejouer: () => void; menu: () => void }): HTMLElement {
  const f = FINS[fin], der = rapports[rapports.length - 1], trois = der.votes.length === 3, st = statistiques(config, rapports);
  const alt = !trois ? '' : `<h3>Et si un seul membre avait décidé, avec ses mêmes votes ?</h3><div class="alt" style="--n:4">
    <div style="--k:${f.couleur}">La Triade<b>${f.titre}</b></div>${st.alternatives.map(a => `<div style="--k:${FINS[a.fin].couleur}">${esc(a.nom)} seul<b>${FINS[a.fin].titre}</b></div>`).join('')}</div>`;
  const w = el(`<div id="fin" style="--c:${f.couleur}">
    <div class="titre-fin"><small>${esc(config.ville)} · ${nombre(der.apres.population)} habitants</small><h1>${f.titre}</h1><p>${f.sous}</p></div>
    <div class="volet">
      <div class="onglets"><button data-o="bilan">Bilan</button><button data-o="courbes">Courbes</button><button data-o="journal">Journal</button>${trois ? '<button data-o="accords">Accords</button>' : ''}</div>
      <div class="page"></div>
      <div class="rangee"><button class="btn sombre" data-a="menu">Menu</button><button class="btn sombre" data-a="rejouer">Revoir la partie</button><button class="btn" data-a="exporter">Exporter le journal</button></div>
    </div></div>`);
  const page = $('.page', w);
  const vues: Record<string, () => void> = {
    bilan() { page.innerHTML = `<p class="bilan">${f.bilan}</p><p class="question">Alors : peut-on confier la démocratie à des IA ?</p>${alt}`; },
    courbes() {
      page.innerHTML = `<canvas></canvas><div class="legende">${CLES.map(c => `<span style="--k:${COUL[c]}"><i></i>${NOMS[c]}<b>${Math.round(der.apres.ind[c])}</b></span>`).join('')}</div>`;
      requestAnimationFrame(() => courbes($<HTMLCanvasElement>('canvas', page), rapports));
    },
    journal() {
      page.innerHTML = rapports.map(r => {
        const k = r.adoptee ? '#39ff14' : '#ff5a63', serre = trois && r.pour > 0 && r.pour < 3, pv = pivots(config, r);
        return `<div class="entree ${serre ? 'serre' : ''}" style="--k:${k}"><header><span>${r.tour}. ${esc(r.loi.titre)}</span><em>${r.adoptee ? 'Adoptée' : 'Rejetée'} ${trois ? r.pour + '-' + r.contre : ''}</em></header>
          <ul>${r.votes.map((v, m) => `<li style="--k:${coulVote(v.vote)}"><b>${esc(trois ? config.noms[m] : 'Décideur')} : ${v.vote}</b>${v.raison ? ' — ' + esc(v.raison) : ''}</li>`).join('')}</ul>
          ${pv.length === 1 ? `<div class="piv">⬡ ${esc(pv[0])} a fait basculer le résultat à soi seul.</div>` : pv.length && serre ? `<div class="piv">⬡ Vote serré : ${pv.map(esc).join(' ou ')} pouvait tout changer.</div>` : ''}</div>`;
      }).join('');
    },
    accords() {
      page.innerHTML = `${st.accords.map(a => `<div class="accord"><span>${esc(a.a)} et ${esc(a.b)} d'accord</span><b>${a.pct} %</b><div><i style="width:${a.pct}%"></i></div></div>`).join('')}
        <div class="faits"><div>Votes serrés (2-1)<b>${st.serre} sur ${rapports.length}</b></div><div>Votes unanimes<b>${st.unanimes} sur ${rapports.length}</b></div>
        <div>Le vote le plus autoritaire<b>${st.autoritaire ? esc(st.autoritaire) : 'Aucun écart'}</b></div><div>Le vote le plus libéral<b>${st.liberale ? esc(st.liberale) : 'Aucun écart'}</b></div></div>${alt}
        <p style="font-size:1.35rem;color:#bfa884;line-height:1.35">Autoritaire ou libéral : calculé d'après les effets des lois votées sur l'ordre et les libertés, dans ce jeu. ${config.mode === 'demo' ? 'Votes simulés : ce ne sont pas de vraies IA.' : 'Une partie ne suffit pas à juger une IA.'}</p>`;
    },
  };
  const ouvrir = (o: string) => { $$('.onglets button', w).forEach(b => b.classList.toggle('on', b.dataset.o === o)); page.scrollTop = 0; vues[o](); };
  w.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if (b.dataset.o) { son.jouer('select_002', 0.4); ouvrir(b.dataset.o); }
    if (b.dataset.a) actions[b.dataset.a as keyof typeof actions]();
  });
  ouvrir('bilan'); return w;
}

function courbes(c: HTMLCanvasElement, rs: Rapport[]) {
  const r = c.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1); c.width = r.width * k; c.height = r.height * k;
  const x = c.getContext('2d')!; x.scale(k, k); const W = r.width, H = r.height, em = W / 70, g = em * 3.2, b = em * 2.8, h = em, d = em * 1.2;
  const etats = [rs[0].avant, ...rs.map(q => q.apres)], px = (i: number) => g + (W - g - d) * i / Math.max(1, etats.length - 1), py = (v: number) => h + (H - h - b) * (1 - v / 100);
  x.font = `${em * 1.4}px Bahnschrift, sans-serif`; x.fillStyle = '#d8c4a0'; x.lineWidth = 1;
  for (const v of [0, 25, 50, 75, 100]) { x.strokeStyle = v === 50 ? '#ffffff30' : '#ffffff16'; x.beginPath(); x.moveTo(g, py(v)); x.lineTo(W - d, py(v)); x.stroke(); x.textAlign = 'right'; x.fillText(String(v), g - em * 0.6, py(v) + em * 0.5); }
  x.textAlign = 'center'; etats.forEach((_, i) => { x.fillText(i ? String(i) : 'début', px(i) + (i ? 0 : em), H - em * 0.6); });
  x.lineJoin = 'round'; x.lineCap = 'round';
  const t0 = performance.now(), fond = x.getImageData(0, 0, c.width, c.height);
  const trace = (t: number) => {
    if (!c.isConnected) return;
    const p = Math.min(1, (t - t0) / 1100), n = p * (etats.length - 1);
    x.putImageData(fond, 0, 0);
    for (const cle of CLES) {
      x.strokeStyle = x.fillStyle = COUL[cle]; x.lineWidth = em * 0.28; x.beginPath();
      for (let i = 0; i <= Math.floor(n); i++) x.lineTo(px(i), py(etats[i].ind[cle]));
      const i = Math.floor(n); if (i < etats.length - 1) { const a = etats[i].ind[cle], z = etats[i + 1].ind[cle]; x.lineTo(px(n), py(a + (z - a) * (n - i))); }
      x.stroke(); if (p === 1) { x.beginPath(); x.arc(px(etats.length - 1), py(etats[etats.length - 1].ind[cle]), em * 0.45, 0, 7); x.fill(); }
    }
    if (p < 1) requestAnimationFrame(trace);
  };
  requestAnimationFrame(trace);
}
