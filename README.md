# TRIADE

Une ville 3D gouvernée par trois IA qui votent chaque loi.

## Jouer
Double-clique sur `TRIADE.exe`. En secours, `TRIADE.html` s'ouvre dans Chrome ou Edge, même sans Internet.

1. **Nouvelle partie**, puis « Fonder la ville ».
2. Appuie sur **C** pour copier le prompt, et colle-le dans les trois IA.
3. Reviens et fais **Ctrl+V** pour chaque réponse : le vote est détecté tout seul.
4. **Espace** : délibération, verdict, conséquences.

## Le jour de l'exposé
Joue la partie à la maison : elle s'enregistre toute seule. Puis **Mode exposé**, « Rejouer ».
Pour un autre PC : bouton « Exporter », fichier sur clé USB, puis « Importer ».

| Touche | Action |
|---|---|
| Espace ou → | Suite |
| L | Voter la loi en direct |
| Fin | Aller à la conclusion |
| F | Plein écran |
| H | Cacher l'interface |
| M | Couper le son |
| R | Recommencer |
| Échap | Menu |

Souris : glisser pour tourner, molette pour zoomer.

## Développer
Il faut Node.js.

```
npm install
npm run dev     # lancer
npm test        # tester le moteur
npm run build   # créer dist/index.html
```

## Crédits
Modèles, sons et polices : [Kenney](https://kenney.nl), licence CC0. Moteur 3D : Three.js (MIT).
Inspiré des MAGI de Neon Genesis Evangelion (Hideaki Anno, 1995).
