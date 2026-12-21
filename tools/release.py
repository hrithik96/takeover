"""Build reproducible, local-only archives. Never invokes Git or a remote service."""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT.parent
SOURCE_FILES = ['.gitattributes', '.github/ISSUE_TEMPLATE/bug.yml', '.github/pull_request_template.md',
                '.gitignore', '.github/workflows/checks.yml', '.github/workflows/pages.yml', 'README.md', 'CONTRIBUTING.md',
                'LICENSE', 'SECURITY.md', 'START.txt', 'package.json']
FOLDERS = {'gallery': {'.mp4','.jpg','.json','.md'}, 'outdoors': {'.mp4','.jpg','.json','.md'},
           'native': {'.swift','.md','.cjs'},
           'src': {'.css','.js', '.html', '.md', '.json', '.cjs'},
           'docs': {'.json', '.js', '.html', '.md', '.cjs', '.csv', '.jpg', '.gif'},
           'tools': {'.cjs', '.py', '.json'}, 'tests': {'.cjs','.py','.json','.md'},
           'examples': {'.jpg', '.mp4'}}
for suite in ['benchmark', 'confirmation', 'replication']:
    FOLDERS[suite] = {'.json', '.sha256', '.md', '.py'}


def digest(data):
    return sha256(data).hexdigest()


def collect():
    files = {name: ROOT / name for name in SOURCE_FILES}
    files['studio.sha256'] = ROOT / 'studio.sha256'
    allowed = {d: {v['id'] for v in json.loads((ROOT / d / 'manifest.json').read_text())} for d in ['gallery','outdoors']}
    for name, endings in FOLDERS.items():
        for path in (ROOT / name).rglob('*'):
            rel = path.relative_to(ROOT)
            if path.is_symlink():
                raise ValueError(f'Unexpected symbolic link {rel}')
            if path.is_file() and path.suffix in endings and 'clips' not in rel.parts:
                if name in allowed and path.suffix in {'.jpg', '.mp4'} and path.stem not in allowed[name]:
                    raise ValueError(f'Unexpected media {rel}')
                if path.suffix in {'.jpg', '.mp4'} and name == 'examples':
                    if path.stem not in {'0011','0014','0020','blocked','c03','e14','e21',
                                          'example','jump','magnet','movement','second'}:
                        raise ValueError(f'Unlisted example {rel}')
                if name == 'docs' and path.suffix in {'.jpg', '.gif'} and rel.as_posix() not in {'docs/comparison.jpg', 'docs/carom.gif'}:
                    raise ValueError(f'Unlisted image {rel}')
                files[rel.as_posix()] = path
    for name, path in files.items():
        if path.is_symlink() or path.resolve() != ROOT / name or not path.is_file():
            raise ValueError(f'Expected a regular source file at {name}')
    return files


def archive(label, files):
    name = 'Takeover-Studio-' + label
    output = OUTPUT / (name + '.zip')
    with ZipFile(output, 'w') as bundle:
        for rel, path in sorted(files.items()):
            if path.is_symlink() or path.resolve() != path or not path.is_file():
                raise ValueError(f'Unexpected release input {rel}')
            data = path.read_bytes()
            if label == 'player' and rel.endswith('.md'):
                data = re.sub(rb'\[([^]]+)\]\((?!https?://)[^)]+\)', rb'\1', data)
            if not data or str(Path.home()).encode() in data or str(ROOT).encode() in data:
                raise ValueError(f'Empty file or private path in {rel}')
            if path.suffix == '.json':
                json.loads(data)
            info = ZipInfo(name + '/' + rel, date_time=(2026, 12, 18, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            bundle.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as bundle, TemporaryDirectory() as temp:
        if bundle.testzip() is not None:
            raise ValueError('Archive CRC mismatch')
        bundle.extractall(temp)
        folder = Path(temp) / name
        if label == 'source':
            subprocess.run(['node', 'tools/build.cjs'], cwd=folder, check=True)
            subprocess.run(['node', 'tools/verify.cjs', '--snapshot'], cwd=folder, check=True)
            subprocess.run(['npm', 'test'], cwd=folder, check=True)
            player = folder / 'dist' / 'index.html'
        else:
            player = folder / 'index.html'
        if player.read_bytes() != (ROOT / 'dist/index.html').read_bytes():
            raise ValueError('Extracted player mismatch')
    print(name, len(files), 'files')
    return output


if __name__ == '__main__':
    subprocess.run(['node', 'tools/build.cjs'], cwd=ROOT, check=True)
    source = archive('source', collect())
    demo = archive('player', {'index.html': ROOT / 'dist/index.html',
                              'LICENSE': ROOT / 'LICENSE',
                              'MEDIA.md': ROOT / 'docs/MEDIA.md',
                              'gallery/MEDIA.md': ROOT / 'gallery/MEDIA.md',
                              'outdoors/MEDIA.md': ROOT / 'outdoors/MEDIA.md',
                              'SECURITY.md': ROOT / 'SECURITY.md',
                              'START.txt': ROOT / 'START.txt'})
    entries = [source, demo, ROOT / 'dist/index.html']
    preview = ROOT / 'dist/Comparison.mp4'
    if preview.is_file():
        entries.append(preview)
    (OUTPUT / 'Takeover-Studio-SHA256.txt').write_text(''.join(
        f'{digest(path.read_bytes())}  {path.relative_to(OUTPUT).as_posix()}\n' for path in entries))
