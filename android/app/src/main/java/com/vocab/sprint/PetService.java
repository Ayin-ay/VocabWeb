package com.vocab.sprint;

import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;

import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

/**
 * 桌宠的最小测试版：只在屏幕上摆一个能拖的小圆点。
 * 拖动=挪位置，点一下=回到 App，长按=收回。数据一律不读，先看悬浮窗这条路走不走得通。
 */
public class PetService extends Service {

    public static final String ACTION_SHOW = "com.vocab.sprint.pet.SHOW";
    public static final String ACTION_HIDE = "com.vocab.sprint.pet.HIDE";

    private static final int NOTE_ID = 7301;
    private static final String CHANNEL = "pet";

    /** 给插件层报状态用；进程活着就准 */
    public static volatile boolean shown = false;

    private WindowManager windows;
    private View pet;
    private WindowManager.LayoutParams params;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        windows = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        // 渠道这套只从安卓 8 起才有；26 以下 startForeground 不吃渠道，跳过就行
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManagerCompat.from(this)
                    .createNotificationChannel(
                            new NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
                                    .setName("桌宠")
                                    .build());
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_HIDE.equals(intent.getAction())) {
            hide();
            stopSelf();
            return START_NOT_STICKY;
        }
        foreground();
        show();
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        hide();
        super.onDestroy();
    }

    private void foreground() {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(this, 0, open, pendingFlags());

        Intent back = new Intent(this, PetService.class);
        back.setAction(ACTION_HIDE);
        PendingIntent putAway = PendingIntent.getService(this, 1, back, pendingFlags());

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL)
                .setContentTitle("桌宠在桌面上")
                .setContentText("点一下就回到词力2048")
                .setSmallIcon(getApplicationInfo().icon)
                .setOngoing(true)
                .setContentIntent(tap)
                .addAction(0, "收回", putAway);

        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTE_ID, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTE_ID, builder.build());
        }
    }

    private void show() {
        if (pet != null) return;
        pet = buildView();
        params = layout();
        try {
            windows.addView(pet, params);
            shown = true;
        } catch (Exception ignored) {
            /* 权限刚被关掉时 addView 直接抛，调用方会拿 shown=false 显示真话 */
            pet = null;
            shown = false;
        }
    }

    private void hide() {
        if (pet != null) {
            try {
                windows.removeView(pet);
            } catch (Exception ignored) {
                /* 窗口已经没了就是收回成功，不用管 */
            }
            pet = null;
        }
        shown = false;
        stopForeground(true);
    }

    private View buildView() {
        TextView view = new TextView(this);
        view.setText("🌱");
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 24);
        view.setGravity(Gravity.CENTER);
        float pad = dp(13);
        view.setPadding((int) pad, (int) pad, (int) pad, (int) pad);

        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(0xE6245D45);
        bg.setStroke((int) dp(2), 0x66FFFFFF);
        view.setBackground(bg);
        view.setElevation(dp(6));
        view.setOnTouchListener(new Drag());
        view.setOnLongClickListener(v -> {
            hide();
            stopSelf();
            return true;
        });
        return view;
    }

    private WindowManager.LayoutParams layout() {
        // 写成 if 而不是三元式：lint 只认得前者，三元式会被当成「没做版本守卫」而判 NewApi
        int type;
        if (Build.VERSION.SDK_INT >= 26) {
            type = WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY;
        } else {
            type = WindowManager.LayoutParams.TYPE_PHONE;
        }
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
        p.gravity = Gravity.TOP | Gravity.START;
        int w = getResources().getDisplayMetrics().widthPixels;
        int h = getResources().getDisplayMetrics().heightPixels;
        p.x = (int) (w * 0.8f);
        p.y = (int) (h * 0.35f);
        return p;
    }

    private float dp(int value) {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    private static int pendingFlags() {
        // minSdk 23，FLAG_IMMUTABLE 正好从 23 起有，不必再分版本
        return PendingIntent.FLAG_IMMUTABLE;
    }

    /** 移动超过 12px 算拖，否则算点一下回 App */
    private class Drag implements View.OnTouchListener {
        private float downX;
        private float downY;
        private int originX;
        private int originY;
        private boolean moved;

        @Override
        public boolean onTouch(View v, MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = e.getRawX();
                    downY = e.getRawY();
                    originX = params.x;
                    originY = params.y;
                    moved = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = e.getRawX() - downX;
                    float dy = e.getRawY() - downY;
                    if (!moved && (Math.abs(dx) > 12 || Math.abs(dy) > 12)) moved = true;
                    if (moved) {
                        params.x = originX + (int) dx;
                        params.y = originY + (int) dy;
                        try {
                            windows.updateViewLayout(pet, params);
                        } catch (Exception ignored) {
                            /* 正在收回的那一瞬间可能已经不在窗口上了 */
                        }
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    if (!moved) openApp();
                    return true;
                default:
                    return false;
            }
        }

        private void openApp() {
            Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (launch == null) return;
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(launch);
        }
    }
}
