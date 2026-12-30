package com.twkim.workout;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.graphics.BitmapFactory;
import android.os.Build;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;

/** 정해진 시각에만 깨어난다: 자정과 6·18·21시에는 용의 모습을 바꾸고, 저녁 6시 20분에는 알림을 본다 */
public class Clock extends BroadcastReceiver {
    private static final String TICK = "com.twkim.workout.TICK", REMIND = "com.twkim.workout.REMIND";
    private static final LocalTime REMIND_AT = LocalTime.of(18, 20);
    private static final int[] HOURS = {0, 6, 18, 21};
    static final int NOTE = 7;

    @Override public void onReceive(Context c, Intent i) {
        if (REMIND.equals(i.getAction()) && LocalTime.now().isAfter(REMIND_AT.minusMinutes(5)) && LocalTime.now().isBefore(LocalTime.of(20, 0))) remind(c);
        DragonWidget.refresh(c);
        schedule(c);
    }

    static void schedule(Context c) {
        AlarmManager a = c.getSystemService(AlarmManager.class);
        LocalDateTime now = LocalDateTime.now(), next = null;
        for (int day = 0; day < 2 && next == null; day++)
            for (int h : HOURS) {
                LocalDateTime t = now.toLocalDate().plusDays(day).atTime(h, 0, 5);
                if (t.isAfter(now)) { next = t; break; }
            }
        // 화면이 꺼져 있으면 폰을 깨우지 않고, 켤 때 바뀐다
        set(a, AlarmManager.RTC, next, pending(c, TICK));
        PendingIntent r = pending(c, REMIND);
        if (!Store.of(c).getBoolean("remind", false)) { a.cancel(r); return; }
        LocalDateTime t = now.toLocalDate().atTime(REMIND_AT);
        set(a, AlarmManager.RTC_WAKEUP, t.isAfter(now) ? t : t.plusDays(1), r);
    }

    private static void set(AlarmManager a, int type, LocalDateTime when, PendingIntent p) {
        long ms = when.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        boolean exact = Build.VERSION.SDK_INT < 31 || a.canScheduleExactAlarms();
        if (!exact) a.setWindow(type, ms, 10 * 60_000L, p);
        else if (type == AlarmManager.RTC_WAKEUP) a.setExactAndAllowWhileIdle(type, ms, p);
        else a.setExact(type, ms, p);
    }

    private static PendingIntent pending(Context c, String action) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, Clock.class).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void remind(Context c) {
        if (!Store.of(c).getBoolean("remind", false) || Store.done(c)) return;
        NotificationManager n = c.getSystemService(NotificationManager.class);
        n.createNotificationChannel(new NotificationChannel("remind", "저녁 운동 알림", NotificationManager.IMPORTANCE_HIGH));
        PendingIntent open = PendingIntent.getActivity(c, 3, new Intent(c, MainActivity.class).setAction(Intent.ACTION_MAIN), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        n.notify(NOTE, new Notification.Builder(c, "remind")
                .setSmallIcon(R.drawable.ic_note)
                .setLargeIcon(BitmapFactory.decodeResource(c.getResources(), R.drawable.preview))
                .setContentTitle("아직 자고 있어요, 깨우러 가요")
                .setContentIntent(open).setAutoCancel(true).setOngoing(true).build());
    }

    static void clearNote(Context c) { c.getSystemService(NotificationManager.class).cancel(NOTE); }
}
