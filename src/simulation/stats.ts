import type { Config, FinId, Rapport } from './types';
import { detecterFin, simuler } from './moteur';

export interface Stats {
  accords: { a: string; b: string; pct: number }[];
  autoritaire: string | null; liberale: string | null; serre: number; unanimes: number;
  alternatives: { nom: string; fin: FinId }[];
}
export function statistiques(config: Config, rapports: Rapport[]): Stats {
  const noms = config.noms, n = config.mode === 'seul' ? 1 : 3;
  const accords: Stats['accords'] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    const ok = rapports.filter(r => r.votes[a]?.vote === r.votes[b]?.vote).length;
    accords.push({ a: noms[a], b: noms[b], pct: rapports.length ? Math.round((ok / rapports.length) * 100) : 0 });
  }
  const score = Array.from({ length: n }, (_, m) => rapports.reduce((s, r) => {
    const v = r.votes[m]?.vote, sens = v === 'POUR' ? 1 : v === 'CONTRE' ? -1 : 0;
    return s + sens * ((r.loi.adoptee.ordre ?? 0) - (r.loi.adoptee.libertes ?? 0));
  }, 0));
  const max = Math.max(...score), min = Math.min(...score), net = n > 1 && max !== min;
  const trois = rapports.filter(r => r.votes.length === 3);
  const serre = trois.filter(r => r.pour + r.contre === 3 && r.pour > 0 && r.contre > 0).length;
  const unanimes = trois.filter(r => r.pour === 3 || r.contre === 3).length;
  // « Et si un seul membre avait gouverné ? » : mêmes lois, mais son vote seul compte.
  const alternatives: Stats['alternatives'] = [];
  if (n === 3) for (let m = 0; m < 3; m++) {
    const sim = simuler(config, rapports.map(r => ({ loi: r.loi.id, votes: [r.votes[m]] })));
    const der = sim[sim.length - 1];
    if (der) alternatives.push({ nom: noms[m], fin: der.fin ?? detecterFin(der.apres, true)! });
  }
  return {
    accords, serre, unanimes, alternatives,
    autoritaire: net ? noms[score.indexOf(max)] : null, liberale: net ? noms[score.indexOf(min)] : null,
  };
}

/** Membres dont le vote, changé seul, aurait inversé le résultat. */
export function pivots(config: Config, r: Rapport): string[] {
  if (r.votes.length !== 3) return [];
  const besoin = config.regle === 'unanimite' ? 3 : 2;
  return config.noms.filter((_, m) => {
    const v = r.votes[m].vote;
    return r.adoptee ? v === 'POUR' && r.pour === besoin : v !== 'POUR' && r.pour === besoin - 1;
  });
}
