# Rennes · Mini World

Carte peinte de Rennes à explorer en zoom profond, avec 12 lieux illustrés, des balades et des véhicules en mouvement. Choisissez la lumière de la scène et exportez votre cadrage en carte postale.

![Carte postale du Roazhon Park à l’heure dorée](apercus/Roazhon-Park-heure-doree.png)

## Vie de la carte

Quatre lumières sont proposées : jour, heure dorée, heure bleue et nuit. La nuit, les fenêtres des façades peintes s’allument, les rues prennent la teinte des lampadaires, les voitures roulent phares allumés et le Roazhon Park est éclairé. « Faire tomber la nuit » enchaîne les quatre lumières en une dizaine de secondes.

Ouvrez « Vie de la carte » pour explorer le métro souterrain, le marché des Lices, un soir de match au Roazhon Park ou le cortège imaginaire à République. La vue métro présente les prochains passages STAR pour la station sélectionnée. Les mouvements des rames sont illustratifs. Touchez une station sur le plan pour la choisir.

Un lien terminé par `#scene=metro`, `#scene=marche`, `#scene=match` ou `#scene=cortege` ouvre directement la scène. Une carte postale créée pendant une scène la conserve, avec sa lumière.

## Héberger la carte

Le site est statique. Copiez le contenu de `dist/`, ou décompressez le ZIP de l’édition, dans le dossier public de votre hébergeur. Le fichier `index.html` et ses sous-dossiers doivent rester ensemble. Les chemins sont relatifs et fonctionnent aussi sous un sous-chemin.

Pour essayer la carte en local, lancez la commande ci-dessous depuis la racine du dépôt, puis ouvrez http://localhost:8000 dans votre navigateur.

```sh
python3 -m http.server 8000 --directory dist
```

## Sources et sauvegarde

Le dossier `art/` conserve les sources artistiques de la visionneuse. L’édition v7 réunit le site prêt à héberger, l’historique Git d’origine, les 837 versions des peintures et l’atelier de production. Les archives contiennent un guide de restauration et leurs empreintes SHA-256.

[Télécharger la sauvegarde complète, avec les données IGN et le complément de production](sauvegarde/)

[Édition v7 et fichiers à télécharger](https://github.com/bdubois-builds/rennes-mini-world/releases/tag/carte-v7)

## Crédits

Données IGN · BD ORTHO®, LiDAR HD et BD TOPO®. Limite communale du cadastre Etalab. Licence Ouverte 2.0 pour les données géographiques.
