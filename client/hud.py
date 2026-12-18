# -*- coding: utf-8 -*-
"""Native single-player market dashboard; persistence stays server-side."""

_NMB_HELP_KEYS = dict((key, 'help_' + key) for key in (
    'enabled', 'ironMode', 'offlinePurchases', 'useEveAveragePrices', 'randomBatch', 'minimumBatchPercent', 'batchPercent',
    'chanceAtReference', 'maxPricePercent', 'warnAbovePercent', 'warnBelowPercent',
    'dailyBudgetISK', 'sellerDailyBudgetISK', 'cycleBudgetISK', 'tqDailyVolumePercent',
    'referenceRegionID', 'referenceStationID', 'maxQuoteAgeSeconds',
    'historyLookbackDays'))

# Curated public NPC trade hubs. Station -> system -> region pairs are verified
# against CCP SDE build 3396210; no lookup/network call is needed to open the UI.
_NMB_TRADE_HUBS = (
    (10000002, 'region_forge', ((60003760, 'hub_jita', 'station_jita'),)),
    (10000043, 'region_domain', ((60008494, 'hub_amarr', 'station_amarr'),)),
    (10000032, 'region_sinq_laison', ((60011866, 'hub_dodixie', 'station_dodixie'),)),
    (10000030, 'region_heimatar', ((60004588, 'hub_rens', 'station_rens'),)),
    (10000042, 'region_metropolis', ((60005686, 'hub_hek', 'station_hek'),)))


def _nmb_region_choices(config):
    choices = [(u'{} / {}'.format(_nmb_tr(name), _nmb_tr(stations[0][1])), region)
               for region, name, stations in _NMB_TRADE_HUBS]
    current = config.get('referenceRegionID')
    if current not in [value for text, value in choices]:
        choices.append((_nmb_tr('saved_region', region=current), current))
    return choices


def _nmb_station_choices(regionID, config):
    stations = next((stations for region, name, stations in _NMB_TRADE_HUBS if region == regionID), ())
    choices = [(_nmb_tr(name), station) for station, hub, name in stations]
    saved = config.get('referenceStationID') if regionID == config.get('referenceRegionID') else None
    if saved is not None and saved not in [value for text, value in choices]:
        choices.append((_nmb_tr('saved_station', station=saved), saved))
    selected = saved if saved is not None else choices[0][1]
    return choices, selected


def _nmb_reference_name(config):
    for region, name, stations in _NMB_TRADE_HUBS:
        if region == config.get('referenceRegionID'):
            for station, hub, stationName in stations:
                if station == config.get('referenceStationID'):
                    return u'{} / {}'.format(_nmb_tr(hub), _nmb_tr(name))
            return u'{} / {}'.format(_nmb_tr('saved_station', station=config.get('referenceStationID')), _nmb_tr(name))
    return _nmb_tr('saved_region', region=config.get('referenceRegionID', '?'))


def _nmb_make_window(owner):
    from carbonui import uiconst as C
    from carbonui.control.window import Window
    from carbonui.control.button import Button
    from carbonui.control.combo import Combo
    from carbonui.button.menu import MenuButtonIcon
    from carbonui.control.contextMenu.menuData import MenuData
    from carbonui.primitives.flowcontainer import FlowContainer
    from clientsettings.setting import CharSettingEnum
    from carbonui.control.singlelineedits.singleLineEditInteger import SingleLineEditInteger
    from carbonui.control.singlelineedits.singleLineEditFloat import SingleLineEditFloat
    from carbonui.control.singlelineedits.singleLineEditText import SingleLineEditText
    from carbonui.primitives.container import Container
    from carbonui.primitives.fill import Fill
    from carbonui.primitives.frame import Frame
    from carbonui.primitives.vectorlinetrace import VectorLineTrace
    from carbonui.control.scrollContainer import ScrollContainer
    from eve.client.script.ui.control.eveLabel import Label
    from eve.client.script.ui.control.eveIcon import Icon
    from qtyTooltip.tooltip import GetQtyText
    from qtyTooltip.qtyConst import EDIT_INPUT_TYPE_ISK
    import eveformat
    import evetypes
    import eveicon
    import functools
    import math
    import time

    teal = (0.32, 0.88, 0.86, 1.0)
    white = (0.88, 0.93, 0.95, 1.0)
    muted = (0.58, 0.68, 0.73, 1.0)
    amber = (1.0, 0.68, 0.31, 1.0)
    green = (0.35, 0.95, 0.66, 1.0)
    red = (1.0, 0.32, 0.36, 1.0)
    border = (0.24, 0.39, 0.43, 0.5)

    def stripe(parent, color, top=0):
        return Fill(parent=parent, align=C.TOPLEFT, left=0, top=top, width=3, height=18,
                    color=color, state=C.UI_DISABLED)

    def caption(parent, text, **kwargs):
        kwargs.setdefault('color', muted)
        kwargs.setdefault('fontsize', 13)
        kwargs.setdefault('maxLines', 1)
        kwargs.setdefault('state', C.UI_NORMAL)
        widget = label(parent, text, **kwargs)
        widget.hint = widget.text
        return widget

    class FooterButton(Button):
        # Native Button.Update_Size_ replaces width/height with its intrinsic
        # size. Give it a real size contract rather than stretching TOALL.
        def __init__(self, **kwargs):
            self._nmb_min_width = kwargs.pop('minimumWidth', 120)
            Button.__init__(self, **kwargs)

        def get_intrinsic_width(self):
            return max(self._nmb_min_width, Button.get_intrinsic_width(self))

        def get_intrinsic_height(self):
            return 40

        def PrepareLabel(self):
            Button.PrepareLabel(self)
            self._label.fontsize = 15

    class SettingResetButton(Button):
        def __init__(self, **kwargs):
            Button.__init__(self, **kwargs)
            # Two counterclockwise arrows, drawn rather than relying on a
            # Unicode glyph that may be missing from a client's font.
            for start in (30, 210):
                points = []
                for index in range(17):
                    angle = math.radians(start - index * 140.0 / 16)
                    points.append((10 + 7 * math.cos(angle), 10 + 7 * math.sin(angle)))
                line = VectorLineTrace(parent=self, align=C.CENTER, width=20, height=20,
                    lineWidth=1.5, state=C.UI_DISABLED)
                for point in points:
                    line.AddPoint(point, color=teal)
                tip, previous = points[-1], points[-2]
                dx, dy = tip[0] - previous[0], tip[1] - previous[1]
                length = math.sqrt(dx * dx + dy * dy)
                dx, dy = dx / length, dy / length
                head = VectorLineTrace(parent=self, align=C.CENTER, width=20, height=20,
                    lineWidth=1.5, state=C.UI_DISABLED)
                for point in ((tip[0] - dx * 3 - dy * 2, tip[1] - dy * 3 + dx * 2), tip,
                              (tip[0] - dx * 3 + dy * 2, tip[1] - dy * 3 - dx * 2)):
                    head.AddPoint(point, color=teal)

        def get_intrinsic_width(self):
            return 32

        def get_intrinsic_height(self):
            return 32

    def label(parent, text, **kwargs):
        kwargs.setdefault('align', C.TOTOP)
        kwargs.setdefault('fontsize', 15)
        kwargs.setdefault('state', C.UI_DISABLED)
        kwargs.setdefault('color', white)
        return Label(parent=parent, text=_nmb_text(_nmb_tr(text) if text in _NMB_TRANSLATIONS['en'] else text), **kwargs)

    def button(**kwargs):
        kwargs['label'] = _nmb_tr(kwargs['label'])
        kwargs.setdefault('fontsize', 15)
        return FooterButton(**kwargs)

    def field(row, names, default=None):
        for name in names:
            if row.get(name) is not None:
                return row[name]
        return default

    def type_name(typeID):
        try:
            return evetypes.GetName(int(typeID))
        except Exception:
            return _nmb_tr('type', type=typeID)

    def units(value):
        return u'{:,}'.format(int(value))

    def ring(parent, color=teal, size=22):
        trace = VectorLineTrace(parent=parent, align=C.TOPLEFT, width=size, height=size,
                                lineWidth=1.3, isLoop=True, state=C.UI_DISABLED)
        radius = size / 2.0 - 1.5
        for index in range(32):
            angle = 2 * math.pi * index / 32
            trace.AddPoint((size / 2.0 + radius * math.cos(angle), size / 2.0 + radius * math.sin(angle)), color=color)
        return trace

    def motion(widget, start, end, pulse=False):
        widget.opacity = end
        try:
            widget.StopAnimations()
            from carbonui.uianimations import animations
            options = {'duration': 3.2 if pulse else 0.32}
            if pulse:
                options.update(loops=C.ANIM_REPEAT, curveType=C.ANIM_WAVE)
            animations.FadeTo(widget, startVal=start, endVal=end, **options)
        except Exception:
            widget.opacity = end

    def item_icon(parent, typeID, size=64):
        box = Container(parent=parent, align=C.TOPLEFT, left=8, top=10, width=size, height=size)
        Frame(bgParent=box, color=border)
        Fill(bgParent=box, color=(0.06, 0.09, 0.11, 0.9))
        try:
            Icon(parent=box, typeID=int(typeID), ignoreSize=True, align=C.TOALL, state=C.UI_DISABLED)
        except Exception:
            label(box, '?', align=C.CENTER, color=muted)
        return box

    def event_icon(parent, kind, resolved, rejected, color):
        box = Container(parent=parent, align=C.TOPLEFT, left=8, top=12, width=52, height=52)
        Frame(bgParent=box, color=border)
        def stroke(points):
            line = VectorLineTrace(parent=box, align=C.TOPLEFT, width=52, height=52,
                                   lineWidth=1.8, state=C.UI_DISABLED)
            for point in points:
                line.AddPoint(point, color=color)
        if kind == 'configuration':
            for y, x in ((16, 22), (26, 32), (36, 18)):
                stroke(((12, y), (40, y)))
                Fill(parent=box, align=C.TOPLEFT, left=x, top=y-4, width=4, height=8, color=color, state=C.UI_DISABLED)
        elif resolved:
            stroke(((13, 26), (23, 35), (40, 17)))
        elif rejected:
            stroke(((17, 17), (35, 35)))
            stroke(((35, 17), (17, 35)))
        else:
            circle = Container(parent=box, align=C.TOPLEFT, left=10, top=10, width=32, height=32, state=C.UI_DISABLED)
            ring(circle, color=color, size=32)
            stroke(((26, 15), (26, 26), (34, 30)))
        return box

    class NpcMarketWindow(Window):
        default_windowID = 'EveJSNpcMarketBuyersV1'
        default_caption = _nmb_tr('app_name')
        default_width = 1360
        default_height = 920
        default_minSize = (1120, 760)
        default_isStackable = False
        default_scope = C.SCOPE_INGAME

        def ApplyAttributes(self, attributes):
            Window.ApplyAttributes(self, attributes)
            self.owner = owner
            self._generation = getattr(owner, 'generation', 0)
            self._busy = False
            self._saving = False
            self._refreshQueued = False
            self._serial = 0
            self._page = 'orders'
            self._state = {}
            self._config = {}
            self._revision = None
            self._editors = {}
            self._dirty = False
            self._loading = True
            self._rows = []
            self._orderData, self._activityData = [], []
            self._orderSummary = {}
            self._activityMeta = {}
            self._activityScope = 'recent'
            self._activityCursors = [None]
            self._activityPage = 0
            self._statisticsDays = None
            self._statisticsChoosingCustom = False
            self._statisticsCustomDays = 30
            self._viewSettings = dict((page, CharSettingEnum('evejsNpcMarketBuyersView_' + page,
                'details', options=('icons', 'details', 'list'))) for page in ('orders', 'activity'))
            self._helpIcons = []
            self._orderQuantities = {}
            self._renderSignature = None
            self._statusKey = None
            self._sourceStatusKey = None
            self._focusOffline = False
            self._focusPriceSource = False
            self._orderCount = None
            self._phase = None
            self._pose = 'awake'
            self._configurePanel = 'policy'
            Fill(bgParent=self.content, color=(.031, .059, .082, .99))
            Frame(bgParent=self.content, color=border)
            self.head = Container(parent=self.content, align=C.TOTOP, height=112)
            Fill(bgParent=self.head, color=(.048, .098, .14, 1.))
            portrait = Container(parent=self.head, align=C.TOPLEFT, left=15, width=114, height=111)
            brand = Container(parent=portrait, align=C.CENTER, width=48, height=50)
            Frame(bgParent=brand, color=border)
            for index, height in enumerate((25, 44, 33, 18)):
                Fill(parent=brand, align=C.BOTTOMLEFT, left=index * 12, width=9, height=height,
                     color=(.55,.74,.83,.85), state=C.UI_DISABLED)
            self._lyra = _NmbLyra(self, portrait, brand)
            self.accent = self._lyra.color
            Fill(parent=self.head, align=C.TOTOP, height=1, color=self.accent, state=C.UI_DISABLED)
            title = Container(parent=self.head, align=C.TOTOP, height=73, padding=(150, 11, 398, 0))
            caption(title, _nmb_tr('app_name').upper(), fontsize=25, bold=True, color=white)
            self._lyraHint = caption(title, 'loading', fontsize=15, color=self.accent, padTop=6)
            self.statusRail = Container(parent=self.head, align=C.TOPRIGHT, width=375, height=102, top=5)
            self.engineStatus = Container(parent=self.statusRail, align=C.TOPLEFT, width=340, height=30)
            self.engineDot = Container(parent=self.engineStatus, align=C.TOPLEFT, top=3, width=22, height=22, state=C.UI_DISABLED)
            self.statusLabel = label(self.engineStatus, 'loading', align=C.TOPLEFT, left=36, top=4, width=304, fontsize=16)
            self.offlineStatus = Container(parent=self.statusRail, align=C.TOPLEFT, top=34, width=340, height=30, state=C.UI_NORMAL)
            self.offlineStatus.hint = _nmb_tr('offline_link_hint')
            self.offlineStatus.OnClick = self.OpenOfflineSettings
            self.offlineDot = Container(parent=self.offlineStatus, align=C.TOPLEFT, top=3, width=22, height=22, state=C.UI_DISABLED)
            self.offlineLabel = label(self.offlineStatus, '', align=C.TOPLEFT, left=36, top=4, width=304, fontsize=16)
            self.priceStatus = Container(parent=self.statusRail, align=C.TOPLEFT, top=68, width=340, height=30, state=C.UI_NORMAL)
            self.priceStatus.hint = _nmb_tr('price_source_link_hint')
            self.priceStatus.OnClick = self.OpenPriceSourceSettings
            self.priceDot = Container(parent=self.priceStatus, align=C.TOPLEFT, top=3, width=22, height=22, state=C.UI_DISABLED)
            self.priceLabel = label(self.priceStatus, '', align=C.TOPLEFT, left=36, top=4, width=304, fontsize=16)
            meta = Container(parent=self.head, align=C.TOTOP, height=30, padding=(150,0,382,0))
            self.referenceLabel = label(meta, 'loading', align=C.TOPLEFT, fontsize=15, color=muted)
            self.modeBadge = Container(parent=meta, align=C.TOPLEFT, top=-3, width=150, height=28)
            Frame(bgParent=self.modeBadge, color=border)
            Fill(bgParent=self.modeBadge, color=(0.07, 0.12, 0.15, 0.9))
            self.modeLabel = label(self.modeBadge, '', align=C.CENTER, fontsize=14, color=white)
            Fill(parent=self.head, align=C.TOBOTTOM, height=1, color=border, state=C.UI_DISABLED)
            self.tabRow = Container(parent=self.content, align=C.TOTOP, height=40, padding=(18,5,18,8))
            self.footer = Container(parent=self.content, align=C.TOBOTTOM, height=59, padding=(19,5,19,7))
            Fill(parent=self.footer, align=C.TOTOP, height=1, color=border, state=C.UI_DISABLED)
            self.buttonRow = Container(parent=self.footer, align=C.TOTOP, height=40, padTop=8)
            self.tabs, self.tabLines, self.tabBackgrounds = {}, {}, {}
            for key, text in (('orders', 'orders_tab'), ('configure', 'configure_tab'), ('pricing', 'pricing_tab'), ('activity', 'activity_tab'), ('statistics', 'statistics_tab')):
                tab = button(parent=self.tabRow, align=C.TOLEFT, minimumWidth=126, padRight=10,
                             label=text, func=self.PageCallback(key))
                self.tabs[key] = tab
                self.tabBackgrounds[key] = Fill(bgParent=tab, color=(0.1, 0.65, 0.65, 0.15),
                                               state=C.UI_DISABLED if key == self._page else C.UI_HIDDEN)
                self.tabLines[key] = Fill(parent=tab, align=C.TOBOTTOM, height=2, color=self.accent,
                                           state=C.UI_DISABLED if key == self._page else C.UI_HIDDEN)
            self.closeButton = button(parent=self.buttonRow, align=C.TORIGHT,
                                      label='close', func=self.CloseByUser, padLeft=10)
            self.saveButton = button(parent=self.buttonRow, align=C.TORIGHT,
                                     label='save_policy', func=self.SavePolicy, padLeft=10, state=C.UI_HIDDEN)
            self.reloadButton = button(parent=self.buttonRow, align=C.TORIGHT,
                                       label='reload', func=self.ReloadPolicy, padLeft=10, state=C.UI_HIDDEN)
            self.refreshButton = button(parent=self.buttonRow, align=C.TORIGHT,
                                        label='refresh', func=self.Refresh, padLeft=10)
            self.recoveryButton = button(parent=self.tabRow, align=C.TORIGHT,
                                         label='check_recovery', func=self.CheckRecovery, state=C.UI_HIDDEN)
            self.notice = label(self.buttonRow, '', align=C.TOALL, padding=(4, 1, 8, 0), color=muted, fontsize=13, maxLines=2, state=C.UI_NORMAL)
            self.body = Container(parent=self.content, align=C.TOALL, padding=(24, 0, 24, 0))
            self._loading = False
            self._intro = None
            if getattr(owner, 'session', None):
                self.PrepareFirstPaint()
            self.Refresh()
            if self._intro is not None:
                owner.spawn(self.FirstPaint)
            owner.spawn(self.Poll)

        def PrepareFirstPaint(self):
            # The native frame and its close control stay usable throughout.
            self._intro = Container(parent=self.content, idx=0, align=C.TOALL, state=C.UI_NORMAL)
            Fill(bgParent=self._intro, color=(.031, .059, .082, 1.))
            center = Container(parent=self._intro, align=C.CENTER, width=360, height=118)
            mark = Container(parent=center, align=C.CENTER, width=40, height=36, top=-40)
            for index, height in enumerate((18, 32, 23, 13)):
                Fill(parent=mark, align=C.BOTTOMLEFT, left=index * 11, width=7, height=height,
                     color=self.accent, state=C.UI_DISABLED)
            label(center, _nmb_tr('app_name').upper(), align=C.CENTER, top=9, bold=True, fontsize=19, color=white)
            label(center, 'loading', align=C.CENTER, top=40, fontsize=15, color=self.accent)

        def Reveal(self):
            intro, self._intro = self._intro, None
            if intro is not None and not intro.destroyed:
                intro.Close()

        def FirstPaint(self):
            # Local presentation only. Never wait on another market request.
            started = time.time()
            portraitStart = None
            try:
                for step in range(300):
                    if not self.Valid() or self._intro is None:
                        return
                    if self._busy:
                        if time.time()-started >= 4.:
                            return
                    else:
                        if portraitStart is None:
                            portraitStart = time.time()
                        if self._lyra.failure or self._lyra.closed:
                            return
                        if self._lyra.sprite is not None:
                            texture = getattr(self._lyra.sprite, 'texture', None)
                            atlas = getattr(texture, 'atlasTexture', None)
                            if atlas is None or getattr(atlas, 'isGood', True):
                                owner.sleep(16)
                                return
                        elif not self._lyra.loading:
                            return
                        if time.time()-portraitStart >= .9:
                            self._lyra.close()
                            return
                    owner.sleep(16)
            finally:
                if self.Valid():
                    self.Reveal()

        def PageCallback(self, key):
            return lambda *args: self.SelectPage(key)

        def Valid(self):
            return (not self.destroyed and self.owner.usable()
                    and self._generation == getattr(self.owner, 'generation', 0))

        def SetNotice(self, text, error=False):
            if self.Valid():
                if text == 'dashboard_notice' and not error:
                    text = {'configure':'policy_scope','pricing':'pricing_intro'}.get(self._page, '')
                self.notice.text = _nmb_text(_nmb_tr(text) if text in _NMB_TRANSLATIONS['en'] else text)
                self.notice.hint = self.notice.text
                self.notice.color = amber if error else muted

        def SelectPage(self, key):
            if key == self._page:
                return
            if self._saving:
                self.SetNotice('saving_policy')
                return
            if self._page == 'configure' and not self._loading:
                self._dirty = self.PolicyChanged()
            if self._dirty:
                self.SetNotice('save_before_tab', True)
                return
            self._orderCount = None
            self._page = key
            self.UpdateLyra()
            self._renderSignature = None
            if self._busy:
                self._serial += 1
                self._refreshQueued = True
            else:
                self.Refresh()

        def Refresh(self, *args):
            if self._busy or not self.Valid():
                return
            if self._dirty:
                self.SetNotice('draft_kept', True)
                return
            self._busy = True
            self._serial += 1
            owner.spawn(self.RefreshWork, self._serial)

        def RefreshWork(self, serial):
            try:
                state = owner.request('NpcMarketGetState')
                if not self.Valid() or serial != self._serial:
                    return
                self._state = state
                self._config = dict(state.get('config') or {})
                self._revision = state.get('revision')
                self.RenderSummary(deferPortrait=self._intro is not None and self._page == 'orders')
                if self._page == 'orders':
                    result = owner.request('NpcMarketGetOrders')
                    if self.Valid() and serial == self._serial:
                        self._orderSummary = result.get('summary') or {}
                        rows = result.get('orders')
                        if not isinstance(rows, list):
                            raise _NmbUiError(_nmb_tr('invalid_response'))
                        count = self._orderSummary.get('activeCount')
                        self._orderCount = count if type(count) in (int, long) and count >= len(rows) else None
                        self.UpdateLyra()
                        self.RenderOrders(rows)
                elif self._page == 'activity':
                    result = owner.request('NpcMarketActivity', _nmb_json.dumps({'scope': self._activityScope,
                        'cursor': self._activityCursors[self._activityPage]}))
                    if self.Valid() and serial == self._serial:
                        self._activityMeta = dict((k, v) for k, v in result.items() if k != 'activity')
                        self.RenderActivity(result.get('activity') or [])
                elif self._page == 'pricing':
                    self.RenderPricing()
                elif self._page == 'statistics':
                    result = owner.request('NpcMarketStatistics', _nmb_json.dumps({'days': self._statisticsDays}))
                    if self.Valid() and serial == self._serial:
                        self.RenderStatistics(result.get('statistics') or {})
                else:
                    self.RenderConfigure()
            except Exception as error:
                if self.Valid() and serial == self._serial:
                    self.Reveal()
                    self._orderCount = None
                    self._phase = 'unavailable'
                    self.UpdateLyra()
                    self.SetNotice(_nmb_error_text(error), True)
            finally:
                self._busy = False
                if self._refreshQueued and self.Valid():
                    self._refreshQueued = False
                    self.Refresh()

        def RenderSummary(self, deferPortrait=False):
            config = self._config
            status = self._state.get('status') or {}
            reference = _nmb_reference_name(config)
            average = bool(config.get('useEveAveragePrices'))
            self.referenceLabel.text = _nmb_text(_nmb_tr('average_reference_inline') if average else _nmb_tr('reference_inline', reference=reference))
            self.priceLabel.text = _nmb_text(_nmb_tr('price_source_status', source=_nmb_tr('eve_average' if average else 'tq_trade_hub')))
            if average != self._sourceStatusKey:
                self.PaintIndicator(self.priceDot, teal, False)
                self._sourceStatusKey = average
            self.modeLabel.text = _nmb_tr('iron_mode_badge' if config.get('ironMode') else 'limited_mode_badge')
            self.modeBadge.left = self.referenceLabel.textwidth + 24
            self.modeBadge.width = self.modeLabel.textwidth + 28
            state = status.get('phase')
            if state not in ('active', 'stopped', 'paused', 'unavailable', 'recovery_blocked',
                             'recovery_pending', 'recovering', 'settling', 'retrying', 'buying_error'):
                state = ('active' if status.get('running') else 'stopped') if config.get('enabled') else 'paused'
                if status.get('ready') is False:
                    state = 'unavailable'
            self._phase = state
            self.statusLabel.text = _nmb_tr(state)
            offline = bool(config.get('offlinePurchases'))
            offlineState = ('catching_up' if status.get('catchingUp') else 'on') if offline else 'off'
            if offline and (not config.get('enabled') or status.get('ready') is False or
                            state in ('recovery_blocked', 'recovery_pending', 'buying_error')):
                offlineState = 'paused'
            self.recoveryButton.display = bool(self._state.get('canConfigure'))
            self.recoveryButton.state = C.UI_NORMAL if self._state.get('canConfigure') else C.UI_HIDDEN
            self.offlineLabel.text = _nmb_text(_nmb_tr('offline_status', state=_nmb_tr(offlineState)))
            self.offlineLabel.color = red if offlineState == 'off' else (amber if offlineState in ('paused','catching_up') else white)
            caution = state in ('paused', 'recovery_pending', 'recovering', 'settling', 'retrying')
            self.statusLabel.color = white if state == 'active' else (amber if caution else red)
            if (state, offlineState) != self._statusKey:
                self.PaintIndicator(self.engineDot, green if state == 'active' else (amber if caution else red), state in ('active', 'recovering', 'settling', 'retrying'))
                self.PaintIndicator(self.offlineDot, green if offlineState == 'on' else (red if offlineState == 'off' else amber), offlineState in ('on','catching_up'))
                self._statusKey = (state, offlineState)
            lastError = unicode(status.get('lastError') or status.get('reason') or '-')[:500]
            timing = _nmb_tr('engine_timing', last=self.StatusTime(status.get('lastCompletedAt')),
                next=self.StatusTime(status.get('nextDueAt')))
            self.statusLabel.hint = timing
            if state in ('recovery_blocked', 'recovery_pending', 'recovering'):
                self.SetNotice(_nmb_tr('recovery_notice', count=status.get('pending', 0), error=lastError), True)
            elif state == 'settling':
                self.SetNotice(_nmb_tr('settling_notice', count=status.get('pending', 0)))
            elif state in ('retrying', 'buying_error'):
                self.SetNotice(_nmb_tr('engine_error_notice', error=lastError), True)
            elif status.get('ready') is False:
                self.SetNotice('settlement_unavailable', True)
            else:
                self.SetNotice('dashboard_notice', owner.advisor is None)

            if state not in ('active', 'paused') or status.get('lastError') or status.get('pending'):
                self.Reveal()
            if not deferPortrait or self._intro is None:
                self.UpdateLyra()

        def UpdateLyra(self):
            status = self._state.get('status') or {}
            self._pose = _nmb_pose(status, self._orderCount, self._page == 'orders', self._phase)
            text = _nmb_tr({'configure':'buyer_policy', 'pricing':'pricing_tab',
                            'activity':'market_activity', 'statistics':'earnings_over_time'}.get(self._page, 'orders_tab'))
            if self._pose == 'snooze':
                text = _nmb_tr('no_orders')
            elif self._phase in ('unavailable', 'recovery_pending', 'recovery_blocked', 'recovering',
                                  'retrying', 'settling', 'buying_error', 'paused', 'stopped'):
                text = _nmb_tr(self._phase)
            elif self._page == 'orders' and self._orderCount is not None:
                text = _nmb_tr('order_count', count=units(self._orderCount))
            self._lyraHint.text = self._lyraHint.hint = _nmb_text(u'LYRA   /   ' + text)
            self._lyraHint.color = amber if self._pose == 'alert' else self.accent
            self._lyra.show(self._pose)

        def CheckRecovery(self, *args):
            if not self.Valid() or getattr(self, '_checkingRecovery', False):
                return
            if self._dirty:
                self.SetNotice('draft_kept', True)
                return
            self._checkingRecovery = True
            self._orderCount = None
            self.UpdateLyra()
            self.SetNotice('checking_recovery')
            owner.spawn(self.CheckRecoveryWork)

        def CheckRecoveryWork(self):
            try:
                result = owner.request('NpcMarketCheckRecovery')
                if self.Valid():
                    self._state['status'] = result.get('status') or {}
                    self.RenderSummary()
                    if not self._state['status'].get('lastError'):
                        self.SetNotice('recovery_checked')
            except Exception as error:
                self.SetNotice(_nmb_error_text(error), True)
            finally:
                self._checkingRecovery = False

        def StatusTime(self, value):
            try:
                return time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(float(value) / 1000.0)) if value else '-'
            except (ValueError, TypeError, OverflowError):
                return '-'

        def CancelOrder(self, orderID, itemName, *args):
            if not self.Valid():
                return
            cancelling = getattr(self, '_cancellingOrders', set())
            self._cancellingOrders = cancelling
            if orderID in cancelling:
                return
            cancelling.add(orderID)
            owner.spawn(self.CancelOrderWork, orderID, itemName)

        def CancelOrderWork(self, orderID, itemName):
            refresh = False
            try:
                if owner.cancel_order(orderID, itemName) and self.Valid():
                    refresh = True
                    self.SetNotice('cancel_requested')
            except Exception as error:
                refresh = True
                self.SetNotice('cancel_unconfirmed', True)
                # Native UserError remains visible through the game's normal UI.
                raise
            finally:
                self._cancellingOrders.discard(orderID)
                # The stock RPC can stop the order before a guarded goods return
                # defers. Always refresh after an uncertain result as well.
                if refresh and self.Valid():
                    self._renderSignature = None
                    if self._busy:
                        self._refreshQueued = True
                    else:
                        self.Refresh()

        def CancelButton(self, parent, orderID, itemName, **kwargs):
            return Button(parent=parent, label=_nmb_tr('cancel_order'),
                func=functools.partial(self.CancelOrder, orderID, itemName), **kwargs)

        def PaintIndicator(self, dot, color, pulse):
            dot.Flush()
            ring(dot, color=color)
            label(dot, u'•', align=C.CENTER, color=color, fontsize=19)
            motion(dot, 0.35, 1.0, pulse=pulse)

        def ClearBody(self):
            self.body.Flush()
            self._editors = {}
            self._moneyCaptions = {}
            self._helpIcons = []
            configure = self._page == 'configure'
            self.saveButton.state = (C.UI_NORMAL if self._state.get('canConfigure') else C.UI_DISABLED) if configure else C.UI_HIDDEN
            self.reloadButton.state = C.UI_NORMAL if configure else C.UI_HIDDEN
            self.refreshButton.state = C.UI_HIDDEN if configure else C.UI_NORMAL
            for key, line in self.tabLines.items():
                line.state = C.UI_DISABLED if key == self._page else C.UI_HIDDEN
                self.tabBackgrounds[key].state = line.state

        def Help(self, parent, title, body, **kwargs):
            kwargs.setdefault('align', C.TOPLEFT)
            icon = Container(parent=parent, width=24, height=24, state=C.UI_NORMAL, **kwargs)
            ring(icon)
            label(icon, '!', align=C.CENTER, fontsize=16, bold=True, color=teal)
            def content():
                return body() if callable(body) else body
            def load(panel, *args):
                panel.LoadGeneric1ColumnTemplate()
                panel.cellPadding = (12, 7, 12, 7)
                heading = title() if callable(title) else title
                panel.AddLabelLarge(text=_nmb_text(_nmb_tr(heading) if heading in _NMB_TRANSLATIONS['en'] else heading), bold=True, wrapWidth=460)
                for paragraph in unicode(content()).split('\n'):
                    panel.AddLabelLarge(text=_nmb_text(paragraph), wrapWidth=460)
            icon.LoadTooltipPanel = load
            icon.OnClick = lambda *args: self.ShowHelp(icon)
            icon._nmb_load_help = load
            self._helpIcons.append(icon)
            return icon

        def ShowHelp(self, icon):
            if not self.Valid() or icon.destroyed:
                return
            try:
                from carbonui.uicore import uicore
                uicore.uilib.tooltipHandler._LoadTooltipPanel(icon, showInstant=True)
            except Exception:
                # Hover still uses the native tooltip path if immediate display
                # is unavailable during UI teardown or startup.
                owner.diagnostic('NPC market help popup unavailable')

        def Heading(self, key, count=None):
            strip = Container(parent=self.body, align=C.TOTOP, height=70 if key == 'my_sell_orders' else 41, padBottom=6)
            stripe(strip, self.accent, 11)
            title = label(strip, key, align=C.TOPLEFT, left=12, top=8, fontsize=18, bold=True)
            Fill(parent=strip, align=C.TOBOTTOM, height=1, color=border, state=C.UI_DISABLED)
            if count is not None:
                text = _nmb_tr('order_count' if key == 'my_sell_orders' else 'activity_count', count=count)
                badge = Container(parent=strip, align=C.TOPLEFT, left=title.textwidth+28, top=7, height=28, state=C.UI_DISABLED)
                Frame(bgParent=badge, color=border)
                Fill(bgParent=badge, color=(0.1, 0.65, 0.65, 0.08))
                badgeText = label(badge, text, align=C.CENTER, color=teal, fontsize=14)
                badge.width = badgeText.textwidth+20
                if key == 'my_sell_orders' and self._orderSummary:
                    summary = Container(parent=strip, align=C.TOALL, padding=(badge.left+badge.width+24, 3, 42, 8), state=C.UI_NORMAL)
                    summary.hint = _nmb_tr('orders_value_help')
                    for textKey, valueKey, color in (('value_sold', 'soldISK', teal), ('value_remaining', 'remainingISK', white), ('value_total', 'totalISK', muted)):
                        cell = Container(parent=summary, align=C.TOLEFT_PROP, width=1.0/3, padding=(6, 0, 6, 0))
                        label(cell, textKey, fontsize=12, color=muted, maxLines=1)
                        number = label(cell, _nmb_isk(self._orderSummary.get(valueKey, 0)), fontsize=16, color=color, bold=True, padTop=3, maxLines=2, state=C.UI_NORMAL)
                        number.hint = _nmb_isk_explained(self._orderSummary.get(valueKey, 0))
                        label(cell, _nmb_readable_isk(self._orderSummary.get(valueKey, 0)), fontsize=13, color=muted, padTop=3, maxLines=1)
            page = {'my_sell_orders': 'orders', 'market_activity': 'activity'}.get(key)
            if page:
                mode = self.ViewMode(page)
                views = Container(parent=self.body, align=C.TOTOP, height=34, padBottom=6)
                for option in ('icons', 'list', 'details'):
                    control = Button(parent=views, align=C.TORIGHT, label=_nmb_tr('view_' + option),
                                     padLeft=6, func=functools.partial(self.SetViewMode, page, option))
                    if option == mode:
                        Fill(parent=control, align=C.TOBOTTOM, height=2, color=self.accent, state=C.UI_DISABLED)
                if page == 'orders':
                    caption(views, 'dashboard_notice', align=C.TOPLEFT, top=8, width=510)
                else:
                    caption(views, 'help_net', align=C.TOPLEFT, top=8, width=510)
                self._viewButton = MenuButtonIcon(parent=strip, align=C.TOPRIGHT, top=7,
                    width=28, height=28, iconSize=16, texturePath=self.ViewIcon(mode),
                    get_menu_func=functools.partial(self.ViewMenu, page),
                    hint=_nmb_tr('view_mode_hint', mode=_nmb_tr('view_' + mode)))

        def ViewMode(self, page):
            mode = self._viewSettings[page].get()
            return mode if mode in ('icons', 'details', 'list') else 'details'

        def ViewIcon(self, mode):
            return {'icons': eveicon.grid_view, 'details': eveicon.details_view, 'list': eveicon.list_view}[mode]

        def ViewMenu(self, page):
            menu = MenuData()
            for mode in ('icons', 'details', 'list'):
                menu.AddEntry(text=_nmb_tr('view_' + mode), texturePath=self.ViewIcon(mode),
                    func=functools.partial(self.SetViewMode, page, mode))
            return menu

        def SetViewMode(self, page, mode, *args):
            if not self.Valid() or page != self._page or mode not in ('icons', 'details', 'list'):
                return
            if mode == self.ViewMode(page):
                return
            self._viewSettings[page].set(mode)
            if page == 'orders':
                self.RenderOrders(self._orderData)
            else:
                self.RenderActivity(self._activityData)

        def RenderOrders(self, rows):
            self._orderData = list(rows)
            mode = self.ViewMode('orders')
            signature = _nmb_json.dumps(self._orderSummary, sort_keys=True) + _nmb_json.dumps([(o.get('orderID'), o.get('quantity'), o.get('volRemaining'), o.get('volEntered'), o.get('originalQuantity'), o.get('price'),
                [(o.get('preview') or {}).get(k) for k in ('referencePrice','referenceKind','pricePercent','chancePercent','reason','warning','minQuantity','maxQuantity')]) for o in rows], sort_keys=True)
            signature = unicode(self._phase) + signature
            if self._renderSignature == ('orders', mode, signature):
                return
            self._renderSignature = ('orders', mode, signature)
            previous = self._orderQuantities
            self._orderQuantities = {}
            self.ClearBody()
            self.Heading('my_sell_orders', self._orderSummary.get('activeCount', len(rows)))
            self.RenderCompactOrders(rows, mode, previous)

        def OrderPresentation(self, order):
            preview = order.get('preview') or order.get('evaluation') or {}
            orderID = field(order, ('orderID', 'id'), '?')
            remaining = int(field(order, ('volRemaining', 'volumeRemaining', 'quantity'), 0))
            original = field(order, ('volEntered', 'originalQuantity', 'vol_entered'))
            validOriginal = isinstance(original, (int, long)) and original >= remaining and original > 0
            source = {'eve_average': 'eve_average', 'local_buy_order': 'local_buy_offer'}.get(preview.get('referenceKind'), 'tq_trade_hub')
            reference = _nmb_isk(preview['referencePrice']) if preview.get('referencePrice') else _nmb_tr('no_quote')
            percent = '{:.1f}%'.format(_nmb_number(preview.get('pricePercent'))) if preview.get('pricePercent') is not None else '-'
            chance = _nmb_tr('chance', chance=_nmb_number(preview.get('chancePercent'))) if preview else _nmb_tr('not_quoted')
            progress = _nmb_tr('help_sold', original=units(original), sold=units(original-remaining), remaining=units(remaining)) if validOriginal else _nmb_tr('help_original_unknown')
            message = _nmb_preview_message(preview, self._config)
            values = [None, units(original) if validOriginal else _nmb_tr('unknown'), units(remaining),
                _nmb_isk(order.get('price')), reference, percent, chance]
            if self._phase in ('recovery_blocked','recovery_pending','recovering','unavailable','paused','stopped','buying_error'):
                values[6] = u'—'
                message = _nmb_tr(self._phase) + u'  /  ' + message
            helpText = u'{}\n{}: {}\n{}: {} ({})\n{}: {}\n{}: {}\n{}\n{}'.format(
                _nmb_tr('order', order=orderID), _nmb_tr('unit_price'), _nmb_isk_explained(order.get('price')), _nmb_tr('tq_price'),
                _nmb_isk_explained(preview['referencePrice']) if preview.get('referencePrice') else reference,
                _nmb_tr(source), _nmb_tr('your_price'), percent, _nmb_tr('npc_chance'), values[6], progress, message)
            if preview.get('minQuantity') is not None and preview.get('maxQuantity') is not None:
                helpText += u'\n' + _nmb_tr('batch_preview', minimum=units(preview['minQuantity']), maximum=units(preview['maxQuantity']))
            return dict(preview=preview, orderID=orderID, remaining=remaining, original=original,
                validOriginal=validOriginal, source=source, values=values, helpText=helpText, message=message,
                unitCaption=_nmb_readable_isk(order.get('price')),
                referenceCaption=_nmb_readable_isk(preview['referencePrice']) if preview.get('referencePrice') else '')

        def StockBar(self, parent, info):
            track = Container(parent=parent, align=C.TOBOTTOM, height=4, padding=(8,0,8,5), state=C.UI_DISABLED)
            Fill(bgParent=track, color=border)
            ratio = float(info['remaining']) / info['original'] if info['validOriginal'] else 0.
            if ratio > 0:
                Fill(parent=track, align=C.TOLEFT_PROP, width=ratio, color=self.accent, state=C.UI_DISABLED)

        def RenderCompactOrders(self, rows, mode, previous):
            gridMode = mode == 'icons'
            dense = mode == 'list'
            columns = (('item_order', .222), ('remaining', .183), ('unit_price', .143),
                       ('tq_price', .142), ('your_price', .089), ('npc_chance', .089))
            if not gridMode:
                header = Container(parent=self.body, align=C.TOTOP, height=29)
                Fill(bgParent=header, color=(.065, .115, .15, 1.))
                for key, fraction in columns:
                    cell = Container(parent=header, align=C.TOLEFT_PROP, width=fraction)
                    text = _nmb_tr('remaining') + u' / ' + _nmb_tr('original') if key == 'remaining' else _nmb_tr(key)
                    caption(cell, text, fontsize=12, padding=(8, 5, 1, 0))
            scroll = ScrollContainer(parent=self.body, align=C.TOALL)
            if not rows:
                empty = Container(parent=scroll, align=C.TOTOP, height=134)
                label(empty, 'no_orders', align=C.CENTER, fontsize=18, color=muted)
                return
            grid = FlowContainer(parent=scroll, align=C.TOTOP, contentSpacing=(10, 10), autoHeight=True) if gridMode else None
            for index, order in enumerate(rows[:200]):
                info = self.OrderPresentation(order)
                vals, preview = info['values'], info['preview']
                name = type_name(order.get('typeID'))
                key = unicode(info['orderID'])
                remaining = info['remaining']
                self._orderQuantities[key] = remaining
                blocked = vals[6] == u'—'
                tone = amber if blocked or preview.get('reason') != 'eligible' or preview.get('warning') in ('high','low') else teal
                panel = Container(parent=grid if gridMode else scroll, align=C.TOPLEFT if gridMode else C.TOTOP,
                    width=300 if gridMode else 0, height=154 if gridMode else (43 if dense else 67), state=C.UI_NORMAL)
                panel.hint = info['helpText']
                if key in previous and previous[key] != remaining:
                    motion(Fill(bgParent=panel, color=(.35, .85, .92, .22)), 1., 0.)
                Fill(bgParent=panel, color=(.064,.114,.145,.9) if gridMode or index%2 else (.045,.079,.106,.95))
                if tone == amber:
                    stripe(panel, amber, 10)
                detail = _nmb_tr('remaining_progress', remaining=vals[2], original=vals[1]) if info['validOriginal'] else _nmb_tr('original_unknown')
                if gridMode:
                    item_icon(panel, order.get('typeID'), size=42)
                    caption(panel, name, align=C.TOPLEFT, left=60, top=8, width=136, color=white, bold=True, fontsize=15)
                    caption(panel, _nmb_tr('order', order=key), align=C.TOPLEFT, left=60, top=30, width=137)
                    caption(panel, vals[6], align=C.TOPRIGHT, left=5, top=10, width=81, color=tone, fontsize=15, bold=True)
                    caption(panel, vals[3], align=C.TOPLEFT, left=10, top=57, width=154, color=white, fontsize=15, bold=True)
                    caption(panel, info['unitCaption'], align=C.TOPLEFT, left=10, top=79, width=139)
                    caption(panel, _nmb_tr(info['source']), align=C.TOPLEFT, left=155, top=57, width=138, color=muted)
                    caption(panel, vals[4], align=C.TOPLEFT, left=155, top=79, width=139, color=white if preview.get('referencePrice') else amber)
                    caption(panel, vals[2]+u' / '+vals[1], align=C.TOPLEFT, left=10, top=110, width=141)
                    self.Help(panel, name, info['helpText'], left=154, top=106)
                    self.CancelButton(panel, key, name, align=C.TOPRIGHT, left=7, top=101)
                    self.StockBar(panel, info)
                    continue
                Fill(parent=panel, align=C.TOBOTTOM, height=1, color=border, state=C.UI_DISABLED)
                for j, (title, fraction) in enumerate(columns):
                    cell = Container(parent=panel, align=C.TOLEFT_PROP, width=fraction)
                    if j == 0:
                        icon = item_icon(cell, order.get('typeID'), size=28 if dense else 43)
                        icon.top = 6 if dense else 10
                        self.Help(cell, name, info['helpText'], left=42 if dense else 58, top=10 if dense else 20)
                        names = Container(parent=cell, align=C.TOALL, padding=(69 if dense else 88, 3 if dense else 9, 3, 0))
                        caption(names, name, bold=True, color=white, fontsize=14 if dense else 15)
                        caption(names, _nmb_tr('order', order=key), fontsize=12, padTop=1 if dense else 4)
                    elif j == 1:
                        caption(cell, vals[2]+u' / '+vals[1], fontsize=14, color=white, padding=(8,9,3,0))
                        if not dense:
                            caption(cell, detail, fontsize=12, padding=(8,3,3,0))
                        self.StockBar(cell, info)
                    else:
                        value = vals[j+1]
                        main = caption(cell, value, padding=(8,4 if dense else 9,2,0), fontsize=14 if dense else 15,
                            color=tone if j == 5 else white, bold=j in (2,5))
                        if j in (2,3):
                            main.hint = _nmb_isk_explained(order.get('price')) if j == 2 else info['helpText']
                            extra = info['unitCaption'] if j == 2 else _nmb_tr(info['source'])
                            if j == 3 and not preview.get('referencePrice'):
                                extra = ''
                            caption(cell, extra, padding=(8,1 if dense else 3,0,0), fontsize=12,
                                color=amber if j == 3 and info['source'] != 'tq_trade_hub' else muted)
                        if j == 4 and not dense:
                            caption(cell, info['referenceCaption'], fontsize=12, padding=(8,4,0,0))
                        if j == 5:
                            warning = preview.get('warning')
                            note = 'over_cap' if preview.get('reason') == 'price_cap' else ('no_quote' if not preview.get('referencePrice') else 'fair_short')
                            if blocked:
                                note = 'paused'
                            elif preview.get('reason') in ('quote_pending','quote_error','thin_market','stale_quote','budget_limit','demand_limit'):
                                note = 'not_quoted' if not preview.get('referencePrice') else 'not_eligible'
                            elif preview.get('reason') == 'eligible':
                                note = {'high':'high_short','low':'low_short'}.get(warning,'fair_short')
                            elif preview.get('referencePrice') and preview.get('reason') != 'price_cap':
                                note = 'not_eligible'
                            noteLabel = caption(cell, note, padding=(8,0 if dense else 3,1,0), fontsize=12,
                                color=amber if tone == amber else muted)
                            noteLabel.hint = info['helpText']
                actions = Container(parent=panel, align=C.TOALL)
                self.CancelButton(actions, key, name, align=C.TOPRIGHT, left=4, top=5 if dense else 17)
            if len(rows) >= 200:
                label(scroll, 'first_orders', color=muted)

        def ActivityPresentation(self, activity):
            details = dict(activity.get('details') or {})
            details.update(activity)
            kind = details.get('kind')
            when = field(details, ('createdAt', 'at', 'timestamp'), '')
            date, clock = '', unicode(when)
            if isinstance(when, (int, long, float)):
                stamp = time.localtime(when / 1000.0)
                date, clock = time.strftime('%Y-%m-%d', stamp), time.strftime('%H:%M:%S', stamp)
            purchase = kind == 'purchase'
            resolved = kind == 'recovery' and details.get('resolution') == 'settled'
            rejected = kind == 'rejected' or details.get('resolution') == 'rejected'
            color = amber if (kind == 'recovery' and not resolved) or rejected else teal
            title = _nmb_activity_title(details, type_name(details.get('typeID', 0)))
            if resolved or rejected:
                title = _nmb_tr('confirmed_event' if resolved else 'rejected_event')
            status = ('offline_purchase' if details.get('offlinePurchase') else 'completed') if purchase else (
                'settings_badge' if kind == 'configuration' else ('confirmed' if resolved else ('rejected_badge' if rejected else 'pending')))
            message = _nmb_tr('configuration_detail' if kind == 'configuration' else ('confirmed_detail' if resolved else ('rejected_detail' if rejected else 'pending_detail')))
            quantity = _nmb_number(details.get('quantity'))
            gross, tax = details.get('grossISK'), details.get('taxISK')
            validGross = isinstance(gross, (int, long, float)) and not _nmb_math.isnan(gross) and not _nmb_math.isinf(gross) and gross >= 0
            validTax = isinstance(tax, (int, long, float)) and not _nmb_math.isnan(tax) and not _nmb_math.isinf(tax) and validGross and 0 <= tax <= gross
            unit = _nmb_isk(gross / quantity) if purchase and quantity > 0 and validGross else u'—'
            net = ('+' + _nmb_isk(round(gross-tax, 2)) if validTax else _nmb_tr('net_unknown')) if purchase else u'—'
            order = _nmb_tr('order', order=field(details, ('orderID', 'orderId'), '?'))
            breakdown = _nmb_tr('gross_tax', gross=_nmb_isk_explained(gross) if validGross else _nmb_tr('unknown'),
                tax=_nmb_isk_explained(tax) if validTax else _nmb_tr('unknown'))
            helpText = u'{} {}\n{}\n{}'.format(date, clock, title, _nmb_tr(status))
            if purchase:
                helpText += u'\n{}\n{}\n{}\n{}: {}'.format(order,
                    _nmb_tr('purchase_detail', quantity=units(quantity), price=_nmb_isk_explained(gross / quantity) if validGross and quantity > 0 else unit),
                    breakdown, _nmb_tr('net_received'), _nmb_isk_explained(gross-tax) if validTax else net)
                if details.get('offlinePurchase'):
                    helpText += u'\n' + _nmb_tr('offline_time_hint')
            else:
                helpText += u'\n' + message
            return dict(details=details, kind=kind, purchase=purchase, resolved=resolved, rejected=rejected,
                color=color, date=date, clock=clock, title=title, status=status, message=message, quantity=quantity,
                unit=unit, net=net, order=order, breakdown=breakdown, helpText=helpText,
                unitCaption=_nmb_readable_isk(gross / quantity) if purchase and validGross and quantity > 0 else '',
                netCaption=_nmb_readable_isk(gross-tax) if purchase and validTax else '')

        def RenderCompactActivity(self, rows, mode):
            columns = [('activity_time', .09), ('activity_event', .32), ('quantity', .09),
                ('unit_price', .17), ('net_received', .20), ('activity_state', .13)]
            if mode != 'icons':
                header = Container(parent=self.body, align=C.TOTOP, height=26)
                for key, fraction in columns:
                    cell = Container(parent=header, align=C.TOLEFT_PROP, width=fraction)
                    label(cell, key, fontsize=13, color=muted, padding=(8, 0, 6, 0))
            scroll = ScrollContainer(parent=self.body, align=C.TOALL)
            if not rows:
                label(scroll, 'no_activity', padding=18, color=muted)
            lastDate, grid = None, None
            for activity in rows[:200]:
                info = self.ActivityPresentation(activity)
                if info['date'] != lastDate:
                    label(scroll, info['date'], fontsize=14, color=muted, padTop=12, padBottom=10)
                    lastDate = info['date']
                    if mode == 'icons':
                        grid = FlowContainer(parent=scroll, align=C.TOTOP, contentSpacing=(10, 10), autoHeight=True)
                panel = Container(parent=grid if grid is not None else scroll, align=C.TOPLEFT if grid is not None else C.TOTOP,
                    width=304 if grid is not None else 0, height=203 if grid is not None else (87 if mode == 'details' else 59),
                    padBottom=0 if grid is not None else 4, state=C.UI_NORMAL)
                Fill(bgParent=panel, color=(.045, .073, .089, .85))
                Frame(bgParent=panel, color=border)
                panel.hint = info['helpText']
                if grid is not None:
                    if info['purchase']:
                        item_icon(panel, info['details'].get('typeID'), size=43)
                    else:
                        event_icon(panel, info['kind'], info['resolved'], info['rejected'], info['color'])
                    self.Help(panel, info['title'], info['helpText'], left=272, top=10)
                    caption(panel, info['title'], align=C.TOPLEFT, left=71, top=10, width=195, color=white, bold=True, maxLines=2)
                    caption(panel, info['clock'], align=C.TOPLEFT, left=71, top=50, width=190)
                    caption(panel, info['status'], align=C.TOPLEFT, left=12, top=75, width=281, color=info['color'])
                    if info['purchase']:
                        caption(panel, info['net'], align=C.TOPLEFT, left=12, top=99, width=280, fontsize=18, color=teal, bold=True)
                        caption(panel, info['netCaption'], align=C.TOPLEFT, left=12, top=123, width=280)
                        caption(panel, info['breakdown'], align=C.TOPLEFT, left=12, top=142, width=280, fontsize=12, maxLines=2)
                        caption(panel, info['order'], align=C.TOPLEFT, left=12, top=180, width=280)
                    else:
                        caption(panel, info['message'], align=C.TOPLEFT, left=12, top=105, width=278, maxLines=4)
                else:
                    values = [info['clock'], info['title'], units(info['quantity']) if info['purchase'] else u'—',
                        info['unit'], info['net'], _nmb_tr(info['status'])]
                    if mode == 'details':
                        meta = Container(parent=panel, align=C.TOBOTTOM, height=27, padding=(12,0,6,0))
                        caption(meta, info['breakdown'] if info['purchase'] else info['message'], color=muted, fontsize=13)
                    for index, ((key, fraction), value) in enumerate(zip(columns, values)):
                        cell = Container(parent=panel, align=C.TOLEFT_PROP, width=fraction)
                        if index == 1:
                            if info['purchase']:
                                thumbnail = item_icon(cell, info['details'].get('typeID'), size=36)
                                thumbnail.top = 15
                            else:
                                thumbnail = event_icon(cell, info['kind'], info['resolved'], info['rejected'], info['color'])
                                thumbnail.top = 7
                            self.Help(cell, info['title'], info['helpText'], left=68, top=21)
                            content = Container(parent=cell, align=C.TOALL, padding=(100, 9, 8, 0))
                            caption(content, value, fontsize=14, bold=True, color=white)
                            if info['purchase']:
                                label(content, info['order'], fontsize=12, color=muted, padTop=3, maxLines=1)
                        else:
                            text = label(cell, value, padding=(8, 15, 6, 0), fontsize=14,
                                color=info['color'] if index in (4, 5) else muted if index == 0 else white,
                                bold=index == 4, maxLines=2 if index == 5 else 1)
                            if index == 0 and info['details'].get('offlinePurchase'):
                                text.state = C.UI_NORMAL; text.hint = _nmb_tr('offline_time_hint')
                            if index in (3, 4):
                                label(cell, info['unitCaption'] if index == 3 else info['netCaption'],
                                    padding=(8, 3, 6, 0), fontsize=12, color=muted, maxLines=1)

        def RenderPricing(self):
            self.ClearBody()
            scroll = ScrollContainer(parent=self.body, align=C.TOALL)
            self._configScroll = scroll
            grid = Container(parent=scroll, align=C.TOTOP, height=370, padTop=24)
            form = Container(parent=grid, align=C.TOLEFT_PROP, width=.56, padRight=14)
            preview = Container(parent=grid, align=C.TOALL, padding=(14,4,10,24))
            Fill(bgParent=preview, color=(.06,.115,.15,1.))
            Fill(parent=preview, align=C.TOTOP, height=2, color=self.accent)
            caption(preview, 'price_preview', padding=(22,22,18,20), fontsize=16, color=self.accent, bold=True)
            self._pricingLoading = True
            preferences = _nmb_pricing_values()
            self._pricingEditors = {}
            for key, title, helpKey, choices in (
                    ('automatic', 'pricing_automatic', 'pricing_automatic_help', [('off', False), ('on', True)]),
                    ('mode', 'pricing_mode', 'pricing_mode_help', [('pricing_recommended', 'recommended'), ('pricing_below', 'below'), ('pricing_above', 'above')]),
                    ('percent', 'pricing_percent', 'pricing_percent_help', None),
                    ('keepManual', 'pricing_keep_manual', 'pricing_keep_manual_help', [('on', True), ('off', False)])):
                row = Container(parent=form, align=C.TOTOP, height=70, padding=(0, 0, 0, 4))
                self.Help(row, title, _nmb_tr(helpKey), left=18, top=12)
                caption(row, title, align=C.TOPLEFT, left=52, top=12, width=295, fontsize=15, color=white, maxLines=2)
                if key == 'mode':
                    row.height = 108
                    control = Container(parent=row, align=C.TOPLEFT, left=14, top=48, width=532, height=40)
                    control._nmb_mode = preferences[key]
                    control.GetValue = lambda: self._pricingEditors['mode']._nmb_mode
                    self._pricingModeButtons = {}
                    for text, value in choices:
                        modeButton = button(parent=control, align=C.TOLEFT, minimumWidth=131,
                            padRight=10, label=text, func=functools.partial(self.SetPricingMode, value))
                        highlight = Fill(bgParent=modeButton, color=(0.1, 0.65, 0.65, 0.2), state=C.UI_HIDDEN)
                        self._pricingModeButtons[value] = highlight
                elif choices is None:
                    self._pricingPercentRow = row
                    control = SingleLineEditFloat(parent=row, align=C.TOPRIGHT, left=10, top=8, width=192,
                        setvalue=preferences[key], minValue=0.0, maxValue=100.0, decimalPlaces=2,
                        OnChange=self.PricingChanged)
                else:
                    control = Combo(parent=row, align=C.TOPRIGHT, left=10, top=8, width=192,
                        options=[(_nmb_tr(text), value) for text, value in choices], select=preferences[key],
                        callback=self.PricingChanged)
                self._pricingEditors[key] = control
                control.OnMouseWheel = self.ConfigMouseWheel
            reference = caption(preview, _nmb_tr('tq_price') + u'    ' + _nmb_isk(100000),
                padding=(22,4,18,8), fontsize=16, color=muted)
            reference.hint = _nmb_tr('pricing_reference_help')
            self._pricingExample = caption(preview, '', padding=(22,4,16,24), fontsize=29, color=teal, bold=True)
            Fill(parent=preview, align=C.TOTOP, height=1, color=border, state=C.UI_DISABLED)
            label(preview, 'price_shortcuts', padding=(22,22,18,4), fontsize=15, color=white)
            self._pricingLoading = False
            self.UpdatePricingExample(preferences)

        def UpdatePricingExample(self, preferences):
            adjustable = preferences['mode'] != 'recommended'
            self._pricingEditors['percent'].state = C.UI_NORMAL if adjustable else C.UI_DISABLED
            self._pricingPercentRow.opacity = 1.0 if adjustable else 0.4
            for mode, highlight in self._pricingModeButtons.items():
                highlight.state = C.UI_DISABLED if mode == preferences['mode'] else C.UI_HIDDEN
            price = _nmb_price_recommendation({'preview': {'referencePrice': 100000}}, preferences)
            self._pricingExample.text = _nmb_isk(price)
            self._pricingExample.hint = _nmb_tr('pricing_example', reference=_nmb_isk(100000), price=_nmb_isk(price))

        def SetPricingMode(self, mode, *args):
            if mode not in ('recommended', 'below', 'above') or not self.Valid():
                return
            self._pricingEditors['mode']._nmb_mode = mode
            self.PricingChanged()

        def PricingChanged(self, *args):
            if self._pricingLoading or not self.Valid():
                return
            preferences = dict((key, control.GetValue()) for key, control in self._pricingEditors.items())
            maximum = 95.0 if preferences['mode'] == 'below' else 100.0
            percent = max(0.0, min(maximum, _nmb_number(preferences['percent'])))
            self._pricingLoading = True
            try:
                if percent != preferences['percent']:
                    self._pricingEditors['percent'].SetValue(percent)
                preferences['percent'] = percent
                settings = _nmb_pricing_settings()
                for key, value in preferences.items():
                    settings[key].set(value)
                self.UpdatePricingExample(preferences)
                self.SetNotice('pricing_saved')
                advisor = getattr(owner, 'advisor', None)
                if preferences['automatic'] and hasattr(advisor, 'rows'):
                    for row, state in tuple(advisor.rows.items()):
                        if not state.get('autoFilled'):
                            advisor.queue(row)
            finally:
                self._pricingLoading = False

        def RenderConfigure(self):
            self._renderSignature = None
            self.ClearBody()
            scroll = ScrollContainer(parent=self.body, align=C.TOALL)
            allowed = bool(self._state.get('canConfigure'))
            self._loading = True
            self._configScroll = scroll
            self._configRows = {}
            self._configSections = {}
            self._configLabels = {}
            self._configHelpIcons = {}
            self._resetButtons = {}
            self._defaultConfig = dict(self._state.get('defaultConfig') or {})
            self._moneyCaptions = {}
            self._settingsLayout = Container(parent=scroll, align=C.TOTOP, height=422, padTop=16)
            rail = Container(parent=self._settingsLayout, align=C.TOLEFT, width=234)
            Fill(parent=rail, align=C.TORIGHT, width=1, color=border, state=C.UI_DISABLED)
            caption(rail, 'buyer_policy', padding=(4,10,6,20), bold=True, fontsize=15, color=muted)
            host = Container(parent=self._settingsLayout, align=C.TOALL, padding=(34,0,15,0))
            self._panels, self._panelMarks = {}, {}
            for name, title in (('policy','purchase_settings'), ('rules','price_rules'),
                                ('source','price_source_tab'), ('budget','budgets')):
                slot = Container(parent=rail, align=C.TOTOP, height=52)
                control = button(parent=slot, align=C.TOPLEFT, minimumWidth=206, label=title,
                                 func=functools.partial(self.ShowPolicyPanel, name))
                self._panelMarks[name] = stripe(control, self.accent, 11)
                self._panels[name] = Container(parent=host, align=C.TOALL, state=C.UI_HIDDEN)
                if name == 'budget':
                    self._budgetTab = slot
            left = self._panels['policy']
            self.Section(left, 'buying_group')
            self.Choice(left, 'enabled', [('paused', False), ('enabled', True)])
            self.Choice(left, 'ironMode', [('iron_mode', True), ('limited_mode', False)])
            self.Choice(left, 'offlinePurchases', [('off', False), ('on', True)])
            self.Section(left, 'batch_group')
            self.Choice(left, 'randomBatch', [('random_batches', True), ('fixed_batches', False)])
            groups = [('batch_fields', [('minimumBatchPercent', 'number'), ('batchPercent', 'number')]),
                ('pricing_group', [('chanceAtReference', 'number'), ('maxPricePercent', 'number'),
                    ('warnAbovePercent', 'number'), ('warnBelowPercent', 'number')]),
                ('quote_group', [('maxQuoteAgeSeconds', 'integer'), ('historyLookbackDays', 'integer')]),
                ('limits_group', [('dailyBudgetISK', 'money'), ('sellerDailyBudgetISK', 'money'),
                    ('cycleBudgetISK', 'money'), ('tqDailyVolumePercent', 'number')])]
            for title, fields in groups:
                target = {'batch_fields':'policy', 'pricing_group':'rules', 'quote_group':'source', 'limits_group':'budget'}[title]
                host = self._panels[target]
                if title != 'batch_fields':
                    self._configSections[title] = self.Section(host, title)
                if title == 'quote_group':
                    self.Choice(host, 'useEveAveragePrices', [('tq_trade_hub', False), ('eve_average', True)])
                    self.ReferenceChoices(host)
                for key, kind in fields:
                    row = self.ConfigRow(host, key)
                    if kind == 'integer':
                        control = SingleLineEditInteger(parent=row, align=C.TOPRIGHT, left=row._nmb_control_offset, width=row._nmb_width, top=8,
                            fontsize=15, setvalue=int(self._config.get(key) or 0), minValue=0,
                            maxValue=2147483647, OnChange=self.Changed)
                    elif kind == 'money':
                        # Same native control/precision as Wallet -> Transfer.
                        # GetValue returns a number; display separators never
                        # enter the policy payload or dirty-value comparison.
                        control = SingleLineEditFloat(parent=row, align=C.TOPRIGHT, left=row._nmb_control_offset, width=row._nmb_width, top=8,
                            fontsize=15, setvalue=self._config.get(key, 0), minValue=0.0,
                            maxValue=1e12, decimalPlaces=2, OnChange=self.Changed)
                        row.height = 82
                        self._moneyCaptions[key] = label(row, '', align=C.TOPRIGHT, left=row._nmb_control_offset, top=48,
                            width=330, fontsize=14, color=muted, maxLines=1)
                    else:
                        value = _nmb_numeric_text(self._config.get(key, 0)) if kind == 'number' else unicode(self._config.get(key, 0))
                        control = SingleLineEditText(parent=row, align=C.TOPRIGHT, left=row._nmb_control_offset, width=row._nmb_width, top=8,
                            fontsize=15, setvalue=value, OnChange=self.Changed)
                    self._editors[key] = (control, kind)
                    control.OnMouseWheel = self.ConfigMouseWheel
                    control.state = C.UI_NORMAL if allowed else C.UI_DISABLED
            self._loading = False
            self.UpdateLimitControls()
            self.UpdateReferenceControls()
            self.UpdateMoneyCaptions()
            self.UpdateResetButtons()
            if self._focusOffline:
                self.FocusOffline()
            if self._focusPriceSource:
                self.FocusPriceSource()

        def ReferenceChoices(self, parent):
            self._referenceRegion = self._config.get('referenceRegionID')
            choices, station = _nmb_station_choices(self._referenceRegion, self._config)
            for key, options, selected, callback in (
                ('referenceRegionID', _nmb_region_choices(self._config), self._referenceRegion, self.ReferenceRegionChanged),
                ('referenceStationID', choices, station, self.Changed)):
                row = self.ConfigRow(parent, key)
                control = Combo(parent=row, align=C.TOPRIGHT, left=row._nmb_control_offset, top=8, width=row._nmb_width, fontsize=15,
                                options=options, select=selected, callback=callback)
                self._editors[key] = (control, 'choice')
                control.OnMouseWheel = self.ConfigMouseWheel
                control.state = C.UI_NORMAL if self._state.get('canConfigure') else C.UI_DISABLED

        def ReferenceRegionChanged(self, *args):
            if self._loading:
                return
            self.SyncReferenceStation()
            self.Changed()

        def SyncReferenceStation(self):
            if 'referenceRegionID' not in self._editors or 'referenceStationID' not in self._editors:
                return
            region = self._editors['referenceRegionID'][0].GetValue()
            if region != self._referenceRegion:
                choices, station = _nmb_station_choices(region, self._config)
                self._editors['referenceStationID'][0].LoadOptions(choices, select=station)
                self._referenceRegion = region

        def OpenOfflineSettings(self, *args):
            self._focusOffline = True
            if self._page == 'configure' and 'offlinePurchases' in self._editors:
                self.FocusOffline()
            else:
                self.SelectPage('configure')

        def FocusOffline(self):
            self._focusOffline = False
            self.FocusSetting('offlinePurchases')

        def OpenPriceSourceSettings(self, *args):
            self._focusPriceSource = True
            if self._page == 'configure' and 'useEveAveragePrices' in self._editors:
                self.FocusPriceSource()
            else:
                self.SelectPage('configure')

        def FocusPriceSource(self):
            self._focusPriceSource = False
            self.FocusSetting('useEveAveragePrices')

        def ShowPolicyPanel(self, which, *args):
            if not self.Valid() or which not in self._panels:
                return
            if which == 'budget' and self._editors['ironMode'][0].GetValue():
                which = 'policy'
            self._configurePanel = which
            for name, panel in self._panels.items():
                panel.state = C.UI_NORMAL if name == which else C.UI_HIDDEN
                self._panelMarks[name].state = C.UI_DISABLED if name == which else C.UI_HIDDEN
                self._panelMarks[name].parent.opacity = 1. if name == which else .68

        def FocusSetting(self, key):
            self.ShowPolicyPanel('source' if key == 'useEveAveragePrices' else 'policy')
            row = self._configRows.get(key)
            if row is None:
                return
            try:
                self._configScroll.ScrollToRevealChildVertical(row)
                self._editors[key][0].SetFocus()
            except Exception:
                pass
            flash = Fill(bgParent=row, color=(0.32, 0.88, 0.86, 0.22))
            motion(flash, 1.0, 0.0)
            self.ShowHelp(self._configHelpIcons[key])

        def Section(self, parent, text):
            row = Container(parent=parent, align=C.TOTOP, height=36, padTop=3)
            Fill(parent=row, align=C.TOTOP, height=1, color=border, state=C.UI_DISABLED)
            label(row, text, fontsize=15, color=teal, padTop=9)
            return row

        def Choice(self, parent, key, choices):
            row = self.ConfigRow(parent, key)
            control = Combo(parent=row, align=C.TOPRIGHT, left=row._nmb_control_offset, top=8, width=row._nmb_width, fontsize=15,
                options=[(_nmb_tr(text), value) for text, value in choices],
                select=self._config.get(key), callback=self.Changed)
            self._editors[key] = (control, 'choice')
            control.OnMouseWheel = self.ConfigMouseWheel
            control.state = C.UI_NORMAL if self._state.get('canConfigure') else C.UI_DISABLED

        def ConfigRow(self, parent, key):
            row = Container(parent=parent, align=C.TOTOP, height=51, padBottom=2, state=C.UI_NORMAL)
            self._configRows[key] = row
            self._configHelpIcons[key] = self.Help(row, lambda: self.ConfigTitle(key), lambda: self.ConfigHelp(key), top=10)
            reset = SettingResetButton(parent=row, align=C.TOPRIGHT, top=8,
                label='', func=lambda *args: self.ResetSetting(key))
            reset.OnMouseWheel = self.ConfigMouseWheel
            reset.hint = _nmb_tr('reset_field') + ': ' + _nmb_tr('reset_region_hint' if key == 'referenceRegionID' else
                ('reset_station_hint' if key == 'referenceStationID' else 'reset_field_hint'))
            reset.state = C.UI_NORMAL if self._state.get('canConfigure') and key in self._defaultConfig else C.UI_DISABLED
            self._resetButtons[key] = reset
            row._nmb_control_offset = reset.get_intrinsic_width() + 8
            row._nmb_width = 330
            names = Container(parent=row, align=C.TOALL, padding=(36, 10, row._nmb_width + row._nmb_control_offset + 6, 0))
            self._configLabels[key] = caption(names, _NMB_CONFIG_LABELS[key], fontsize=15, maxLines=2, color=white)
            return row

        def ConfigMouseWheel(self, *args):
            # Replace this instance's native value-changing wheel handler.
            # Arrow buttons/typing still edit; wheel movement scrolls the page.
            scroll = getattr(self, '_configScroll', None)
            if self.Valid() and scroll is not None and not getattr(scroll, 'destroyed', False):
                return scroll.OnMouseWheel(*args)
            return False

        def DefaultValue(self, key):
            if key not in self._defaultConfig:
                return None
            if key == 'referenceStationID':
                region = self._editors.get('referenceRegionID')
                regionID = region[0].GetValue() if region else self._config.get('referenceRegionID')
                stations = next((stations for region, name, stations in _NMB_TRADE_HUBS if region == regionID), ())
                return stations[0][0] if stations else None
            return self._defaultConfig.get(key)

        def UpdateResetButtons(self):
            for key, reset in getattr(self, '_resetButtons', {}).items():
                allowed = bool(self._state.get('canConfigure')) and self.DefaultValue(key) is not None
                reset.state = C.UI_NORMAL if allowed else C.UI_DISABLED

        def ResetSetting(self, key):
            if not self.Valid() or not self._state.get('canConfigure') or key not in self._editors:
                return
            row = self._configRows.get(key)
            if row is None or row.state == C.UI_HIDDEN:
                return
            value = self.DefaultValue(key)
            if value is None:
                return
            control, kind = self._editors[key]
            control.SetValue(_nmb_numeric_text(value) if kind == 'number' else value)
            if key == 'referenceRegionID':
                self.SyncReferenceStation()
                station = self.DefaultValue('referenceStationID')
                if station is not None:
                    self._editors['referenceStationID'][0].SetValue(station)
            self.Changed()

        def ConfigTitle(self, key):
            average = self._editors.get('useEveAveragePrices')
            iron = self._editors.get('ironMode')
            if key == 'referenceRegionID' and average and iron and average[0].GetValue() and not iron[0].GetValue():
                return 'demand_region_setting'
            return _NMB_CONFIG_LABELS[key]

        def ConfigHelp(self, key):
            text = _nmb_tr(_NMB_HELP_KEYS[key])
            if key == 'randomBatch':
                text += u'\n' + _nmb_tr('batch_help')
            average = self._editors.get('useEveAveragePrices')
            iron = self._editors.get('ironMode')
            if key == 'referenceRegionID' and average and iron and average[0].GetValue() and not iron[0].GetValue():
                text = _nmb_tr('help_demand_region')
            if key in ('referenceRegionID', 'referenceStationID'):
                region = self._editors.get('referenceRegionID')
                station = self._editors.get('referenceStationID')
                text += u'\n' + _nmb_tr('reference_ids',
                    region=region[0].GetValue() if region else self._config.get('referenceRegionID'),
                    station=station[0].GetValue() if station else self._config.get('referenceStationID'))
            return text

        def UpdateLimitControls(self):
            mode = self._editors.get('ironMode')
            ironMode = bool(mode[0].GetValue()) if mode else bool(self._config.get('ironMode'))
            enabled = bool(self._state.get('canConfigure')) and not ironMode
            if hasattr(self, '_budgetTab'):
                self._budgetTab.state = C.UI_HIDDEN if ironMode else C.UI_NORMAL
                self.ShowPolicyPanel(self._configurePanel)
            section = getattr(self, '_configSections', {}).get('limits_group')
            if section is not None:
                section.state = C.UI_HIDDEN if ironMode else C.UI_NORMAL
            for key in ('dailyBudgetISK', 'sellerDailyBudgetISK', 'cycleBudgetISK', 'tqDailyVolumePercent'):
                if key in self._editors:
                    self.SetConfigVisible(key, not ironMode)
                    self._editors[key][0].state = C.UI_NORMAL if enabled else C.UI_DISABLED
            if 'minimumBatchPercent' in self._editors:
                random = self._editors.get('randomBatch')
                randomBatch = bool(random[0].GetValue() if random else self._config.get('randomBatch'))
                self.SetConfigVisible('minimumBatchPercent', randomBatch)
                canEdit = bool(self._state.get('canConfigure')) and randomBatch
                self._editors['minimumBatchPercent'][0].state = C.UI_NORMAL if canEdit else C.UI_DISABLED

        def SetConfigVisible(self, key, visible):
            # Hide the whole native row (label, help icon, editor and caption).
            # UI_HIDDEN also removes its space from CarbonUI's layout.
            row = getattr(self, '_configRows', {}).get(key)
            if row is not None:
                row.state = C.UI_NORMAL if visible else C.UI_HIDDEN

        def UpdateReferenceControls(self):
            mode = self._editors.get('useEveAveragePrices')
            average = bool(mode[0].GetValue()) if mode else bool(self._config.get('useEveAveragePrices'))
            allowed = bool(self._state.get('canConfigure'))
            iron = self._editors.get('ironMode')
            ironMode = bool(iron[0].GetValue()) if iron else bool(self._config.get('ironMode'))
            regionLabel = getattr(self, '_configLabels', {}).get('referenceRegionID')
            if regionLabel is not None:
                regionLabel.text = _nmb_text(_nmb_tr(self.ConfigTitle('referenceRegionID')))
            for key in ('referenceRegionID', 'referenceStationID'):
                if key in self._editors:
                    # Limited mode still uses regional history for its quota;
                    # the station has no role in average-price mode.
                    applicable = not average or (key == 'referenceRegionID' and not ironMode)
                    self.SetConfigVisible(key, applicable)
                    self._editors[key][0].state = C.UI_NORMAL if allowed and applicable else C.UI_DISABLED
            if 'historyLookbackDays' in self._editors:
                applicable = not average or not ironMode
                self.SetConfigVisible('historyLookbackDays', applicable)
                self._editors['historyLookbackDays'][0].state = C.UI_NORMAL if allowed and applicable else C.UI_DISABLED

        def UpdateMoneyCaptions(self):
            for key, caption in getattr(self, '_moneyCaptions', {}).items():
                try:
                    amount = float(self._editors[key][0].GetValue())
                    if math.isnan(amount) or math.isinf(amount) or amount < 0:
                        raise ValueError('Invalid amount')
                    caption.text = _nmb_text(_nmb_readable_isk(amount) if amount >= 1000 else GetQtyText(amount, EDIT_INPUT_TYPE_ISK)
                                             or eveformat.isk(amount, fraction=True))
                except (ValueError, TypeError):
                    caption.text = ''

        def Changed(self, *args):
            if not self._loading:
                self.UpdateLimitControls()
                self.UpdateReferenceControls()
                self.UpdateMoneyCaptions()
                self.UpdateResetButtons()
                self._dirty = self.PolicyChanged()
                self.SetNotice('unsaved_draft' if self._dirty else 'dashboard_notice')

        def ReadPolicy(self):
            # Use the same normalized values for comparisons and submissions:
            # focusing/reselecting or changing 35 to 35.0 is not a policy edit.
            # Combo callbacks are tasklets. Saving/navigating before one runs
            # must still use the newly selected region's matching station.
            # Combo callbacks can be queued: compute current visibility before
            # reading a draft or saving it. Hidden settings keep saved values,
            # so irrelevant/incomplete input cannot block the selected mode.
            self.UpdateLimitControls()
            self.UpdateReferenceControls()
            self.SyncReferenceStation()
            config = dict(self._config)
            for key, (control, kind) in self._editors.items():
                row = self._configRows.get(key)
                if row is not None and row.state == C.UI_HIDDEN:
                    region = self._configRows.get('referenceRegionID')
                    if key != 'referenceStationID' or region is None or region.state == C.UI_HIDDEN:
                        continue
                    # Keep a matching station when the visible quota-region
                    # changes; the hidden station itself is not an editor.
                value = control.GetValue()
                if kind in ('integer', 'bigint'):
                    value = int(value)
                elif kind == 'number':
                    value = _nmb_parse_number(value)
                    if _nmb_math.isnan(value) or _nmb_math.isinf(value):
                        raise _NmbUiError(_nmb_tr('numeric_values'))
                elif kind == 'money':
                    value = float(value)
                    if _nmb_math.isnan(value) or _nmb_math.isinf(value):
                        raise _NmbUiError(_nmb_tr('numeric_values'))
                config[key] = value
            return config

        def PolicyChanged(self):
            try:
                return self.ReadPolicy() != self._config
            except Exception:
                # Keep incomplete/invalid input as a draft until corrected.
                return True

        def ReloadPolicy(self, *args):
            self._dirty = False
            self.Refresh()

        def SavePolicy(self, *args):
            if self._busy or not self.Valid() or not self._state.get('canConfigure'):
                return
            try:
                config = self.ReadPolicy()
            except Exception as error:
                self.SetNotice('numeric_values', True)
                return
            if config == self._config:
                self._dirty = False
                self.SetNotice('dashboard_notice')
                return
            self._busy = True
            self._saving = True
            owner.spawn(self.SavePolicyWork, config, self._revision)

        def SavePolicyWork(self, config, revision):
            try:
                result = owner.request('NpcMarketConfigure', _nmb_json.dumps({'config': config, 'revision': revision}))
                if self.Valid():
                    self._state.update(result)
                    self._config = dict(result.get('config') or config)
                    self._revision = result.get('revision')
                    # Compare against what the server accepted, including edits
                    # made while awaiting the response and edits then reverted.
                    self._dirty = self.PolicyChanged()
                    self.RenderSummary()
                    if self._dirty:
                        self.SetNotice('saved_more_draft')
                    else:
                        self.RenderConfigure()
                        self.SetNotice('policy_saved')
            except Exception as error:
                self.SetNotice(_nmb_error_text(error), True)
            finally:
                self._saving = False
                self._busy = False

        def ReloadData(self):
            self._renderSignature = None
            if self._busy:
                self._serial += 1
                self._refreshQueued = True
            else:
                self.Refresh()

        def SelectActivityScope(self, control, text, value):
            if value != self._activityScope:
                self._activityScope = value
                self._activityCursors, self._activityPage = [None], 0
                self.ReloadData()

        def ActivityNext(self, *args):
            cursor = self._activityMeta.get('nextCursor')
            if cursor and not self._busy:
                self._activityCursors = self._activityCursors[:self._activityPage+1] + [cursor]
                self._activityPage += 1
                self.ReloadData()

        def ActivityPrevious(self, *args):
            if self._activityPage and not self._busy:
                self._activityPage -= 1
                self.ReloadData()

        def ActivityControls(self):
            bar = Container(parent=self.body, align=C.TOTOP, height=52, padBottom=8)
            scope = Combo(parent=bar, align=C.TOPLEFT, width=260, height=32, options=[
                (_nmb_tr('activity_recent'), 'recent'), (_nmb_tr('activity_archive'), 'archive')],
                select=self._activityScope, callback=self.SelectActivityScope)
            scope.OnMouseWheel = lambda *args: None
            self.Help(bar, 'activity_archive', _nmb_tr('archive_help', recent=units(self._activityMeta.get('recentCount', 0)),
                archived=units(self._activityMeta.get('archiveCount', 0))), left=274, top=5)
            button(parent=bar, align=C.TORIGHT, label='next_page', minimumWidth=90,
                func=self.ActivityNext, state=C.UI_NORMAL if self._activityMeta.get('nextCursor') else C.UI_DISABLED)
            label(bar, _nmb_tr('page_number', page=self._activityPage+1), align=C.TORIGHT,
                width=110, top=9, fontsize=14, color=muted, padding=(15, 0, 10, 0))
            button(parent=bar, align=C.TORIGHT, label='previous_page', minimumWidth=90,
                func=self.ActivityPrevious, state=C.UI_NORMAL if self._activityPage else C.UI_DISABLED)

        def SelectStatisticsPeriod(self, control, text, value):
            custom = value == 'custom'
            self._statisticsChoosingCustom = custom
            self._statisticsDayEdit.state = C.UI_NORMAL if custom else C.UI_DISABLED
            self._statisticsApply.state = C.UI_NORMAL if custom else C.UI_DISABLED
            if not custom and value != self._statisticsDays:
                self._statisticsDays = value
                self.ReloadData()

        def ApplyStatisticsDays(self, *args):
            value = int(self._statisticsDayEdit.GetValue())
            if 1 <= value <= 36500:
                self._statisticsCustomDays = value
                self._statisticsDays = value
                self._statisticsChoosingCustom = True
                self.ReloadData()

        def RenderStatistics(self, data):
            signature = _nmb_json.dumps(dict((k,v) for k,v in data.items() if k not in ('since', 'until')), sort_keys=True)
            if self._renderSignature == ('statistics', signature):
                return
            self._renderSignature = ('statistics', signature)
            if self._statisticsChoosingCustom and getattr(self, '_statisticsDayEdit', None):
                try:
                    value = int(self._statisticsDayEdit.GetValue())
                    if 1 <= value <= 36500:
                        self._statisticsCustomDays = value
                except (ValueError, TypeError):
                    pass
            self.ClearBody()
            self.Heading('statistics_tab')
            bar = Container(parent=self.body, align=C.TOTOP, height=54)
            label(bar, 'statistics_period', align=C.TOPLEFT, top=8, fontsize=14, color=muted)
            choices = [(_nmb_tr('all_history'), None)] + [(_nmb_tr('last_days', days=days), days) for days in (7, 30, 90, 365)]
            choices.append((_nmb_tr('custom_days'), 'custom'))
            custom = self._statisticsChoosingCustom or self._statisticsDays is not None and self._statisticsDays not in (7, 30, 90, 365)
            control = Combo(parent=bar, align=C.TOPLEFT, left=130, width=230, height=32, options=choices,
                select='custom' if custom else self._statisticsDays, callback=self.SelectStatisticsPeriod)
            control.OnMouseWheel = lambda *args: None
            self._statisticsDayEdit = SingleLineEditInteger(parent=bar, align=C.TOPLEFT, left=376, width=110,
                height=32, minValue=1, maxValue=36500, setvalue=self._statisticsCustomDays,
                state=C.UI_NORMAL if custom else C.UI_DISABLED)
            self._statisticsDayEdit.OnMouseWheel = lambda *args: None
            self._statisticsApply = button(parent=bar, align=C.TOPLEFT, left=500, label='apply_days',
                minimumWidth=100, func=self.ApplyStatisticsDays, state=C.UI_NORMAL if custom else C.UI_DISABLED)
            self.Help(bar, 'statistics_tab', _nmb_tr('statistics_help'), left=622, top=6)
            scroll = ScrollContainer(parent=self.body, align=C.TOALL)
            totals = data.get('totals') or {}
            cards = Container(parent=scroll, align=C.TOTOP, height=93, padBottom=10)
            for title, key, color in (('net_earned', 'netISK', teal), ('gross_sales', 'grossISK', white), ('tax_paid', 'taxISK', amber), ('purchase_batches', 'purchases', white)):
                cell = Container(parent=cards, align=C.TOLEFT_PROP, width=.25, padRight=10)
                Fill(bgParent=cell, color=(.045, .073, .089, .85))
                Frame(bgParent=cell, color=border)
                Fill(parent=cell, align=C.TOTOP, height=2, color=color)
                label(cell, title, padding=(14, 12, 14, 0), fontsize=13, color=muted)
                amount = units(totals.get(key, 0)) if key == 'purchases' else _nmb_isk(totals.get(key, 0))
                number = label(cell, amount, padding=(14, 9, 12, 0), fontsize=20, bold=True, color=color, maxLines=1, state=C.UI_NORMAL)
                number.hint = amount
                if key == 'purchases':
                    label(cell, _nmb_tr('units_sold', units=units(totals.get('units', 0))), padding=(14, 7, 12, 0), fontsize=12, color=muted)
                else:
                    label(cell, _nmb_readable_isk(totals.get(key, 0)), padding=(14, 7, 12, 0), fontsize=13, color=muted, maxLines=1)
            overview = Container(parent=scroll, align=C.TOTOP, height=355)
            chartHost = Container(parent=overview, align=C.TOLEFT_PROP, width=.55, padRight=17)
            label(chartHost, 'earnings_over_time', fontsize=17, bold=True, padBottom=6)
            label(chartHost, _nmb_tr('chart_caption', days=data.get('bucketDays', 1)), fontsize=12, color=muted, padBottom=10)
            chart = Container(parent=chartHost, align=C.TOTOP, height=214, padBottom=12)
            Fill(bgParent=chart, color=(.025, .055, .069, .8))
            Frame(bgParent=chart, color=border)
            buckets = data.get('buckets') or []
            peak = max([b.get('netISK', 0) + b.get('taxISK', 0) for b in buckets] + [1])
            gutter = Container(parent=chart, align=C.TOLEFT, width=148)
            label(gutter, _nmb_isk(peak), align=C.TOPLEFT, left=10, top=6, fontsize=12, color=muted, maxLines=1)
            label(gutter, _nmb_readable_isk(peak), align=C.TOPLEFT, left=10, top=25, fontsize=12, color=muted, maxLines=1)
            label(gutter, _nmb_isk(0), align=C.BOTTOMLEFT, left=10, top=26, fontsize=12, color=muted)
            plot = Container(parent=chart, align=C.TOALL, padding=(0, 12, 16, 30))
            for level in (0, .25, .5, .75, 1):
                Fill(parent=plot, align=C.TOBOTTOM_NOPUSH, top=int(level*166), height=1, color=(.24, .39, .43, .22))
            for bucket in buckets:
                cell = Container(parent=plot, align=C.TOLEFT_PROP, width=1.0/max(1, len(buckets)), padding=(2, 0, 2, 0), state=C.UI_NORMAL)
                date = time.strftime('%Y-%m-%d', time.gmtime(bucket['at']/1000.0))
                cell.hint = u'{}\n{}: {}\n{}: {}\n{}: {}'.format(date, _nmb_tr('net_earned'),
                    _nmb_isk_explained(bucket.get('netISK', 0)), _nmb_tr('tax_paid'), _nmb_isk_explained(bucket.get('taxISK', 0)),
                    _nmb_tr('purchase_batches'), units(bucket.get('purchases', 0)))
                netHeight = int(166*bucket.get('netISK', 0)/peak)
                taxHeight = int(166*bucket.get('taxISK', 0)/peak)
                Fill(parent=cell, align=C.TOBOTTOM, height=netHeight, color=teal, state=C.UI_DISABLED)
                Fill(parent=cell, align=C.TOBOTTOM, height=taxHeight, color=amber, state=C.UI_DISABLED)
            if buckets:
                label(chart, time.strftime('%d %b %Y', time.gmtime(buckets[0]['at']/1000.0)), align=C.BOTTOMLEFT, left=150, top=7, fontsize=12, color=muted)
                label(chart, time.strftime('%d %b %Y', time.gmtime(data['until']/1000.0)), align=C.BOTTOMRIGHT, left=16, top=7, fontsize=12, color=muted)
            top = Container(parent=overview, align=C.TOALL, padding=(13,0,0,0))
            label(top, 'top_sellers', fontsize=17, bold=True, padBottom=8)
            items = data.get('topItems') or []
            largest = max([i.get('grossISK', 0) for i in items] + [1])
            for item in items:
                row = Container(parent=top, align=C.TOTOP, height=48, padBottom=4)
                icon = item_icon(row, item['typeID'], size=32)
                icon.left, icon.top = 0, 2
                text = Container(parent=row, align=C.TOALL, padding=(44, 0, 0, 0))
                amountCell = Container(parent=text, align=C.TORIGHT, width=195)
                label(amountCell, _nmb_isk(item.get('grossISK', 0)), fontsize=13, color=teal, maxLines=1)
                label(amountCell, _nmb_readable_isk(item.get('grossISK', 0)), fontsize=12, color=muted, padTop=3, maxLines=1)
                nameCell = Container(parent=text, align=C.TOALL, padRight=8)
                label(nameCell, type_name(item['typeID']), fontsize=14, maxLines=2)
                track = Container(parent=text, align=C.TOBOTTOM, height=4)
                Fill(bgParent=track, color=(.12, .2, .23, 1))
                Fill(parent=track, align=C.TOLEFT_PROP, width=item.get('grossISK', 0)/largest, color=teal)
            right = Container(parent=scroll, align=C.TOTOP, height=130)
            label(right, 'sales_breakdown', fontsize=17, bold=True, padBottom=16)
            amounts = Container(parent=right, align=C.TOTOP, height=76)
            for source in data.get('sources') or []:
                line = Container(parent=amounts, align=C.TOLEFT_PROP, width=.33)
                label(line, 'offline_sales' if source.get('offline') else 'online_sales', fontsize=14, color=muted)
                label(line, _nmb_isk(source.get('netISK', 0)), fontsize=17, bold=True, color=teal, padTop=3)
                label(line, _nmb_readable_isk(source.get('netISK', 0)), fontsize=13, color=muted, padTop=3)
            average = Container(parent=amounts, align=C.TOALL)
            label(average, 'daily_net_average', fontsize=13, color=muted)
            label(average, _nmb_isk(data.get('averageDailyNetISK', 0)), fontsize=18, color=white, padTop=4)
            label(average, _nmb_readable_isk(data.get('averageDailyNetISK', 0)), fontsize=13, color=muted, padTop=3)
            if not totals.get('purchases'):
                label(scroll, 'no_statistics', fontsize=14, color=muted, padTop=16)
            if totals.get('unknownTax'):
                label(scroll, 'unknown_historical_tax', fontsize=13, color=amber, padTop=12)

        def RenderActivity(self, rows):
            self._activityData = list(rows)
            mode = self.ViewMode('activity')
            signature = _nmb_json.dumps([rows, self._activityMeta, self._activityScope, self._activityPage], sort_keys=True)
            if self._renderSignature == ('activity', mode, signature):
                return
            self._renderSignature = ('activity', mode, signature)
            self.ClearBody()
            self.Heading('market_activity', self._activityMeta.get('archiveCount' if self._activityScope == 'archive' else 'recentCount', len(rows)))
            self.ActivityControls()
            net = Container(parent=self.body, align=C.TOTOP, height=34)
            self.Help(net, 'net_received', _nmb_tr('help_net'), top=0)
            label(net, 'net_received', align=C.TOPLEFT, left=36, top=3, fontsize=13, color=muted)
            self.RenderCompactActivity(rows, mode)

        def Poll(self):
            while self.Valid():
                owner.sleep(20000)
                if self.Valid() and not self._dirty and self._page != 'configure':
                    self.Refresh()

        def Close(self, *args, **kwargs):
            self._serial = getattr(self, '_serial', 0) + 1
            if getattr(self, '_lyra', None):
                self._lyra.close()
            try:
                self.engineDot.StopAnimations()
                self.offlineDot.StopAnimations()
            except Exception:
                pass
            return Window.Close(self, *args, **kwargs)

    return NpcMarketWindow
