"""Private-reference native toolbar ordering/click contract, with CPU picking.

No retail client code is shipped here. Set EVEJS_POINTER_REFERENCE_DIR to a
selective extraction of the paired client's four UI modules. Trinity/GPU
picking and physical tooltip rendering remain separate acceptance checks.
"""
import os
from pathlib import Path
import types
import unittest
import weakref
import client_tests as client

REFERENCE = Path(os.environ.get('EVEJS_POINTER_REFERENCE_DIR', str(client.CLIENT_REFERENCE)))
FILES = {'base': 'carbonui/primitives/base.py', 'children': 'carbonui/primitives/childrenlist.py',
         'button': 'carbonui/control/buttonIcon.py', 'window': 'eve/client/script/ui/shared/market/buySellMultiBase.py'}
C = types.SimpleNamespace(**vars(client.C))
C.UI_PICKCHILDREN = 'UI_PICKCHILDREN'
C.UI_MOUSEHOVER = 'UI_MOUSEHOVER'


def method(kind, name, **scope):
    lines = (REFERENCE / FILES[kind]).read_text(encoding='utf-8').splitlines(True)
    start = next(i for i, line in enumerate(lines) if line.startswith('    def ' + name + '('))
    end = start + 1
    while end < len(lines) and (not lines[end].strip() or lines[end].startswith('        ')):
        end += 1
    ns = dict(scope)
    exec(compile(''.join(line[4:] for line in lines[start:end]), name, 'exec'), ns)
    return ns[name]


def native_toolbar():
    """Use native ApplyAttributes, child insertion and OnClick; model rectangles."""
    class Children:
        def __init__(self, owner):
            self._ownerRef = weakref.ref(owner)
            self._childrenObjects = []
        GetOwner = lambda self: self._ownerRef()
        __iter__ = lambda self: iter(self._childrenObjects)
        __contains__ = lambda self, obj: obj in self._childrenObjects
        index = lambda self, obj: self._childrenObjects.index(obj)
        remove = lambda self, obj: self._childrenObjects.remove(obj)

    class Node:
        def __init__(self, **attrs):
            self.destroyed = False
            self.isTransformed = False
            self._parentRef = None
            self.children = Children(self)
            self.renderChildren = []
            self.align = C.TOALL
            self.state = C.UI_PICKCHILDREN
            self.width = self.height = self.left = self.top = 0
            self.padding = (0, 0, 0, 0)
            self.hint = None
            self.__dict__.update(attrs)
            if 'pos' in attrs:
                self.left, self.top, self.width, self.height = attrs['pos']
            if attrs.get('parent'):
                self.SetParent(attrs['parent'], attrs.get('idx', -1))
        parent = property(lambda self: self._parentRef() if self._parentRef else None)
        _AppendChildRO = lambda self, child: self.renderChildren.append(child)
        _InsertChildRO = lambda self, idx, child: self.renderChildren.insert(idx, child)
        FlagAlignmentDirty = lambda self: None
        GetOrder = lambda self: self.parent.children.index(self)
        Close = lambda self: setattr(self, 'destroyed', True)
        SetParent = method('base', 'SetParent')
    # The native constructor receives parent as an attribute, not a Python
    # property assignment. Keep the fixture's parent reference equally read-only.
    original_init = Node.__init__
    def init(self, **attrs):
        parent = attrs.pop('parent', None)
        original_init(self, **attrs)
        if parent is not None:
            self.SetParent(parent, attrs.get('idx', -1))
    Node.__init__ = init
    Children.insert = method('children', 'insert', Base=Node, weakref=weakref)

    class Icon(Node):
        def __init__(self, **attrs):
            attrs.setdefault('state', C.UI_NORMAL)
            super().__init__(**attrs)
            self.enabled = True
            self.args = None
            self.func = attrs.get('func')
            self.playClickSound = False
            self.isHoverBGUsed = False
        UpdateIconState = lambda self: None
        OnClick = method('button', 'OnClick', log_button_clicked=lambda _: None)
        OnMouseUp = method('button', 'OnMouseUp', uiconst=C,
                           uicore=types.SimpleNamespace(uilib=types.SimpleNamespace(mouseOver=None)))
        _IsClickable = method('button', '_IsClickable')
        _ExecuteFunction = method('button', '_ExecuteFunction')

    class Group(Node):
        AddButton = lambda self, label, callback, **kw: Icon(parent=self, func=callback, **kw)

    class Window:
        @staticmethod
        def ApplyAttributes(window, attrs):
            window.sr = types.SimpleNamespace(main=Node(width=520, height=390))

    scope = dict(Window=Window, Container=Node, UtilMenu=Icon, ScrollContainer=Node,
                 ButtonGroup=Group, EveCaptionSmall=Node, TextColor=types.SimpleNamespace(SECONDARY=None),
                 uiconst=C, GetByLabel=lambda key: key,
                 MarketAccessControl=lambda: types.SimpleNamespace(is_sell_items_read_only=False),
                 sm=types.SimpleNamespace(GetService=lambda _: None),
                 uicore=types.SimpleNamespace(event=types.SimpleNamespace(RegisterForTriuiEvents=lambda *args: None)),
                 UNIQUE_NAME_MARKET_ORDER_DURATION='duration')
    class SellWindow:
        captionTextPath = dropLabelPath = scrollId = tradeTextPath = importHintLabelPath = exportHintLabelPath = ''
        tradeOnConfirm = True
        useCorp = None
        destroyed = False
        InitializeVariables = SetCaption = DrawNumbers = OnGlobalMouseHover = lambda *args: None
        _CanTradeForCorp = lambda self: None
        GetImportMenu = GetExportMenu = PerformTrade = Cancel = lambda *args: None
        ApplyAttributes = method('window', 'ApplyAttributes', **scope)
        AddImportExportButtons = method('window', 'AddImportExportButtons', **scope)
        _AddImportButton = method('window', '_AddImportButton', **scope)
        _AddExportButton = method('window', '_AddExportButton', **scope)
    window = SellWindow()
    window.ApplyAttributes(None)
    return window, Node, Icon


def rectangles(parent, box=(0, 0, 520, 390)):
    """Front-to-back native child order; push layout uses an independent budget."""
    x, y, width, height = box
    for node in parent.children:
        if node.destroyed:
            continue
        left, top, right, bottom = node.padding
        if node.align == C.TOPLEFT:
            rect = (box[0] + node.left, box[1] + node.top, node.width, node.height)
        elif node.align == C.TOPRIGHT:
            rect = (box[0] + box[2] - node.left - node.width, box[1] + node.top, node.width, node.height)
        elif node.align == C.TOBOTTOM:
            rect = (x + left, y + height - node.height - bottom, width - left - right, node.height)
            height -= node.height + top + bottom
        elif node.align == C.TOTOP:
            rect = (x + left, y + top, width - left - right, node.height)
            y += node.height + top + bottom
            height -= node.height + top + bottom
        else:
            rect = (x + left, y + top, width - left - right, height - top - bottom)
        node.rect = rect
        rectangles(node, rect)


def pick(parent, x, y):
    """CPU proxy for ordered rectangular picking, not Trinity integration."""
    for node in parent.children:
        if node.destroyed or node.state in (C.UI_DISABLED, C.UI_HIDDEN):
            continue
        left, top, width, height = node.rect
        if left <= x < left + width and top <= y < top + height:
            child = pick(node, x, y)
            if child is not None:
                return child
            if node.state == C.UI_NORMAL:
                return node
    return None


@unittest.skipUnless(all((REFERENCE / name).is_file() for name in FILES.values()), 'native pointer reference unavailable')
class ClientPricingPointer(unittest.TestCase):
    def setUp(self):
        client.ClientAutomaticPricing.setUp(self)
        self.advisor.detach_window(self.sellWindow)
        self.sellWindow, node, icon = native_toolbar()
        self.sellWindow.itemList = [self.row]
        self.advisor.containerFactory = self.advisor.labelFactory = node
        self.advisor.buttonFactory = icon
        self.advisor.attach_window(self.sellWindow)
        self.drain()
        self.layout()
    tearDown = client.ClientAutomaticPricing.tearDown
    drain = client.ClientAutomaticPricing.drain
    layout = lambda self: rectangles(self.sellWindow.mainCont)

    def test_hover_target_is_price_button_with_translated_hint(self):
        target = pick(self.sellWindow.mainCont, 56, 16)
        self.assertIs(target, self.advisor.buttons[self.sellWindow])
        self.assertEqual(target.hint, client.NS['_nmb_tr']('fill_prices_hint'))

    def test_pointer_dispatch_runs_native_onclick_and_fills_prices(self):
        target = pick(self.sellWindow.mainCont, 56, 16)
        self.assertTrue(callable(getattr(target, 'OnClick', None)), 'native drop area intercepted the click')
        target.OnClick()
        self.assertIn('0/1', self.advisor.feedback[self.sellWindow][1].text)
        self.drain()
        self.assertEqual(self.row.price, 100)
        self.assertEqual(pick(self.sellWindow.mainCont, 56, 16), target)
        self.assertTrue(all(method == 'NpcMarketQuote' for method, _ in self.owner.requests))

    def test_right_release_opens_pricing_without_filling_or_sending_rpc(self):
        opened=[];self.owner.open_pricing=lambda:opened.append('pricing')
        target=pick(self.sellWindow.mainCont,56,16)
        before=self.row.price;requests=len(self.owner.requests)
        target.OnMouseUp(C.MOUSELEFT,0);self.drain();self.assertEqual(opened,[])
        target.OnMouseUp(C.MOUSERIGHT,0);self.drain()
        self.assertEqual(opened,['pricing']);self.assertEqual(self.row.price,before)
        self.assertEqual(len(self.owner.requests),requests)
        self.advisor.close();target.OnMouseUp(C.MOUSERIGHT,0);self.drain()
        self.assertEqual(opened,['pricing'])

    def test_native_import_export_and_drop_targets_survive(self):
        self.assertEqual(pick(self.sellWindow.mainCont, 16, 16).name, 'importMenu')
        self.assertEqual(pick(self.sellWindow.mainCont, 502, 16).name, 'exportMenu')
        self.assertIs(pick(self.sellWindow.mainCont, 120, 16), self.sellWindow.dropCont)

    def test_feedback_sits_below_drop_header_and_above_inventory(self):
        self.advisor.show_fill_status(self.sellWindow, 'Prices filled: 1')
        self.layout()
        strip = self.advisor.feedback[self.sellWindow][0]
        self.assertEqual(self.sellWindow.dropCont.rect[1], 0)
        self.assertEqual(strip.rect[1], 32)
        self.assertGreaterEqual(self.sellWindow.scrollCont.rect[1], 32 + strip.height)

    def test_detach_removes_only_our_hit_target(self):
        self.advisor.detach_window(self.sellWindow)
        self.layout()
        self.assertIs(pick(self.sellWindow.mainCont, 56, 16), self.sellWindow.dropCont)
        self.assertEqual(pick(self.sellWindow.mainCont, 16, 16).name, 'importMenu')


if __name__ == '__main__':
    unittest.main(verbosity=2)
