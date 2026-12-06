import type { Config, Enregistrement, TourEnregistre } from './types';
import { PAR_ID } from '../data/lois';

const CLE = 'triade.partie', CLE_L = 'triade.parties';
const lire = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const ecrire = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage plein ou bloqué : on joue quand même */ } };

export const enCours = () => { const p = lire<Enregistrement>(CLE); return p && valide(p) && p.tours.length ? p : null; };
export const sauver = (p: Enregistrement) => ecrire(CLE, p);
export const oublier = () => localStorage.removeItem(CLE);
export const parties = () => (lire<Enregistrement[]>(CLE_L) ?? []).filter(valide);
export function archiver(p: Enregistrement) { ecrire(CLE_L, [p, ...parties().filter(x => x.date !== p.date)].slice(0, 12)); }
export function effacer(date: string) { ecrire(CLE_L, parties().filter(x => x.date !== date)); }
export const enregistrement = (config: Config, tours: TourEnregistre[], date: string): Enregistrement => ({ format: 'triade', version: 1, config, tours, date });

/** Vérifie un fichier importé : un .json abîmé ne doit jamais faire planter l'exposé. */
export function valide(x: unknown): x is Enregistrement {
  const p = x as Enregistrement, c = p?.config;
  return !!p && p.format === 'triade' && !!c && typeof c.ville === 'string' && ['ia', 'humains', 'seul', 'demo'].includes(c.mode) && Array.isArray(c.noms) && c.noms.length === 3 && c.noms.every(n => typeof n === 'string')
    && ['majorite', 'unanimite'].includes(c.regle) && Number.isInteger(c.duree) && c.duree > 0 && Number.isFinite(c.seed) && Array.isArray(p.tours)
    && p.tours.every(t => PAR_ID.has(t?.loi) && Array.isArray(t.votes) && t.votes.length === (c.mode === 'seul' ? 1 : 3) && t.votes.every(v => ['POUR', 'CONTRE', 'ABSTENTION'].includes(v?.vote) && typeof v.raison === 'string'));
}
export function telecharger(nom: string, contenu: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([contenu], { type: 'application/json' })); a.download = nom; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export async function copier(t: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(t); return true; } catch {
    const z = document.createElement('textarea'); z.value = t; z.style.cssText = 'position:fixed;opacity:0'; document.body.append(z); z.select(); const ok = document.execCommand('copy'); z.remove(); return ok;
  }
}
