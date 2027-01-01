package com.twkim.workout;

import android.app.Activity;
import android.os.Bundle;
import android.widget.FrameLayout;
import java.time.LocalDate;

/** 시험용: 위젯을 크기별로 한 화면에 띄운다. 배포판에는 안 들어간다 */
public class WidgetTest extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        int level = getIntent().getIntExtra("level", 4);
        boolean done = getIntent().getBooleanExtra("done", false), poke = getIntent().getBooleanExtra("poke", false);
        Store.of(this).edit().putInt("level", level).putString("doneOn", done ? LocalDate.now().toString() : "")
                .putLong("pokeUntil", poke ? System.currentTimeMillis() + 15000 : 0)
                .putLong("infoUntil", getIntent().getBooleanExtra("info", false) ? System.currentTimeMillis() + 15000 : 0).commit();
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF7A8CA0);
        float d = getResources().getDisplayMetrics().density;
        int[][] at = {{8, 40, 125, 173, 0}, {145, 40, 125, 78, 0}, {282, 40, 54, 78, 0}, {145, 130, 125, 78, 1}, {282, 130, 54, 78, 1}, {8, 225, 125, 173, 1}, {145, 225, 250, 173, 1}, {8, 410, 190, 260, 0}, {210, 410, 190, 120, 0}, {210, 540, 190, 190, 0}, {8, 740, 390, 90, 1}};
        for (int[] q : at) {
            int w = Math.round(q[2] * d), h = Math.round(q[3] * d);
            FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(w, h);
            p.leftMargin = Math.round(q[0] * d); p.topMargin = Math.round(q[1] * d);
            FrameLayout box = new FrameLayout(this);
            try { box.addView(DragonWidget.build(this, q[4], w, h, 12).apply(getApplicationContext(), box)); }
            catch (Exception e) { throw new RuntimeException(e); }
            root.addView(box, p);
        }
        setContentView(root);
    }
}
