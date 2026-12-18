_NMB_LYRA_INDEX.update({'Amarr-reactions': [56764, '6a7db053345897c4fb8474401000051970df2184cfd47a65e334e751a35b544b'], 'Caldari-reactions': [56455, 'e881ea04a133fca30db8b9e5ba9685e6f8190eee91800487b4fcb09b7771a1e8'], 'Gallente-reactions': [55088, 'f249f0810c97589054f922e4ddaa364379730e8c390b451d24a199871b95833b'], 'Minmatar-reactions': [55507, '5c3c64904723264e679607ae78c96e6533a1d74369a65d13e3f9ca639b0e0a0a'], 'Neutral-reactions': [56457, '30176838ed662c5aca89407c3f1d7b9a99c3f663cfd5928e86d868539df3500a']})
# -*- coding: utf-8 -*-
"""Buyers adapter for the shared native Lyra renderer."""
_LC_TYPES=('sales','last','blocked','resumed')
import time as _nmb_lyra_time
_LC_NAMES=('Sale summary','Order sold out','Settlement blocked','Buying resumed')
_NMB_SAMPLES={
 'sales':('Five sales just came through!', 'Two orders sold out.', 'Gross 20,000 ISK     Tax 1,500 ISK', '+18,500 ISK net'),
 'last':('That was the last one!', 'Your Tritanium order sold out.', '', ''),
 'blocked':('Buying is paused.', 'One payment needs a receipt check.', '', ''),
 'resumed':('All clear. Buying has resumed.', 'The pending payment was verified.', '', '')}

def _nmb_event_int(v,low=1):
    return type(v) in (int,long) and low<=v<=9007199254740991

def _nmb_event_isk(value):
    units,fraction=divmod(value,100)
    return '{:,}.{:02d}'.format(units,fraction)

class _BuyersLyra(object):
    mod_id,title='buyers','Buyers'
    defaults=dict(buyers=True,mode='off',menu='portrait',group=30,
                  sales=True,last=True,blocked=True,resumed=False)
    options=dict(mode=('off','important','custom'),menu=('hidden','portrait'),group=(15,30,60))
    def __init__(self,owner):
        self.owner=owner
        self.characterID=owner.characterID
        self.generation=owner.generation
        self.session=owner.session
        self.blue=_nmb_blue
        self.uthread=_nmb_uthread
        self.settings=getattr(_nmb_builtins,'settings',None) or globals().get('_nmb_context',{}).get('settings')
        self.active=True
        self.listening=False
        self.subscriptionBusy=False
        self.queue={}
        self.received=[]
        self.handle=_lc_register(self)
    def usable(self):
        return self.active and self.generation==self.owner.generation and self.characterID==self.owner.characterID and self.owner.usable()
    def sleep(self,ms):self.owner.sleep(ms)
    def origin(self):return _nmb_origin(self.owner)
    def getPortrait(self,key,valid):return _nmb_portrait(self.owner,key,valid)
    def diagnostic(self,msg):self.owner.diagnostic(msg)
    def allowed(self,p,kind,preview=False):
        if not p['enabled'] or not p['buyers'] or p['muteBuyers'] or kind not in _LC_TYPES:return False
        return preview or (p['mode']=='important' and kind=='blocked') or (p['mode']=='custom' and p[kind])
    def enabled(self):
        if not self.handle.available:return False
        p=self.handle.prefs.read()
        return any(self.allowed(p,k) for k in _LC_TYPES)
    def changed(self):
        if not self.usable():return
        p=self.handle.prefs.read()
        for key in list(self.queue):
            if not self.allowed(p,key[0]):self.queue.pop(key,None)
        self.sync()
        w=self.owner.windowClass.GetIfOpen() if self.owner.windowClass else None
        if w is not None and w.Valid():
            w.UpdateLyra()
            if w._page=='lyra' and not w.lcLoading:w.lyraPanel()
    def sync(self):
        if self.subscriptionBusy or self.enabled()==self.listening:return
        self.subscriptionBusy=True
        self.owner.spawn(self.subscribe)
    def subscribe(self):
        try:
            while self.usable() and self.handle.available:
                want=self.enabled()
                if self.listening==want:return
                result=self.owner.request('NpcMarketLyraListen',_nmb_json.dumps(dict(enabled=want)))
                if result.get('listening') is not want:return
                self.listening=want
        except Exception:self.diagnostic('Buyers event subscription unavailable')
        finally:self.subscriptionBusy=False
    def close(self):
        self.active=False
        self.handle.close()
        self.queue.clear()
        self.received=[]
    def activate(self,kind,payload,preview):
        if not self.usable():return
        w=self.owner.open_window()
        if w is not None:w.SelectPage('orders' if kind=='blocked' else 'activity')
    def describe(self,kind,data,preview):
        if preview:title,sub,amount,net=_NMB_SAMPLES[kind]
        elif kind=='blocked':
            title,sub,amount,net='Settlement needs attention','Open Buyers to check recovery.','',''
        elif kind=='resumed':
            title,sub,amount,net='Buying has resumed.','No pending settlements remain.','',''
        else:
            count=data['count']
            title=('Order sold out!' if count==1 else '%d orders sold out!'%count) if kind=='last' else ('A sale just came through!' if count==1 else '%d sales just came through!'%count)
            sub='1 unit' if data['units']==1 else '%s units'%format(data['units'],',')
            if data['type']:
                try:
                    import evetypes
                    sub=u'%s  %s'%(sub,evetypes.GetName(data['type']))
                except Exception:pass
            elif data['last'] and self.allowed(self.handle.prefs.read(),'last'):sub+='   /   %d sold out'%data['last']
            amount='Gross %s   Tax %s'%(_nmb_event_isk(data['gross']),_nmb_event_isk(data['tax']))
            net='+%s ISK %s'%(_nmb_event_isk(data['gross']-data['tax']),'corp' if data['corp'] else 'net')
        return dict(reaction=kind,title=title,sub=sub,amount=amount,net=net,
                    action='Open Buyers' if kind=='blocked' else 'View activity')
    def receive(self,raw):
        if not self.usable() or not self.handle.available or not isinstance(raw,basestring) or len(raw)>1024:return
        item=_nmb_json.loads(raw)
        if not isinstance(item,dict) or not _nmb_event_int(item.get('pilot')) or item['pilot']!=self.characterID:return
        at=item.get('at')
        if not _nmb_event_int(at) or not -10000<=int(_nmb_lyra_time.time()*1000)-at<=60000:return
        key=item.get('seq')
        if not isinstance(key,basestring) or not key or len(key)>90 or key in self.received:return
        kind=item.get('kind')
        if kind not in ('sale','blocked','resumed'):return
        self.received=(self.received+[key])[-512:]
        p=self.handle.prefs.read()
        if kind!='sale':
            if self.allowed(p,kind):self.handle.notify(kind,key,priority=kind=='blocked')
            return
        if not all(_nmb_event_int(item.get(k)) for k in ('type','units','gross')):return
        if not _nmb_event_int(item.get('tax'),0) or item['tax']>item['gross']:return
        if type(item.get('last'))!=bool or type(item.get('corp'))!=bool:return
        sold=self.allowed(p,'last') and item['last']
        summary=self.allowed(p,'sales')
        if not (summary or sold):return
        kind='sales' if summary else 'last'
        group=(kind,item['corp'])
        batch=self.queue.get(group)
        new=batch is None
        if new:
            batch=dict(first=key,units=0,count=0,last=0,tax=0,gross=0,corp=item['corp'],type=item['type'])
            self.queue[group]=batch
        if batch['type']!=item['type']:batch['type']=None
        batch['last']+=int(sold)
        batch['count']+=1
        for name in ('gross','units','tax'):batch[name]+=item[name]
        if new:self.owner.spawn(self.deliver,group,batch,p['group'])
    def deliver(self,group,batch,seconds):
        self.sleep(seconds*1000)
        if not self.usable() or self.queue.get(group) is not batch:return
        del self.queue[group]
        p=self.handle.prefs.read()
        if not self.allowed(p,group[0]):return
        kind='last' if batch['last']==batch['count'] and self.allowed(p,'last') else group[0]
        self.handle.notify(kind,batch['first'],batch)

def _nmb_attach_lyra(companion):
    # Only the Buyers companion class owns these lifecycle callbacks.
    connect,release=companion.connect,companion.release_character
    def attach(self,generation):
        connect(self,generation)
        if not self.usable() or generation!=self.generation or getattr(self,'lyraEvents',None):return
        try:
            self.lyraEvents=_BuyersLyra(self)
            self.lyraEvents.sync()
        except Exception:self.diagnostic('Lyra connection failed')
    def detach(self):
        events=getattr(self,'lyraEvents',None)
        self.lyraEvents=None
        try:
            if events:events.close()
        except Exception:self.diagnostic('Lyra cleanup failed')
        finally:release(self)
    def notify(self,raw,*unused):
        try:
            events=getattr(self,'lyraEvents',None)
            if events:events.receive(raw)
        except Exception:self.diagnostic('Malformed Buyers Lyra event ignored')
    companion.__notifyevents__=list(companion.__notifyevents__)+['OnNpcMarketBuyersLyra']
    companion.OnNpcMarketBuyersLyra=notify
    companion.connect,companion.release_character=attach,detach


# -*- coding: utf-8 -*-
# Appended after the base HUD and before login. Keep the existing draft checks.
def _nmb_animated_portrait(base):
    class BuyersPortrait(base):
        def show(self,pose):
            prefs=getattr(self.window,'lcPrefs',None)
            if prefs and prefs.valid():
                p=prefs.read()
                if not (p['enabled'] and p['buyers'] and p['menu']!='hidden'):
                    self.current=self.loading=None
                    if self.sprite is not None:self.clear()
                    return
                motion=p['motion']
                if self.current and self.current.endswith('-snooze') and getattr(self,'motion',True)!=motion:
                    self.current=None
                self.motion=motion
            base.show(self,pose)
        def paint(self,key,path):
            base.paint(self,key,path)
            if key.endswith('-snooze') and not getattr(self,'motion',True):
                if self.sprite is not None:
                    self.sprite.StopAnimations()
                    self.sprite.top=1
                if self.zz is not None:
                    self.zz.StopAnimations()
                    self.zz.opacity=1.
    return BuyersPortrait

if '_NmbLyra' in globals():
    _NmbLyra=_nmb_animated_portrait(_NmbLyra)

def _lc_window(base_factory, owner):
    from carbonui import uiconst as C
    from carbonui.control.button import Button
    from carbonui.control.combo import Combo
    from carbonui.control.scrollContainer import ScrollContainer
    from carbonui.primitives.container import Container
    from carbonui.primitives.fill import Fill
    from carbonui.primitives.frame import Frame
    from eve.client.script.ui.control.eveLabel import Label
    Base=base_factory(owner)
    def text(parent,txt,color=_LC_TEXT,pt=15,**kw):
        return Label(parent=parent,align=C.TOPLEFT,text=txt,fontsize=pt,maxLines=1,color=color,state=C.UI_DISABLED,**kw)
    class LyraWindow(Base):
        def ApplyAttributes(self,attrs):
            self.lcAgent=getattr(owner,'lyraEvents',None)
            if self.lcAgent is None:
                Base.ApplyAttributes(self,attrs)
                return
            self.lcPrefs=self.lcAgent.handle.prefs
            self.sample=0
            self.lcLoading=False
            Base.ApplyAttributes(self,attrs)
            self.lcGlassFills=[]
            for parent,normal,light in ((self.content,.99,.36),(self.head,1.,.29)):
                for layer in parent.background:
                    if type(layer).__name__=='Fill' and abs(layer.opacity-normal)<.001:
                        self.lcGlassFills.append((layer,normal,light))
                        break
            self.on_light_background_changed.connect(self.lyraWindowGlass)
            self.lyraWindowGlass()
            tab=type(self.tabs['activity'])(parent=self.tabRow,align=C.TOLEFT,minimumWidth=84,padRight=8,
                label='Lyra',func=self.PageCallback('lyra'))
            self.tabs['lyra']=tab
            self.tabBackgrounds['lyra']=Fill(bgParent=tab,color=(.1,.65,.65,.15),state=C.UI_HIDDEN)
            self.tabLines['lyra']=Fill(parent=tab,align=C.TOBOTTOM,height=2,color=self.accent,state=C.UI_HIDDEN)
            self._lyra.parent.state=C.UI_NORMAL
            self._lyra.parent.OnClick=self.PageCallback('lyra')
            self._lyra.parent.hint='Lyra settings'
        def lyraWindowGlass(self,*args,**kwargs):
            if self.destroyed:return
            light=self.light_background_enabled
            for layer,normal,translucent in self.lcGlassFills:
                if not layer.destroyed:layer.opacity=translucent if light else normal
        def Close(self,*args,**kwargs):
            if hasattr(self,'lcGlassFills') and not self.destroyed:
                self.on_light_background_changed.disconnect(self.lyraWindowGlass)
                self.lcGlassFills=[]
            return Base.Close(self,*args,**kwargs)
        def UpdateLyra(self):
            Base.UpdateLyra(self)
            if not self.Valid() or not getattr(self,'lcAgent',None) or not hasattr(self,'_lyra'):return
            try:
                p=self.lcPrefs.read()
                origin=_lc_style(self.lcAgent,p['theme'])
                if self._lyra.origin!=origin:
                    self._lyra.origin=origin
                    self._lyra.color=_NMB_COLOURS[origin]
                    self.accent=self._lyra.color
                    self._lyra.show(self._pose)
                self._lyra.parent.display=bool(p['enabled'] and p['buyers'] and p['menu']!='hidden')
                if self._page=='lyra':self._lyraHint.text='LYRA    /    '+origin.upper()
            except Exception:owner.diagnostic('Lyra preferences unavailable')
        def Refresh(self,*args):
            if self._page!='lyra':return Base.Refresh(self,*args)
            if self._busy:
                self._refreshQueued=True
                return
            if self.Valid():self.lyraPanel()
            return Base.Refresh(self,*args)
        def RenderConfigure(self):
            # Base.RefreshWork already refreshed the live status bar. Leave
            # the Lyra controls, focus and scroll position alone on that tab.
            if self._page!='lyra':return Base.RenderConfigure(self)
        def Poll(self):
            while self.Valid():
                owner.sleep(20000)
                if not self.Valid() or self._dirty or self._page=='configure':continue
                if self._page=='lyra':Base.Refresh(self)
                else:self.Refresh()
        def changeLyra(self,key,value):
            if self.lcLoading or not self.Valid():return
            if key=='sample':self.sample=int(value)
            else:
                self.lcLoading=True
                try:self.lcPrefs.save(key,value)
                finally:self.lcLoading=False
            if key in _LC_TYPES:self.sample=_LC_TYPES.index(key)
            self.lyraPanel()
        def toggleLyra(self,key):
            def toggle(*args):
                self.changeLyra(key,not self.lcPrefs.read()[key])
            return toggle
        def chooseLyra(self,key):
            def change(combo,caption,value,*args):
                self.changeLyra(key,value)
            return change
        def launchLyra(self,placement=False):
            if not self.Valid():return
            p=self.lcPrefs.read()
            kind=_LC_TYPES[self.sample]
            handle=self.lcAgent.handle
            if not handle.available:
                self.SetNotice('This Lyra version cannot join the active companion.',True)
                return
            if not placement and not self.lcAgent.allowed(p,kind,True):
                self.SetNotice('Enable Lyra for Buyers and unmute pop-ups to preview.',True)
                return
            ok=handle.place() if placement else handle.preview(kind)
            if not ok:
                self.SetNotice('Finish the current placement or priority message first.',True)
                return
            self.lastLyra=handle.service.card
            self.SetNotice('Drag Lyra, then save or cancel.' if placement else 'Sample only. No orders or ISK changed.')
        def resetLyra(self,*args):
            self.lcPrefs.save('x',8800)
            self.changeLyra('y',8500)
        def lyraPanel(self):
            if not self.Valid() or self._page!='lyra':return
            self.lcLoading=True
            try:
                self.ClearBody()
                self.UpdateLyra()
                p=self.lcPrefs.read()
                self.lcWidgets={}
                scroll=ScrollContainer(parent=self.body,align=C.TOALL)
                grid=Container(parent=scroll,align=C.TOTOP,height=448,padTop=8)
                left=Container(parent=grid,align=C.TOLEFT_PROP,width=.50,padRight=18)
                right=Container(parent=grid,align=C.TOALL,padLeft=18)
                def row(col,height=43):
                    r=Container(parent=col,align=C.TOTOP,height=height)
                    Fill(parent=r,align=C.TOBOTTOM,height=1,color=(.16,.26,.29,.6),state=C.UI_DISABLED)
                    return r
                def head(col,title):
                    r=row(col,38)
                    text(r,title,self.accent,17,top=6,bold=True)
                def toggle(col,key,title,locked=False):
                    r=row(col)
                    text(r,title,_LC_SOFT if locked else _LC_TEXT,top=11)
                    on=p[key]
                    if key in _LC_TYPES and p['mode']!='custom':on=(p['mode']=='important' and key=='blocked')
                    t=Container(parent=r,align=C.TOPRIGHT,left=5,top=9,width=54,height=25,
                                state=C.UI_DISABLED if locked else C.UI_NORMAL)
                    t.opacity=.55 if locked else 1.
                    self.lcWidgets[key]=t
                    t.OnClick=self.toggleLyra(key)
                    t.hint=title
                    Fill(bgParent=t,color=(.08,.24,.26,1) if on else _LC_BASE)
                    Frame(bgParent=t,color=self.accent if on else (.28,.4,.45,1))
                    Fill(parent=t,align=C.TOPLEFT,left=32 if on else 4,top=4,width=18,height=17,
                         color=self.accent if on else _LC_SOFT,state=C.UI_DISABLED)
                def combo(col,key,title,options,locked=False):
                    r=row(col,46)
                    text(r,title,_LC_SOFT if locked else _LC_TEXT,top=12)
                    control=Combo(parent=r,align=C.TOPRIGHT,left=4,top=5,width=235,fontsize=15,
                                 options=options,select=p.get(key,self.sample),callback=self.chooseLyra(key))
                    control.OnMouseWheel=lambda *args:None
                    if locked:control.state=C.UI_DISABLED
                    self.lcWidgets[key]=control
                def action(r,key,title,call,locked=False,align=C.TOLEFT):
                    b=Button(parent=r,align=align,label=title,func=call,padTop=7,padRight=8)
                    if locked:b.state=C.UI_DISABLED
                    self.lcWidgets[key]=b
                head(left,'Buyers settings')
                master=not p['enabled']
                off=master or not p['buyers']
                toggle(left,'buyers','Lyra in Buyers',master)
                combo(left,'menu','Inside the menu',[('Hidden','hidden'),('Portrait only','portrait')],off)
                head(left,'Event pop-ups')
                if p['muteBuyers']:
                    action(row(left),'unmute','Show pop-ups again',self.toggleLyra('muteBuyers'),off)
                else:
                    combo(left,'mode','When to notify',[('Off','off'),('Important only','important'),('Custom','custom')],off)
                locked=off or p['muteBuyers'] or p['mode']!='custom'
                for key,title in zip(_LC_TYPES,_LC_NAMES):
                    toggle(left,key,title+('    /    Important' if key=='blocked' else ''),locked)
                combo(left,'group','Group sales for',[('15 seconds',15),('30 seconds',30),('1 minute',60)],locked or not p['sales'])
                head(right,'Shared appearance')
                toggle(right,'enabled','Lyra for this pilot')
                combo(right,'theme','Uniform',[('Auto','auto'),('Pilot faction','pilot'),('Amarr','Amarr'),('Caldari','Caldari'),
                    ('Gallente','Gallente'),('Minmatar','Minmatar'),('Opal','Neutral')],master)
                combo(right,'size','Lyra size',[('Small',106),('Normal',128),('Large',152)],master)
                combo(right,'seconds','Message duration',[(str(i)+' seconds',i) for i in (4,7,12)],master)
                toggle(right,'motion','Animate Lyra',master)
                r=row(right,52)
                action(r,'move','Move Lyra',lambda *a:self.launchLyra(True),master)
                action(r,'reset','Reset position',self.resetLyra,master,C.TORIGHT)
                head(right,'Preview')
                combo(right,'sample','Sample event',[(v,i) for i,v in enumerate(_LC_NAMES)],off or p['muteBuyers'])
                available=self.lcAgent.allowed(p,_LC_TYPES[self.sample],True)
                action(row(right,51),'test','Test pop-up',lambda *a:self.launchLyra(),not available)
                self.SetNotice('Preferences saved for this pilot.' if available else 'Enable Lyra for Buyers and unmute pop-ups to preview.')
            finally:
                self.lcLoading=False
    return LyraWindow

_lc_base_window=_nmb_make_window
def _nmb_make_window(owner):
    return _lc_window(_lc_base_window,owner)


_nmb_attach_lyra(_NmbCompanion)
