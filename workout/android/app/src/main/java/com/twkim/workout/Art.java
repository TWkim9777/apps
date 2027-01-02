package com.twkim.workout;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/** 위젯 그림 한 벌: 흑백 게임기(pet.json, pet.png, shell.png)나 동굴(den.json, den.png, cave.png). 저장소에서 받은 것을 쓰고, 이상하면 앱에 든 것을 쓴다 */
final class Art {
    static final class Step {
        int frame, x, dx, up; boolean flip;
        String key() { return frame + (flip ? "r" : ""); }
    }
    static final class Clip { int ms; List<Step> steps = new ArrayList<>(); }

    private static final Pattern STEP = Pattern.compile("(\\d+)(r?)(?:@(-?\\d+))?(?:~(-?\\d+))?(?:\\^(\\d+))?(?:\\*(\\d+))?");
    private static final String[] MOODS = {"sleep", "poke", "awake", "play"};
    private static final String[][] FILES = {{"pet.json", "pet.png", "shell.png"}, {"den.json", "den.png", "cave.png"}, {"solo.json", "solo.png", "shell.png"}},
            FROM = {{"widget/pet.json", "widget/pet.png", "widget/shell.png"}, {"widget/den.json", "widget/den.png", "cave.png"}, {"widget/solo.json", "widget/solo.png", "widget/shell.png"}};

    final Bitmap pet, back;   // back: 게임기 몸체, 또는 동굴(위 절반은 배경, 아래 절반은 용 앞에 겹치는 둥지 테두리)
    final int cw, ch, cols;
    final int[] screen = new int[4], keys = new int[2];   // 게임기에서 화면 자리(왼쪽, 위, 폭, 높이)와 버튼 줄(위, 아래)
    final double dot;        // 도트 하나의 크기(dp). 위젯을 늘려도 용이 이보다 커지지 않는다
    final JSONObject cave;   // 흑백이면 null
    final boolean solo;      // 상자 없이 용만
    private final JSONObject json;

    private Art(byte[][] files) throws Exception {
        json = new JSONObject(new String(files[0], StandardCharsets.UTF_8));
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inScaled = false;
        pet = BitmapFactory.decodeByteArray(files[1], 0, files[1].length, o);
        back = BitmapFactory.decodeByteArray(files[2], 0, files[2].length, o);
        if (pet == null || back == null) throw new IOException("그림을 못 읽음");
        JSONArray cell = json.getJSONArray("cell");
        cw = cell.getInt(0); ch = cell.getInt(1); cols = cell.getInt(2);
        dot = Math.max(.3, Math.min(3, json.optDouble("dot", .8)));
        cave = json.optJSONObject("cave");
        solo = json.optBoolean("solo");
        if (cave != null) { cave.getInt("nest"); cave.getInt("nestLeft"); cave.getInt("floor"); cave.getInt("nestUp"); cave.getJSONObject("up"); }
        else for (int i = 0; i < 4; i++) screen[i] = json.getJSONArray("screen").getInt(i);
        if (cave == null) for (int i = 0; i < 2; i++) keys[i] = json.getJSONArray("keys").getInt(i);
        // 모든 단계의 움직임을 한 번 읽어 봐서, 틀린 파일이면 여기서 걸린다
        JSONObject stages = json.getJSONObject("stages");
        stages.getJSONObject("0");
        int cells = pet.getWidth() / cw * (pet.getHeight() / ch);
        for (Iterator<String> it = stages.keys(); it.hasNext(); ) {
            String s = it.next();
            Integer.parseInt(s);
            for (String mood : MOODS) {
                JSONArray list = stages.getJSONObject(s).getJSONArray(mood);
                if (list.length() == 0) throw new IOException(s + " " + mood + " 비었음");
                for (int i = 0; i < list.length(); i++)
                    for (Step t : parse(list.getJSONObject(i)).steps) if (t.frame >= cells) throw new IOException("없는 칸 " + t.frame);
            }
        }
    }

    private static Clip parse(JSONObject o) throws Exception {
        Clip c = new Clip();
        c.ms = Math.max(50, o.getInt("ms"));
        for (String t : o.getString("steps").trim().split("\\s+")) {
            Matcher m = STEP.matcher(t);
            if (!m.matches()) throw new IOException("움직임이 이상함: " + t);
            Step s = new Step();
            s.frame = Integer.parseInt(m.group(1)); s.flip = !m.group(2).isEmpty();
            s.x = num(m.group(3), 0); s.dx = num(m.group(4), 0); s.up = num(m.group(5), 0);
            for (int n = num(m.group(6), 1); n > 0; n--) c.steps.add(s);
        }
        if (c.steps.size() > 120) throw new IOException("움직임이 너무 김");
        return c;
    }
    private static int num(String s, int none) { return s == null ? none : Integer.parseInt(s); }

    /** 그 레벨의 단계. 그림이 없는 단계는 바로 앞 단계 것을 쓴다 */
    private JSONObject stage(int level) throws Exception {
        JSONArray evolve = json.getJSONArray("evolve");
        int stage = 0;
        for (int i = 0; i < evolve.length(); i++) if (level >= evolve.getInt(i)) stage = i;
        JSONObject stages = json.getJSONObject("stages");
        while (stage > 0 && !stages.has(String.valueOf(stage))) stage--;
        return stages.getJSONObject(String.valueOf(stage));
    }

    Clip clip(int level, String mood, int index) throws Exception {
        JSONArray list = stage(level).getJSONArray(mood);
        return parse(list.getJSONObject(Math.floorMod(index, list.length())));
    }

    /** 걸어 다니지 않고 늘 둥지에 있는 단계(알, 껍질) */
    boolean stays(int level) throws Exception { return stage(level).optBoolean("stay"); }

    /** 그 단계 그림 가운데 가장 넓은 폭과 높은 키(도트). 동작이 바뀌어도 용 크기가 안 바뀌게 이 값으로 배율을 정한다 */
    int[] room(int level) throws Exception {
        int[] most = {1, 1};
        for (String mood : MOODS) {
            JSONArray list = stage(level).getJSONArray(mood);
            for (int i = 0; i < list.length(); i++) for (Step t : parse(list.getJSONObject(i)).steps) {
                Rect r = bounds(t.frame);
                most[0] = Math.max(most[0], r.width()); most[1] = Math.max(most[1], ch - r.top);
            }
        }
        return most;
    }

    private final Map<Integer, Rect> seen = new HashMap<>();
    /** 칸 안에서 실제로 그림이 있는 자리 */
    Rect bounds(int frame) {
        Rect r = seen.get(frame);
        if (r != null) return r;
        int[] px = new int[cw * ch];
        pet.getPixels(px, 0, cw, frame % cols * cw, frame / cols * ch, cw, ch);
        r = new Rect();
        for (int i = 0; i < px.length; i++) if ((px[i] >>> 24) > 40) r.union(new Rect(i % cw, i / cw, i % cw + 1, i / cw + 1));
        if (r.isEmpty()) r.set(0, 0, 1, 1);
        seen.put(frame, r);
        return r;
    }

    static Art load(Context c, int kind) throws Exception {
        try {
            byte[][] f = new byte[3][];
            boolean all = true;
            for (int i = 0; i < 3; i++) {
                File file = new File(dir(c), FILES[kind][i]);
                if (!file.exists()) { all = false; break; }
                try (InputStream in = new FileInputStream(file)) { f[i] = all(in); }
            }
            if (all) return new Art(f);
        } catch (Exception ignored) { }
        return bundled(c, kind);
    }

    static Art bundled(Context c, int kind) throws Exception {
        byte[][] f = new byte[3][];
        for (int i = 0; i < 3; i++) try (InputStream in = c.getAssets().open(FILES[kind][i])) { f[i] = all(in); }
        return new Art(f);
    }

    /** 저장소의 그림이 바뀌었으면 세 파일을 함께 받아 확인한 뒤 바꿔 넣는다 */
    static boolean refresh(Context c) { return refresh(c, 0) | refresh(c, 1) | refresh(c, 2); }
    private static synchronized boolean refresh(Context c, int kind) {
        try {
            SharedPreferences p = c.getSharedPreferences("art", Context.MODE_PRIVATE);
            byte[][] f = new byte[3][];
            StringBuilder tag = new StringBuilder();
            String app = BuildConfig.VERSION_CODE + "|";
            for (int i = 0; i < 3; i++) {
                HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.SITE + FROM[kind][i]).openConnection();
                h.setConnectTimeout(10000); h.setReadTimeout(15000); h.setUseCaches(false);
                try {
                    if (h.getResponseCode() != 200) return false;
                    try (InputStream in = h.getInputStream()) { f[i] = all(in); }
                } finally { h.disconnect(); }
                tag.append(java.util.Arrays.hashCode(f[i])).append(' ');
            }
            if ((app + tag).equals(p.getString("tag" + kind, ""))) return false;
            new Art(f);   // 못 쓰는 파일이면 여기서 멈춤
            File dir = dir(c);
            dir.mkdirs();
            for (int i = 0; i < 3; i++) {
                File tmp = new File(dir, FILES[kind][i] + ".new");
                try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(f[i]); }
            }
            for (String name : FILES[kind]) if (!new File(dir, name + ".new").renameTo(new File(dir, name))) return false;
            p.edit().putString("tag" + kind, app + tag).apply();
            return true;
        } catch (Exception e) { return false; }
    }

    private static File dir(Context c) { return new File(c.getFilesDir(), "art"); }

    private static byte[] all(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) { out.write(b, 0, n); if (out.size() > 4_000_000) throw new IOException("너무 큼"); }
        return out.toByteArray();
    }
}
