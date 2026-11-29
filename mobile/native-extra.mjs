import fs from 'node:fs';

/* In-app updater + safe "focus block" (usage access + overlay, no Accessibility service). Returns the new manifest text. */
export function addNative(m, dir, pkg) {
  fs.writeFileSync(dir + '/UpdaterPlugin.java', `package ${pkg};

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
  @PluginMethod
  public void version(PluginCall call) {
    try {
      PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
      long code = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
      JSObject r = new JSObject();
      r.put("code", code);
      r.put("name", pi.versionName);
      call.resolve(r);
    } catch (Exception e) { call.reject("No version"); }
  }

  @PluginMethod
  public void install(final PluginCall call) {
    final String url = call.getString("url");
    if (url == null || !url.startsWith("https://github.com/")) { call.reject("Bad update link"); return; }
    if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
      try {
        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
      } catch (Exception e) {}
      call.reject("PERMISSION");
      return;
    }
    new Thread(new Runnable() {
      public void run() {
        try {
          File dir = new File(getContext().getCacheDir(), "updates");
          dir.mkdirs();
          File out = new File(dir, "ar-academy.apk");
          HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
          c.setInstanceFollowRedirects(true);
          c.setConnectTimeout(15000);
          c.setReadTimeout(30000);
          int total = c.getContentLength();
          InputStream in = c.getInputStream();
          FileOutputStream fo = new FileOutputStream(out);
          byte[] buf = new byte[65536];
          int n; long done = 0; int last = -1;
          while ((n = in.read(buf)) > 0) {
            fo.write(buf, 0, n);
            done += n;
            if (total > 0) {
              int pct = (int) (done * 100 / total);
              if (pct != last) { last = pct; JSObject p = new JSObject(); p.put("pct", pct); notifyListeners("progress", p); }
            }
          }
          fo.close(); in.close();
          if (out.length() < 1000000) { call.reject("Download failed"); return; }
          Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", out);
          Intent i = new Intent(Intent.ACTION_VIEW);
          i.setDataAndType(uri, "application/vnd.android.package-archive");
          i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
          getContext().startActivity(i);
          call.resolve();
        } catch (Exception e) { call.reject("Update failed. Check your internet and try again."); }
      }
    }).start();
  }
}
`);

  fs.writeFileSync(dir + '/FocusLockPlugin.java', `package ${pkg};

import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Process;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(name = "FocusLock")
public class FocusLockPlugin extends Plugin {
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("focuslock", Context.MODE_PRIVATE); }

  boolean usageOk() {
    AppOpsManager a = (AppOpsManager) getContext().getSystemService(Context.APP_OPS_SERVICE);
    int m = a.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), getContext().getPackageName());
    return m == AppOpsManager.MODE_ALLOWED;
  }

  @PluginMethod
  public void apps(PluginCall call) {
    PackageManager pm = getContext().getPackageManager();
    Intent i = new Intent(Intent.ACTION_MAIN);
    i.addCategory(Intent.CATEGORY_LAUNCHER);
    List<ResolveInfo> list = pm.queryIntentActivities(i, 0);
    JSArray out = new JSArray();
    Set<String> seen = new HashSet<>();
    for (ResolveInfo r : list) {
      String p = r.activityInfo.packageName;
      if (p.equals(getContext().getPackageName()) || !seen.add(p)) continue;
      JSObject o = new JSObject();
      o.put("package", p);
      o.put("name", String.valueOf(r.loadLabel(pm)));
      out.put(o);
    }
    JSObject ret = new JSObject();
    ret.put("apps", out);
    call.resolve(ret);
  }

  @PluginMethod
  public void status(PluginCall call) {
    JSObject r = new JSObject();
    r.put("usage", usageOk());
    r.put("overlay", Settings.canDrawOverlays(getContext()));
    long until = prefs(getContext()).getLong("until", 0);
    r.put("left", Math.max(0, (until - System.currentTimeMillis()) / 1000));
    call.resolve(r);
  }

  @PluginMethod
  public void openUsage(PluginCall call) {
    Intent i = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(i);
    call.resolve();
  }

  @PluginMethod
  public void openOverlay(PluginCall call) {
    Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(i);
    call.resolve();
  }

  @PluginMethod
  public void start(PluginCall call) {
    JSArray arr = call.getArray("packages");
    int minutes = call.getInt("minutes", 0);
    if (arr == null || arr.length() == 0 || minutes < 1 || minutes > 720) { call.reject("Choose apps and a time"); return; }
    if (!usageOk() || !Settings.canDrawOverlays(getContext())) { call.reject("PERMISSION"); return; }
    Set<String> set = new HashSet<>();
    try { for (int i = 0; i < arr.length(); i++) set.add(arr.getString(i)); } catch (Exception e) {}
    prefs(getContext()).edit().putStringSet("pkgs", set).putLong("until", System.currentTimeMillis() + minutes * 60000L).apply();
    ContextCompat.startForegroundService(getContext(), new Intent(getContext(), LockService.class));
    call.resolve();
  }

  @PluginMethod
  public void stop(PluginCall call) {
    prefs(getContext()).edit().putLong("until", 0).apply();
    getContext().stopService(new Intent(getContext(), LockService.class));
    call.resolve();
  }
}
`);

  fs.writeFileSync(dir + '/LockService.java', `package ${pkg};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import java.util.Set;

/* Checks which app is in front every second. While the focus timer runs, a blocked app is covered by BlockActivity. */
public class LockService extends Service {
  private final Handler h = new Handler(Looper.getMainLooper());
  private String lastBlocked = "";
  private final Runnable tick = new Runnable() {
    public void run() {
      long until = FocusLockPlugin.prefs(LockService.this).getLong("until", 0);
      if (System.currentTimeMillis() >= until) { stopSelf(); return; }
      try {
        Set<String> blocked = FocusLockPlugin.prefs(LockService.this).getStringSet("pkgs", null);
        UsageStatsManager u = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
        long now = System.currentTimeMillis();
        UsageEvents ev = u.queryEvents(now - 4000, now);
        UsageEvents.Event e = new UsageEvents.Event();
        String fg = null;
        while (ev.hasNextEvent()) {
          ev.getNextEvent(e);
          if (e.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND) fg = e.getPackageName();
        }
        if (fg != null && blocked != null && blocked.contains(fg)) {
          Intent i = new Intent(LockService.this, BlockActivity.class);
          i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NO_ANIMATION);
          startActivity(i);
        }
      } catch (Exception ex) {}
      h.postDelayed(this, 1000);
    }
  };

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    String ch = "focus";
    NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(ch, "Focus mode", NotificationManager.IMPORTANCE_LOW));
    Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, ch) : new Notification.Builder(this);
    Notification n = b.setContentTitle("AR Academy focus mode is on").setContentText("The apps you chose are paused until the timer ends.")
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock).setOngoing(true).build();
    if (Build.VERSION.SDK_INT >= 34) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
    else startForeground(7, n);
    h.removeCallbacks(tick);
    h.post(tick);
    return START_STICKY;
  }

  @Override public void onDestroy() { h.removeCallbacks(tick); super.onDestroy(); }
  @Override public IBinder onBind(Intent i) { return null; }
}
`);

  fs.writeFileSync(dir + '/BlockActivity.java', `package ${pkg};

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class BlockActivity extends Activity {
  @Override
  protected void onCreate(Bundle b) {
    super.onCreate(b);
    long until = FocusLockPlugin.prefs(this).getLong("until", 0);
    long mins = Math.max(1, (until - System.currentTimeMillis() + 59000) / 60000);
    LinearLayout l = new LinearLayout(this);
    l.setOrientation(LinearLayout.VERTICAL);
    l.setGravity(Gravity.CENTER);
    l.setBackgroundColor(Color.parseColor("#031A10"));
    l.setPadding(60, 60, 60, 60);
    TextView t = new TextView(this);
    t.setText("Stay focused");
    t.setTextColor(Color.WHITE);
    t.setTextSize(28);
    t.setGravity(Gravity.CENTER);
    TextView s = new TextView(this);
    s.setText("This app is paused by AR Academy focus mode.\\n" + mins + " min left. Go back to your notes.");
    s.setTextColor(Color.parseColor("#B8D8C8"));
    s.setTextSize(16);
    s.setGravity(Gravity.CENTER);
    s.setPadding(0, 30, 0, 50);
    Button go = new Button(this);
    go.setText("Back to studying");
    go.setOnClickListener(new View.OnClickListener() {
      public void onClick(View v) {
        Intent i = new Intent(BlockActivity.this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        startActivity(i);
        finish();
      }
    });
    l.addView(t); l.addView(s); l.addView(go);
    setContentView(l);
  }

  @Override
  public void onBackPressed() {
    Intent h = new Intent(Intent.ACTION_MAIN);
    h.addCategory(Intent.CATEGORY_HOME);
    h.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    startActivity(h);
    finish();
  }
}
`);

  if (!m.includes('xmlns:tools')) m = m.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  const perms = ['REQUEST_INSTALL_PACKAGES', 'SYSTEM_ALERT_WINDOW', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_SPECIAL_USE', 'POST_NOTIFICATIONS']
    .filter(p => !m.includes('android.permission.' + p + '"')).map(p => `    <uses-permission android:name="android.permission.${p}" />\n`).join('')
    + (m.includes('PACKAGE_USAGE_STATS') ? '' : '    <uses-permission android:name="android.permission.PACKAGE_USAGE_STATS" tools:ignore="ProtectedPermissions" />\n');
  m = m.replace('<application', perms + '    <application');
  if (!m.includes('android.intent.category.LAUNCHER" />\n        </intent>\n    </queries>')) {
    m = m.replace('</manifest>', `    <queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
    </queries>
</manifest>`);
  }
  m = m.replace('</application>', `        <service android:name=".LockService" android:exported="false" android:foregroundServiceType="specialUse">
            <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="focus_app_block" />
        </service>
        <activity android:name=".BlockActivity" android:exported="false" android:excludeFromRecents="true" android:launchMode="singleTask" android:theme="@android:style/Theme.DeviceDefault.NoActionBar" />
    </application>`);
  return m;
}
