export const CLES = ['prosperite', 'bonheur', 'ordre', 'libertes', 'environnement', 'confiance'] as const;
export type Cle = (typeof CLES)[number];
export const NOMS: Record<Cle, string> = {
  prosperite: 'Prospérité', bonheur: 'Bonheur', ordre: 'Ordre',
  libertes: 'Libertés', environnement: 'Environnement', confiance: 'Confiance',
};
export type Indicateurs = Record<Cle, number>;
/** `population` est un pourcentage de variation, `tresor` un montant absolu. */
export type Effets = Partial<Record<Cle | 'tresor' | 'population', number>>;

export type Vote = 'POUR' | 'CONTRE' | 'ABSTENTION';
export interface Bulletin { vote: Vote; raison: string }

export type Categorie = 'ia' | 'surete' | 'social' | 'economie' | 'ecologie' | 'libertes';
/** Ce qu'une loi adoptée construit dans la ville. */
export type Visuel =
  | 'cameras' | 'agora' | 'ecole' | 'hopital' | 'usine' | 'parc' | 'serveurs'
  | 'caserne' | 'eolienne' | 'ecran' | 'solaire' | 'chantier' | 'tribunal';

export interface EffetDiffere { dans: number; effets: Effets; texte: string }
export interface Loi {
  id: string; titre: string; description: string; categorie: Categorie;
  adoptee: Effets; rejetee: Effets; differe?: EffetDiffere;
  tags: string[]; visuel?: Visuel;
  /** Poids de tirage selon l'état : 0 = la loi ne peut pas sortir. */
  poids?: (e: Etat) => number;
  titres: [string, string]; titreRejet: string;
  /** Fait réel vérifiable, utile à l'oral. */
  repere?: string;
}

export type ModeConseil = 'ia' | 'humains' | 'seul' | 'demo';
export type Regle = 'majorite' | 'unanimite';
export interface Config {
  ville: string; mode: ModeConseil; noms: string[]; regle: Regle; duree: number; seed: number;
}

export interface TourEnregistre { loi: string; votes: Bulletin[] }
export interface Enregistrement {
  format: 'triade'; version: 1; config: Config; tours: TourEnregistre[]; date: string; fin?: FinId;
}

export type Ere = 1 | 2 | 3 | 4;
export const ERES: Record<Ere, string> = { 1: 'Village', 2: 'Bourg', 3: 'Ville', 4: 'Métropole' };

export interface Programme { tour: number; effets: Effets; texte: string; loi: string }
export interface Etat {
  config: Config; tour: number; ind: Indicateurs; population: number; tresor: number; ere: Ere;
  adoptees: string[]; rejetees: string[]; tags: Record<string, number>; visuels: Visuel[];
  programme: Programme[]; combos: string[]; crise: number; immobile: number; fin: FinId | null;
}

export type FinId = 'utopie' | 'dictature' | 'guerre' | 'effondrement' | 'catastrophe' | 'exode' | 'fragile';
export type Alerte = 'emeutes' | 'guerre' | 'dictature' | 'smog' | null;
export interface Ligne { type: 'loi' | 'differe' | 'combo' | 'evenement' | 'derive'; titre: string; effets: Effets }
export interface Rapport {
  tour: number; loi: Loi; votes: Bulletin[]; adoptee: boolean; pour: number; contre: number; abst: number;
  avant: Etat; apres: Etat; lignes: Ligne[]; titres: string[]; evenement: string | null; alerte: Alerte; fin: FinId | null;
}
