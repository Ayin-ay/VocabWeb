package com.vocab.sprint;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 网页侧只拿三个动作：查状态、去授权、放出/收回。权限判定一律现问系统，不自己记 */
@CapacitorPlugin(name = "Pet")
public class PetPlugin extends Plugin {

    /** Capacitor 7 的 Bridge 没有 getHandler()，延迟回报只能自己挂一个主线程 Handler */
    private final Handler main = new Handler(Looper.getMainLooper());

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(report());
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        Context ctx = getContext();
        if (Settings.canDrawOverlays(ctx)) {
            call.resolve(report());
            return;
        }
        try {
            Intent open = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + ctx.getPackageName()));
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(open);
        } catch (Exception e) {
            call.reject("打不开系统那页：" + e.getMessage());
            return;
        }
        call.resolve(report());
    }

    @PluginMethod
    public void show(PluginCall call) {
        Context ctx = getContext();
        if (!Settings.canDrawOverlays(ctx)) {
            call.reject("还没给「显示在其他应用上层」");
            return;
        }
        Intent intent = new Intent(ctx, PetService.class);
        intent.setAction(PetService.ACTION_SHOW);
        if (android.os.Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(intent);
        else ctx.startService(intent);
        // 窗口是服务里加的，这一帧还来不及写完，稍等一下再报
        main.postDelayed(() -> call.resolve(report()), 220);
    }

    @PluginMethod
    public void hide(PluginCall call) {
        Intent intent = new Intent(getContext(), PetService.class);
        intent.setAction(PetService.ACTION_HIDE);
        getContext().startService(intent);
        main.postDelayed(() -> call.resolve(report()), 120);
    }

    private JSObject report() {
        JSObject out = new JSObject();
        out.put("granted", Settings.canDrawOverlays(getContext()));
        out.put("shown", PetService.shown);
        return out;
    }
}
