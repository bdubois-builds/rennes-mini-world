#!/usr/bin/env python3
"""Sauvegarde indépendante du site public Côte d’Émeraude (Python 3.9+)."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
from http.client import HTTPException
import json
import os
from pathlib import Path
import random
import re
import sys
from tempfile import TemporaryDirectory
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from zipfile import ZIP_STORED, ZipFile, ZipInfo

BASE = "https://cote-emeraude-mini-world.aquilabubo.chatgpt.site/"
ARCHIVE = "Cote-Emeraude-mini-world.zip"
OUTPUT = Path("/tmp/archive-cote-emeraude")
MANIFEST = "inventaire.json"
COUNT = 788
TRIES = 5
MAX_MANIFEST = 2 * 1024 * 1024
MAX_FILE = 32 * 1024 * 1024
MAX_TOTAL = 300 * 1024 * 1024
HASH = re.compile("[0-9a-f]{64}")
COMPONENT = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9._-]*")


def retry_after(value):
    if value is None:
        return 0
    try:
        return max(0, float(int(value)))
    except (ValueError, OverflowError):
        try:
            until = parsedate_to_datetime(value)
            return max(0, (until - datetime.now(timezone.utc)).total_seconds())
        except (TypeError, ValueError, OverflowError):
            return 0


def fetch(name, expected_hash, limit, exact_size=None):
    # La route HTML publique peut varier selon le client. Le fichier adjacent
    # conserve l'entrée HTML avant déploiement, avec le même contrôle que le reste.
    if name == "index.html":
        source = Path(__file__).resolve().with_name("index.html")
        data = source.read_bytes()
        if len(data) != exact_size or sha256(data).hexdigest() != expected_hash:
            raise ValueError("index.html: original différent du manifeste")
        return data
    request = Request(BASE + name, headers={"Accept-Encoding": "identity",
                                           "User-Agent": "Cote-Emeraude-Backup/1.0"})
    for attempt in range(TRIES):
        pause = 0
        try:
            with urlopen(request, timeout=25) as response:
                if response.status != 200:
                    raise ValueError(f"{name}: HTTP {response.status}")
                data = response.read(limit + 1)
            if len(data) > limit or (exact_size is not None and len(data) != exact_size):
                raise ValueError(f"{name}: taille incorrecte")
            if sha256(data).hexdigest() != expected_hash:
                raise ValueError(f"{name}: SHA-256 incorrect")
            return data
        except HTTPError as error:
            try:
                if error.code not in (408, 425, 429, 500, 502, 503, 504):
                    raise
                pause = retry_after(error.headers.get("Retry-After"))
                if pause > 120 or attempt + 1 == TRIES:
                    raise
            finally:
                error.close()
        except (URLError, TimeoutError, ConnectionError, HTTPException):
            if attempt + 1 == TRIES:
                raise
        time.sleep(max(pause, 2 ** attempt + random.random()))


def validated_rows(data):
    document = json.loads(data.decode("utf-8"))
    rows = document.get("files") if isinstance(document, dict) else None
    if not isinstance(rows, list) or len(rows) != COUNT:
        raise ValueError(f"Le manifeste doit énumérer {COUNT} fichiers.")
    seen = {MANIFEST.casefold()}
    total = 0
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Entrée de manifeste incorrecte.")
        name, size, digest = row.get("path"), row.get("bytes"), row.get("sha256")
        if not isinstance(name, str) or not all(COMPONENT.fullmatch(c) for c in name.split("/")):
            raise ValueError("Chemin de fichier non sûr dans le manifeste.")
        if name.casefold() in seen:
            raise ValueError(f"Entrée en double : {name}")
        if type(size) is not int or not 0 <= size <= MAX_FILE:
            raise ValueError(f"{name}: taille non autorisée")
        if not isinstance(digest, str) or not HASH.fullmatch(digest):
            raise ValueError(f"{name}: format SHA-256 incorrect")
        seen.add(name.casefold())
        total += size
    if total > MAX_TOTAL:
        raise ValueError("La taille totale du manifeste dépasse la limite de cette sauvegarde.")
    for name in seen:
        if any("/".join(name.split("/")[:i]) in seen for i in range(1, name.count("/")+1)):
            raise ValueError(f"Collision entre fichier et répertoire : {name}")
    return rows


def write_member(archive, name, data):
    info = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
    info.create_system = 3
    info.external_attr = 0o100644 << 16
    archive.writestr(info, data, ZIP_STORED)


def build(manifest_hash):
    manifest = fetch(MANIFEST, manifest_hash, MAX_MANIFEST)
    entries = validated_rows(manifest)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=OUTPUT) as temp:
        staging = Path(temp)
        candidate = staging / ARCHIVE
        with ZipFile(candidate, "w") as archive, ThreadPoolExecutor(max_workers=6) as pool:
            write_member(archive, MANIFEST, manifest)
            # Keep memory bounded to one batch even if a slow response is retried.
            for start in range(0, len(entries), 24):
                batch = entries[start:start+24]
                jobs = [pool.submit(fetch, e["path"], e["sha256"], e["bytes"], e["bytes"])
                        for e in batch]
                for entry, job in zip(batch, jobs):
                    write_member(archive, entry["path"], job.result())
        archive_hash = sha256()
        with candidate.open("rb") as source:
            for block in iter(lambda: source.read(1024*1024), b""):
                archive_hash.update(block)
        sums = staging / "SHA256SUMS.txt"
        sums.write_text(f"{archive_hash.hexdigest()}  {ARCHIVE}\n", encoding="ascii")
        os.replace(candidate, OUTPUT / ARCHIVE)
        os.replace(sums, OUTPUT / sums.name)
    print(f"{len(entries)} fichiers et leur manifeste vérifiés. Archive : {archive_hash.hexdigest()}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest-sha256", required=True, help="SHA-256 attendu de inventaire.json")
    args = parser.parse_args()
    if not HASH.fullmatch(args.manifest_sha256):
        parser.error("Le SHA-256 attendu doit contenir 64 caractères hexadécimaux minuscules.")
    try:
        build(args.manifest_sha256)
    except (OSError, ValueError, HTTPException) as error:
        print(f"Sauvegarde interrompue : {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
