# -*- coding: utf-8 -*-
"""Sell advice and opt-in price filling through the native Sell Items controls."""
import json as _nmb_json
import math as _nmb_math


def _nmb_pricing_settings():
    from clientsettings.setting import CharSettingEnum
    return {
        'automatic': CharSettingEnum('npcMarketBuyers.priceFill.automatic', False, options=(False, True)),
        'mode': CharSettingEnum('npcMarketBuyers.priceFill.mode', 'recommended', options=('recommended', 'below', 'above')),
        'percent': CharSettingEnum('npcMarketBuyers.priceFill.percent', 0.0),
        'keepManual': CharSettingEnum('npcMarketBuyers.priceFill.keepManual', True, options=(False, True))}


def _nmb_pricing_values():
    settings = _nmb_pricing_settings()
    values = dict((key, setting.get()) for key, setting in settings.items())
    values['automatic'] = values['automatic'] is True
    values['keepManual'] = values['keepManual'] is not False
    if values['mode'] not in ('recommended', 'below', 'above'):
        values['mode'] = 'recommended'
    values['percent'] = max(0.0, min(95.0 if values['mode'] == 'below' else 100.0,
                                   _nmb_number(values['percent'])))
    return values


def _nmb_price_recommendation(response, preferences):
    preview = response.get('preview') or {}
    reference = _nmb_number(preview.get('referencePrice'))
    if reference <= 0 or preview.get('reason') in ('missing_quote', 'missing_average', 'stale_quote', 'quote_error', 'quote_pending'):
        return None
    mode, percent = preferences['mode'], preferences['percent']
    factor = 1.0 + (percent / 100.0 if mode == 'above' else -percent / 100.0 if mode == 'below' else 0.0)
    price = _nmb_number(reference * factor)
    if not 0.01 <= price <= 90071992547409.0:
        return None
    return _nmb_math.floor(price * 100.0 + 0.5) / 100.0


def _nmb_text(value):
    return unicode(value).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def _nmb_number(value, fallback=0.0):
    try:
        number = float(value)
        return number if not (_nmb_math.isnan(number) or _nmb_math.isinf(number)) else fallback
    except (ValueError, TypeError, OverflowError):
        return fallback


def _nmb_isk(value):
    return u'{:,.2f} ISK'.format(_nmb_number(value))


def _nmb_readable_isk(value):
    """Use the client's localized wallet units, including thousand and trillion."""
    amount = _nmb_number(value)
    from qtyTooltip.tooltip import GetQtyText
    from qtyTooltip.qtyConst import EDIT_INPUT_TYPE_ISK
    import eveformat
    text = GetQtyText(abs(amount), EDIT_INPUT_TYPE_ISK) or eveformat.isk_readable(abs(amount))
    return (u'-' if amount < 0 else u'') + unicode(text)


def _nmb_isk_explained(value):
    return u'{} ({})'.format(_nmb_isk(value), _nmb_readable_isk(value))


def _nmb_advice_text(response):
    preview = response.get('preview') or {}
    reference = preview.get('referencePrice')
    percent = preview.get('pricePercent')
    chance = _nmb_number(preview.get('chancePercent'))
    if reference is None or percent is None:
        title = _nmb_tr('no_reference_title')
    else:
        titleKey = {'eve_average': 'advice_average_title', 'local_buy_order': 'advice_local_title'}.get(preview.get('referenceKind'), 'advice_title')
        title = _nmb_tr(titleKey, reference=_nmb_isk_explained(reference), percent=_nmb_number(percent),
                        chance=chance, minimum=preview.get('minQuantity', '?'),
                        maximum=preview.get('maxQuantity', '?'))
    message = _nmb_preview_message(preview, response.get('config'))
    warning = preview.get('warning')
    color = (1.0, 0.67, 0.31, 1.0) if warning in ('high', 'low', 'unavailable') or not preview.get('eligible') else (0.39, 0.86, 0.79, 1.0)
    return title, unicode(message), color


class _NmbSellAdvisor(object):
    """Composable method wrappers, per-row debounce, stale reply exclusion."""
    stripHeight = 112

    def __init__(self, owner, rowClass, windowClass, containerFactory, labelFactory, constants, buttonFactory=None):
        self.owner = owner
        self.generation = getattr(owner, 'generation', 0)
        self.rowClass = rowClass
        self.windowClass = windowClass
        self.containerFactory = containerFactory
        self.labelFactory = labelFactory
        self.constants = constants
        self.buttonFactory = buttonFactory
        self.windowHooks = []
        self.buttons = {}
        self.feedback = {}
        self.filling = set()
        self.rows = {}
        self.hooks = []
        self.active = True

    def install(self):
        required = ('ApplyAttributes', 'OnChange', 'MakeSingle', 'RemoveSingle', 'Close',
                    'GetPrice', 'GetQty', 'GetDuration')
        if any(not callable(getattr(self.rowClass, name, None)) for name in required):
            raise RuntimeError('Unsupported Sell Items row API; native sales remain available.')
        advisor = self
        for name in ('ApplyAttributes', 'OnChange', 'MakeSingle', 'RemoveSingle', 'Close', 'SetPrice', 'OnDurationChanged'):
            original = getattr(self.rowClass, name, None)
            if not callable(original):
                continue

            def build(method, native):
                def wrapper(row, *args, **kwargs):
                    if method == 'Close':
                        advisor.safe(advisor.detach, row)
                    state = advisor.rows.get(row)
                    programmatic = state is not None and method in ('SetPrice', 'OnDurationChanged')
                    if programmatic:
                        state['programmaticDepth'] = state.get('programmaticDepth', 0) + 1
                    try:
                        result = native(row, *args, **kwargs)
                    finally:
                        if programmatic:
                            state['programmaticDepth'] -= 1
                            advisor.safe(advisor.observe_price, row, state)
                    if advisor.active and advisor.owner.usable():
                        if method == 'ApplyAttributes':
                            advisor.safe(advisor.attach, row)
                        elif method == 'OnChange':
                            advisor.safe(advisor.queue, row)
                        elif method in ('MakeSingle', 'RemoveSingle'):
                            advisor.safe(advisor.layout, row, True)
                    return result
                return wrapper

            wrapper = build(name, original)
            setattr(self.rowClass, name, wrapper)
            self.hooks.append((name, original, wrapper))
        wnd = self.windowClass.GetIfOpen()
        if wnd and not getattr(wnd, 'destroyed', False):
            self.safe(self.attach_window, wnd)
            for row in tuple(getattr(wnd, 'itemList', ())):
                self.safe(self.attach, row)
        if self.buttonFactory and callable(getattr(self.rowClass, 'SetPrice', None)):
            for name in ('ApplyAttributes', 'Close', 'UpdatePrices'):
                original = getattr(self.windowClass, name, None)
                if not callable(original):
                    continue
                def build_window(method, native):
                    def wrapper(window, *args, **kwargs):
                        before = {}
                        if method == 'UpdatePrices':
                            for row in tuple(getattr(window, 'itemList', ())):
                                try:
                                    if row in advisor.rows and not getattr(row, 'destroyed', False):
                                        before[row] = row.GetPrice()
                                except Exception:
                                    pass
                        if method == 'Close':
                            advisor.safe(advisor.detach_window, window)
                        result = native(window, *args, **kwargs)
                        if method == 'ApplyAttributes' and advisor.active and advisor.owner.usable():
                            advisor.safe(advisor.attach_window, window)
                        elif method == 'UpdatePrices':
                            for row, price in before.items():
                                state = advisor.rows.get(row)
                                if state is not None and not getattr(row, 'destroyed', False) and row.GetPrice() != price:
                                    state['manual'] = True
                        return result
                    return wrapper
                wrapper = build_window(name, original)
                setattr(self.windowClass, name, wrapper)
                self.windowHooks.append((name, original, wrapper))
        return self

    def attach_window(self, window):
        if window in self.buttons or not self.buttonFactory or not callable(getattr(self.rowClass, 'SetPrice', None)):
            return
        parent = getattr(window, 'mainCont', None)
        if parent is None or getattr(window, 'destroyed', False):
            return
        C = self.constants
        # Native dropCont is UI_NORMAL. A late appended sibling is visible but
        # cannot receive clicks or hints beneath that drop target.
        self.buttons[window] = self.buttonFactory(parent=parent, name='npcMarketFillPrices',
            align=C.TOPLEFT, pos=(40, 0, 32, 32), iconSize=22, idx=0, state=C.UI_NORMAL,
            texturePath='res:/UI/Texture/WindowIcons/market.png',
            hint=_nmb_tr('fill_prices_hint'), func=lambda *args: self.fill_window(window))
        button = self.buttons[window]
        nativeMouseUp = getattr(button, 'OnMouseUp', None)
        def mouse_up(mouseButton, *args):
            result = nativeMouseUp(mouseButton, *args) if callable(nativeMouseUp) else None
            if (mouseButton == C.MOUSERIGHT and self.active and self.owner.usable()
                    and not getattr(window, 'destroyed', False)):
                self.owner.spawn(self.owner.open_pricing)
            return result
        button.OnMouseUp = mouse_up
        drop = getattr(window, 'dropCont', None)
        statusIndex = drop.GetOrder() + 1 if drop is not None and getattr(drop, 'parent', None) is parent else 2
        strip = self.containerFactory(parent=parent, name='npcPriceFillStatus', align=C.TOTOP, height=0, idx=statusIndex)
        text = self.labelFactory(parent=strip, align=C.TOALL, padding=(8, 3, 8, 3), fontsize=13,
                                 text='', state=C.UI_DISABLED, maxLines=3)
        self.feedback[window] = (strip, text)

    def show_fill_status(self, window, text):
        feedback = self.feedback.get(window)
        if feedback is not None and not getattr(window, 'destroyed', False):
            strip, label = feedback
            label.text = _nmb_text(text)
            strip.height = max(26, min(70, int(_nmb_number(getattr(label, 'textheight', 18))) + 8))
            strip.hint = _nmb_text(text)
        button = self.buttons.get(window)
        if button is not None and not getattr(button, 'destroyed', False):
            button.hint = text

    def detach_window(self, window):
        button = self.buttons.pop(window, None)
        if button is not None and not getattr(button, 'destroyed', False):
            button.Close()
        feedback = self.feedback.pop(window, None)
        if feedback is not None and not getattr(feedback[0], 'destroyed', False):
            feedback[0].Close()

    def fill_window(self, window):
        if not self.active or not self.owner.usable() or window in self.filling or getattr(window, 'destroyed', False):
            return
        rows = tuple(getattr(window, 'itemList', ()))
        snapshots, errors = [], 0
        try:
            preferences = _nmb_pricing_values()
            for row in rows:
                try:
                    if row not in self.rows:
                        self.attach(row)
                    if not getattr(row, 'destroyed', False):
                        snapshots.append((row, self.rows[row], self.snapshot(row)))
                except Exception:
                    errors += 1
        except Exception:
            self.show_fill_status(window, _nmb_tr('fill_prices_errors', count=max(1, len(rows))))
            self.owner.diagnostic('NPC price-fill preparation failed')
            return
        if not snapshots:
            self.show_fill_status(window, _nmb_tr('fill_prices_no_rows'))
            return
        self.filling.add(window)
        button = self.buttons.get(window)
        if button is not None:
            button.state = self.constants.UI_DISABLED
        self.show_fill_status(window, _nmb_tr('fill_prices_progress', done=0, total=len(snapshots)))
        self.owner.spawn(self.fill_work, window, snapshots, preferences, errors)

    def fill_work(self, window, snapshots, preferences, errors=0):
        filled, skipped = 0, 0
        reasons = {'matched': 0, 'manual': 0, 'immediate': 0, 'readonly': 0, 'no_quote': 0, 'changed': 0, 'errors': errors}
        try:
            # One request at a time; a large list must not flood quote RPCs.
            for index, (row, state, snapshot) in enumerate(snapshots):
                if not self.active or not self.owner.usable() or getattr(window, 'destroyed', False):
                    return
                self.show_fill_status(window, _nmb_tr('fill_prices_progress', done=index, total=len(snapshots)))
                reason = ('changed' if not self.valid(row, state) or self.snapshot(row) != snapshot else
                          'immediate' if snapshot['duration'] == 0 else
                          'readonly' if getattr(row, 'isReadOnly', False) else
                          'manual' if preferences['keepManual'] and state.get('manual') else None)
                if reason:
                    reasons[reason] += 1
                    skipped += 1
                    continue
                try:
                    query = dict(snapshot, price=max(0.01, snapshot['price']))
                    response = self.owner.request('NpcMarketQuote', _nmb_json.dumps(query))
                    if _nmb_price_recommendation(response, preferences) is None:
                        reasons['no_quote'] += 1
                        skipped += 1
                    elif not getattr(window, 'destroyed', False) and self.apply_price(row, state, snapshot, response, preferences):
                        if row.GetPrice() == snapshot['price']:
                            reasons['matched'] += 1
                        else:
                            filled += 1
                    else:
                        reasons['changed'] += 1
                        skipped += 1
                except Exception:
                    reasons['errors'] += 1
                    skipped += 1
                self.owner.sleep(1)
        finally:
            self.filling.discard(window)
            button = self.buttons.get(window)
            if button is not None and not getattr(button, 'destroyed', False):
                button.state = self.constants.UI_NORMAL
                message = _nmb_tr('fill_prices_result', filled=filled, skipped=skipped + errors)
                for reason in ('matched', 'manual', 'immediate', 'readonly', 'no_quote', 'changed', 'errors'):
                    if reasons[reason]:
                        message += u' ' + _nmb_tr('fill_prices_' + reason, count=reasons[reason])
                self.show_fill_status(window, message)

    def apply_price(self, row, state, snapshot, response, preferences):
        if (not self.valid(row, state) or self.snapshot(row) != snapshot or snapshot['duration'] == 0
                or getattr(row, 'isReadOnly', False) or not callable(getattr(row, 'SetPrice', None))
                or (preferences['keepManual'] and state.get('manual'))):
            return False
        price = _nmb_price_recommendation(response, preferences)
        if price is None:
            return False
        state['applying'] = True
        try:
            # This is the client's normal price control, including its tick
            # alignment. Never invoke PerformTrade or a market placement RPC.
            row.SetPrice(price)
            state['observedPrice'] = row.GetPrice()
            state['autoFilled'] = True
            state['manual'] = False
            row.OnChange()
        finally:
            state['applying'] = False
        return True

    def safe(self, function, *args):
        try:
            return function(*args)
        except Exception:
            self.owner.diagnostic('NPC market advisory UI failed; native sale preserved')

    def attach(self, row):
        if row in self.rows or getattr(row, 'destroyed', False):
            return
        C = self.constants
        strip = self.containerFactory(parent=row, name='npcMarketAdvice', align=C.TOBOTTOM,
                                      height=self.stripHeight, idx=0, padLeft=8, padRight=8)
        title = self.labelFactory(parent=strip, align=C.TOTOP, text=_nmb_tr('checking_reference'),
                                  fontsize=14, bold=True, state=C.UI_DISABLED, maxLines=3)
        message = self.labelFactory(parent=strip, align=C.TOTOP, text='', fontsize=14,
                                    state=C.UI_DISABLED, maxLines=3, padTop=4)
        self.rows[row] = {'strip': strip, 'title': title, 'message': message,
                          'baseHeight': row.height, 'token': 0, 'working': False,
                          'observedPrice': row.GetPrice(), 'manual': False, 'autoFilled': False}
        self.layout(row)
        self.queue(row)

    def layout(self, row, nativeReset=False):
        state = self.rows.get(row)
        if state is None:
            return
        if nativeReset:
            state['baseHeight'] = row.height
        measured = sum(max(0, _nmb_number(getattr(state[key], 'textheight', 0))) for key in ('title', 'message')) + 12
        state['height'] = max(self.stripHeight, int(_nmb_math.ceil(measured)))
        state['strip'].height = state['height']
        row.height = state['baseHeight'] + state['height']

    def valid(self, row, state, token=None):
        return (self.active and self.owner.usable() and self.generation == getattr(self.owner, 'generation', 0)
                and not getattr(row, 'destroyed', False)
                and self.rows.get(row) is state
                and (token is None or state['token'] == token))

    def snapshot(self, row):
        return {'typeID': int(row.typeID), 'price': float(row.GetPrice()),
                'quantity': int(row.GetQty()), 'stationID': int(row.stationID),
                'duration': int(row.GetDuration() or 0)}

    def queue(self, row):
        state = self.rows.get(row)
        if state is None or not self.valid(row, state):
            return
        price = row.GetPrice()
        if price != state.get('observedPrice'):
            if not state.get('applying') and not state.get('programmaticDepth'):
                state['manual'] = True
            state['observedPrice'] = price
        state['token'] += 1
        state['title'].text = _nmb_tr('checking_updated')
        state['message'].text = ''
        self.layout(row)
        if not state['working']:
            state['working'] = True
            self.owner.spawn(self.work, row, state)

    def observe_price(self, row, state):
        if self.rows.get(row) is state and not getattr(row, 'destroyed', False):
            state['observedPrice'] = row.GetPrice()

    def work(self, row, state):
        try:
            while self.valid(row, state):
                token = state['token']
                self.owner.sleep(350)
                if not self.valid(row, state):
                    return
                if state['token'] != token:
                    continue
                try:
                    snapshot = self.snapshot(row)
                    if snapshot['duration'] == 0:
                        if self.valid(row, state, token):
                            state['title'].text = _nmb_tr('immediate_title')
                            state['message'].text = _nmb_tr('choose_duration')
                            self.layout(row)
                        return
                    preferences = _nmb_pricing_values()
                    if snapshot['quantity'] <= 0 or (snapshot['price'] <= 0 and not preferences['automatic']):
                        raise _NmbUiError(_nmb_tr('invalid_order'))
                    query = dict(snapshot, price=max(0.01, snapshot['price']))
                    response = self.owner.request('NpcMarketQuote', _nmb_json.dumps(query))
                    if self.valid(row, state, token) and self.snapshot(row) == snapshot:
                        if preferences['automatic'] and not state['autoFilled'] and self.apply_price(row, state, snapshot, response, preferences):
                            continue
                        title, message, color = _nmb_advice_text(response)
                        state['title'].text = _nmb_text(title)
                        state['message'].text = _nmb_text(message)
                        state['message'].color = color
                        state['strip'].hint = _nmb_text(message)
                        self.layout(row)
                        return
                except Exception as error:
                    if self.valid(row, state, token):
                        state['title'].text = _nmb_tr('preview_unavailable')
                        state['message'].text = _nmb_text(_nmb_error_text(error))
                        self.layout(row)
                        return
        finally:
            state['working'] = False

    def detach(self, row):
        state = self.rows.pop(row, None)
        if state is None:
            return
        state['token'] += 1
        if not getattr(row, 'destroyed', False):
            if row.height == state['baseHeight'] + state.get('height', self.stripHeight):
                row.height = state['baseHeight']
            if not getattr(state['strip'], 'destroyed', False):
                state['strip'].Close()

    def close(self):
        if not self.active:
            return
        self.active = False
        for window in tuple(self.buttons):
            self.safe(self.detach_window, window)
        for row in tuple(self.rows):
            self.safe(self.detach, row)
        for name, original, wrapper in reversed(self.hooks):
            if getattr(self.rowClass, name, None) is wrapper:
                setattr(self.rowClass, name, original)
        self.hooks = []
        for name, original, wrapper in reversed(self.windowHooks):
            if getattr(self.windowClass, name, None) is wrapper:
                setattr(self.windowClass, name, original)
        self.windowHooks = []


def _nmb_install_sell_advisor(owner):
    from eve.client.script.ui.shared.market.sellItemEntry import SellItemContainer
    from eve.client.script.ui.shared.market.sellMulti import SellItems
    from carbonui.primitives.container import Container
    from eve.client.script.ui.control.eveLabel import Label
    from carbonui import const as C
    from carbonui.control.buttonIcon import ButtonIcon
    advisor = _NmbSellAdvisor(owner, SellItemContainer, SellItems, Container, Label, C, ButtonIcon)
    try:
        return advisor.install()
    except Exception:
        advisor.close()
        raise
