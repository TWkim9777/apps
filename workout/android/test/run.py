"""가상 폰에서 위젯과 앱을 돌려 보고 화면을 out/ 에 남긴다"""
import os, re, subprocess, time, pathlib
OUT = pathlib.Path(os.environ['OUT']); SITE = pathlib.Path(os.environ['SITE']); PKG = 'com.twkim.workout'
def adb(*a, **k): return subprocess.run(['adb', *a], capture_output=True, timeout=240, **k)
def sh(cmd): r = adb('shell', cmd); return (r.stdout + r.stderr).decode(errors='replace')
def shot(name): (OUT / f'{name}.png').write_bytes(adb('exec-out', 'screencap', '-p').stdout)
def many(name, n): [shot(f'{name}-{i}') for i in range(n)]
def home():
    """홈으로 가서 위젯이 있는 장을 찾음: 몇 초 동안 화면이 그대로면 용이 없는 장이라 옆으로 넘김"""
    sh('input keyevent HOME'); time.sleep(3)
    if len({adb('exec-out', 'screencap', '-p').stdout for _ in range(5) if not time.sleep(.5)}) < 2: sh('input swipe 950 1300 150 1300 200'); time.sleep(2); print('옆 장으로')
seq = 0
def js(code):
    global seq; seq += 1
    (SITE / 'cmd.js').write_text(f'{seq}|{code}', encoding='utf-8'); time.sleep(2.5)
def nodes():
    sh('uiautomator dump /sdcard/u.xml'); x = sh('cat /sdcard/u.xml')
    return [(re.search(r'text="([^"]*)"', n)[1], re.search(r'content-desc="([^"]*)"', n)[1], [int(v) for v in re.findall(r'\d+', re.search(r'bounds="([^"]*)"', n)[1])]) for n in re.findall(r'<node [^>]*>', x)]
def tap(word):
    for t, c, b in nodes():
        if word.lower() in (t + '|' + c).lower():
            sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); return True
    print('못 찾음:', word, [n[:2] for n in nodes() if n[0] or n[1]]); return False

sh('settings put global hide_error_dialogs 1'); time.sleep(30)   # 가상 폰이 막 켜져 느릴 때를 넘김
adb('reverse', 'tcp:8000', 'tcp:8000'); sh('settings put global window_animation_scale 0'); sh('cmd uimode night yes')
for name, ex in {'egg': '--ei level 0', 'shell-sleep': '--ei level 1', 'shell-awake': '--ei level 2 --ez done true', 'sleep': '--ei level 4', 'poke': '--ei level 4 --ez poke true',
                 'awake': '--ei level 5 --ez done true', 'play': '--ei level 5 --ez done true --ez poke true', 'three': '--ei level 8 --ez done true', 'big': '--ei level 90 --ez done true', 'last': '--ei level 188 --ez done true --ez poke true'}.items():
    sh(f'am force-stop {PKG}'); print(name, sh(f'am start -W -n {PKG}/.WidgetTest {ex}').strip().splitlines()[-1:]); time.sleep(3); many(name, 5)
sh(f'pm clear {PKG}')
sh(f'pm grant {PKG} android.permission.POST_NOTIFICATIONS')
sh('input keyevent HOME'); time.sleep(10)   # 자료를 지운 직후에 켜면 지우는 작업이 새로 켜지는 앱까지 끔(remove task). 다 끝난 뒤에 켬
print(sh(f'am start -n {PKG}/.MainActivity'))
for i in range(12):   # 첫 화면이 뜰 때까지. 안 뜨면 멈춘 자리를 남김
    time.sleep(10); top = sh('dumpsys activity activities | grep -m1 topResumedActivity'); print(i, top.strip()[:120])
    if 'MainActivity' in top and i: break
else:
    (OUT / 'stuck.txt').write_text(sh(f'logcat -d -t 400') + sh('dumpsys activity processes | grep -A30 twkim | head -60') + sh('uptime; dumpsys cpuinfo | head -15'), encoding='utf-8')
shot('app-1')
js("document.title='x'; WorkoutApp.pin()"); time.sleep(2); shot('pin')
tap('add automatically') or tap('add to home') or tap('add'); time.sleep(3)
home(); time.sleep(3); shot('home-0-처음')
sh(f'am start -n {PKG}/.MainActivity'); time.sleep(2)
js("WorkoutApp.dragon(4,false,new Date().toLocaleDateString('sv'))"); home(); time.sleep(2); many('home-1-sleep', 4)
sh('input tap 415 405'); time.sleep(.5); many('home-2-poke', 6); time.sleep(5); shot('home-3-back')
sh(f'am start -n {PKG}/.MainActivity'); time.sleep(2)
js("WorkoutApp.dragon(5,true,new Date().toLocaleDateString('sv'))"); home(); time.sleep(2); many('home-4-awake', 8)
sh('input keyevent SLEEP'); time.sleep(1); sh('input keyevent WAKEUP'); sh('wm dismiss-keyguard'); time.sleep(2); many('home-5-afterlock', 3)
sh('input tap 415 405'); time.sleep(.5); many('key-1-play', 5); time.sleep(7); shot('key-2-back'); sh('input tap 415 405'); time.sleep(1.5); shot('key-3-play')   # 용이 계속 움직여 화면 읽기(uiautomator)가 안 되므로 자리로 누름
sh('input tap 415 405'); time.sleep(4); shot('app-2')   # 노는 중에 한 번 더: 앱 열기
DATA = '{"url":"https://script.google.com/macros/s/AAA/exec","key":"abc","keep":{}}'
print(sh("am start -a android.intent.action.VIEW -d workoutapp://setup -p " + PKG + " --es data '" + DATA + "'")); time.sleep(4); shot('setup')
js("WorkoutApp.dragon(6,true,new Date().toLocaleDateString('sv'));WorkoutApp.remind(true)"); home(); adb('root'); time.sleep(4); adb('wait-for-device')
print(sh('settings put global auto_time 0; date'), sh("date $(date +%m%d)2359$(date +%Y).50")); shot('clock-0'); time.sleep(25); print(sh('date')); shot('clock-1-midnight')
print(sh("date $(date +%m%d)1819$(date +%Y).50")); time.sleep(20); sh('cmd statusbar expand-notifications'); time.sleep(2); shot('clock-2-remind'); sh('cmd statusbar collapse'); time.sleep(1); shot('clock-3-evening')
print('위젯 상태', sh('dumpsys appwidget | grep -A12 "com.twkim" | head -40'))
print('알람', sh('dumpsys alarm | grep -B1 -A4 "com.twkim" | head -40'))
(OUT / 'crash.txt').write_text(sh('logcat -b crash -d'), encoding='utf-8')
(OUT / 'logcat.txt').write_text(sh('logcat -d -v brief | grep -iE "twkim|DragonWidget|AndroidRuntime|RemoteViews|AppWidget" | grep -v AppsFilter | tail -150'), encoding='utf-8')
