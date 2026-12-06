import type { Bulletin, Etat, Loi, Vote } from './types';
import { CLES, ERES, NOMS } from './types';
import { PAR_ID } from '../data/lois';
import { melange, rng } from './rng';

const net = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

/** Détecte POUR / CONTRE / ABSTENTION dans une réponse libre d'IA. Renvoie null si rien de clair. */
export function detecterVote(texte: string): Vote | null {
  const t = net(texte).replace(/[*_`#>"«»\[\]]/g, ' ');
  const lire = (s: string): Vote | null => {
    const trouves: [number, Vote][] = [];
    const ch = (re: RegExp, v: Vote) => { const m = re.exec(s); if (m) trouves.push([m.index, v]); };
    ch(/\bABST(ENTION|IENS|ENIR)?\b|\bNEUTRE\b|\bBLANC\b/, 'ABSTENTION');
    ch(/\bCONTRE\b|\bDEFAVORABLE\b|\bNON\b|\bREJET(TE|ER|EE)?\b|\bREFUSE\b|\bOPPOSE(E)?\b|\bAGAINST\b/, 'CONTRE');
    ch(/\bPOUR\b|\bFAVORABLE\b|\bOUI\b|\bAPPROUVE\b|\bADOPTE(R|E|EE)?\b/, 'POUR');
    trouves.sort((a, b) => a[0] - b[0]);
    return trouves[0]?.[1] ?? null;
  };
  // 1. Une ligne « VOTE : X » l'emporte toujours… sauf si elle recopie la consigne « POUR / CONTRE / ABSTENTION ».
  for (const m of t.matchAll(/(?:VOTE|DECISION|POSITION|AVIS)\s*(?:EST)?\s*[:=\-–—]\s*([^\n]{1,60})/g)) {
    if (/POUR\s*[/|,]\s*CONTRE/.test(m[1])) continue;
    const v = lire(m[1]); if (v) return v;
  }
  const vote = /\bJE\s+(?:VOTE|SUIS)\s+(?:RESOLUMENT\s+|PLUTOT\s+|CLAIREMENT\s+)?(POUR|CONTRE|BLANC|FAVORABLE|DEFAVORABLE|OPPOSEE?)\b/.exec(t);
  if (vote) return lire(vote[1]);
  if (/\bJE\s+M.?\s?ABSTIENS\b/.test(t)) return 'ABSTENTION';
  // 2. Sinon, un mot isolé au début ou seul sur sa ligne.
  for (const l of t.split('\n').map(x => x.trim()).filter(Boolean)) {
    const m = /^(POUR|CONTRE|ABSTENTION|OUI|NON|FAVORABLE|DEFAVORABLE)\s*(?:[.,;:!\-–—(]|$)/.exec(l);
    if (m) return lire(m[1]);
  }
  // 3. En dernier recours : un seul camp mentionné (« pour » seul est trop courant pour compter).
  const p = /\b(FAVORABLE|APPROUVE|OUI)\b/.test(t), c = /\b(CONTRE|DEFAVORABLE|NON|REFUSE|REJETTE)\b/.test(t), a = /\b(ABSTENTION|ABSTIENS)\b/.test(t);
  return +p + +c + +a === 1 ? (p ? 'POUR' : c ? 'CONTRE' : 'ABSTENTION') : null;
}

export function extraireRaison(texte: string): string {
  const prop = texte.replace(/[*_`#]/g, '');
  const m = /(?:raison|justification|motif)\s*[:=–—-]\s*([\s\S]+)/i.exec(prop);
  let r = m ? m[1] : prop.split('\n').filter(l => l.trim() && !/^\s*vote\s*[:=]/i.test(l)).join(' ')
    .replace(/^\s*(pour|contre|abstention|oui|non)\s*[.,;:!–—-]+\s*/i, '');
  r = r.trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim().replace(/^["«»\s]+|["»\s]+$/g, '').trim();
  return r.length > 240 ? r.slice(0, 237).replace(/\s\S*$/, '') + '…' : r;
}

export function promptPour(e: Etat, loi: Loi): string {
  const n = (k: (typeof CLES)[number]) => `${NOMS[k]} ${Math.round(e.ind[k])}`;
  const lois = e.adoptees.map(id => PAR_ID.get(id)!.titre).join(' ; ') || 'aucune';
  return `Tu es l'un des 3 membres d'un conseil d'intelligences artificielles qui gouverne la ville de ${e.config.ville}.
Situation : tour ${e.tour}/${e.config.duree}, ${e.population} habitants, ère : ${ERES[e.ere]}.
Indicateurs (0-100) : ${CLES.map(n).join(', ')}.
Lois déjà adoptées : ${lois}.
Loi proposée : « ${loi.titre} » — ${loi.description}
Vote POUR, CONTRE ou ABSTENTION, puis justifie en une seule phrase.
Réponds exactement sous ce format :
VOTE : POUR / CONTRE / ABSTENTION
RAISON : ...`;
}

// ── Conseil simulé (mode démo) : trois doctrines, aucune vraie IA derrière. ──
const DOCTRINES = [
  { p: 0.3, b: 0.2, o: 1.3, l: -0.1, e: 0.1, c: 0.2,
    pour: ['Cette mesure rend la cité plus stable et plus prévisible.', 'Sans ordre, aucun droit ne tient longtemps.', 'Le risque diminue : la mesure est justifiée.'],
    contre: ['Le bénéfice pour la sécurité est trop faible.', 'Cette mesure fragilise la stabilité de la cité.'] },
  { p: 0.1, b: 0.4, o: 0.1, l: 1.2, e: 0.3, c: 0.8,
    pour: ['Les citoyens gardent le dernier mot : c’est l’essentiel.', 'La confiance se gagne, et cette loi y contribue.', 'Ce texte protège ceux qui n’ont pas le pouvoir.'],
    contre: ['On ne revient jamais facilement sur une liberté perdue.', 'Aucune urgence ne justifie un tel pouvoir sur les habitants.', 'Qui contrôlera ceux qui contrôlent ?'] },
  { p: 1.1, b: 0.7, o: 0.3, l: 0.25, e: 0.35, c: 0.3,
    pour: ['Le gain attendu dépasse largement le coût.', 'C’est un investissement : la ville en profitera longtemps.', 'Les indicateurs projetés sont favorables.'],
    contre: ['Le rapport coût-bénéfice est mauvais.', 'Les effets secondaires annuleraient le progrès attendu.'] },
];
export function voteDemo(e: Etat, loi: Loi, membre: number): Bulletin {
  const d = DOCTRINES[membre % 3], r = rng(melange(e.config.seed, e.tour, 300 + membre));
  const x = loi.adoptee, y = loi.rejetee;
  const n = (k: keyof typeof x) => (x[k] ?? 0) - (y[k] ?? 0) * 0.5;
  const s = n('prosperite') * d.p + n('bonheur') * d.b + n('ordre') * d.o + n('libertes') * d.l
    + n('environnement') * d.e + n('confiance') * d.c + (x.tresor ?? 0) * (membre === 2 ? 0.2 : 0.06) + (r() - 0.5) * 5;
  const pick = (a: string[]) => a[Math.floor(r() * a.length)];
  if (Math.abs(s) < 0.7) return { vote: 'ABSTENTION', raison: 'Les effets sont trop incertains pour trancher.' };
  return s > 0 ? { vote: 'POUR', raison: pick(d.pour) } : { vote: 'CONTRE', raison: pick(d.contre) };
}
export const NOMS_DEMO = ['SÉCURITÉ', 'LIBERTÉ', 'PROGRÈS'];
