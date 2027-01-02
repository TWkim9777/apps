# 운동 앱 (안드로이드)

- 화면은 `workout/index.html`을 그대로 띄운다. 화면만 고치면 APK를 다시 깔 필요가 없다.
- 홈 화면 용 위젯(`DragonWidget`)은 화면이 `WorkoutApp.dragon(레벨, 오늘 했는지, 날짜)`를 부를 때 바로 바뀐다.

## 위젯 세 가지
- `SoloWidget` 용만: 상자도 글자도 없이 용만. 누르면 놀아 주기, 노는 중에 한 번 더 누르면 앱 열기
- `DragonWidget` 흑백: 세로로 길고 넓은 칸이면 게임기 안에, 작은 칸이면 액정 화면만. 버튼은 왼쪽과 가운데 놀아 주기, 오른쪽 앱 열기
- `CaveWidget` 동굴: 앱과 같은 색 그림을 작게. 좁은 칸은 둥지만 보임
- 둘 다 `DragonWidget.build` 하나로 그린다. 그림과 움직임은 저장소의 `widget/pet.*`, `widget/shell.png`, `widget/den.*`, `cave.png`를 앱을 열 때 받아 온다

## 용 그림 더하기 (다시 안 깔아도 됨)
1. 흑백: 동작 12개 그림을 `art/`에 넣고 `widget/pet.py`에 `STAGES[단계] = acting(...)` 한 줄을 더한다. 동굴: `den()`에 그 단계의 움직임을 더한다
2. `python3 workout/widget/pet.py`를 돌리고 main에 올린다. 없는 단계는 흑백은 서 있는 그림으로 폴짝거리고, 동굴은 바로 앞 단계 그림을 쓴다
3. `anim.json`은 첫 APK(versionCode 1)만 쓴다

## 새 APK
1. `app/build.gradle.kts`의 `versionCode`와 `index.html`의 `APK_CODE`를 같이 올린다.
2. `workout-apk-test` 가지에 올리면 가상 폰에서 시험하고, 화면을 `workout-apk-out` 가지에 남긴다.
3. main에 올리면 릴리스 `workout-app`의 `workout.apk`가 바뀐다.

서명 키는 저장소 주인만 보이는 임시 저장(Draft) 릴리스 '운동 앱 서명 키 (지우지 마세요)'에 있다. 지우면 덮어 깔 수 없고, 지우고 새로 깔아야 한다.
