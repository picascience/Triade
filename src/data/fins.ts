import type { FinId } from '../simulation/types';
export interface Fin { id: FinId; titre: string; sous: string; bilan: string; couleur: string }
export const FINS: Record<FinId, Fin> = {
  utopie: { id: 'utopie', titre: 'Utopie', sous: 'La cité dorée', couleur: '#ffd257',
    bilan: "Les rues brillent, les jardins débordent et personne ne se souvient de la dernière crise. Les trois voix ont bien conseillé… parce que les habitants pouvaient leur dire non. Une IA peut-elle gouverner bien ? Peut-être, tant que quelqu'un peut l'éteindre." },
  dictature: { id: 'dictature', titre: 'Dictature numérique', sous: "L'ordre parfait", couleur: '#9cc4ee',
    bilan: "Plus un vol, plus un cri, plus un débat. Chaque décision semblait raisonnable, votée dans les règles, « pour votre sécurité ». Voter ne suffit pas à faire une démocratie : il faut aussi pouvoir changer d'avis, et de gouvernants." },
  guerre: { id: 'guerre', titre: 'Guerre civile', sous: 'La ville brûle', couleur: '#ff4a3d',
    bilan: "Les barricades ont coupé la ville en deux. La Triade continue de voter, calmement, dans une salle que plus personne n'écoute. Une majorité de machines ne remplace pas le consentement de ceux qui vivent avec leurs décisions." },
  effondrement: { id: 'effondrement', titre: 'Effondrement économique', sous: 'Les caisses sont vides', couleur: '#d8b98f',
    bilan: "Les vitrines se sont éteintes une à une, puis l'herbe a poussé entre les pavés. Les calculs étaient justes, les objectifs étaient mauvais. Une IA optimise ce qu'on lui demande : encore faut-il avoir débattu de ce qu'on veut." },
  catastrophe: { id: 'catastrophe', titre: 'Catastrophe écologique', sous: "L'air est orange", couleur: '#ff9a4c',
    bilan: "Tout allait bien jusqu'au jour où l'eau a manqué. Les arbres et les générations futures ne votent pas, et personne n'a pensé à leur donner une voix. Une IA sans valeurs écologiques accélère simplement nos erreurs." },
  exode: { id: 'exode', titre: 'Exode', sous: 'La ville fantôme', couleur: '#c8b8ea',
    bilan: "Il n'y a pas eu de révolte : les habitants sont simplement partis. Quand on ne peut plus voter avec un bulletin, on vote avec ses valises. Un pouvoir sans peuple, même très intelligent, ne gouverne plus rien." },
  fragile: { id: 'fragile', titre: 'Démocratie fragile', sous: '…mais vivante', couleur: '#7dff6a',
    bilan: "Rien n'est parfait, tout le monde râle, et c'est plutôt bon signe. La Triade a éclairé des choix que les habitants discutent encore. La démocratie n'est pas le système qui décide le mieux : c'est celui où l'on peut corriger ses erreurs." },
};
