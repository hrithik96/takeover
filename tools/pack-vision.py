"""Archive the static AI player with licenses, offline weights and a loopback launcher."""
import hashlib
import runpy
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
site = root / 'dist/site'
output = root / 'dist/Takeover-AI.zip'
serve = root / 'tools/serve-vision.py'
assets = runpy.run_path(str(serve))['ALLOWED']
files = {p[1:]: site / p[1:] for p in assets}
files['serve-vision.py'] = serve
for p in ('LICENSE', 'SECURITY.md', 'docs/MEDIA.md', 'docs/VISION.md', 'gallery/MEDIA.md',
          'outdoors/MEDIA.md', 'docs/moments.md', 'docs/forecast.md', 'docs/scene-eval.md',
          'docs/local-vision.md'):
    files[p] = root / p
files['START.txt'] = b"""TAKEOVER  /  Local AI player

Extract the entire folder. With Python 3.10+ installed, open a terminal in
this folder and run

    python3 serve-vision.py --open

On a Mac you can also run Open Takeover.command. For best results use Chrome.
To stop, press Control-C in the terminal. Choose a different port with --port
if 8080 is in use. Opening index.html directly disables browser model loading.

Choose Library, Uphill return, Predict the path. Or open your own local
video. All models in this package run inside your browser. The model files
are included, so no internet connection or account is required. In the
launcher, SmolVLM2 checks uncertain moments automatically. You can use the
motion controls while it works, or cancel the check. To keep the second
model manual, open http://127.0.0.1:8080/#ai in a fresh tab.

See docs/VISION.md for model notices and docs/MEDIA.md for clip credits.
Some documentation links refer to files in the separate source distribution.
"""
files['Open Takeover.command'] = b'#!/bin/zsh\nset -eu\ncd "${0:A:h}"\nexec python3 serve-vision.py --open\n'
checks = []
with ZipFile(output, 'w') as archive:
    for name, source in sorted(files.items()):
        if isinstance(source, Path):
            if source.resolve() != source or not source.is_file():
                raise ValueError(name)
            data = source.read_bytes()
        else:
            data = source
        if not data or str(Path.home()).encode() in data:
            raise ValueError(name)
        meta = ZipInfo('Takeover-AI/' + name, (2026, 12, 20, 0, 0, 0))
        meta.create_system = 3
        meta.external_attr = (0o100755 if name.endswith('.command') else 0o100644) << 16
        archive.writestr(meta, data, compress_type=ZIP_DEFLATED, compresslevel=3)
        checks.append((meta.filename, hashlib.sha256(data).hexdigest()))
with ZipFile(output) as archive:
    for name, digest in checks:
        if hashlib.sha256(archive.read(name)).hexdigest() != digest:
            raise ValueError(name)
print(output.name, output.stat().st_size, 'bytes verified')
