#!/usr/bin/env python3
"""Reconstituer le paquet autonome de l’atlas Côte d’Émeraude."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen
from zipfile import ZipFile, ZipInfo
import zlib

SITE = "https://cote-emeraude-mini-world.aquilabubo.chatgpt.site/"
V1 = "https://github.com/bdubois-builds/rennes-mini-world/releases/download/cote-emeraude-2026-12-02/Cote-Emeraude-mini-world.zip"
V1_HASH = "e9569d60b32af278331cce3597f207abcd820cf0805bcc3649581d370cbe242a"
V1_BYTES = 91157156
MANIFEST = "inventaire.json"
ARCHIVE = "Cote-Emeraude-miniatures.zip"
PAINTINGS = "Cote-Emeraude-40-planches.zip"
MAX_MANIFEST = 4 * 1024**2


def check(data, expected_hash, expected_size, name):
    if len(data) != expected_size or sha256(data).hexdigest() != expected_hash:
        raise ValueError(f"Le fichier {name} diffère de l’inventaire")
    return data


def download(url, expected_hash, expected_size):
    request = Request(url, headers={"Accept-Encoding": "identity", "Cache-Control": "no-cache",
                                    "User-Agent": "Cote-Emeraude-Atlas/2"})
    for attempt in range(5):
        try:
            with urlopen(request, timeout=60) as response:
                data = response.read(expected_size + 1)
            return check(data, expected_hash, expected_size, url)
        except (URLError, TimeoutError, ConnectionError, ValueError) as error:
            if isinstance(error, HTTPError) and error.code not in (408, 425, 429, 500, 502, 503, 504):
                raise
            if attempt == 4:
                raise
            time.sleep(2 ** attempt)


def rows_from(data, manifest_hash):
    if len(data) > MAX_MANIFEST or sha256(data).hexdigest() != manifest_hash:
        raise ValueError("L’empreinte du manifeste ne correspond pas")
    rows = json.loads(data)["files"]
    names = {MANIFEST.casefold()}
    for entry in rows:
        name, size, digest = entry["path"], entry["bytes"], entry["sha256"]
        if (any(part in ("", ".", "..") for part in name.split("/")) or "\\" in name
                or any(ord(c) < 32 for c in name) or ":" in name or name.casefold() in names):
            raise ValueError(f"Chemin incompatible dans l’inventaire : {name!r}")
        if type(size) != int or size < 0 or len(digest) != 64 or any(c not in "0123456789abcdef" for c in digest):
            raise ValueError(f"Taille ou empreinte incorrecte pour {name!r}")
        names.add(name.casefold())
    for name in names:
        parts = name.split("/")
        if any("/".join(parts[:n]) in names for n in range(1,len(parts))):
            raise ValueError(f"Conflit de noms pour {name!r}")
    if not rows or "index.html" not in names:
        raise ValueError("L’index du site manque dans l’inventaire")
    return rows


def member(z, name, data):
    item = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
    item.create_system = 3
    item.external_attr = 0o100644 << 16
    z.writestr(item, data)


def write_archive(path, manifest, rows, get_file):
    with ZipFile(path, "w") as output, ThreadPoolExecutor(max_workers=8) as pool:
        member(output, MANIFEST, manifest)
        for start in range(0, len(rows), 12):
            batch = rows[start:start+12]
            for entry, data in zip(batch, pool.map(get_file, batch)):
                member(output, entry["path"], check(data, entry["sha256"], entry["bytes"], entry["path"]))


def painting_archive(site_zip, target):
    prefix = "sources/carte-peinte/"
    with ZipFile(site_zip) as source, ZipFile(target, "w") as output:
        layout = source.read(prefix + "layout.json")
        plates = [plate["key"] for plate in json.loads(layout)["plates"]]
        expected = {f"{column}-{row}" for column in range(8) for row in range(5)}
        if len(plates) != 40 or set(plates) != expected:
            raise ValueError("Les quarante emprises attendues sont absentes du plan")
        member(output, "cote-emeraude.jpg", source.read("peinture/cote-emeraude.jpg"))
        member(output, "layout.json", layout)
        for key in plates:
            name = f"originaux/{key}.png"
            member(output, name, source.read(prefix + name))


def zip_hash(path):
    h = sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024**2), b""):
            h.update(chunk)
    return h.hexdigest()


def read_sources(path):
    compressed = base64.b64decode(path.read_bytes().strip(), validate=True)
    return json.loads(zlib.decompress(compressed).decode("utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest-sha256", required=True)
    parser.add_argument("--zip-sha256", required=True)
    parser.add_argument("--paintings-sha256", required=True)
    parser.add_argument("--manifest-bytes", type=int, required=True)
    parser.add_argument("--sources", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if not 0 < args.manifest_bytes <= MAX_MANIFEST:
        parser.error("Taille du manifeste incorrecte")
    manifest = download(SITE + MANIFEST, args.manifest_sha256, args.manifest_bytes)
    rows = rows_from(manifest, args.manifest_sha256)
    origins = read_sources(args.sources)
    args.output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output) as folder:
        stage = Path(folder)
        previous = stage / "edition-precedente.zip"
        previous.write_bytes(download(V1, V1_HASH, V1_BYTES))
        with ZipFile(previous) as old_zip:
            old = {r["path"]:r["sha256"] for r in json.loads(old_zip.read(MANIFEST))["files"]}
            def get_file(entry):
                name = entry["path"]
                if name in origins:
                    return origins[name].encode("utf-8")
                if old.get(name) == entry["sha256"]:
                    return old_zip.read(name)
                return download(SITE + quote(name, safe="/"), entry["sha256"], entry["bytes"])
            candidate = stage / ARCHIVE
            write_archive(candidate, manifest, rows, get_file)
        paintings = stage / PAINTINGS
        painting_archive(candidate, paintings)
        sums = []
        for path, expected in ((candidate, args.zip_sha256), (paintings, args.paintings_sha256)):
            if zip_hash(path) != expected:
                raise ValueError(f"{path.name} diffère du paquet de référence")
            sums.append(f"{expected}  {path.name}")
        for path in (candidate, paintings):
            path.replace(args.output / path.name)
        (args.output / "SHA256SUMS.txt").write_text("\n".join(sums)+"\n", encoding="ascii")
    print(f"{len(rows)} fichiers et leur manifeste vérifiés.")

if __name__ == "__main__":
    main()
