"""홈 화면 위젯(흑백 액정) 그림과 움직임 만들기: python3 workout/widget/pet.py
그림: art/위젯_흑백_진화12단계.png(0~11단계 서 있는 모습, 한 칸 80x72, 바닥 맞춤), art/위젯_게임기.png(게임기 몸체)
동작 그림이 있는 단계는 POSES에 파일과 움직임을 더한다. 없는 단계는 서 있는 그림으로 폴짝거린다.
움직임 한 장: 칸번호[r 좌우 뒤집기][@옆 자리 -100~100][~옆으로 몇 도트][^위로 몇 도트][*반복]. 그림은 모두 왼쪽을 본다"""
import json, os, re
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ART = os.path.join(os.path.dirname(HERE), 'art')
CW, CH, COLS = 80, 72, 8
INK = (38, 46, 40, 255)
EVOLVE = [0, 1, 3, 7, 14, 25, 40, 60, 80, 100, 120, 140, 160, 180]

cells = []
def add(img):
    """한 칸 그림(흑백)을 넣고 칸번호를 돌려줌"""
    g = img.convert('L').point(lambda v: 255 if v < 128 else 0); o = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
    o.paste(Image.new('RGBA', (CW, CH), INK), (0, 0), g); cells.append(o); return len(cells) - 1

line = Image.open(os.path.join(ART, '위젯_흑백_진화12단계.png'))
for i in range(12): add(line.crop((i % 4 * CW, i // 4 * CH, i % 4 * CW + CW, i // 4 * CH + CH)))

def dots(q, lo, hi):
    """그림 하나(흰 바탕 0~255)를 도트 하나가 한 점이 되게 줄임. 도트 크기와 시작 자리는 어중간한 칸이 가장 적은 것으로 고름"""
    k = (255 - q) / 255; sm = np.pad(k.cumsum(0).cumsum(1), ((1, 0), (1, 0))); best = None
    def at(v, n): v = np.clip(v, 0, n); f = np.floor(v).astype(int); return f, np.minimum(f + 1, n), v - f
    for d in np.arange(lo, hi + .001, .02):
        for oy in np.arange(0, d, .4):
            for ox in np.arange(0, d, .4):
                y0, y1, fy = at(np.arange(-d + oy, q.shape[0] + d, d), q.shape[0]); x0, x1, fx = at(np.arange(-d + ox, q.shape[1] + d, d), q.shape[1])
                fy, fx = fy[:, None], fx[None]   # 누적합으로 칸마다 검은 정도를 한 번에
                c = (1-fy)*(1-fx)*sm[np.ix_(y0, x0)] + (1-fy)*fx*sm[np.ix_(y0, x1)] + fy*(1-fx)*sm[np.ix_(y1, x0)] + fy*fx*sm[np.ix_(y1, x1)]
                m = np.diff(np.diff(c, axis=0), axis=1) / d / d; bad = np.minimum(m, 1 - m).clip(0).sum() * d * d
                if best is None or bad < best[0]: best = (bad, m > .47, d)
    g = best[1]; ys, xs = np.nonzero(g); return g[ys.min():ys.max() + 1, xs.min():xs.max() + 1], best[2], best[0] / max(1, k.sum())

def poses(name, lo, hi, left, center=()):
    """제미나이가 그린 동작 12개(가로 4, 세로 3)를 넣음. lo~hi: 원본에서 도트 하나의 픽셀 수(그림마다 조금씩 다름),
    left: 코끝을 맞출 자리, center: 정면 그림이라 가운데에 맞출 번호. 모두 바닥에 붙이고, 뛰는 그림(7번)만 그린 만큼 띄움"""
    a = np.asarray(Image.open(os.path.join(ART, name)).convert('L')).astype(float); H, W = a.shape; out = []
    for row in range(3):
        band = a[H * row // 3:H * (row + 1) // 3]; floor = np.nonzero((band < 128).any(1))[0].max() + 1
        for col in range(4):
            n = row * 4 + col; q = band[:, W * col // 4:W * (col + 1) // 4]; end = np.nonzero((q < 128).any(1))[0].max() + 1
            g, d, bad = dots(q, lo, hi); up = round((floor - end) / d); up = up if n == 7 and up > 1 else 0   # 뛰는 그림만 띄움
            c = np.full((CH, CW), 255, 'uint8'); x = (CW - g.shape[1]) // 2 if n in center else left; y = CH - 1 - up - g.shape[0]
            c[y:y + g.shape[0], x:x + g.shape[1]][g] = 0; out.append(add(Image.fromarray(c))); print(name[6:9], n, g.shape[::-1], f'{d:.2f} 어중간 {bad:.0%} 띄움 {up}')
    return out

clip = lambda ms, steps: {'ms': ms, 'steps': steps.strip()}
def standing(s):
    """서 있는 그림 한 장만 있는 단계"""
    hop = lambda a, b, r='': f'{s}{r}@{(a + b) // 2}^2 {s}{r}@{b}'
    left = ' '.join(hop(a, a - 40) for a in (100, 60, 20, -20, -60)); right = ' '.join(hop(a, a + 40, 'r') for a in (-100, -60, -20, 20, 60))
    return dict(sleep=[clip(600, f'{s}*7 {s}^1')], poke=[clip(260, f'{s}*2 {s}r*2 {s} {s}^3 {s} {s}^3 {s}*3')],
                awake=[clip(360, f'{s}*6 {s}^1 {s} {s}^1 {s}*3 {s}r*4'),
                       clip(320, f'{s}@100*5 {left} {s}@-100*6 {s}r@-100*2 {right} {s}r@100*5'),
                       clip(420, f'{s}*5 {s}r*4 {s}r^1 {s}r*2 {s}*3')],
                play=[clip(200, f'{s}^3 {s} {s}^3 {s} {s}r^4 {s}r {s}r^4 {s}r {s}*3'), clip(160, f'{s}~-2 {s}~2 {s}~-2 {s}~2 {s}^4 {s}*3 {s}^4 {s}*4')])
STAGES = {s: standing(s) for s in range(12)}
def acting(sit, p):
    """동작 12개가 다 있는 단계. p: 서기, 걷기1, 모으기, 걷기2, 눈 감음, 정면, 좋아함, 뛰기, 잠, 숨, 팔굽혀 위, 아래"""
    st, w1, mid, w2, shut, front, glad, jump, z, zz, up, down = p
    def walk(a, b, r=''):
        n = 16; c = [w1, st, w2, mid]; return ' '.join(f'{c[i % 4]}{r}@{round(a + (b - a) * (i + 1) / n)}' for i in range(n))
    party = clip(280, f'{up}*2 ' + f'{down}*2 {up}*2 ' * 4 + f'{down}~0 {down}~1 {down}~0 {down}~1 {up}*2 {glad}*4') if up else clip(240, f'{front}*3 {glad}*2 {front}*2 {glad}*2 {glad}^2 {glad} {glad}^3 {glad} {jump}^3 {st} {jump}r^3 {st}r {front}*2 {glad}*3')
    return dict(sleep=[clip(900, f'{z}*2 {zz}')], poke=[clip(260, f'{z}*2 {zz} {z}*2 {shut}*5 {sit}*6 {shut} {sit}*5 {shut}*3 {z}*4'), clip(260, f'{zz} {z} {shut}*4 {front}*8 {shut}*4 {z}*4')],
                awake=[clip(260, f'{sit}*12 {shut} {sit}*9 {front}*8 {shut} {sit}*4'),
                       clip(260, f'{sit}@100*8 {shut}@100 {sit}@100*3 {walk(100, -100)} {sit}@-100*6 {shut}@-100 {sit}@-100*3 {front}@-100*6 {walk(-100, 100, "r")} {sit}r@100*6 {front}@100*6'),
                       clip(260, f'{sit}*10 {shut} {sit}*6 {shut}*3 {sit}*5 {front}*9 {sit}*2')],
                play=[clip(300, f'{front}*2 {glad} {glad}^2 {glad} {glad}^2 {front}*2 {jump}^2 {st} {jump}^2 {st} {glad}*3'),
                      party])
STAGES[2] = acting(2, poses('원본_위젯_2단계_동작12개.webp', 5.4, 5.8, 19, (5, 6)))
p3 = poses('원본_위젯_3단계_동작12개.webp', 5.06, 5.22, 19, (5, 6)); STAGES[3] = acting(3, p3[:10] + [None, None])   # 아령 드는 두 장은 본인이 별로라고 해서 안 씀
# 알과 껍질은 걸어 다니지 않고 기우뚱거림
STAGES[0] = dict(sleep=[clip(160, '0*16 0~1 0 0~-1 0 0~1 0')], poke=[clip(110, '0~2 0 0~-2 0 0~2 0 0~-2 0 0^2 0*6')],
                 awake=[clip(150, '0*10 0~1 0~2 0~1 0 0~-1 0~-2 0~-1 0')], play=[clip(110, '0~2 0 0~-2 0 0~3 0 0~-3 0 0^3 0 0^2 0*6')])
STAGES[1] = dict(sleep=[clip(700, '1*5 1^1')], poke=[clip(150, '1~1 1~-1 1~1 1~-1 1*8')],
                 awake=[clip(220, '1*8 1~1 1 1~-1 1 1^1 1*3')], play=[clip(150, '1^2 1 1^2 1 1~2 1~-2 1~2 1~-2 1*4')])

# 게임기 몸체: 매끈한 그림. 위젯 크기에 맞춰 부드럽게 줄임. SCREEN은 몸체 그림 안 화면 자리(왼쪽, 위, 폭, 높이), KEYS는 버튼 줄(위, 아래), 모두 몸체 그림의 픽셀
shell = Image.open(os.path.join(ART, '위젯_게임기.png')); SCREEN = (160, 268, 440, 391); KEYS = (717, 868)

# ---------- 동굴 위젯: 앱과 같은 색 그림. 한 칸 92x76, 바닥 맞춤 ----------
DW, DH = 92, 76
def den():
    app = os.path.dirname(HERE); out = []; at = {}
    a, b = Image.open(os.path.join(app, 'dragon.png')).convert('RGBA'), Image.open(os.path.join(app, 'dragon3.png')).convert('RGBA')
    def take(f):
        """앱의 그림 번호(3단계는 300부터)를 이 묶음의 칸번호로"""
        if f not in at:
            sheet, w, h, n = (b, 92, 76, f - 300) if f >= 300 else (a, 76, 56, f)
            c = sheet.crop((n % 8 * w, n // 8 * h, n % 8 * w + w, n // 8 * h + h)); o = Image.new('RGBA', (DW, DH)); o.paste(c, ((DW - w) // 2, DH - h)); out.append(o); at[f] = len(out) - 1
        return at[f]
    def c(ms, steps):   # 앱 그림 번호로 쓴 움직임을 칸번호로 바꿈
        r = []
        for t in steps.split():
            k = len(t) - len(t.lstrip('0123456789')); r.append(str(take(int(t[:k]))) + t[k:])
        return clip(ms, ' '.join(r))
    def walk(cells, a_, b_, r, step=1):
        n = 16; return ' '.join(f'{cells[i % len(cells)]}{r}@{round(a_ + (b_ - a_) * i / (n * step - 1))}' for i in range(n * step))
    def stroll(sit, look, turn, front, cells):   # 오른쪽 끝에서 왼쪽으로 걸어가 두리번거리고 돌아옴
        return (f'{sit}@100*5 {walk(cells, 100, -100, "")} {sit}@-100*6 {look}@-100*7 {turn}@-100 {front}@-100*2 {turn}r@-100 '
                f'{walk(cells, -100, 100, "r")} {sit}r@100*5 {look}@100*5 {turn}r@100 {front}@100*2 {turn}@100')
    st = {
      0: dict(sleep=[c(160, '18*16 18~1 18 18~-1 18 18~1 18')], poke=[c(110, '18~2 18 18~-2 18 18~2 18 18~-2 18 18*8')],
              awake=[c(150, '18*10 18~1 18~2 18~1 18 18~-1 18~-2 18~-1 18')], play=[c(110, '18~2 18 18~-2 18 18~3 18 18~-3 18 18^2 18 18^2 18*6')], stay=True),
      1: dict(sleep=[c(180, '26*7 25*5')], poke=[c(150, '26*2 25 24 23*7 24 23*5 24 25 26*8'), c(150, '25*2 24*5 25*2 24*4 25 26*8')],
              awake=[c(130, '21*10 22*4 21*9 22 23 24 25 26*4 25 24 23 22'), c(130, '22*6 21*12 22*3 21*8 22*3')], play=[c(70, '21*2 22 23 24 25 26*2 25 24 23 22 21*5')], stay=True),
      2: dict(sleep=[c(180, '14*6 15*5')], poke=[c(130, '14*2 11*4 12*3 11*3 12*9 9*8 12*3 11*12'), c(130, '11*3 10*4 12*4 9*7 13*6 9*3 12*2 11*11')],
              awake=[c(150, '9*9 12*3 11*6 12*2'), c(130, stroll(9, 13, 38, 39, [1, 2, 3, 4, 5, 6, 7, 8])), c(140, '9*12 12 11*2 12 9*10 13*9 9*5 12 11 12')],
              play=[c(110, '27*2 28 29 30 31*2 30 29 32 33 27*3 28 29 30 31*3 32 33 27*2'), c(120, '13*6 39*6 13*4 9*2 0*2 9*2 0*2')]),
      3: dict(sleep=[c(420, '313*3 314*3')], poke=[c(140, '313*3 333*3 315*4 333*2 315*8 333*3 313*6'), c(150, '315*6 333 315*6 333*2 313*6')],
              awake=[c(150, '300*9 308*2 311*6 308*2'), c(130, stroll(300, 312, 334, 312, [301, 302, 303, 304, 305, 306, 307])), c(140, '300*12 310 300*10 312*9 300*5 310')],
              play=[c(90, '316*3 ' + ' '.join(str(f) for f in range(317, 333)) + ' 332*4 ' + ' '.join(str(f) for f in range(331, 315, -2)) + ' 316*3'), c(140, '312*8 334*3 300*3 308*2 300*4')]),
    }
    up = {take(f): n for f, n in ((14, 12), (15, 12), (18, 12), (21, 11), (22, 11), (23, 11), (24, 11), (25, 11), (26, 11), (313, 12), (314, 12), (315, 12), (333, 12))}
    return out, st, up

def sheet(cs, w, h, name):
    o = Image.new('RGBA', (w * COLS, h * ((len(cs) + COLS - 1) // COLS)), (0, 0, 0, 0))
    for i, c in enumerate(cs): o.paste(c, (i % COLS * w, i // COLS * h))
    o.save(os.path.join(HERE, name), optimize=True); print(name, len(cs), '칸', o.size)
STEP = re.compile(r'\d+r?(@-?\d+)?(~-?\d+)?(\^\d+)?(\*(\d+))?')   # Art.java와 같은 규칙
def solid(c):
    """흑백 그림의 몸 안만 밝은 색으로 채움(상자 없는 위젯용). 먼저 선 그대로 채워 보고, 선이 끊겨 몸이 새는 그림만 틈을 메워 채움"""
    from scipy import ndimage as N
    ln = np.pad(np.asarray(c)[..., 3] > 40, 8); best = None
    for k in range(0, 5):
        lab, _ = N.label(~(N.binary_closing(ln, np.ones((3, 3)), iterations=k) if k else ln)); out = lab == lab[0, 0]
        if k: out = N.binary_dilation(out, iterations=2 * k - 1, mask=~ln)   # 메우느라 덮인 바깥의 오목한 자리는 돌려줌
        body = ~out & ~ln
        if best is None or body.sum() > best.sum() * 1.25: best, used, edge = body, k, body & N.binary_dilation(out)
    ln |= edge; best &= ~edge   # 선 없이 바깥과 맞닿은 자리는 선으로 이어 줌
    body = best[8:-8, 8:-8]; ln = ln[8:-8, 8:-8]; o = np.zeros(ln.shape + (4,), 'uint8'); o[body] = (250, 246, 236, 255); o[ln] = (34, 30, 40, 255)
    if used: print('틈 메움', used)
    return Image.fromarray(o)
def save(name, d):
    for st in d['stages'].values():
        for mood in ('sleep', 'poke', 'awake', 'play'):
            for c in st[mood]:
                m = [STEP.fullmatch(t) for t in c['steps'].split()]; assert all(m), c['steps']; assert sum(int(x[5] or 1) for x in m) <= 120, '너무 김'
    t = json.dumps(d, ensure_ascii=False, indent=1); open(os.path.join(HERE, name), 'w', encoding='utf-8').write(t)   # 다 만들어진 뒤에만 씀
names = lambda st: {str(k): v for k, v in st.items()}

if __name__ == '__main__':
    sheet(cells, CW, CH, 'pet.png'); shell.save(os.path.join(HERE, 'shell.png'), optimize=True)
    save('pet.json', {'v': 2, 'dot': .8, 'cell': [CW, CH, COLS], 'screen': SCREEN, 'keys': KEYS, 'evolve': EVOLVE, 'stages': names(STAGES)})
    sheet([solid(c) for c in cells], CW, CH, 'solo.png')
    save('solo.json', {'v': 2, 'dot': .8, 'solo': True, 'cell': [CW, CH, COLS], 'screen': SCREEN, 'keys': KEYS, 'evolve': EVOLVE, 'stages': names(STAGES)})
    cs, st, up = den(); sheet(cs, DW, DH, 'den.png')
    save('den.json', {'v': 2, 'dot': .8, 'cell': [DW, DH, COLS], 'cave': {'nest': 260, 'nestLeft': 216, 'floor': 6, 'nestUp': 9, 'up': {str(k): v for k, v in up.items()}}, 'evolve': EVOLVE, 'stages': names(st)})
