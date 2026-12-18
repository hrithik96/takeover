"""Package optional public development clips after verifying all bytes."""
import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_STORED

root = Path(sys.argv[1])
target = Path(sys.argv[2])
media = json.loads((root / 'manifest.json').read_text())
checks = dict(line.split('  ')[::-1] for line in (root / 'SHA256SUMS').read_text().splitlines())
assert len(checks) == 12
for name, digest in checks.items():
    if Path(name).name != name or not name.endswith('.mp4'):
        raise ValueError(name)
    if hashlib.sha256((root / name).read_bytes()).hexdigest() != digest:
        raise ValueError(name)
with ZipFile(target, 'w', compression=ZIP_STORED) as z:
    for file in sorted([*checks, 'manifest.json', 'manifest.csv', 'SHA256SUMS', 'README.md']):
        info = ZipInfo('physics_samples/' + file, (2026, 12, 18, 0, 0, 0))
        info.external_attr = 0o100644 << 16
        body = (root / file).read_bytes()
        if str(Path.home()).encode() in body:
            raise ValueError('Private path')
        z.writestr(info, body)
with ZipFile(target) as z:
    if z.testzip() is not None:
        raise ValueError('CRC failure')
