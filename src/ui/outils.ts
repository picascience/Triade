import { CLES, NOMS } from '../simulation/types';
import type { Categorie, Cle, Effets } from '../simulation/types';

export const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
export const $$ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[];
export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Crée un élément à partir de HTML. Tout texte venant du joueur doit passer par esc(). */
export function el<T extends HTMLElement = HTMLElement>(html: string): T { const d = document.createElement('template'); d.innerHTML = html.trim(); return d.content.firstElementChild as T; }
export const nombre = (n: number) => Math.round(n).toLocaleString('fr-FR');

const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${d}</svg>`;
export const ICONES: Record<Categorie, string> = {
  ia: svg('<rect x="6" y="6" width="12" height="12"/><rect x="10" y="10" width="4" height="4" fill="currentColor"/><path d="M9 6V2M15 6V2M9 22v-4M15 22v-4M6 9H2M6 15H2M22 9h-4M22 15h-4"/>'),
  surete: svg('<path d="M12 2l8 3v6c0 5-3.4 9-8 11-4.600-2-8-6-8-11V5z"/><path d="M8.500 12l2.500 2.500 4.500-5"/>'),
  social: svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v11h14V10"/><path d="M10 21v-6h4v6"/>'),
  economie: svg('<path d="M3 21h18"/><path d="M5 21v-6M10 21V10M15 21v-8M20 21V4"/>'),
  ecologie: svg('<path d="M4 20C4 9 11 4 21 3c0 11-5 17-14 16"/><path d="M4 21c3-6 6-9 11-11"/>'),
  libertes: svg('<path d="M4 4h16v12H11l-5 5v-5H4z"/><path d="M8 9h8M8 12h5"/>'),
};
export const IC = {
  son: svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 010 6M18.500 6a8 8 0 010 12"/>'),
  muet: svg('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  plein: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
  cine: svg('<rect x="2" y="5" width="20" height="14"/><path d="M2 9h20M2 15h20"/>'),
  maison: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
};
export const LOGO = '<svg class="logo" viewBox="0 0 100 92" stroke="currentColor" stroke-width="3" fill="none"><path d="M39 3h22l11 19-11 19H39L28 22z"/><path d="M17 45h22l11 19-11 19H17L6 64z"/><path d="M61 45h22l11 19-11 19H61L50 64z"/></svg>';

export const COUL: Record<Cle, string> = { prosperite: '#ffd257', bonheur: '#ff8fd0', ordre: '#6fb7ff', libertes: '#ffffff', environnement: '#6dff7a', confiance: '#ff9a3c' };
export function puces(e: Effets) {
  const l: string[] = [], s = (n: number) => (n > 0 ? '+' : '−') + Math.abs(n);
  for (const c of CLES) if (e[c]) l.push(`<span class="${e[c]! > 0 ? 'p' : 'm'}">${s(e[c]!)} ${NOMS[c]}</span>`);
  if (e.tresor) l.push(`<span class="${e.tresor > 0 ? 'p' : 'm'}">${s(e.tresor)} Trésor</span>`);
  if (e.population) l.push(`<span class="${e.population > 0 ? 'p' : 'm'}">${s(e.population)} % Population</span>`);
  return `<div class="puces">${l.join('')}</div>`;
}
let minuterie = 0;
export function toast(t: string, non = false) { $('#toast')?.remove(); clearTimeout(minuterie); const d = el(`<div id="toast" class="${non ? 'non' : ''}">${esc(t)}</div>`); $('#ui').append(d); minuterie = window.setTimeout(() => d.remove(), 2900); }
