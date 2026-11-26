# Sauvegarder Rennes Mini World

La sauvegarde est répartie entre deux publications GitHub. Elles totalisent 12,35 Go. Le site v7 affiche 773 secteurs peints. L’atelier restauré comprend 776 emplacements et 839 versions originales, dont les deux peintures ajoutées après la v7.

| Téléchargement | Contenu |
| --- | --- |
| [Carte v7 et atelier de base](https://github.com/bdubois-builds/rennes-mini-world/releases/tag/carte-v7) | 7,20 Go au total, dont 6,10 Go d’archives de production. Site prêt à héberger, originaux PNG et leurs anciennes versions, fichiers de travail, données d’entrée, scripts, historique Git et index de restauration |
| [Complément de l’atelier du 26 novembre](https://github.com/bdubois-builds/rennes-mini-world/releases/tag/atelier-2026-11-26) | 5,15 Go. Peintures et fichiers de travail ajoutés depuis la v7, cache IGN archivé, documents géographiques et rendus historiques |

## Récupérer tous les fichiers

Téléchargez [telecharger.py](https://raw.githubusercontent.com/bdubois-builds/rennes-mini-world/main/sauvegarde/telecharger.py), puis lancez la commande suivante dans le dossier où vous l’avez enregistré, avec Python 3.8 ou ultérieur.

```sh
python3 telecharger.py
```

Le script télécharge les deux publications dans le dossier `Rennes-sauvegarde` et vérifie chaque fichier par son empreinte SHA-256. En cas d’interruption, relancez la même commande. Sur Windows, utilisez `py telecharger.py`.

## Héberger la carte

Décompressez [Rennes-site-personnel-v7.zip](https://github.com/bdubois-builds/rennes-mini-world/releases/download/carte-v7/Rennes-site-personnel-v7.zip) dans le dossier public de votre hébergement statique. Les 1 405 tuiles WebP, les illustrations, les animations et l’interface sont incluses.

## Reprendre la production

Commencez par le guide de [Rennes-production-index.zip](https://github.com/bdubois-builds/rennes-mini-world/releases/download/carte-v7/Rennes-production-index.zip) pour restaurer la base v7. La page du complément indique comment retrouver l’état plus récent et les données IGN.
