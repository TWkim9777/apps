package com.twkim.workout;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.LocalDate;

/** 앱 화면이 알려 준 값. 비밀 키는 여기 두지 않는다 */
final class Store {
    static SharedPreferences of(Context c) { return c.getSharedPreferences("dragon", Context.MODE_PRIVATE); }

    /** 운동한 날 수. 앱을 아직 한 번도 안 열었으면 -1 */
    static int level(Context c) { return of(c).getInt("level", -1); }

    /** 자정이 지나면 저절로 false */
    static boolean done(Context c) { return LocalDate.now().toString().equals(of(c).getString("doneOn", "")); }

    private Store() {}
}
