# 본인 앱의 '내 기록 복사' 글을 넣으면 본인 실제 기록으로 계산한 순서를 보여 줌 → python3 kkaebi/내기록.py 붙여넣은글.txt
import http.server,threading,functools,os,sys,json
from playwright.sync_api import sync_playwright
t=open(sys.argv[1],encoding='utf-8').read();o,_=json.JSONDecoder().raw_decode(t[t.index('{'):]);print(t[:t.index('{')].strip())
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a):pass
v=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))));threading.Thread(target=v.serve_forever,daemon=True).start()
with sync_playwright() as w:
    c=w.chromium.launch().new_context(timezone_id='Asia/Seoul');c.add_init_script('if(!localStorage.kkaebi)localStorage.kkaebi='+json.dumps(json.dumps(o)));p=c.new_page();p.goto(f'http://127.0.0.1:{v.server_port}/kkaebi/');p.wait_for_timeout(500)
    print('재료',p.evaluate('JSON.stringify(S.m)'));print('단계',p.evaluate('JSON.stringify(S.lv)'))
    for k,n in (('cp','전투력'),('atk','공격력'),('dps','총 딜량')):
        print('==',n);print(p.evaluate("""k=>{S.view=k;KEEP=null;const P=plan();return pinSt().map(x=>'진행 중 '+x.n).concat(P.steps.map((x,i)=>(i+1)+'. '+x.n+' | 전투력 +'+x.cp+' 공격력 +'+(x.atk||0)+' | '+costText(x.c)),P.goals.map(x=>'다음 '+x.n+' | '+x.miss)).join('\\n')}""",k))
