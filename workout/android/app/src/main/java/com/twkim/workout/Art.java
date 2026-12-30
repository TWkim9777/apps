package com.twkim.workout;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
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
import java.util.Iterator;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/** 용 그림과 움직임 목록(anim.json). 저장소에서 받은 것을 쓰고, 이상하면 앱에 든 것을 쓴다 */
final class Art {
    static final class Kind { int from, to, nest, floor; double size; boolean stay; }
    static final class Step {
        int frame, x, tilt; boolean flip;
        Step(int frame, int x, int tilt, boolean flip) { this.frame = frame; this.x = x; this.tilt = tilt; this.flip = flip; }
        String key() { return frame + (flip ? "r" : "") + "~" + tilt; }
    }
    static final class Clip { int ms; List<Step> steps = new ArrayList<>(); }

    private static final Pattern STEP = Pattern.compile("(\\d+)(r?)(?:@(-?\\d+))?(?:~(-?\\d+))?(?:\\*(\\d+))?");
    private static final String[] FILES = {"anim.json", "dragon.png", "cave.png"}, FROM = {"widget/anim.json", "dragon.png", "cave.png"};

    final Bitmap dragon, cave;
    final int cw, ch, cols, nest, floor;
    private final JSONObject json;
    final List<Kind> kinds = new ArrayList<>();

    private Art(byte[][] files) throws Exception {
        json = new JSONObject(new String(files[0], StandardCharsets.UTF_8));
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inScaled = false;
        dragon = BitmapFactory.decodeByteArray(files[1], 0, files[1].length, o);
        cave = BitmapFactory.decodeByteArray(files[2], 0, files[2].length, o);
        if (dragon == null || cave == null) throw new IOException("그림을 못 읽음");
        JSONArray cell = json.getJSONArray("cell");
        cw = cell.getInt(0); ch = cell.getInt(1); cols = cell.getInt(2);
        nest = json.getInt("nest"); floor = json.getInt("floor");
        JSONArray ks = json.getJSONArray("kinds");
        for (int i = 0; i < ks.length(); i++) {
            JSONObject k = ks.getJSONObject(i);
            Kind n = new Kind();
            n.from = k.getInt("from"); n.to = k.getInt("to"); n.size = k.getDouble("size");
            n.nest = k.getInt("nest"); n.floor = k.getInt("floor"); n.stay = k.optBoolean("stay");
            kinds.add(n);
        }
        // 모든 단계의 움직임을 한 번 읽어 봐서, 틀린 파일이면 여기서 걸린다
        JSONObject stages = json.getJSONObject("stages");
        stages.getJSONObject("0");
        int cells = dragon.getWidth() / cw * (dragon.getHeight() / ch);
        for (Iterator<String> it = stages.keys(); it.hasNext(); ) {
            String s = it.next();
            Integer.parseInt(s);
            for (String mood : new String[]{"sleep", "poke", "awake", "play"}) {
                JSONArray list = stages.getJSONObject(s).getJSONArray(mood);
                if (list.length() == 0) throw new IOException(s + " " + mood + " 비었음");
                for (int i = 0; i < list.length(); i++)
                    for (Step t : parse(list.getJSONObject(i)).steps) if (t.frame >= cells) throw new IOException("없는 칸 " + t.frame);
            }
        }
    }

    Kind kind(int frame) {
        for (Kind k : kinds) if (frame >= k.from && frame <= k.to) return k;
        return kinds.get(kinds.size() - 1);
    }

    private static Clip parse(JSONObject o) throws Exception {
        Clip c = new Clip();
        c.ms = Math.max(50, o.getInt("ms"));
        for (String t : o.getString("steps").trim().split("\\s+")) {
            Matcher m = STEP.matcher(t);
            if (!m.matches()) throw new IOException("움직임이 이상함: " + t);
            Step s = new Step(Integer.parseInt(m.group(1)), num(m.group(3), 0), num(m.group(4), 0), !m.group(2).isEmpty());
            for (int n = num(m.group(5), 1); n > 0; n--) c.steps.add(s);
        }
        if (c.steps.size() > 120) throw new IOException("움직임이 너무 김");
        return c;
    }
    private static int num(String s, int none) { return s == null ? none : Integer.parseInt(s); }

    /** 그 레벨의 단계 그림. 그림이 없는 단계는 바로 앞 단계 것을 쓴다 */
    Clip clip(int level, String mood, int index) throws Exception {
        JSONArray evolve = json.getJSONArray("evolve");
        int stage = 0;
        for (int i = 0; i < evolve.length(); i++) if (level >= evolve.getInt(i)) stage = i;
        JSONObject stages = json.getJSONObject("stages");
        while (stage > 0 && !stages.has(String.valueOf(stage))) stage--;
        JSONArray list = stages.getJSONObject(String.valueOf(stage)).getJSONArray(mood);
        return parse(list.getJSONObject(Math.floorMod(index, list.length())));
    }

    static Art load(Context c) throws Exception {
        try {
            byte[][] f = new byte[3][];
            boolean all = true;
            for (int i = 0; i < 3; i++) {
                File file = new File(dir(c), FILES[i]);
                if (!file.exists()) { all = false; break; }
                try (InputStream in = new FileInputStream(file)) { f[i] = all(in); }
            }
            if (all) return new Art(f);
        } catch (Exception ignored) { }
        return bundled(c);
    }

    static Art bundled(Context c) throws Exception {
        byte[][] f = new byte[3][];
        for (int i = 0; i < 3; i++) try (InputStream in = c.getAssets().open(FILES[i])) { f[i] = all(in); }
        return new Art(f);
    }

    /** 저장소의 그림이 바뀌었으면 세 파일을 함께 받아 확인한 뒤 바꿔 넣는다 */
    static synchronized boolean refresh(Context c) {
        try {
            SharedPreferences p = c.getSharedPreferences("art", Context.MODE_PRIVATE);
            byte[][] f = new byte[3][];
            StringBuilder tag = new StringBuilder();
            String app = BuildConfig.VERSION_CODE + "|";
            for (int i = 0; i < 3; i++) {
                HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.SITE + FROM[i]).openConnection();
                h.setConnectTimeout(10000); h.setReadTimeout(15000); h.setUseCaches(false);
                try {
                    if (h.getResponseCode() != 200) return false;
                    try (InputStream in = h.getInputStream()) { f[i] = all(in); }
                } finally { h.disconnect(); }
                tag.append(java.util.Arrays.hashCode(f[i])).append(' ');
            }
            if ((app + tag).equals(p.getString("tag", ""))) return false;
            new Art(f);   // 못 쓰는 파일이면 여기서 멈춤
            File dir = dir(c);
            dir.mkdirs();
            for (int i = 0; i < 3; i++) {
                File tmp = new File(dir, FILES[i] + ".new");
                try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(f[i]); }
            }
            for (String name : FILES) if (!new File(dir, name + ".new").renameTo(new File(dir, name))) return false;
            p.edit().putString("tag", app + tag).apply();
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
