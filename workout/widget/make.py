"""위젯 그림 만들기: python3 workout/widget/make.py
새 단계 그림이 생기면 dragon.png에 칸을 더하고 STAGES에 한 줄만 넣어 다시 돌린다. 위젯 코드는 안 고쳐도 된다.
sleep 자는 모습(시간대마다 돌아감) / peek 자다가 누르면 / awake 깨어 있는 모습 / play 깨어 있을 때 누르면 차례로
칸 하나: (번호, 도트 배율, 둥지 안인지, 기울기)"""
import json, os
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); APP = os.path.dirname(HERE)
CW, CH, COLS, U = 76, 56, 8, 8            # U: 배경 도트 하나가 8픽셀
CAVE_W, CAVE_H = 328, 108
CROPS = {'t': (84, 108), 'n': (96, 108), 's': (100, 84), 'm': (150, 84)}   # 폭, 높이(배경 도트). 늘 바닥에 맞춰 자름. 더 높은 칸은 위젯이 같은 어두운 색으로 채움
EGG, SHELL, LIE, PET = 12, 8, 12, 10      # 용 도트 하나가 몇 픽셀인지
FOOT = {EGG: 12, SHELL: 11}
STAGES = {
  0: dict(sleep=['18'], peek=['18l', '18r'], awake=['18'], play=['18l', '18', '18r']),
  1: dict(sleep=['26', '25'], peek=['23', '24'], awake=['21', '22'], play=['23', '26', '24', '22']),
  2: dict(sleep=['14', '15', '11'], peek=['12', '10'], awake=['0', '13', '9'], play=['13', '29', '31', '33', '27']),
}

def cell(sheet, name):
    f, s = int(name.rstrip('lr')), name[-1]
    im = sheet.crop((f % COLS * CW, f // COLS * CH, f % COLS * CW + CW, f // COLS * CH + CH))
    egg, shell, lie = f == 18, 21 <= f <= 26, f in (14, 15)
    k = EGG if egg else SHELL if shell else LIE if lie else PET
    im = im.resize((CW * k, CH * k), Image.NEAREST)
    if s in 'lr': im = im.rotate(12 if s == 'l' else -12, Image.NEAREST, center=(CW * k // 2, CH * k - 1))
    return im, egg, shell, lie

def scene(sheet, back, front, name, asleep, crop):
    im, egg, shell, lie = cell(sheet, name)
    nest = egg or shell or asleep
    x = 260 if nest else 222                                             # 용의 가운데
    foot = 12 if egg or lie else 11 if shell else 9 if nest else 6       # 바닥에서 발까지
    out = back.copy()
    out.alpha_composite(im, (x * U - im.width // 2, CAVE_H * U - foot * U - im.height))
    if nest: out.alpha_composite(front)
    w, h = CROPS[crop]
    left = max(0, min(CAVE_W - w, x - w // 2))
    return out.crop((left * U, out.height - h * U, (left + w) * U, out.height)).convert('RGB').quantize(64, dither=Image.Dither.NONE)

if __name__ == '__main__':
    sheet = Image.open(f'{APP}/dragon.png').convert('RGBA')
    cave = Image.open(f'{APP}/cave.png').convert('RGBA')
    up = lambda y: cave.crop((0, y, CAVE_W, y + CAVE_H)).resize((CAVE_W * U, CAVE_H * U), Image.NEAREST)
    back, front = up(0), up(CAVE_H)
    art = {}
    for n, sets in STAGES.items():
        # 이름 앞의 z는 둥지 안(자는 중), a는 깨어 있음
        art[n] = {k: [('z' if k in ('sleep', 'peek') else 'a') + v for v in vs] for k, vs in sets.items()}
        for name in sorted({v for vs in art[n].values() for v in vs}):
            for c in CROPS:
                scene(sheet, back, front, name[1:], name[0] == 'z', c).save(f'{HERE}/{n}-{name}-{c}.png', optimize=True)
    json.dump(art, open(f'{HERE}/art.json', 'w'), separators=(',', ':'))
