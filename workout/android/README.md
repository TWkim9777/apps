# 운동 앱 (안드로이드)

- 화면은 `workout/index.html`을 그대로 띄운다. 화면만 고치면 APK를 다시 깔 필요가 없다.
- 홈 화면 용 위젯(`DragonWidget`)은 화면이 `WorkoutApp.dragon(레벨, 오늘 했는지, 날짜)`를 부를 때 바로 바뀐다.

## 용 그림 더하기 (다시 안 깔아도 됨)
1. `workout/dragon.png`에 칸을 더한다. 웹앱은 `index.html`의 `ART`도 올린다.
2. `workout/widget/anim.json`의 `stages`에 단계 번호를 더한다. 없는 단계는 바로 앞 단계 그림을 쓴다.
   - `sleep` 자는 중 / `poke` 자다가 누르면 / `awake` 깨어 있음 / `play` 깨어 있을 때 누르면
   - `sleep`과 `awake`는 순서대로 밤·낮·저녁. 하나만 있으면 늘 그것
   - `steps`는 `칸번호[r 좌우 뒤집기][@옆 자리 -100~100][~기울기][*반복]`, `ms`는 한 장 보이는 시간
   - 도트 크기나 발 높이가 다르면 `kinds`에 더한다. 위에서부터 먼저 맞는 줄을 쓴다
3. main에 올리면 앱을 열 때 새 그림을 받는다.

## 새 APK
1. `app/build.gradle.kts`의 `versionCode`와 `index.html`의 `APK_CODE`를 같이 올린다.
2. `workout-apk-test` 가지에 올리면 가상 폰에서 시험하고, 화면을 `workout-apk-out` 가지에 남긴다.
3. main에 올리면 릴리스 `workout-app`의 `workout.apk`가 바뀐다.

서명 키는 저장소 주인만 보이는 임시 저장(Draft) 릴리스 '운동 앱 서명 키 (지우지 마세요)'에 있다. 지우면 덮어 깔 수 없고, 지우고 새로 깔아야 한다.
