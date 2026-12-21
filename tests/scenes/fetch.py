"""Fetch only the twelve public, hash-pinned evaluation clips."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess

here = Path(__file__).resolve().parent
folder = here.parents[1] / 'dist/scene-eval/clips'
folder.mkdir(parents=True, exist_ok=True)
raw = (here / 'manifest.json').read_bytes()
if sha256(raw).hexdigest() != 'c91428838f4f168ce0f7e65eaa622dae5e2676cbe16d847de3be4eea0e345c41':
    raise ValueError('Unexpected fixture list')
for row in json.loads(raw):
    target = folder / (row['id'] + '.mp4')
    if not target.exists():
        data = subprocess.check_output(['curl', '--proto', '=https', '--max-time', '120',
                                        '--max-filesize', str(row['size']), '--retry', '2',
                                        '-fsS', row['source']])
        if len(data) != row['size'] or sha256(data).hexdigest() != row['sha256']:
            raise ValueError('Download mismatch for ' + target.name)
        target.write_bytes(data)
    if sha256(target.read_bytes()).hexdigest() != row['sha256']:
        raise ValueError('File mismatch for ' + target.name)
    print('Verified', target.name)
