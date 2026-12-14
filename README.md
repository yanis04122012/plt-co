# PLT CO — Launcher

Launcher avec **mise à jour automatique** : au démarrage, il vérifie la version publiée
dans ce dépôt (`manifest.json`), télécharge les fichiers modifiés et les met en cache
local. Aucune réinstallation manuelle n'est nécessaire — il suffit de pousser une
nouvelle version dans le dépôt.

## Lancer le launcher

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

Ou activer GitHub Pages (Settings > Pages > branche `main`) : le launcher sera
accessible en ligne et se mettra à jour tout seul à chaque publication.

> Le protocole `file://` bloque les téléchargements : utilisez un serveur HTTP.

## Fonctionnement

1. Le launcher récupère `manifest.json?nocache=…` (version, liste des fichiers, notes).
2. Si la version diffère du cache local (`localStorage`), il télécharge chaque fichier
   avec une barre de progression et journal.
3. Hors ligne, il démarre sur la version en cache.
4. Le bouton **JOUER** injecte les fichiers en cache (scripts puis CSS) et appelle
   `window.PLT_GAME.mount(root)`.

## Publier une mise à jour

1. Modifier les fichiers du contenu (ex. `game/main.js`) ou en ajouter.
2. Lister les fichiers dans `manifest.json` et **incrémenter `version`**.
3. Pousser sur `main` : le launcher des utilisateurs se mettra à jour automatiquement
   au prochain démarrage.

## Structure

```
index.html            # le launcher (autonome)
manifest.json         # version + fichiers à charger + notes de version
game/main.js          # contenu chargé par le launcher (point d'entrée PLT_GAME)
tests/                # tests Node (npm test)
```

## Tests

```bash
npm test
```
