"""이슈에 적힌 요청대로 앱 화면(index.html) 하나를 고치고 풀 리퀘스트를 만든다.
AI에게는 파일 글자만 주고 명령 실행 권한은 주지 않는다. main에는 직접 올리지 않는다."""
import base64, functools, http.server, json, os, re, subprocess, sys, tempfile, threading, urllib.request

APPS = ['money', 'workout', 'blend', 'soup', 'kkaebi']
SHOTS = 'ai-shots'
REPO = os.environ.get('GITHUB_REPOSITORY', '')
OWNER = REPO.split('/')[0]
API = os.environ.get('AI_URL', 'https://openrouter.ai/api/v1/chat/completions')

SYSTEM = """너는 한 파일짜리 한국어 웹앱(index.html)을 고치는 개발자다. 요청한 것만 고치고 나머지 동작·모양·문구는 그대로 둔다.
답은 아래 둘 중 하나의 형식으로만 쓴다.

1) 고칠 수 있으면:
요약: 무엇을 어떻게 바꿨는지 한국어 한두 문장
<<<<<<< 찾기
파일에 있는 원문 그대로(공백·들여쓰기 포함). 파일에서 딱 한 곳만 맞게 충분히 길게
=======
바꿀 내용
>>>>>>> 바꾸기
(필요한 만큼 반복)

2) 요청이 모호해 잘못 고칠 수 있거나 index.html만으로 할 수 없으면(예: Apps Script 쪽 수정 필요):
질문: 한국어로 짧게

지킬 것: 비밀 키·개인 값·새 외부 주소를 넣지 않는다. 저장된 기록의 이름(localStorage 키 등)을 바꾸거나 지우지 않는다. 폰(폭 390)과 PC에서 모두 가로로 넘치지 않게 한다."""


def sh(*a, check=True):
    r = subprocess.run(a, capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f'{a[0]} {a[1] if len(a) > 1 else ""}: {r.stderr[-500:]}')
    return r.stdout.strip()


def gh(*a, body=None, check=True):
    r = subprocess.run(['gh', 'api', *a] + (['--input', '-'] if body is not None else []),
                       input=json.dumps(body) if body is not None else None, capture_output=True, text=True)
    if r.returncode:
        if check:
            raise RuntimeError('GitHub: ' + r.stderr[-300:])
        return None
    return json.loads(r.stdout) if r.stdout.strip() else {}


def comment(n, text):
    gh(f'repos/{REPO}/issues/{n}/comments', body={'body': text})


def pick_app(text):
    m = re.search(r'###\s*앱\s*\n+\s*([a-z]+)', text)
    return m.group(1) if m and m.group(1) in APPS else None


def ask(messages):
    req = urllib.request.Request(API, method='POST', headers={
        'Authorization': 'Bearer ' + os.environ['OPENROUTER_API_KEY'], 'Content-Type': 'application/json'},
        data=json.dumps({'model': os.environ['MODEL'], 'messages': messages, 'max_tokens': 24000,
                         'usage': {'include': True}}).encode())
    with urllib.request.urlopen(req, timeout=600) as r:
        d = json.load(r)
    c = d['choices'][0]
    if c.get('finish_reason') == 'length':
        raise RuntimeError('AI 답이 너무 길어 중간에 끊겼습니다. 요청을 나눠 주세요.')
    return c['message']['content'] or '', float((d.get('usage') or {}).get('cost') or 0)


BLOCK = re.compile(r'<<<<<<< 찾기\n(.*?)\n=======\n(.*?)\n?>>>>>>> 바꾸기', re.S)


def apply(src, answer):
    blocks = BLOCK.findall(answer)
    if not blocks:
        return src, ['정해진 형식의 수정 블록이 없습니다.']
    errs = []
    for i, (a, b) in enumerate(blocks, 1):
        n = src.count(a)
        if n != 1:
            errs.append(f'{i}번째 블록의 찾기 내용이 파일에 {n}곳 있습니다. 정확히 1곳이어야 합니다.')
        else:
            src = src.replace(a, b)
    return src, errs


def hosts(s):
    return set(re.findall(r'(?:https?:)?//([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)', s))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def look(app, html, shot=None):
    """폰·PC 폭으로 열어 화면 오류와 가로 넘침을 찾는다."""
    from playwright.sync_api import sync_playwright
    found = set()
    with tempfile.TemporaryDirectory() as d:
        os.makedirs(f'{d}/{app}')
        open(f'{d}/{app}/index.html', 'w', encoding='utf-8').write(html)
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=d))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                b = p.chromium.launch(channel='chrome')
                for name, w, h in (('폰', 390, 844), ('PC', 1280, 800)):
                    pg = b.new_page(viewport={'width': w, 'height': h}, service_workers='block')
                    pg.on('pageerror', lambda e, name=name: found.add(f'{name} 화면 오류: {str(e)[:200]}'))
                    pg.goto(f'http://127.0.0.1:{srv.server_port}/{app}/index.html')
                    pg.wait_for_timeout(1500)
                    pg.add_style_tag(content='#pwaSetup{display:none!important}')
                    if pg.evaluate('document.documentElement.scrollWidth > innerWidth + 1'):
                        found.add(f'{name} 화면이 가로로 넘칩니다.')
                    if shot and w == 390:
                        pg.screenshot(path=shot)
                b.close()
        finally:
            srv.shutdown()
    return found


def bump(app):
    f = f'{app}/sw.js'
    s = open(f, encoding='utf-8').read()
    base = int(re.search(r'const VERSION = (\d+);', sh('git', 'show', f'origin/main:{f}')).group(1))
    s = re.sub(r'const VERSION = \d+;', f'const VERSION = {base + 1};', s, count=1)
    open(f, 'w', encoding='utf-8').write(s)


def upload(path, name):
    """화면 사진은 앱과 섞이지 않게 별도 가지에 둔다."""
    if gh(f'repos/{REPO}/git/ref/heads/{SHOTS}', check=False) is None:
        tree = gh(f'repos/{REPO}/git/trees', body={'tree': [{'path': 'README.md', 'mode': '100644', 'type': 'blob', 'content': 'AI 수정 화면 사진 보관용'}]})
        c = gh(f'repos/{REPO}/git/commits', body={'message': '사진 보관용', 'tree': tree['sha'], 'parents': []})
        gh(f'repos/{REPO}/git/refs', body={'ref': f'refs/heads/{SHOTS}', 'sha': c['sha']})
    gh('-X', 'PUT', f'repos/{REPO}/contents/{name}', body={
        'message': name, 'branch': SHOTS, 'content': base64.b64encode(open(path, 'rb').read()).decode()})
    return f'https://raw.githubusercontent.com/{REPO}/{SHOTS}/{name}'


def make(app, src, request):
    """(새 파일, 요약, 비용) 또는 (None, 질문, 비용)"""
    old_errors = look(app, src)
    msgs = [{'role': 'system', 'content': SYSTEM},
            {'role': 'user', 'content': f'{request}\n\n--- {app}/index.html ---\n{src}'}]
    cost, probs = 0, []
    for _ in range(3):
        ans, c = ask(msgs)
        cost += c
        if not BLOCK.search(ans) and re.search(r'^\s*질문:', ans, re.M):
            return None, re.split(r'질문:\s*', ans, maxsplit=1)[1].strip(), cost
        new, probs = apply(src, ans)
        if not probs and new == src:
            probs = ['바뀐 내용이 없습니다.']
        if not probs:
            extra = hosts(new) - hosts(src)
            probs = [f'새 외부 주소가 들어갔습니다: {", ".join(sorted(extra))}'] if extra else sorted(look(app, new) - old_errors)
        if not probs:
            m = re.search(r'요약:\s*(.+?)(?=\n<<<<<<<|\Z)', ans, re.S)
            return new, (m.group(1).strip() if m else '요청대로 고쳤습니다.'), cost
        msgs += [{'role': 'assistant', 'content': ans},
                 {'role': 'user', 'content': '적용하지 않았습니다. 원래 파일 기준으로 수정 블록 전체를 다시 써 주세요.\n- ' + '\n- '.join(probs)}]
    raise RuntimeError('세 번 고쳐 봤지만 검사를 통과하지 못했습니다: ' + ' / '.join(probs))


def run(ev, n):
    talk = n
    if 'pull_request' in ev['issue']:      # 풀 리퀘스트에 단 댓글도 원래 이슈로 이어 준다
        m = re.fullmatch(r'ai/issue-(\d+)', gh(f'repos/{REPO}/pulls/{n}')['head']['ref'])
        if not m:
            return
        n = int(m.group(1))
    issue = gh(f'repos/{REPO}/issues/{n}')
    if issue['user']['login'] != OWNER:
        return
    if not os.environ.get('OPENROUTER_API_KEY'):
        return comment(talk, '아직 `OPENROUTER_API_KEY`가 없어 고치지 못했습니다. 저장소 설정에 넣은 뒤 댓글을 달아 주세요.')
    app = pick_app(issue['body'] or '')
    if not app:
        return comment(talk, '어느 앱인지 알 수 없습니다. "앱 고쳐줘" 양식으로 새로 올려 주세요.')

    branch = f'ai/issue-{n}'
    prs = gh(f'repos/{REPO}/pulls?state=open&head={OWNER}:{branch}')
    sh('git', 'config', 'user.name', 'github-actions[bot]')
    sh('git', 'config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
    sh('git', 'checkout', '-B', branch, f'origin/{branch}' if prs else 'origin/main')

    request = f'처음 요청: {issue["title"]}\n{issue["body"]}'
    if 'comment' in ev:
        request += ('\n\n아래 파일에는 앞의 요청이 이미 반영돼 있습니다.' if prs else '') + f'\n이번 추가 요청(이것을 처리): {ev["comment"]["body"]}'
    path = f'{app}/index.html'
    src = open(path, encoding='utf-8', newline='').read()
    new, text, cost = make(app, src, request)
    if new is None:
        return comment(talk, f'{text}\n\n답을 댓글로 달아 주시면 이어서 고칩니다. (비용 ${cost:.3f})')

    open(path, 'w', encoding='utf-8', newline='').write(new)
    bump(app)
    sh('git', 'add', path, f'{app}/sw.js')
    sh('git', 'commit', '-m', f'{app}: 이슈 #{n} AI 수정')
    sh('git', 'push', '--force-with-lease', 'origin', branch)

    pics = ''
    try:
        run_id = os.environ['GITHUB_RUN_ID']
        look(app, src, '/tmp/before.png')
        look(app, new, '/tmp/after.png')
        a, b = (upload(f'/tmp/{k}.png', f'{n}/{run_id}-{k}.png') for k in ('before', 'after'))
        pics = f'\n\n| 전 | 후 |\n|---|---|\n| <img src="{a}" width="260"> | <img src="{b}" width="260"> |\n\n기록이 없는 빈 화면이고 첫 탭만 찍힙니다.'
    except Exception as e:
        print('사진 실패:', e)
        pics = '\n\n화면 사진은 만들지 못했습니다.'
    body = f'{text}{pics}\n\n폰·PC 폭에서 여는 검사를 통과했습니다. 비용 ${cost:.3f}'
    if prs:
        return comment(prs[0]['number'], body)
    pr = gh(f'repos/{REPO}/pulls', check=False, body={
        'title': f'{app}: {issue["title"]} (#{n})', 'head': branch, 'base': 'main',
        'body': f'{body}\n\n**Merge**를 누르면 앱에 반영됩니다. 더 고칠 게 있으면 여기에 댓글을 달아 주세요.\n\nCloses #{n}'})
    if pr:
        comment(n, f'고친 안을 만들었습니다: #{pr["number"]}')
    else:
        comment(n, f'{body}\n\n승인 화면을 자동으로 못 열었습니다. [여기서 직접 열기](https://github.com/{REPO}/compare/main...{branch}?expand=1)')


if __name__ == '__main__':
    ev = json.load(open(os.environ['GITHUB_EVENT_PATH'], encoding='utf-8'))
    num = ev['issue']['number']
    try:
        run(ev, num)
    except Exception as e:
        comment(num, f'고치지 못했습니다. {str(e)[:500]}')
        sys.exit(1)
