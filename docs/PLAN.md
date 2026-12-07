# TRIADE : plan et choix

## Arborescence
| Dossier | Rôle |
|---|---|
| `src/simulation/` | Moteur du jeu (sans affichage) : indicateurs, votes, ères, fins, sauvegarde, statistiques |
| `src/data/` | Contenu : 43 lois, 11 événements, 8 combos, 7 fins |
| `src/ville/` | La ville 3D : modèles, caméra, jour/nuit, particules, trafic, monument des trois pylônes |
| `src/ui/` | Interface : écran titre, carte de loi, délibération, conséquences, écran de fin, mode exposé |
| `src/audio/` | Bruitages uniquement |
| `src/assets/` | Modèles, sons et polices Kenney (CC0) |
| `electron/` | La fenêtre Windows du `.exe` |
| `tests/` | Tests du moteur (`npm test`) |

Le module `conseil/` du cahier des charges est réparti entre `simulation/votes.ts` et `ui/jeu.ts`.

## État du jeu
Une partie = une configuration (ville, mode, noms, règle, durée, graine) + la liste des votes.
Le moteur est déterministe : avec la même graine et les mêmes votes, la partie se rejoue à l'identique.
C'est ce qui permet le mode exposé, et le calcul « et si un seul membre avait décidé ? ».

## Choix faits
- **Touche F** : le cahier des charges la donnait à la fois au plein écran et à la conclusion. F = plein écran, touche **Fin** = conclusion.
- **Assets** : modèles Kenney pour les maisons, la nature et les véhicules ; immeubles et bâtiments de loi générés par le code. Aucun être vivant, aucun symbole religieux, aucune musique.
- **Performances** : un seul matériau, modèles regroupés (instancing), ombres recalculées une image sur deux. Si la machine peine, le jeu baisse seul la résolution, puis les ombres.
- **Un seul fichier** : le jeu complet tient dans un `index.html` qui s'ouvre sans Internet.
- **Votes simulés** : la démo utilise trois doctrines programmées (Sécurité, Liberté, Progrès), et l'écran le dit. Elle ne prétend pas être Claude, Gemini ou My AI.
- **Publication** : chaque envoi sur `main` met à jour la version en ligne (branche `gh-pages`) ; chaque étiquette `v*` construit le `.exe` et le met dans les Releases.
- **Téléphone** : interface adaptée debout et couché, pincer pour zoomer.
