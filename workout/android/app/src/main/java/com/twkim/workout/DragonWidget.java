package com.twkim.workout;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.Map;

/**
 * 홈 화면의 용. 세 가지가 있다. 흑백: 세로로 길고 넓은 칸이면 게임기 안에, 아니면 액정 화면만. 동굴(CaveWidget): 앱과 같은 그림을 작게.
 * 용만(SoloWidget): 상자 없이 바탕화면 위를 걸어 다니고, 레벨이 아이콘 이름처럼 발밑을 따라다닌다.
 * 그림 여러 장을 ViewFlipper에 넣어 두면 홈 화면이 스스로 넘긴다. 그래서 앱이 꺼져 있어도 움직이고, 홈 화면이 안 보이면 멈춘다.
 */
public class DragonWidget extends AppWidgetProvider {
    static final int LCD = 0, CAVE = 1, SOLO = 2;
    private static final Class<?>[] KINDS = {DragonWidget.class, CaveWidget.class, SoloWidget.class};
    private static final String POKE = "com.twkim.workout.POKE";

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { Clock.schedule(c); draw(c, m, ids, kind()); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { draw(c, m, new int[]{id}, kind()); }
    int kind() { return LCD; }

    @Override public void onReceive(Context c, Intent i) {
        if (!POKE.equals(i.getAction())) { super.onReceive(c, i); return; }
        long now = System.currentTimeMillis(), until = Store.of(c).getLong("pokeUntil", 0), ms = 6000;
        boolean start = now >= until || until > now + 20_000;   // 반응 중에 또 누르면 바로 돌아옴
        try {   // 움직임이 중간에 끊기지 않게 한 바퀴가 끝나는 때에 맞춘다
            Art.Clip k = Art.load(c, kind()).clip(Math.max(0, Store.level(c)), Store.done(c) ? "play" : "poke", Store.of(c).getInt("pokes", 0) + 1);
            long one = (long) k.ms * k.steps.size();
            ms = one * Math.max(1, Math.round(5000.0 / one));
        } catch (Exception ignored) { }
        long next = start ? now + ms : 0;
        Store.of(c).edit().putLong("pokeUntil", next)
                .putInt("pokes", Store.of(c).getInt("pokes", 0) + (start ? 1 : 0)).commit();
        refresh(c);
        if (start) new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (Store.of(c).getLong("pokeUntil", 0) == next) refresh(c);
        }, ms + 50);
    }

    private static int[] ids(Context c, int kind) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, KINDS[kind])); }
    static boolean any(Context c) { for (int k = 0; k < KINDS.length; k++) if (ids(c, k).length > 0) return true; return false; }
    static void refresh(Context c) { for (int k = 0; k < KINDS.length; k++) draw(c, AppWidgetManager.getInstance(c), ids(c, k), k); }

    private static void draw(Context c, AppWidgetManager m, int[] ids, int kind) {
        DisplayMetrics d = c.getResources().getDisplayMetrics();
        for (int id : ids) {
            Bundle o = m.getAppWidgetOptions(id);
            int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0), h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
            if (w <= 0) w = 125;
            if (h <= 0) h = 170;
            for (int most : new int[]{12, 5, 2}) {   // 그림이 너무 크다고 거절하면 작게 다시
                try {
                    m.updateAppWidget(id, build(c, kind, Math.round(w * d.density), Math.round(h * d.density), most));
                    break;
                } catch (Exception e) { Log.w("DragonWidget", "위젯을 못 그림 " + most, e); }
            }
        }
    }

    /** 0 밤, 1 낮, 2 저녁 */
    private static int partOfDay() { int h = LocalTime.now().getHour(); return h < 6 || h >= 21 ? 0 : h < 18 ? 1 : 2; }

    static RemoteViews build(Context c, int kind, int w, int h, int most) throws Exception {
        try { return build(c, Art.load(c, kind), w, h, most); }
        catch (OutOfMemoryError | RuntimeException e) { return build(c, Art.bundled(c, kind), w, h, Math.max(2, most / 2)); }
    }

    /** w, h는 위젯 크기(픽셀), most는 도트 하나를 가장 크게 몇 픽셀로 그릴지 */
    private static RemoteViews build(Context c, Art art, int w, int h, int most) throws Exception {
        DisplayMetrics d = c.getResources().getDisplayMetrics();
        long now = System.currentTimeMillis();
        int level = Math.max(0, Store.level(c)), part = partOfDay();
        boolean cave = art.cave != null, solo = art.solo, narrow = w < 90 * d.density, done = Store.done(c);
        boolean poked = now < Store.of(c).getLong("pokeUntil", 0);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);

        // 화면 자리: 게임기가 들어갈 만한 칸이면 게임기 안쪽, 아니면 위젯 전체
        double p = Math.min(w / (double) art.back.getWidth(), h / (double) art.back.getHeight());
        boolean device = !cave && !solo && !narrow && h >= w * 1.05;
        int sx = 0, sy = 0, sw = w, sh = h, edge = Math.round((narrow ? 9 : 13) * d.density);
        if (device) {
            if (most < 5) p = Math.min(p, 1);
            Bitmap body = Bitmap.createScaledBitmap(art.back, (int) Math.round(art.back.getWidth() * p), (int) Math.round(art.back.getHeight() * p), true);
            int ox = (w - body.getWidth()) / 2, oy = (h - body.getHeight()) / 2;
            put(v, R.id.back, body, ox, oy, d);
            sx = ox + (int) Math.round(art.screen[0] * p); sy = oy + (int) Math.round(art.screen[1] * p);
            sw = (int) Math.round(art.screen[2] * p); sh = (int) Math.round(art.screen[3] * p); edge = Math.round(sw * .06f);
            v.setViewPadding(R.id.keys, sx, oy + (int) (art.keys[0] * p), w - sx - sw, h - oy - (int) (art.keys[1] * p));
        } else v.setImageViewBitmap(R.id.back, null);
        v.setInt(android.R.id.background, "setBackgroundResource", device || solo ? 0 : cave ? R.drawable.cave : R.drawable.lcd);
        v.setViewVisibility(R.id.keys, device ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.open, device || solo ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.name, solo ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.top, solo ? View.GONE : View.VISIBLE);

        // 윗줄: 레벨, 오늘 했으면 체크, 자는 중이면 z
        float text = Math.max(8 * d.density, Math.min(11.5f * d.density, Math.min(sh * .15f, sw * .15f)));
        int head = edge / 2 + Math.round(text * 1.25f), ink = cave ? 0xFFFFF3DC : 0xFF262E28;
        v.setViewPadding(R.id.top, sx + edge, sy + (device ? edge / 2 : edge * 3 / 4), w - sx - sw + edge, 0);
        String label = Store.level(c) < 0 ? "앱 열기" : "Lv." + level;
        v.setTextViewText(R.id.level, label);
        v.setTextViewText(R.id.mark, done ? "✓" : "z z");
        v.setTextColor(R.id.level, ink);
        v.setTextColor(R.id.mark, cave && done ? 0xFFFFCB3D : ink);
        v.setTextViewTextSize(R.id.level, TypedValue.COMPLEX_UNIT_PX, text);
        v.setTextViewTextSize(R.id.mark, TypedValue.COMPLEX_UNIT_PX, text * .9f);
        v.setContentDescription(R.id.poke, done ? "용, 깨어 있음" : "용, 자는 중");

        String mood = poked ? (done ? "play" : "poke") : (done ? "awake" : "sleep");
        int turn = poked ? Store.of(c).getInt("pokes", 0) : part, u, middle, walk, ground = 0;
        boolean nest = false;
        Art.Clip clip = art.clip(level, mood, turn);
        int[] size = art.room(level);
        most = Math.min(most, Math.max(1, (int) Math.round(art.dot * d.density)));   // 칸이 넓어져도 용은 그대로, 돌아다닐 자리만 넓어진다
        if (cave) {
            // 동굴과 용은 같은 크기의 도트로. 넓은 칸은 둥지까지 다 보이고, 좁은 칸은 둥지만 보인다
            int cw = art.back.getWidth(), ch = art.back.getHeight() / 2, home = art.cave.getInt("nest");
            u = Math.min(most, Math.max(2, Math.min(w / 155, h / 100)));
            int view = (int) Math.ceil(w / (double) u), cam = view < 120 ? home - view / 2 : view < 200 ? home + 25 - view : home + 59 - view;
            cam = Math.max(0, Math.min(cw - view, cam));
            int slack = Math.max(0, w - cw * u) / 2, from = cam + size[0] / 2 + 3, to = Math.min(art.cave.getInt("nestLeft") - 16, cam + view - size[0] / 2 - 3);
            boolean small = to - from < 20;
            nest = small || art.stays(level) || !done;
            for (int i = 1; small && i < 4 && moves(clip); i++) clip = art.clip(level, mood, turn + i);   // 좁은 칸에서는 걷는 장면을 뺌
            Bitmap scene = Bitmap.createBitmap(w, h, Bitmap.Config.RGB_565);
            Canvas g = new Canvas(scene);
            g.drawColor(0xFF0E1824);
            g.drawBitmap(art.back, new Rect(0, 0, cw, ch), new Rect(slack - cam * u, h - ch * u, slack - cam * u + cw * u, h), SHARP);
            put(v, R.id.back, scene, 0, 0, d);
            if (nest) {   // 둥지 앞쪽 테두리는 용 위에 겹친다
                int x0 = Math.max(cam, home - 52), x1 = Math.min(cw, Math.min(cam + view, home + 52));
                put(v, R.id.front, big(art.back, new Rect(x0, ch + ch * 2 / 3, x1, ch * 2), u, false), slack + (x0 - cam) * u, h - (ch - ch * 2 / 3) * u, d);
            }
            middle = slack + ((nest ? home : (from + to) / 2) - cam) * u;
            walk = nest ? 0 : (to - from) / 2 * u;
        } else if (solo) {
            text = 11 * d.density;
            ground = Math.round(text * 1.25f + 5 * d.density);   // 이름표 자리
            u = Math.max(1, Math.min(most, Math.min((int) (w * .96 / size[0]), (h - ground) / (size[1] + 2))));
            middle = w / 2;
            walk = Math.max(0, (w - size[0] * u) / 2 - Math.round(2 * d.density));
        } else {
            // 도트 하나를 화면 점 몇 개로 그릴지는 정수로만. 걸어 다닐 자리가 남게 화면 폭의 2/3까지만
            ground = Math.max(edge / 2, 2);
            u = Math.max(1, Math.min(most, Math.min((int) (sw * (narrow ? .82 : .68) / size[0]), (sh - ground - head) / (size[1] + 2))));
            middle = sx + sw / 2;
            walk = Math.max(0, (sw - size[0] * u) / 2 - Math.max(2, edge / 3));
        }
        if (!nest) v.setImageViewBitmap(R.id.front, null);

        v.removeAllViews(R.id.pet);
        v.setInt(R.id.pet, "setFlipInterval", clip.ms);
        Map<String, Bitmap> cache = new HashMap<>();
        for (Art.Step s : clip.steps) {
            Rect r = art.bounds(s.frame);
            Bitmap one = cache.get(s.key());
            if (one == null) {
                int x = s.frame % art.cols * art.cw, y = s.frame / art.cols * art.ch;
                cache.put(s.key(), one = big(art.pet, new Rect(x + r.left, y + r.top, x + r.right, y + r.bottom), u, s.flip));
            }
            int up = !cave ? 0 : nest ? art.cave.getJSONObject("up").optInt(String.valueOf(s.frame), art.cave.getInt("nestUp")) : art.cave.getInt("floor");
            int fromLeft = s.flip ? art.cw - r.right : r.left;
            int x = middle + walk * s.x / 100 + (fromLeft - art.cw / 2 + s.dx) * u;
            int y = sy + sh - ground - (art.ch - r.top + s.up + up) * u;
            RemoteViews f = new RemoteViews(c.getPackageName(), solo ? R.layout.frame_solo : R.layout.frame);
            if (solo) {   // 이름표는 용의 가운데 밑을 따라다님
                int off = 2 * (walk * s.x / 100);
                f.setTextViewText(R.id.n, label);
                f.setTextViewTextSize(R.id.n, TypedValue.COMPLEX_UNIT_PX, text);
                f.setViewPadding(R.id.n, Math.max(0, off), 0, Math.max(0, -off), Math.round(2 * d.density));
            }
            put(f, R.id.f, one, x, y, d);
            v.addView(R.id.pet, f);
        }

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent app = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), flags);
        PendingIntent poke = tap(c, solo ? SoloWidget.class : cave ? CaveWidget.class : DragonWidget.class, 1, POKE, flags);
        v.setOnClickPendingIntent(R.id.poke, Store.level(c) < 0 ? app : poke);
        v.setOnClickPendingIntent(R.id.key1, poke);
        v.setOnClickPendingIntent(R.id.key2, poke);
        v.setOnClickPendingIntent(R.id.key3, app);
        v.setOnClickPendingIntent(R.id.open, app);
        v.setOnClickPendingIntent(R.id.name, app);
        return v;
    }

    private static boolean moves(Art.Clip k) { for (Art.Step s : k.steps) if (s.x != 0) return true; return false; }

    private static final Paint SHARP = new Paint();
    static { SHARP.setFilterBitmap(false); SHARP.setAntiAlias(false); }

    private static PendingIntent tap(Context c, Class<?> to, int code, String action, int flags) {
        return PendingIntent.getBroadcast(c, code, new Intent(c, to).setAction(action).addFlags(Intent.FLAG_RECEIVER_FOREGROUND), flags);
    }

    /** 그림의 한 자리를 도트가 뭉개지지 않게 정수배로 키움 */
    private static Bitmap big(Bitmap from, Rect at, int u, boolean flip) {
        Bitmap b = Bitmap.createBitmap(at.width() * u, at.height() * u, Bitmap.Config.ARGB_8888);
        Canvas q = new Canvas(b);
        if (flip) q.scale(-1, 1, b.getWidth() / 2f, 0);
        q.drawBitmap(from, at, new Rect(0, 0, b.getWidth(), b.getHeight()), SHARP);
        return b;
    }

    private static void put(RemoteViews v, int id, Bitmap b, int left, int top, DisplayMetrics d) {
        b.setDensity(d.densityDpi);
        v.setImageViewBitmap(id, b);
        v.setViewPadding(id, Math.max(0, left), Math.max(0, top), 0, 0);
    }
}
