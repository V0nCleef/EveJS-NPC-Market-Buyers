"""Package only authored mod files and corresponding open native source."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile
from tools.build_update_metadata import build as build_update_metadata

root = Path(__file__).resolve().parent
version = json.loads((root / 'package.json').read_text())['version']
manifest = json.loads((root / 'evejs-launcher.mod.json').read_text())
prefix = manifest['id']
asset = manifest['updates']['asset'].replace('{version}', version)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--output-dir', type=Path, default=root / 'dist',
                    help='Destination directory; use a separate directory for rebuild checks.')
output = parser.parse_args().output_dir.resolve()
output.mkdir(parents=True, exist_ok=True)
archive = output / asset
files = [root / name for name in (
    'loader.js.disabled', 'helper.js', 'evejs-launcher.mod.json',
    'README.md', 'CHANGELOG.md', 'DOCKER-PORT.md', 'VERIFICATION.md', 'build-payload.cjs', 'build-locales.py',
    'docs/LINUX_SUPPORT.md', 'tools/build_linux_payload.py',
    'WALLET-COMPATIBILITY.md', 'tools/build_wallet_contracts.cjs')]
for folder in ('lib', 'client', 'screenshots', 'payload', 'native/market-server/src',
               'native/market-server/crates', 'docker'):
    files.extend(p for p in (root / folder).rglob('*') if p.is_file())
files.extend(p for p in (root/'native/market-server-2611253').rglob('*') if p.is_file())
files.extend(root / ('native/market-server/' + name) for name in (
    'Cargo.toml', 'Cargo.lock', 'config/market-server.example.toml'))
package = json.loads((root / 'package.json').read_text())
package.pop('scripts', None)
license_bytes = (root / 'LICENSE').read_bytes()
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as target:
    for file in sorted(files):
        if file.suffix == '.pyc' or '__pycache__' in file.parts:
            continue
        target.write(file, prefix + '/' + file.relative_to(root).as_posix())
    newline = '\r\n' if b'\r\n' in (root / 'package.json').read_bytes() else '\n'
    target.writestr(prefix + '/package.json', (json.dumps(package, indent=2) + '\n').replace('\n', newline))
    target.writestr(prefix + '/LICENSE', license_bytes)
with zipfile.ZipFile(archive) as check:
    assert check.testzip() is None
    assert not any('/evidence/' in name or '/target/' in name or '/.tools/' in name for name in check.namelist())
sidecar = build_update_metadata(archive, overwrite=True)
receipt = {'archive': str(archive), 'sha256': hashlib.sha256(archive.read_bytes()).hexdigest(),
           'bytes': archive.stat().st_size, 'entries': len(check.namelist()),
           'updateMetadata': str(sidecar),
           'updateMetadataSHA256': hashlib.sha256(sidecar.read_bytes()).hexdigest()}
(output / 'package.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps(receipt))
