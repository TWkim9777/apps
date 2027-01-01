# 3단계 그림을 dragon3.png 한 장으로 모음. 한 칸 92x76, 한 줄 8칸, 용은 가로 가운데, 발은 칸 바닥
# 실행: python3 workout/art/make3.py
import os
from PIL import Image
import numpy as np
H = os.path.dirname(os.path.abspath(__file__)); CW, CH, N = 92, 76, 8
def frames(name):
    g = Image.open(os.path.join(H, name)); out = []
    for k in range(g.n_frames):
        g.seek(k); out.append(clean(np.array(g.convert('RGBA'))))
    return out
def clean(a):      # 반투명과 외톨이 도트를 지움
    a = a.copy(); a[a[..., 3] < 255] = 0; op = a[..., 3] > 0
    for y, x in zip(*np.nonzero(op)):
        if op[max(0, y-1):y+2, max(0, x-1):x+2].sum() <= 2: a[y, x] = 0
    return a
cells = []
def put(a, mid, foot, name):   # mid: 원본에서 가운데 x, foot: 발 바로 밑 y
    o = Image.new('RGBA', (CW, CH)); o.alpha_composite(Image.fromarray(a).crop((mid - CW//2, foot - CH, mid + CW//2, foot))); cells.append((name, o))
d = frames('픽셀랩_3단계_졸기.gif')
put(d[0], 42, 71, 'SIT')                                                        # 0
w = np.array(Image.open(os.path.join(H, '용_03단계_걷기.png')).convert('RGBA'))
for i in range(7): put(w[:, 84*i:84*(i+1)], 42, 71, 'WALK')                     # 1~7
for k, n in ((2, 'HALF'), (4, 'PEEP'), (5, 'SHUT'), (6, 'NOD')): put(d[k], 42, 71, n)   # 8~11
put(frames('픽셀랩_3단계_8방향.gif')[1], 32, 61, 'LOOK')                         # 12 앞을 봄
LIE = os.path.join(H, '용_03단계_잠.png')                                        # 13~15 누움, 숨 들이쉼, 실눈 (76x76 세 칸)
for i in range(3):
    if os.path.exists(LIE): put(np.array(Image.open(LIE).convert('RGBA'))[:, 92*i:92*(i+1)], 46, 76, 'LIE')
    else: put(d[5 + (i == 1)], 42, 71, 'LIE(임시)')
LIFT = '픽셀랩_3단계_아령들기2.gif'
two = os.path.exists(os.path.join(H, LIFT))
l = frames(LIFT if two else '픽셀랩_3단계_아령들기.gif')
if two:
    w = l[0].shape[1]; foot = max(np.nonzero(l[0][..., 3])[0]) + 1
    for a in l: put(a, MID2 if (MID2 := w//2 + 1) else 0, foot, 'LIFT')          # 16~ 가슴에서 머리 위로
else:
    for k in (3, 4, 8, 5, 7, 6): put(l[k], 46, 75, 'LIFT')
s = Image.new('RGBA', (CW*N, CH*((len(cells)+N-1)//N)))
for i, (_, c) in enumerate(cells): s.alpha_composite(c, (i % N * CW, i // N * CH))
s.save(os.path.join(H, '..', 'dragon3.png')); print(s.size, [f'{i}{n}' for i, (n, _) in enumerate(cells)])
