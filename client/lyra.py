# -*- coding: utf-8 -*-
"""Presentation only. No wallet, policy or purchase entry points."""
_NMB_LYRA_INDEX = {'Amarr-alert': [47438, '7580d9ad6eaf9279733e1ceef4a3cb9044da20be62ca0dd39b00bc5f82a74cb4'], 'Amarr-awake': [45778, '3d9fa8d28675703227ec225c99e2453f9c778905cf6dcca7e61832914f9a5170'], 'Amarr-snooze': [44834, '6e05b851f96d06f9245169308cadf90b9bdd08271888f798e81a27269d4fce5f'], 'Caldari-alert': [45561, '87277144bf30daed10224a9228a442558049ccd8d0a8ea1beb7798e9decb77a7'], 'Caldari-awake': [43952, '596ad675dcd8170370d0e6e0ee49814961a82433f0779ce95a8eff40051021e1'], 'Caldari-snooze': [42980, '51ad936b56f01ec5ab4d03bb02a1f0308401f051eaf4fa77a9e087345255688d'], 'Gallente-alert': [46422, '6a64ffa2f5ad03e6910825e189b2b12f5553696e31d6cfa6c750c273652e4e94'], 'Gallente-awake': [44773, 'f6c654c0ed4f97f4608963f3ceff61789a40a9cd6583740e45ece7df8d0fd5af'], 'Gallente-snooze': [43759, 'c58a4c2537f4ef06b2f723af5bef97f231ef490f7842ac8108e62ecd0757b80c'], 'Minmatar-alert': [45029, '35a85ca6220dfb84ae3611db3c5c724a0ca6621ca16728ea4381ea64c3989835'], 'Minmatar-awake': [43314, 'e016640dd2628bef862aeeb3b6fbd0dd459effa512832772fc244855b694f741'], 'Minmatar-snooze': [42549, '634a10f1993ca8904475938ea9c7c7773613908579fa36cb6cc047bec93f50f0'], 'Neutral-alert': [46994, '777a20727352ffcdbb56bddcca40f4f547880a87f4170555204d37c7aa55b328'], 'Neutral-awake': [45411, 'd38f2c12fd9ffaa68a108ab4f32ae1523db72e3f25dd89fcd18bf15a7e84f188'], 'Neutral-snooze': [44444, '3c61776ff3cf79d688608b14d87edb26ca91a0fe953a6740a317db455ad6c422']}
_NMB_UNIFORMS = {1:'Caldari', 2:'Minmatar', 4:'Amarr', 8:'Gallente'}
_NMB_COLOURS = {'Caldari':(.44,.77,1.,1.), 'Amarr':(.98,.79,.45,1.),
    'Minmatar':(1.,.58,.39,1.), 'Gallente':(.408,.686,.663,1.), 'Neutral':(.79,.80,.91,1.)}


def _nmb_orbit_choice(data):
    if not data or len(data) > 65536 or b'\0' in data:
        return None
    section = choice = None
    for line in data.decode('utf-8-sig').splitlines():
        line = line.strip()
        if line.startswith('['):
            section = line
        elif section == '[General]' and line.partition('=')[0].strip() == 'empire':
            value = line.partition('=')[2].strip()
            if choice is not None or value not in ('Amarr','Caldari','Gallente','Minmatar'):
                return None
            choice = str(value)
    return choice


def _nmb_orbit_path(env, paths):
    # Only the current client user's Orbit settings. The server and the
    # market never supply a path, profile name or a preference.
    if env.get('STEAM_COMPAT_DATA_PATH'):
        base = env.get('XDG_CONFIG_HOME', '')
        if not base.startswith('/'):
            home = env.get('HOME', '')
            if not home.startswith('/'):
                return None
            base = home.rstrip('/') + '/.config'
        if base.startswith('//') or any(part in ('.','..') for part in base.split('/')) or ':' in base:
            return None
        if paths.sep == '\\':
            base = 'Z:' + base.replace('/', '\\')
        return paths.join(base, 'evejs-launcher', 'orbit.ini')
    base = env.get('APPDATA', '')
    if not paths.isabs(base) or base.startswith(('\\\\', '//')) or paths.normpath(base) != base:
        return None
    return paths.join(base, 'EveJS-Launcher', 'orbit.ini')


def _nmb_orbit():
    # One bounded local read per opening. Missing or invalid files are normal
    # on older clients. Never upload this file or use it for market decisions.
    try:
        import os
        import stat
        shared = os.environ.get('AUTOMINING_LYRA_FACTION')
        if shared in ('Amarr','Caldari','Gallente','Minmatar'):
            return shared
        # A non-Launcher client must ignore old settings from an unrelated run.
        if (os.environ.get('EVEJS_PROXY_LOCAL_INTERCEPT') != '1' or
                os.environ.get('EVEJS_PROXY_UNHANDLED_HOST_POLICY') != 'block' or
                not os.environ.get('EVEJS_DARKLY_BLOCK_HOSTS')):
            return None
        path = _nmb_orbit_path(os.environ, os.path)
        if not path or os.path.islink(path) or os.path.islink(os.path.dirname(path)):
            return None
        info = os.stat(path)
        if not stat.S_ISREG(info.st_mode) or info.st_size > 65536 or getattr(info,'st_file_attributes',0) & 1024:
            return None
        with open(path,'rb') as f:
            return _nmb_orbit_choice(f.read(65537))
    except Exception:
        return None


def _nmb_origin(owner):
    session = getattr(owner, 'session', None)
    if session is None or not getattr(session, 'charid', None) or session.charid != getattr(owner, 'characterID', None):
        return 'Neutral'
    choice = _nmb_orbit()
    if choice:
        return choice
    race = getattr(session, 'raceID', None)
    if race is None:
        race = getattr(session, 'raceid', None)
    return _NMB_UNIFORMS.get(race, 'Neutral') if type(race) in (int, long) else 'Neutral'


def _nmb_pose(status, count, fresh, phase):
    if status.get('ready') is False or status.get('lastError') or phase in ('recovery_blocked', 'buying_error', 'unavailable'):
        return 'alert'
    if (fresh and type(count) in (int, long) and count == 0 and phase in ('active', 'paused')
            and status.get('ready') is True and status.get('pending') == 0
            and not status.get('busy') and not status.get('catchingUp')):
        return 'snooze'
    return 'awake'


def _nmb_portrait(owner, key, current):
    import os
    import base64
    import hashlib
    size, digest = _NMB_LYRA_INDEX[key]
    if not 64 <= size <= 65536 or not current():
        return None
    # Copied clients can use very deep Windows profiles. Filenames are just
    # cache keys. The entire SHA-256 and byte count remain mandatory below.
    resource = u'cache:/Pictures/NMB/%s.png' % digest[:32]
    filename = _nmb_blue.paths.ResolvePathForWriting(resource)
    if len(filename) > 243:
        resource = u'cache:/NMB/%s.png' % digest[:20]
        filename = _nmb_blue.paths.ResolvePathForWriting(resource)

    def verified(data):
        return (len(data) == size and data[:8] == b'\x89PNG\r\n\x1a\n' and
                hashlib.sha256(data).hexdigest() == digest)

    def cached():
        try:
            with open(filename, 'rb') as stream:
                return verified(stream.read(size + 1))
        except (IOError, OSError):
            return False
    if cached():
        return resource
    chunks = []
    for offset in range(0, size, 16384):
        if not current():
            return None
        request = dict(key=key, digest=digest, offset=offset)
        reply = owner.request('NpcMarketPortrait', _nmb_json.dumps(request))
        encoded = reply.get('chunk')
        if (not current() or any(reply.get(k) != v for k, v in request.items())
                or reply.get('size') != size or not isinstance(encoded, (str, unicode)) or len(encoded) > 21848):
            return None
        body = base64.b64decode(encoded.encode('ascii'))
        if len(body) != min(size-offset, 16384) or base64.b64encode(body) != encoded.encode('ascii'):
            return None
        chunks.append(body)
    data = b''.join(chunks)
    if not current() or not verified(data):
        return None
    parent = os.path.dirname(filename)
    if not os.path.isdir(parent):
        try:
            os.makedirs(parent)
        except OSError:
            if not os.path.isdir(parent):
                return None
    tmp = os.path.join(parent, u'%s-%s.tmp' % (os.getpid(), id(chunks)))
    try:
        with open(tmp, 'wb') as target:
            target.write(data)
        if current() and not cached():
            if os.path.isfile(filename):
                os.remove(filename)
            try:
                os.rename(tmp, filename)
            except OSError:
                if not cached():
                    raise
        return resource if current() and cached() else None
    finally:
        if os.path.isfile(tmp):
            os.remove(tmp)


class _NmbLyra(object):
    """One sprite per window, immutable cache entries and no timer of our own."""
    def __init__(self, window, parent, fallback):
        self.window = window
        self.owner = window.owner
        self.parent = parent
        self.fallback = fallback
        self.origin = _nmb_origin(self.owner)
        self.color = _NMB_COLOURS[self.origin]
        self.sprite = self.zz = self.current = self.loading = None
        self.closed = False
        self.failure = None
        self.known = {}

    def clear(self):
        for child in (self.sprite, self.zz):
            if child is not None:
                try:
                    child.StopAnimations()
                except Exception:
                    pass
                child.Close()
        self.sprite = self.zz = None
        self.fallback.display = True

    def close(self):
        self.closed = True
        self.loading = self.current = None
        self.clear()

    def show(self, pose):
        if self.closed or not self.window.Valid() or not getattr(self.owner, 'session', None):
            return
        key = self.origin + '-' + pose
        if key == self.current and self.sprite is not None:
            return
        if key != self.current:
            self.current = key
            self.clear()
        if self.loading == key:
            return
        if key in self.known:
            self.paint(key, self.known[key])
        else:
            self.loading = key
            self.owner.spawn(self.fetch, key)

    def fetch(self, key):
        def current():
            return not self.closed and self.current == key and self.window.Valid()
        try:
            if not current():
                return
            path = _nmb_portrait(self.owner, key, current)
            if path and current():
                self.known[key] = path
                self.paint(key, path)
            elif current():
                self.failure = 'verification'
        except Exception as error:
            self.failure = type(error).__name__
        finally:
            if self.loading == key:
                self.loading = None

    def paint(self, key, path):
        try:
            from carbonui import uiconst as C
            from carbonui.primitives.sprite import Sprite
            from eve.client.script.ui.control.eveLabel import Label
            from carbonui.uianimations import animations
            self.clear()
            self.sprite = Sprite(parent=self.parent, align=C.TOPLEFT, top=1, width=108, height=108,
                                 texturePath=path, state=C.UI_DISABLED)
            self.fallback.display = False
            self.failure = None
            if key.endswith('-snooze'):
                self.zz = Label(parent=self.parent, align=C.TOPLEFT, left=88, top=10,
                                text=u'z Z', fontsize=14, bold=True, color=self.color, state=C.UI_DISABLED)
                animations.MorphScalar(self.sprite, 'top', 1., 4., duration=3.6, loops=-1, curveType=C.ANIM_WAVE)
                animations.FadeTo(self.zz, startVal=.55, endVal=1., duration=3.6, loops=-1, curveType=C.ANIM_WAVE)
        except Exception as error:
            self.failure = type(error).__name__
            if self.sprite is None:
                self.fallback.display = True

