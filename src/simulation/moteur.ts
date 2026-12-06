import { LOIS, PAR_ID } from '../data/lois';
import { EVENEMENTS, COMBOS } from '../data/evenements';
import { CLES } from './types';
import type { Alerte, Bulletin, Config, Effets, Ere, Etat, FinId, Ligne, Loi, Rapport } from './types';
import { melange, rng } from './rng';

export const borne = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));

export function nouvelEtat(config: Config): Etat {
  return {
    config, tour: 1,
    ind: { prosperite: 52, bonheur: 52, ordre: 52, libertes: 54, environnement: 58, confiance: 50 },
    population: 800, tresor: 50, ere: 1, adoptees: [], rejetees: [], tags: {}, visuels: [],
    programme: [], combos: [], crise: 0, immobile: 0, fin: null,
  };
}

/** Les parties courtes ont des effets plus forts pour atteindre aussi des fins tranchées. */
const echelle = (e: Etat) => 1.28 * Math.sqrt(10 / e.config.duree);

function appliquer(e: Etat, ef: Effets, k = 1) {
  for (const c of CLES) if (ef[c]) e.ind[c] = borne(e.ind[c] + ef[c]! * k);
  if (ef.tresor) e.tresor += ef.tresor;
  if (ef.population) e.population *= 1 + ef.population / 100;
}

/** Tire la loi du tour : même graine + même passé = même loi. Environ 60 % de lois IA. */
export function tirerLoi(e: Etat): Loi {
  const r = rng(melange(e.config.seed, e.tour, 17));
  const vues = new Set([...e.adoptees, ...e.rejetees]);
  const veutIA = e.tour === 1 || r() < 0.6;
  const libres = LOIS.filter(l => !vues.has(l.id)).map(l => ({ l, p: l.poids ? l.poids(e) : 1 })).filter(x => x.p > 0);
  const choix = libres.filter(x => (x.l.categorie === 'ia') === veutIA);
  const pool = choix.length ? choix : libres;
  let x = r() * pool.reduce((a, b) => a + b.p, 0);
  for (const c of pool) if ((x -= c.p) < 0) return c.l;
  return pool[pool.length - 1].l;
}

export function depouiller(config: Config, votes: Bulletin[]) {
  const n = (v: string) => votes.filter(b => b.vote === v).length;
  const pour = n('POUR'), contre = n('CONTRE'), abst = n('ABSTENTION');
  const adoptee = votes.length === 1 ? pour === 1 : config.regle === 'unanimite' ? pour === votes.length : pour >= 2;
  return { pour, contre, abst, adoptee };
}

const SEUILS: Record<2 | 3 | 4, { pop: number; pros: number }> = {
  2: { pop: 1200, pros: 36 }, 3: { pop: 3000, pros: 42 }, 4: { pop: 8500, pros: 50 },
};
function majEre(e: Etat) {
  const s = e.ere < 4 ? SEUILS[(e.ere + 1) as 2 | 3 | 4] : null;
  if (s && e.population >= s.pop && e.ind.prosperite >= s.pros) e.ere = (e.ere + 1) as Ere;
  else if (e.ere > 1) {
    const b = SEUILS[e.ere as 2 | 3 | 4];
    if (e.population < b.pop * 0.6 || e.ind.prosperite < 14) e.ere = (e.ere - 1) as Ere;
  }
}

function deriver(e: Etat): Ligne[] {
  const i = e.ind, l: Ligne[] = [];
  const d = (titre: string, effets: Effets) => { appliquer(e, effets, echelle(e)); l.push({ type: 'derive', titre, effets }); };
  e.tresor += Math.round((i.prosperite - 45) / 2.5);
  if (e.tresor < 0) d('Le trésor est vide : les services ferment', { prosperite: -6, confiance: -3 });
  if (i.environnement < 25) d('L’air et l’eau rendent la ville malade', { bonheur: -4, prosperite: -2 });
  if (i.bonheur < 28) d('Le mécontentement descend dans la rue', { ordre: -6 });
  if (i.confiance < 22) d('Plus personne ne croit le conseil', { ordre: -5 });
  if (i.ordre < 25) d('Le désordre fait fuir les commerces', { prosperite: -5, bonheur: -4 });
  if (i.libertes < 18) d('On ne parle plus qu’à voix basse', { bonheur: -3, confiance: -2 });
  if (e.combos.includes('pacte')) d('Le pacte démocratique porte ses fruits', { confiance: 2 });
  if (e.immobile >= 3) d('Immobilisme : le conseil ne décide plus rien', { prosperite: -4, confiance: -3 });
  const g = 0.14 + (i.prosperite - 45) * 0.013 + (i.bonheur - 45) * 0.008 - (i.ordre < 25 ? 0.35 : 0);
  e.population = Math.max(90, e.population * (1 + borne(g, -0.45, 0.75) * (10 / e.config.duree)));
  return l;
}

export function detecterAlerte(e: Etat): Alerte {
  const i = e.ind;
  if (i.bonheur < 20 && i.ordre < 20) return 'guerre';
  if (i.ordre < 25) return 'emeutes';
  if (i.libertes < 18 && i.ordre > 72) return 'dictature';
  if (i.environnement < 22) return 'smog';
  return null;
}

/** Fin de partie : `terminee` = toutes les lois ont été votées. */
export function detecterFin(e: Etat, terminee: boolean): FinId | null {
  const i = e.ind;
  if (i.ordre <= 0 || e.crise >= 2) return 'guerre';
  if (i.libertes <= 0) return 'dictature';
  if (i.environnement <= 0) return 'catastrophe';
  if (i.prosperite <= 0) return 'effondrement';
  if (i.bonheur <= 0) return i.ordre < 30 ? 'guerre' : 'exode';
  if (i.confiance <= 0) return i.ordre < 35 ? 'guerre' : 'exode';
  if (!terminee) return null;
  const v = CLES.map(c => i[c]);
  const moy = v.reduce((a, b) => a + b, 0) / v.length;
  if (i.ordre < 26) return 'guerre';
  if (i.libertes < 30 && i.ordre > 45) return 'dictature';
  if (i.environnement < 24) return 'catastrophe';
  if (i.prosperite < 26) return 'effondrement';
  if (i.bonheur < 26 || i.confiance < 15 || e.population < 650) return 'exode';
  if (moy >= 61 && Math.min(...v) >= 40) return 'utopie';
  return 'fragile';
}

/** Joue un tour complet. Fonction pure : renvoie un nouvel état dans `apres`. */
export function jouerTour(avant: Etat, loi: Loi, votes: Bulletin[]): Rapport {
  const e: Etat = structuredClone(avant), k = echelle(e), lignes: Ligne[] = [];
  const { pour, contre, abst, adoptee } = depouiller(e.config, votes);

  e.immobile = adoptee ? 0 : e.immobile + 1;
  const effets = adoptee ? loi.adoptee : loi.rejetee;
  appliquer(e, effets, k);
  lignes.push({ type: 'loi', titre: loi.titre, effets });
  if (adoptee) {
    e.adoptees.push(loi.id);
    for (const t of loi.tags) e.tags[t] = (e.tags[t] ?? 0) + 1;
    if (loi.visuel) e.visuels.push(loi.visuel);
    if (loi.differe) e.programme.push({ tour: e.tour + loi.differe.dans, effets: loi.differe.effets, texte: loi.differe.texte, loi: loi.id });
  } else e.rejetees.push(loi.id);

  for (const p of e.programme.filter(p => p.tour === e.tour)) {
    appliquer(e, p.effets, k);
    lignes.push({ type: 'differe', titre: p.texte, effets: p.effets });
  }
  e.programme = e.programme.filter(p => p.tour > e.tour);

  for (const c of COMBOS) if (!e.combos.includes(c.id) && c.si(e)) {
    e.combos.push(c.id); appliquer(e, c.effets, k);
    lignes.push({ type: 'combo', titre: c.titre, effets: c.effets });
  }

  lignes.push(...deriver(e));

  const r = rng(melange(e.config.seed, e.tour, 91));
  let evenement: string | null = null;
  const mini = Math.min(...CLES.map(c => e.ind[c]));
  if (e.tour > 1 && r() < (mini < 30 ? 0.45 : 0.25)) {
    const ps = EVENEMENTS.map(v => v.poids(e));
    let x = r() * ps.reduce((a, b) => a + b, 0);
    const ev = EVENEMENTS.find((_, i) => (x -= ps[i]) < 0) ?? EVENEMENTS[0];
    appliquer(e, ev.effets, k); evenement = ev.id;
    lignes.push({ type: 'evenement', titre: ev.titre, effets: ev.effets });
  }

  e.population = Math.round(e.population); e.tresor = Math.round(e.tresor);
  for (const c of CLES) e.ind[c] = Math.round(e.ind[c] * 10) / 10;
  majEre(e);
  const alerte = detecterAlerte(e);
  e.crise = alerte === 'guerre' ? e.crise + 1 : 0;
  e.fin = detecterFin(e, e.tour >= e.config.duree);
  const titres = adoptee ? [...loi.titres] : [loi.titreRejet];
  for (const l of lignes) if (l.type !== 'loi' && l.type !== 'derive') titres.push(l.titre);
  const rapport: Rapport = { tour: e.tour, loi, votes, adoptee, pour, contre, abst, avant, apres: e, lignes, titres, evenement, alerte, fin: e.fin };
  e.tour++;
  return rapport;
}

/** Rejoue une liste de tours d'un coup (chargement, statistiques « et si »). */
export function simuler(config: Config, tours: { loi: string; votes: Bulletin[] }[]): Rapport[] {
  let e = nouvelEtat(config); const out: Rapport[] = [];
  for (const t of tours) {
    const loi = PAR_ID.get(t.loi); if (!loi) break;
    const r = jouerTour(e, loi, t.votes); out.push(r); e = r.apres;
    if (e.fin) break;
  }
  return out;
}
