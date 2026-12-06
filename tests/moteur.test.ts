import { describe, expect, it } from 'vitest';
import { LOIS, PAR_ID } from '../src/data/lois';
import { depouiller, detecterFin, jouerTour, nouvelEtat, simuler, tirerLoi } from '../src/simulation/moteur';
import { detecterVote, extraireRaison, voteDemo } from '../src/simulation/votes';
import type { Bulletin, Config, FinId, Vote } from '../src/simulation/types';
import { rng } from '../src/simulation/rng';

const cfg = (x: Partial<Config> = {}): Config => ({ ville: 'Test', mode: 'ia', noms: ['A', 'B', 'C'], regle: 'majorite', duree: 10, seed: 42, ...x });
const b = (...v: Vote[]): Bulletin[] => v.map(vote => ({ vote, raison: '' }));

describe('contenu', () => {
  it('a au moins 36 lois uniques, dont la moitié sur l’IA', () => {
    expect(LOIS.length).toBeGreaterThanOrEqual(36);
    expect(new Set(LOIS.map(l => l.id)).size).toBe(LOIS.length);
    expect(LOIS.filter(l => l.categorie === 'ia').length * 2).toBeGreaterThanOrEqual(LOIS.length);
    for (const l of LOIS) expect(Object.keys(l.adoptee).length, l.id).toBeGreaterThan(0);
  });
});
describe('vote', () => {
  it('majorité, unanimité, décideur seul', () => {
    expect(depouiller(cfg(), b('POUR', 'POUR', 'CONTRE')).adoptee).toBe(true);
    expect(depouiller(cfg(), b('POUR', 'ABSTENTION', 'ABSTENTION')).adoptee).toBe(false);
    expect(depouiller(cfg({ regle: 'unanimite' }), b('POUR', 'POUR', 'CONTRE')).adoptee).toBe(false);
    expect(depouiller(cfg({ mode: 'seul' }), b('POUR')).adoptee).toBe(true);
  });
  it.each([
    ['VOTE : POUR\nRAISON : ok', 'POUR'], ['**VOTE :** CONTRE\n**RAISON :** non pour la ville', 'CONTRE'],
    ['vote: abstention', 'ABSTENTION'], ['Je vote contre cette loi, pour protéger les libertés.', 'CONTRE'],
    ['Contre. Cette loi est dangereuse pour tous.', 'CONTRE'], ['Défavorable', 'CONTRE'], ['Oui !', 'POUR'],
    ["Je m'abstiens, faute d'éléments.", 'ABSTENTION'], ['Bonjour 👋 voici ma réponse\n\nVOTE : **POUR**\nRAISON : utile', 'POUR'],
    ['Je suis résolument favorable à ce texte', 'POUR'], ['La ville est belle pour tous', null], ['', null],
    ['VOTE : POUR / CONTRE / ABSTENTION\nVOTE : CONTRE', 'CONTRE'],
  ])('détecte %j -> %s', (t, v) => expect(detecterVote(t)).toBe(v));
  it('extrait la raison', () => {
    expect(extraireRaison('**VOTE :** POUR\n**RAISON :** « Utile à tous. »')).toBe('Utile à tous.');
    expect(extraireRaison('Contre. Trop dangereux.')).toBe('Trop dangereux.');
  });
});
describe('moteur', () => {
  it('est déterministe et ne modifie pas l’état d’entrée', () => {
    const e = nouvelEtat(cfg()), s = JSON.stringify(e), l = tirerLoi(e);
    const r1 = jouerTour(e, l, b('POUR', 'POUR', 'POUR')), r2 = jouerTour(e, l, b('POUR', 'POUR', 'POUR'));
    expect(JSON.stringify(e)).toBe(s);
    expect(r1.apres).toEqual(r2.apres);
  });
  it('applique les effets différés au bon tour', () => {
    const e = nouvelEtat(cfg());
    const r = jouerTour(e, PAR_ID.get('engrais')!, b('POUR', 'POUR', 'POUR'));
    expect(r.apres.programme[0].tour).toBe(3);
    const r2 = jouerTour(r.apres, PAR_ID.get('hopital')!, b('POUR', 'POUR', 'POUR'));
    expect(r2.lignes.some(l => l.type === 'differe')).toBe(false);
    const r3 = jouerTour(r2.apres, PAR_ID.get('milice')!, b('POUR', 'POUR', 'POUR'));
    expect(r3.lignes.some(l => l.type === 'differe')).toBe(true);
  });
  it('déclenche le combo dictature', () => {
    const rs = simuler(cfg(), ['reconnaissance-faciale', 'police-predictive', 'anti-chiffrement', 'censure-fake'].map(loi => ({ loi, votes: b('POUR', 'POUR', 'POUR') })));
    expect(rs.some(r => r.apres.combos.includes('dictature'))).toBe(true);
  });
  it('détecte chaque fin', () => {
    const f = (x: object, fini = true) => { const e = nouvelEtat(cfg()); Object.assign(e.ind, x); return detecterFin(e, fini); };
    expect(f({ ordre: 0 }, false)).toBe('guerre');
    expect(f({}, false)).toBeNull();
    expect(f({})).toBe('fragile');
    expect(f({ libertes: 10, ordre: 80 })).toBe('dictature');
    expect(f({ environnement: 5 })).toBe('catastrophe');
    expect(f({ prosperite: 5 })).toBe('effondrement');
    expect(f({ bonheur: 10 })).toBe('exode');
    expect(f({ prosperite: 75, bonheur: 75, ordre: 60, libertes: 70, environnement: 60, confiance: 70 })).toBe('utopie');
  });
  it('rend toutes les fins accessibles (Monte-Carlo)', () => {
    const tot: Record<string, Partial<Record<FinId | 'eres', number>>> = {};
    const strat: Record<string, (l: (typeof LOIS)[number], r: () => number) => Vote> = {
      hasard: (_l, r) => (r() < 0.5 ? 'POUR' : 'CONTRE'),
      toutPour: () => 'POUR', toutContre: () => 'CONTRE',
      ordre: l => ((l.adoptee.ordre ?? 0) > 0 ? 'POUR' : 'CONTRE'),
      liberte: l => ((l.adoptee.libertes ?? 0) > 0 ? 'POUR' : 'CONTRE'),
      argent: l => ((l.adoptee.prosperite ?? 0) + (l.adoptee.tresor ?? 0) > 0 ? 'POUR' : 'CONTRE'),
      sage: l => { const s = (x: any) => ['prosperite', 'bonheur', 'ordre', 'libertes', 'environnement', 'confiance'].reduce((a, k) => a + (x?.[k] ?? 0), 0); return s(l.adoptee) + s(l.differe?.effets) > s(l.rejetee) ? 'POUR' : 'CONTRE'; },
      chaos: l => ((l.adoptee.ordre ?? 0) + (l.adoptee.bonheur ?? 0) < 0 ? 'POUR' : 'CONTRE'),
    };
    for (const duree of [6, 10, 15]) for (const [nom, f] of Object.entries(strat)) {
      const t: any = (tot[nom + duree] = { eres: 0 });
      for (let seed = 1; seed <= 120; seed++) {
        const r = rng(seed); let e = nouvelEtat(cfg({ seed, duree })), n = 0;
        while (!e.fin) { const l = tirerLoi(e), v = f(l, r); e = jouerTour(e, l, b(v, v, v)).apres; n++; }
        t[e.fin] = (t[e.fin] ?? 0) + 1; t.eres += e.ere / 120; t.n = (t.n ?? 0) + n / 120;
      }
    }
    const demo: any = { eres: 0, adopt: 0, split: 0 };
    for (let seed = 1; seed <= 200; seed++) {
      let e = nouvelEtat(cfg({ seed, duree: 10 }));
      while (!e.fin) { const l = tirerLoi(e); const r = jouerTour(e, l, [0, 1, 2].map(m => voteDemo(e, l, m))); e = r.apres; demo.adopt += +r.adoptee / 2000; demo.split += +(r.pour === 2 || r.pour === 1) / 2000; }
      demo[e.fin] = (demo[e.fin] ?? 0) + 1; demo.eres += e.ere / 200;
    }
    if (process.env.BILAN) console.log(JSON.stringify({ ...tot, demo }).replace(/\},/g, '},\n').replace(/(\.\d\d)\d+/g, '$1'));
    const vues = new Set(Object.values(tot).flatMap(t => Object.keys(t)));
    for (const f of ['utopie', 'dictature', 'guerre', 'effondrement', 'catastrophe', 'exode', 'fragile']) expect(vues, f).toContain(f);
  });
});
