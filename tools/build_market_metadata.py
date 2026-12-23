"""Build the separate managed Market contract for the reviewed Buyers transition.

Run after the standard ZIP and .update.json have been built. Supply both exact
archives, and explicitly pass the previously reviewed SHA-256 of the new ZIP.
"""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import stat
import zipfile

MOD = 'npc-market-buyers'
REPOSITORY = 'V0nCleef/EveJS-NPC-Market-Buyers'
PREVIOUS_SHA = 'a16ed3e35acac4f42fd717f026532324e1f1778d22dcbbea942bd0a19874b702'
SOURCE_SHA = 'baae572e516b5411bcdf6a2dca8c5849c50c5723f6ea6ca12617d36cfb2e5276'


def check(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read(path, version, expected):
    check(re.fullmatch('[a-f0-9]{64}', expected) and not path.is_symlink() and path.is_file()
          and path.stat().st_size <= 64 * 1024**2, 'Invalid archive or digest')
    with path.open('rb') as stream:
        check(hashlib.file_digest(stream, 'sha256').hexdigest() == expected, 'Unexpected archive SHA-256')
        stream.seek(0)
        files = {}
        with zipfile.ZipFile(stream) as archive:
            members = archive.infolist()
            check(0 < len(members) <= 1024 and sum(i.file_size for i in members) <= 256 * 1024**2, 'Unexpected package size')
            for item in members:
                key = item.filename.removeprefix(MOD + '/')
                check(item.filename == MOD + '/' + key and key and not re.search(r'[:\\]',key)
                      and not any(p in ('', '.', '..') for p in key.split('/'))
                      and not item.is_dir() and not stat.S_ISLNK(item.external_attr >> 16)
                      and key.casefold() not in {f.casefold() for f in files}, 'Unexpected ZIP entry')
                files[key] = archive.read(item)
        stream.seek(0)
        check(hashlib.file_digest(stream, 'sha256').hexdigest() == expected, 'Archive changed during inspection')
    manifest = json.loads(files['evejs-launcher.mod.json'])
    check(manifest['id'] == MOD and manifest['version'] == version == json.loads(files['package.json'])['version']
          and manifest['updates']['repository'] == REPOSITORY and path.name == manifest['updates']['asset'].replace('{version}', version)
          and 'loader.js.disabled' in files and 'loader.js' not in files, 'Package identity mismatch')
    return files, manifest


def fingerprint(files):
    records = {}
    for key, data in files.items():
        name = 'loader.js' if key == 'loader.js.disabled' else key
        records[name] = hashlib.sha256(data).digest()
        for parent in PurePosixPath(name).parents:
            if parent.parts:
                records[parent.as_posix()] = None
    h = hashlib.sha256()
    for path, value in sorted(records.items()):
        # Match the launcher's two-byte separator (backslash and zero).
        h.update((b'D' if value is None else b'F') + path.encode() + b'\\0' + (value or b''))
    return h.hexdigest()


def build(previous, candidate, approved):
    old, before = read(previous, '0.1.40', PREVIOUS_SHA)
    new, after = read(candidate, '0.1.41', approved)
    meta = json.loads(candidate.with_suffix('.update.json').read_bytes())
    check(meta == dict(schemaVersion=1,id=MOD,version='0.1.41',asset=candidate.name), 'Expected the standard release sidecar')
    check('0.1.40' in after['launcherApi']['enabledUpdate']['fromVersions'], 'Previous version not supported')
    for doc in (before,after):
        doc.pop('version')
        doc['launcherApi']['enabledUpdate'].pop('fromVersions')
    check(before == after, 'Lifecycle or Docker recipe changed')
    entry = after['docker']['serverHelper']['path']
    prefix = after['docker']['image']['sourceDirectory'] + '/'
    for files in (old,new):
        inventory = sorted((name[len(prefix):],digest(b)) for name,b in files.items() if name.startswith(prefix))
        check(digest(json.dumps(inventory, separators=(',',':')).encode()) == SOURCE_SHA, 'Unreviewed Market build inputs')
        check(all(cap in files[prefix+'src/rpc.rs'] for cap in (b'"conditional-fill-v1"',b'"idempotent-fill-v1"')), 'Missing Market capabilities')
    return dict(protocol='evejs-managed-market-update-v1',id=MOD,fromVersion='0.1.40',version='0.1.41',
                fromPackageFingerprint=fingerprint(old),zipSHA256=approved,imageSourceSHA256=SOURCE_SHA,
                serverHelper=entry,serverHelperSHA256=digest(new[entry]))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous',type=Path)
    parser.add_argument('candidate',type=Path)
    parser.add_argument('--approved-sha256',required=True)
    args = parser.parse_args()
    evidence = build(args.previous,args.candidate,args.approved_sha256)
    with args.candidate.with_suffix('.managed-update.json').open('x',encoding='utf-8',newline='\n') as stream:
        stream.write(json.dumps(evidence,indent=2)+'\n')
