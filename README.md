# plt-co — Ultimate Coaster Park

Jeu de gestion de parc d'attractions 3D centré exclusivement sur les montagnes russes, inspiré de Planet Coaster 2.

## Lancer le jeu

Aucun build nécessaire. Trois options :

```bash
# Option 1 : serveur local Python
python3 -m http.server 8000
# puis ouvrir http://localhost:8000

# Option 2 : serveur local Node
npx serve .

# Option 3 : GitHub Pages (Settings > Pages > branche main)
```

## Fonctionnalités

- Éditeur de montagnes russes point par point (bosses, loopings, vrilles, hélices, chutes verticales, virages inclinés, lancements, freins, lift chain)
- 10 types de montagnes russes avec prix, contraintes et possibilités propres
- Physique temps réel : vitesse max/moyenne, forces G, intensité, sensations, nausée, durée, capacité horaire, sécurité
- Trains multiples configurables (nombre de wagons, nombre de trains, couleurs)
- Test des montagnes russes avant ouverture
- Gestion financière : billetterie, prix des attractions, salaires, entretien, emprunts, statistiques
- 5 métiers d'employés (techniciens, mécaniciens, sécurité, nettoyeurs, gestionnaires)
- Simulation de visiteurs avec besoins, préférences, files d'attente et évaluation
- Construction libre : chemins, décors, bâtiments, bancs, poubelles, éclairage, sanitaires, boutiques, restaurants
- 7 thèmes décoratifs
- Arbre de recherche et développement
- Extension du terrain
- Sauvegarde/chargement (localStorage)

## Stack

Three.js (ES modules via CDN, importmap), JavaScript vanilla, HTML/CSS. Aucune dépendance npm à installer.

## Contrôles

- Clic gauche : sélectionner / placer
- Clic droit maintenu : rotation caméra
- Molette : zoom
- ZQSD / flèches : déplacer la caméra
- Échap : annuler l'outil en cours
- R : rotation de l'objet à placer
