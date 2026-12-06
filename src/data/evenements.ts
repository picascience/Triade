import type { Effets, Etat } from '../simulation/types';
import { ef } from './lois';
export interface Evenement { id: string; titre: string; effets: Effets; poids: (e: Etat) => number }
export interface Combo { id: string; titre: string; effets: Effets; si: (e: Etat) => boolean }
const t = (e: Etat, k: string) => e.tags[k] ?? 0;

export const EVENEMENTS: Evenement[] = [
  { id: 'scandale', titre: 'Scandale : des notes secrètes du conseil publiées', effets: ef('C-7'), poids: e => (e.ind.confiance < 45 ? 2 : 0.6) },
  { id: 'secheresse', titre: 'Sécheresse : les champs jaunissent', effets: ef('E-5 P-4'), poids: e => (e.ind.environnement < 45 ? 2.2 : 0.5) },
  { id: 'decouverte', titre: 'Découverte : un chercheur local récompensé', effets: ef('P6 B2'), poids: e => 0.7 + t(e, 'education') },
  { id: 'incendie', titre: 'Incendie : un quartier ravagé dans la nuit', effets: ef('B-4 T-8'), poids: e => (e.ind.ordre < 45 ? 2 : 0.5) },
  { id: 'fuite', titre: 'Fuite de données : la vie privée de la ville en ligne', effets: ef('C-8 L-3'), poids: e => t(e, 'surveillance') * 1.2 },
  { id: 'panne', titre: 'Panne géante : les IA du conseil muettes pendant neuf heures', effets: ef('P-5 O-5 C-3'), poids: e => (t(e, 'automatisation') + t(e, 'numerique')) * 0.8 },
  { id: 'recolte', titre: 'Récolte record dans les champs alentour', effets: ef('P5 B3'), poids: e => (e.ind.environnement > 50 ? 1 : 0.1) },
  { id: 'bougies', titre: 'Des milliers de bougies aux fenêtres : la ville réclame ses droits', effets: ef('L4 O-5'), poids: e => (e.ind.libertes < 32 ? 2.5 : 0) },
  { id: 'arrivants', titre: 'Le bouche-à-oreille fonctionne : on emménage de partout', effets: ef('N12 P2'), poids: e => (e.ind.bonheur > 55 ? 1.2 : 0.1) },
  { id: 'tempete', titre: 'Tempête : toits envolés, ponts coupés', effets: ef('P-4 T-6'), poids: e => (e.ind.environnement < 40 ? 1.5 : 0.4) },
  { id: 'prix', titre: 'La ville reçoit le prix de la cité la mieux gouvernée', effets: ef('C5 B2'), poids: e => (e.ind.confiance > 60 ? 1.5 : 0) },
];

export const COMBOS: Combo[] = [
  { id: 'dictature', titre: 'BASCULE : la surveillance et la censure ne font plus qu’un', effets: ef('L-18 O14 C-6'), si: e => t(e, 'surveillance') >= 3 && t(e, 'censure') >= 1 },
  { id: 'pacte', titre: 'PACTE DÉMOCRATIQUE : les citoyens décident, les machines expliquent', effets: ef('C12 B6 L4'), si: e => t(e, 'participation') >= 2 && t(e, 'transparence') >= 1 },
  { id: 'verte', titre: 'VILLE VERTE : la nature reprend ses droits', effets: ef('E9 B5'), si: e => t(e, 'ecologie') >= 3 },
  { id: 'smog', titre: 'SMOG PERMANENT : on ne voit plus l’autre rive', effets: ef('E-13 B-5'), si: e => t(e, 'industrie') >= 3 },
  { id: 'chomage', titre: 'CHÔMAGE DE MASSE : les machines travaillent, les habitants attendent', effets: ef('B-11 O-9 P3'), si: e => t(e, 'automatisation') >= 3 && t(e, 'social') < 2 },
  { id: 'providence', titre: 'ÉTAT-PROVIDENCE : plus personne n’est laissé de côté', effets: ef('B8 C4 T-12'), si: e => t(e, 'social') >= 3 },
  { id: 'cocotte', titre: 'COCOTTE-MINUTE : la ville se tait, mais elle bout', effets: ef('O-18 C-6'), si: e => t(e, 'repression') >= 2 && e.ind.bonheur < 42 },
  { id: 'pilote', titre: 'PILOTE AUTOMATIQUE : plus aucun humain ne signe les décisions', effets: ef('L-8 C-9 P5'), si: e => t(e, 'technocratie') >= 3 },
];
