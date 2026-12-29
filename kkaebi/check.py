# 깨비 앱 내용 검사: 올리기 전에 꼭 돌릴 것 → python3 kkaebi/check.py (저장소 맨 위에서)
# 12-24 '최종 버전마다 틀린다'는 지적으로 만듦. 멈추는지만 보지 않고 살 것·상자·재료·계획이 서로 어긋나지 않는지 봄
import http.server,threading,functools,os,sys,random,datetime as dt
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=ROOT));threading.Thread(target=srv.serve_forever,daemon=True).start()
URL=f'http://127.0.0.1:{srv.server_port}/kkaebi/'
JS=r"""()=>{const bad=[],W={'요혼석':'yohon','엽전':'yeop','전설 비법서':'legend','전설 가호 정수':'gaho','흑전':'heuk','도술 요령서':'book','초승달 곡옥':'gok','천요석(10만짜리만)':'cheon','기운 선택 상자':'box'},CK={'금전':'geum','단각':'dan','흑전':'heuk','엽전':'yeop'};
 const big={dan:99999,heuk:99999,geum:99999,yeop:9e9};
 for(const p of ['d','w']){const by={};SHOP[p].forEach(x=>by[x.id]=x);const ids=[];
  for(const [cur,R] of BR(p))for(const [id,n,q,c] of R){ids.push(id);const it=by[id];if(!it){bad.push('살 것에 있는데 상점 자료에 없음 '+id);continue}
   const d=it.buy&&it.buy(big);const qn=num(q),wk=W[n]||W[n.split('(')[0]];
   if(wk&&id!=='d_nak'){if(!d)bad.push(n+' 체크해도 재료 칸이 안 늘어남 '+id);else if(d[wk]!==qn)bad.push(`개수 다름 ${id}: 화면 ${qn}, 계산 ${d[wk]}`)}
   if(CK[cur]&&d&&-(d[CK[cur]]||0)!==num(c)&&!(id==='w_heuk'))bad.push(`값 다름 ${id}: 화면 ${c}, 계산 ${d[CK[cur]]}`)}
  for(const id in by)if(!ids.includes(id)&&!id.startsWith('w_nak')&&!(id==='d_bi'&&!biB().r))bad.push('상점 자료에 있는데 화면에 없음 '+id);
  if(new Set(ids).size!==ids.length)bad.push('같은 줄이 두 번 나옴')}
 // 안 사도 된다는 재료를 상자에서 고르라고 하면 모순
 const no=[...document.querySelectorAll('.nob')].map(x=>x.innerText).join(' '),bx=$('bxs').innerText;
 for(const n of ['도술 요령서','전설 가호 정수'])if(no.includes(n)&&bx.includes(n+'로'))bad.push('안 사도 된다면서 상자에서는 고르라고 함: '+n);
 for(const n of ['귀걸이','반지','팔찌'])if(S.lv[n+' 교체']&&bx.includes(n+'로'))bad.push('이미 전설인데 도안을 고르라고 함: '+n);
 if((S.lv['무기 각성']||0)===1&&/철광석[^\n]*\n[^\n]*방어구/.test($('sells')?$('sells').innerText:''))bad.push('철은 무기 각성에 아껴야 하는데 방어구에 쓰라고 함');
 // 계획: 가진 것(상점 몫 포함)보다 많이 쓰면 안 됨
 const P=LASTP,o={...P.o0};for(const x of P.steps){if(x.no||x.tr||x.rg)continue;for(const k of ['legend','book','gaho','hgaho','gok','hon'])if(x.c[k])o[k]=(o[k]||0)-x.c[k]}
 for(const k of ['legend','book','gaho','hgaho','gok','hon'])if(o[k]<-3)bad.push('가진 것보다 많이 씀 '+k+' '+o[k]);
 {const c0=S.m.cheon,d0=S.ck.dosa;S.m.cheon='20';S.ck.dosa=100;if(craft({cheon:30}).dosa)bad.push('제작 한도를 다 썼는데 천요석을 만들라고 함');S.m.cheon=c0;S.ck.dosa=d0}
 const p0=()=>$('shop_w').innerText;if((+S.wd||0)<2&&wgMat()<70&&p0().includes('무기 도안'))bad.push('재료가 멀었는데 무기 도안을 사라고 함');if(!p0().includes('산군 장신구 도안'))bad.push('문파 증표에 산군 장신구 도안이 없음');
 if(S.view==='cp'){const v=planVal(P),q=P.steps.map(x=>[x.key,x.from]);for(const g of P.goals){FORCE=[[g.key,g.from],...q];const Z=plan1();FORCE=null;if(planVal(Z)>v*1.06)bad.push('목표 '+g.n+'를 앞에 넣는 게 훨씬 나은데 뒤로 밀림 '+Math.round(v)+' < '+Math.round(planVal(Z)))}}
 const B=biB(),dl=$('shop_d').innerText;if(B.r&&!dl.includes('지원 '+B.st+'단계'))bad.push('비경 추천 단계가 기록과 다름');if(B.r&&(+S.cp||0)<BIR[B.st][0])bad.push('전투력이 모자란 비경을 추천함');
 return bad}"""
# 본인이 보내 준 자료가 앱에 들어 있는지(누락 검사). 새 자료를 받으면 여기에 한 줄 추가하고, 못 넣은 건 받은자료.md '아직 안 넣음'에 적을 것
GOT=[('12-27 11:04 연단술에 녹일 것(귀속 도안 59·영웅 비법서 1,114)',"YDD.do===59&&YDD.bi===1114&&ydKeep()>=0&&$('ydB').innerText.includes('영웅 비법서')"),
 ('12-27 여명·몽환 8단계 Lv10·가호 전설 도깨비 +49 다음 단계',"[['여명 돌파',11,1800],['몽환 돌파',11,1800],['생명 레벨',21,1800],['가호 전설 도깨비4',2,500],['가호 전설 도깨비4',3,110]].every(([k,s,y])=>{const x=ETC[k].step(s);return x&&x.c.yohon===y&&x.cp>0})&&!/Lv10→11/.test([11,12,21,22].map(s=>ETC['여명 돌파'].name(s)+ETC['몽환 돌파'].name(s)+ETC['생명 레벨'].name(s+10)).join())"),
 ('12-27 캡처 올리기는 맨 위 한 곳',"document.querySelector('.top #capF')&&document.querySelector('.top #capOut')"),
 ('19:31 비경 9단계 10분 요혼석 23',"biL().some(x=>x.st===9&&x.yo===23)"),('19:26 돌풍 강격 실패 2번',"S.lv['돌풍 강격|돌파']>5||flOf('돌풍 강격|돌파',5)>=2"),('19:15 혼탁 5,323·정제 4,037',"CU['혼탁한 화금석'][1]===5323&&CU['정제된 화금석'][1]===4037"),
 ('17:28 도술 조각 수',"JO.find(x=>x[2]==='약점 베기')[4]===438&&JO.find(x=>x[2]==='요혼격')[4]===404"),('17:29 장비 추가 효과 6부위',"RT.map(x=>x[3]).join()==='371,958,1415,416,517,584'"),('12-25 09:06 연단 레벨·화금석',"YD.atk===30&&YD.reg===30&&(S.ck.on||{}).w_yeonreg&&ETC['연단'].step(0).c.yohon===750&&(Date.now()>=Date.UTC(2026,11,29,20)||(cuN('hon')===4423&&cuN('jeong')===3937&&S.ck.w.w_yeonyo&&S.ck.w.w_yeonyo2))"),('12-25 09:13 천요석 제작 100 다 씀',"Date.now()>=Date.UTC(2026,11,29,20)||S.ck.dosa===100"),('12-25 10:00 비경 9단계 요혼석 96·죽음, 지팡이 도안 1개',"biL().some(x=>x.st===9&&x.yo===96&&x.bad)&&biB().st===8&&S.wd==='1'&&S.cp>=601620"),('12-25 10:27 재조율권 72장·6부위 점수',"boxN('rejo')===72&&rtO().find(x=>x.k==='helm').c===1620&&rtO().find(x=>x.k==='ringo').c===896"),
 ('52단계 229분 사냥',"S.hunt.some(h=>h.st===52&&h.kill===16649)"),('12-29 21:34 54단계 1,011마리',"S.hunt.filter(h=>h.st===54&&h.kill===1011).length===1"),('12-29 무기 각성까지 갑옷·장갑 보류',"(S.lv['무기 각성']||0)!==1||wgHold()"),('12-26 13:40 53단계 8시간',"S.hunt.some(h=>h.st===53&&h.sec===28800&&h.yeop===3492000)&&!S.hunt.some(h=>h.kill===1144)"),('12-25 16:02 54단계 6,004마리',"!S.hunt.some(h=>h.kill===842||h.kill===3038)&&S.hunt.some(h=>h.kill===6004)"),('53단계 물약 없이 못 버팀',"S.hunt.some(h=>h.st===53&&h.bad)"),('12-26 14:14 캡처 재료·강화 단계',"S.cp>=605298&&S.lv['무기 강화']>=53&&S.lv['투구 강화']>=52&&S.lv['목걸이 강화']>=51&&S.lv['전설 귀걸이']>=3&&S.lv['가호 전설 도깨비4']>=1&&(S.syncAt>Date.UTC(2026,11,26,5,14)||(S.m.cheon==='23'&&S.m.legend==='89'&&S.m.gok==='32'&&S.m.geum==='44889'&&S.cf.bbox==='2645'&&cuN('nak')===84599))"),('장비창 읽기 기능',"typeof capGear==='function'&&gearRows({slots:{'무기':{p:53,s:4,g:'Y',ok:true}},cp:{v:605298,ok:true}}).length===3"),('정수 주머니 색 구별',"CAPR.filter(x=>POU.includes(x[0])).every(x=>{const p=capPouch([...x[2]].map(c=>parseInt(c,16)));return p.k===x[0]&&p.ok})"),('전설로 바꾼 부위가 재조율에 나옴',"(()=>{const k=S.lv['각반 교체'],r=S.rt;S.lv['각반 교체']=1;S.rt={...r};delete S.rt.gak;const a=rtO().find(x=>x.n==='각반');S.lv['각반 교체']=0;const b=rtO().find(x=>x.n==='각반');S.lv['각반 교체']=k;S.rt=r;return !!a&&a.no&&!b})()"),('요귀 도감 즉시 완료',"DOG.slice(0,9).reduce((a,x)=>a+x[1],0)===3960&&DOG.slice(0,9).reduce((a,x)=>a+x[2].atk,0)===792&&DOG.slice(0,9).reduce((a,x)=>a+x[2].def,0)===780&&DOG.slice(0,9).reduce((a,x)=>a+x[2].hp,0)===4800&&'요귀 도감' in S.lv"),('정수 레벨업 실패 버튼',"(()=>{const k='여명 돌파',l=S.lv[k],f=S.fl,y=S.m.yeo,c=S.cp,a=S.autoK,u=[...S.undo];S.lv[k]=9;S.fl={};S.m.yeo='500';S.autoK={...a};draw();const g=()=>({...ETC[k].step(9),key:k,from:9,n:k});failPer(g(),3);const p=S.m.yeo==='380'&&flOf(k,9)===3&&S.lv[k]===9&&!isPin(k)&&!!document.querySelector('[data-qf]');document.querySelector('[data-qf]').click();const q=S.m.yeo==='340'&&flOf(k,9)===4;document.querySelector('[data-qs]').click();const r=S.m.yeo==='300'&&S.lv[k]===10&&!S.fl[k];S.lv[k]=l;S.fl=f;S.m.yeo=y;S.cp=c;S.autoK=a;S.undo=u;MSG='';save();fillInputs();draw();drawState();return p&&q&&r})()"),('12-26 21:42 54단계 1,359마리·전투력',"S.hunt.some(h=>h.st===54&&h.kill===1359&&h.sec===1128)&&S.cp>=627303"),('곡옥은 1/6까지 장비에 안 씀',"!gokHold()||!plan().steps.concat(plan().goals).some(x=>x.c&&x.c.gok)"),('초기화 오전 5시',"/05시|오전 5시|4\\*36e5/.test(document.documentElement.innerHTML)"),('무기 각성 1단계',"S.lv['무기 각성']===1")]
SNAP="()=>JSON.stringify([S.m,S.jo||{},S.cu||{},+S.wd||0,S.cf,(S.ck.on||{})])"
random.seed(int(sys.argv[1]) if len(sys.argv)>1 else 7);fail=[]
with sync_playwright() as w:
    b=w.chromium.launch();pg=b.new_context(viewport={'width':1440,'height':1000},timezone_id='Asia/Seoul').new_page();pg.on('pageerror',lambda e:fail.append('오류 '+str(e)))
    pg.clock.install(time=dt.datetime.now(dt.timezone.utc));pg.goto(URL);pg.wait_for_timeout(500);pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
    for n,e in GOT:
        if not pg.evaluate('()=>!!('+e+')'):fail.append('받은 자료가 앱에 없음: '+n)
    for r in range(24):
        m=dict(yohon=random.choice([20,300,2000]),cheon=random.choice([0,60]),yeop=random.choice([50,700,4000]),book=random.choice([20,199,417]),legend=random.choice([10,120,600]),gaho=random.choice([20,237]),heuk=random.choice([0,400,1317,3500]),gok=random.choice([0,13,120]),dan=random.choice([500,5000,20000]),geum=random.choice([0,30000]))
        lv={'귀걸이 교체':random.randint(0,1),'반지 교체':random.randint(0,1),'무기 강화':random.choice([50,52,55]),'무기 각성':random.choice([1,1,2])}
        pg.evaluate("([m,lv,v,wd])=>{for(const k in m)S.m[k]=String(m[k]);Object.assign(S.lv,lv);S.view=v;S.cp=[480000,585000,594000][Math.floor(Math.random()*3)];S.wd=String(wd);S.ck.d={};S.ck.w={};S.ck.on={};S.ckd={};S.jb={};S.sgw=0;S.bx={...(S.bx||{}),ring:'2',tbox:'11'};KEEP=null;save();fillInputs();draw()}",[m,lv,random.choice(['dps','atk','cp']),random.choice([0,1,2])]);pg.wait_for_timeout(120)
        fail+=[f'{r}: {x}' for x in pg.evaluate(JS)]
        ids=pg.evaluate("[...document.querySelectorAll('.ck input')].map(x=>x.dataset.id)")
        for i in random.sample(ids,min(5,len(ids))):   # 체크했다 풀면 원래대로 돌아와야 함(모자란 재화는 0에서 멈추니 뺌)
            if not pg.evaluate("i=>{const r=BR(i[0]).find(g=>g[1].some(z=>z[0]===i)),x=r[1].find(z=>z[0]===i),h={'금전':'geum','단각':'dan','흑전':'heuk','엽전':'yeop'}[r[0]],v=h?(+S.m[h]||0)*(h==='yeop'?1e4:1):CU[r[0]]?cuN(CU[r[0]][0]):1e9;return v>=num(x[3])}",i):continue
            a=pg.evaluate(SNAP);s=f'.ck input[data-id="{i}"]';pg.click(s);pg.wait_for_timeout(40);c=pg.evaluate(SNAP)
            if pg.locator(s).count()==0:fail.append(f'{r}: 체크하니 줄이 사라짐 {i}');continue
            pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)");pg.wait_for_timeout(20);pg.click(s);pg.wait_for_timeout(40);z=pg.evaluate(SNAP)
            if a==c and i not in('d_nak','d_bi','w_jeong','w_sangun'):fail.append(f'{r}: 체크해도 아무것도 안 바뀜 {i}')
            import json
            def nz(t):
                L=json.loads(t);return json.dumps([{k:float(v or 0) for k,v in L[0].items()},{k:v for k,v in L[1].items() if k!='done'} if L[1] else {},L[3]],sort_keys=True)
            A,Z=json.loads(nz(a)),json.loads(nz(z))
            if A[0]!=Z[0] or A[2]!=Z[2]:fail.append(f'{r}: 체크 풀어도 원래대로 안 됨 {i} '+str([(k,A[0][k],Z[0].get(k)) for k in A[0] if A[0][k]!=Z[0].get(k)]))
print('\n'.join(dict.fromkeys(fail)) if fail else '내용 검사 통과');sys.exit(1 if fail else 0)
