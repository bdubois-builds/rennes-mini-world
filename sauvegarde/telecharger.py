#!/usr/bin/env python3
"""Télécharge et vérifie les deux parties de la sauvegarde de Rennes Mini World."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
from urllib.request import Request, urlopen

DEPOT = "bdubois-builds/rennes-mini-world"
EDITIONS = ("carte-v7", "atelier-2026-11-26")


def ouvrir(url, debut=0):
    headers = {"User-Agent": "Rennes-Mini-World-backup"}
    if debut:
        headers["Range"] = f"bytes={debut}-"
    return urlopen(Request(url, headers=headers), timeout=120)


def empreinte(chemin):
    somme = hashlib.sha256()
    with chemin.open("rb") as flux:
        for bloc in iter(lambda: flux.read(2**20), b""):
            somme.update(bloc)
    return somme.hexdigest()


def telecharger(fichier, dossier):
    nom = fichier["name"]
    if Path(nom).name != nom or nom in (".", ".."):
        raise ValueError(f"Nom de fichier inattendu : {nom}")
    taille = fichier["size"]
    algorithme, valeur = fichier["digest"].split(":", 1)
    if algorithme != "sha256" or len(valeur) != 64:
        raise ValueError(f"Empreinte manquante : {nom}")
    cible = dossier / nom
    if cible.exists():
        if cible.stat().st_size == taille and empreinte(cible) == valeur:
            print(f"Déjà vérifié : {nom}", flush=True)
            return
        raise ValueError(f"Le fichier existant diffère de la sauvegarde : {cible}")
    partiel = cible.with_name(cible.name + ".part")
    debut = partiel.stat().st_size if partiel.exists() else 0
    if debut > taille:
        raise ValueError(f"Fichier partiel plus grand que prévu : {partiel}")
    if debut < taille or not partiel.exists():
        print(f"Téléchargement : {nom} ({taille / 1e6:.1f} Mo)", flush=True)
        with ouvrir(fichier["browser_download_url"], debut) as reponse:
            reprise = reponse.status == 206
            if reprise and not reponse.headers.get("Content-Range", "").startswith(f"bytes {debut}-"):
                raise ValueError(f"Plage de reprise inattendue pour {nom}")
            with partiel.open("ab" if reprise else "wb") as sortie:
                shutil.copyfileobj(reponse, sortie, 2**20)
    if partiel.stat().st_size != taille:
        raise ValueError(f"Téléchargement incomplet : relancez la commande pour {nom}")
    if empreinte(partiel) != valeur:
        partiel.unlink()
        raise ValueError(f"Échec de vérification : relancez la commande pour {nom}")
    os.replace(partiel, cible)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dossier", nargs="?", type=Path, default=Path("Rennes-sauvegarde"))
    args = parser.parse_args()
    for edition in EDITIONS:
        with ouvrir(f"https://api.github.com/repos/{DEPOT}/releases/tags/{edition}") as flux:
            version = json.load(flux)
        fichiers = version["assets"]
        if version["draft"] or not fichiers:
            raise ValueError(f"Édition indisponible : {edition}")
        dossier = args.dossier / edition
        dossier.mkdir(parents=True, exist_ok=True)
        for fichier in fichiers:
            telecharger(fichier, dossier)
    print(f"Sauvegarde vérifiée dans {args.dossier.resolve()}")


if __name__ == "__main__":
    main()
