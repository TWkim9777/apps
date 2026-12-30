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
import android.widget.RemoteViews;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * 홈 화면의 용. 그림 여러 장을 ViewFlipper에 넣어 두면 홈 화면이 스스로 넘긴다.
 * 그래서 앱이 꺼져 있어도 움직이고, 홈 화면이 안 보이면 멈춘다.
 */
public class DragonWidget extends AppWidgetProvider {
    private static final String POKE = "com.twkim.workout.POKE";
    private static final int DARK = 0xFF0E1824, BAR = 0xFF182A38, BAR_DP = 52;

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { Clock.schedule(c); draw(c, m, ids); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { draw(c, m, new int[]{id}); }

    @Override public void onReceive(Context c, Intent i) {
        if (!POKE.equals(i.getAction())) { super.onReceive(c, i); return; }
        long now = System.currentTimeMillis(), until = Store.of(c).getLong("pokeUntil", 0);
        boolean start = now >= until || until > now + 20_000;   // 반응 중에 또 누르면 바로 돌아옴
        long ms = 6000;
        try {   // 움직임이 중간에 끊기지 않게 한 바퀴가 끝나는 때에 맞춘다
            Art.Clip k = Art.load(c).clip(Math.max(0, Store.level(c)), Store.done(c) ? "play" : "poke", Store.of(c).getInt("pokes", 0) + 1);
            long one = (long) k.ms * k.steps.size();
            ms = one * Math.max(1, Math.round(6000.0 / one));
        } catch (Exception ignored) { }
        long next = start ? now + ms : 0;
        Store.of(c).edit().putLong("pokeUntil", next).putInt("pokes", Store.of(c).getInt("pokes", 0) + (start ? 1 : 0)).commit();
        refresh(c);
        if (start) new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (Store.of(c).getLong("pokeUntil", 0) == next) refresh(c);
        }, ms + 50);
    }

    static int[] ids(Context c) { return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, DragonWidget.class)); }
    static void refresh(Context c) { draw(c, AppWidgetManager.getInstance(c), ids(c)); }

    private static void draw(Context c, AppWidgetManager m, int[] ids) {
        DisplayMetrics d = c.getResources().getDisplayMetrics();
        for (int id : ids) {
            Bundle o = m.getAppWidgetOptions(id);
            int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0), h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
            if (w <= 0) w = 160;
            if (h <= 0) h = 180;
            for (double share : new double[]{0.75, 0.4, 0.2}) {   // 그림이 너무 크다고 거절하면 작게 다시
                try {
                    m.updateAppWidget(id, build(c, Math.round(w * d.density), Math.round(h * d.density), share));
                    break;
                } catch (Exception e) { Log.w("DragonWidget", "위젯을 못 그림 " + share, e); }
            }
        }
    }

    /** 0 밤, 1 낮, 2 저녁 */
    private static int partOfDay() { int h = LocalTime.now().getHour(); return h < 6 || h >= 21 ? 0 : h < 18 ? 1 : 2; }

    static RemoteViews build(Context c, int w, int h, double share) throws Exception {
        try { return build(c, Art.load(c), w, h, share); }
        catch (OutOfMemoryError | RuntimeException e) { return build(c, Art.bundled(c), w, h, share / 2); }
    }

    private static RemoteViews build(Context c, Art art, int w, int h, double share) throws Exception {
        DisplayMetrics d = c.getResources().getDisplayMetrics();
        int level = Store.level(c), bar = Math.round(BAR_DP * d.density), sh = Math.max(1, h - bar);
        boolean done = Store.done(c), poked = System.currentTimeMillis() < Store.of(c).getLong("pokeUntil", 0);
        Art.Clip clip = art.clip(Math.max(0, level), poked ? (done ? "play" : "poke") : (done ? "awake" : "sleep"),
                poked ? Store.of(c).getInt("pokes", 0) : partOfDay());

        // 도트 하나를 화면 점 몇 개로 그릴지: 정수로만 키워야 안 뭉개진다. 홈 화면이 받는 그림 용량을 안 넘게 줄인다
        double limit = 6.0 * d.widthPixels * d.heightPixels * share;
        int most = Math.max(2, Math.min(w / 92, sh / 78)), b = most;
        int half = 1;   // 큰 칸은 그림을 절반 크기로 넘기고 홈 화면이 두 배로 키우게 한다
        while (b > 2 && weight(art, clip, w, sh, b, half) > limit) {
            if (half == 1 && most >= 6) half = 2; else b--;
        }

        boolean nest = !done || art.kind(clip.steps.get(0).frame).stay;
        int caveW = art.cave.getWidth(), caveH = art.cave.getHeight() / 2, anchor = nest ? art.nest : art.floor;
        int cam = Math.max(0, Math.min(caveW * b - w, anchor * b - w / 2));
        int slack = Math.max(0, w - caveW * b) / 2;   // 굴보다 넓은 칸은 가운데로
        double room = Math.max(0, Math.min(18.0, (w / (double) b - 68) / 2)) * b;   // 걸어 다니는 폭

        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        Paint sharp = new Paint();
        sharp.setFilterBitmap(false);
        sharp.setAntiAlias(false);

        Bitmap back = Bitmap.createBitmap(w + Math.round(8 * d.density), h, Bitmap.Config.RGB_565);
        Canvas g = new Canvas(back);
        g.drawColor(DARK);
        g.drawBitmap(art.cave, new Rect(0, 0, caveW, caveH), new Rect(slack - cam, sh - caveH * b, slack - cam + caveW * b, sh), sharp);
        Paint p = new Paint();
        p.setColor(BAR);
        g.drawRect(0, sh, back.getWidth(), h, p);
        put(v, R.id.back, back, 0, 0, d, 1);

        // 둥지 앞쪽 테두리는 용 위에 겹친다
        if (nest) {
            Rect r = bounds(art.cave, 0, caveH, caveW, caveH);
            Bitmap front = Bitmap.createBitmap(r.width() * b, r.height() * b, Bitmap.Config.ARGB_8888);
            new Canvas(front).drawBitmap(art.cave, new Rect(r.left, caveH + r.top, r.right, caveH + r.bottom), new Rect(0, 0, front.getWidth(), front.getHeight()), sharp);
            put(v, R.id.front, front, slack - cam + r.left * b, sh - (caveH - r.top) * b, d, 1);
        } else v.setImageViewBitmap(R.id.front, null);

        v.removeAllViews(R.id.pet);
        v.setInt(R.id.pet, "setFlipInterval", clip.ms);
        Map<String, Bitmap> cache = new HashMap<>();
        Map<Integer, Rect> trims = new HashMap<>();
        for (Art.Step s : clip.steps) {
            Art.Kind k = art.kind(s.frame);
            int u = unit(k, b, half), n = u / half, cx = s.frame % art.cols * art.cw, cy = s.frame / art.cols * art.ch;
            Rect r = trims.get(s.frame);
            if (r == null) trims.put(s.frame, r = bounds(art.dragon, cx, cy, art.cw, art.ch));
            int pad = s.tilt == 0 ? 0 : 5 * u, bw = r.width() * u + pad * 2, bh = r.height() * u + pad;
            Bitmap pet = cache.get(s.key());
            if (pet == null) {
                int pw = bw / half, ph = bh / half, in = pad / half;
                pet = Bitmap.createBitmap(pw, ph, Bitmap.Config.ARGB_8888);
                Canvas q = new Canvas(pet);
                if (s.tilt != 0) q.rotate(s.tilt, pw / 2f, ph);
                if (s.flip) q.scale(-1, 1, pw / 2f, 0);
                q.drawBitmap(art.dragon, new Rect(cx + r.left, cy + r.top, cx + r.right, cy + r.bottom), new Rect(in, in, in + r.width() * n, ph), sharp);
                cache.put(s.key(), pet);
            }
            int center = slack - cam + anchor * b + (int) Math.round(room * s.x / 100);
            int fromLeft = s.flip ? art.cw - r.right : r.left;
            int left = center - art.cw * u / 2 + fromLeft * u - pad;
            int top = sh - (nest ? k.nest : k.floor) * b - (art.ch - r.bottom) * u - bh;
            RemoteViews one = new RemoteViews(c.getPackageName(), R.layout.frame);
            put(one, R.id.f, pet, left, top, d, half);
            v.addView(R.id.pet, one);
        }

        v.setTextViewText(R.id.level, level < 0 ? "시작 전" : "Lv." + level);
        v.setTextViewTextSize(R.id.level, android.util.TypedValue.COMPLEX_UNIT_SP, level < 0 ? 15 : 17);
        v.setViewVisibility(R.id.today, level < 0 ? android.view.View.GONE : android.view.View.VISIBLE);
        v.setImageViewResource(R.id.mark, done ? R.drawable.ic_done : R.drawable.ic_yet);
        v.setTextViewText(R.id.word, done ? "오늘 완료" : "오늘 아직");
        v.setTextColor(R.id.word, done ? 0xFFFFCB3D : 0xFFC9DAE0);
        v.setContentDescription(R.id.poke, done ? "용, 깨어 있음" : "용, 자는 중");

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        v.setOnClickPendingIntent(R.id.poke, PendingIntent.getBroadcast(c, 1, new Intent(c, DragonWidget.class).setAction(POKE).addFlags(Intent.FLAG_RECEIVER_FOREGROUND), flags));
        PendingIntent app = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), flags);
        v.setOnClickPendingIntent(R.id.open, app);
        v.setOnClickPendingIntent(R.id.bar, app);
        return v;
    }

    private static int unit(Art.Kind k, int b, int half) { return Math.max(half, (int) Math.round(b * k.size / half) * half); }

    /** 이 배율로 그리면 그림이 모두 몇 바이트인지 */
    private static double weight(Art art, Art.Clip clip, int w, int sh, int b, int half) {
        Set<String> seen = new HashSet<>();
        double sum = w * (double) (sh + 200) * 2 + 95 * 30 * 4.0 * b * b;
        for (Art.Step s : clip.steps) {
            if (!seen.add(s.key())) continue;
            Rect r = bounds(art.dragon, s.frame % art.cols * art.cw, s.frame / art.cols * art.ch, art.cw, art.ch);
            int u = unit(art.kind(s.frame), b, half) / half, pad = s.tilt == 0 ? 0 : 5;
            sum += (r.width() + pad * 2) * (double) (r.height() + pad) * u * u * 4;
        }
        return sum;
    }

    /** 칸 안에서 실제로 그림이 있는 자리(칸 왼쪽 위 기준) */
    private static Rect bounds(Bitmap b, int x, int y, int w, int h) {
        int[] px = new int[w * h];
        b.getPixels(px, 0, w, x, y, w, h);
        Rect r = new Rect(w, h, 0, 0);
        for (int i = 0; i < px.length; i++) if ((px[i] >>> 24) > 40) {
            int cx = i % w, cy = i / w;
            r.left = Math.min(r.left, cx); r.right = Math.max(r.right, cx + 1);
            r.top = Math.min(r.top, cy); r.bottom = Math.max(r.bottom, cy + 1);
        }
        if (r.isEmpty()) r.set(0, 0, 1, 1);
        return r;
    }

    private static void put(RemoteViews v, int id, Bitmap b, int left, int top, DisplayMetrics d, int half) {
        b.setDensity(d.densityDpi / half);
        v.setImageViewBitmap(id, b);
        v.setViewPadding(id, Math.max(0, left), Math.max(0, top), 0, 0);
    }
}
