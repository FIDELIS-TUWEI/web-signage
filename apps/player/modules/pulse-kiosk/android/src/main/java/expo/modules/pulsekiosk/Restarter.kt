package expo.modules.pulsekiosk

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Process
import kotlin.system.exitProcess

/**
 * Relaunches the app via an alarm, so a crash or a remote "reload" brings the
 * screen back within seconds. A crash-loop guard backs off to 2 minutes when
 * the app keeps dying, so a bad build can't make the screen flicker forever.
 */
object Restarter {
  private const val PREFS = "pulse_kiosk"
  private const val KEY_RESTARTS = "recent_restarts"
  private const val LOOP_WINDOW_MS = 10 * 60 * 1000L
  private const val LOOP_THRESHOLD = 5
  private const val FAST_DELAY_MS = 2_000L
  private const val SLOW_DELAY_MS = 120_000L

  /** Records this restart and returns how long to wait before relaunching. */
  fun nextDelay(context: Context): Long {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val now = System.currentTimeMillis()
    val recent = (prefs.getString(KEY_RESTARTS, "") ?: "")
      .split(",")
      .mapNotNull { it.toLongOrNull() }
      .filter { now - it < LOOP_WINDOW_MS }
      .toMutableList()
    recent.add(now)
    prefs.edit().putString(KEY_RESTARTS, recent.takeLast(20).joinToString(",")).commit()
    return if (recent.size >= LOOP_THRESHOLD) SLOW_DELAY_MS else FAST_DELAY_MS
  }

  fun scheduleRestart(context: Context, delayMs: Long) {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
    val pending = PendingIntent.getActivity(
      context,
      4242,
      launch,
      PendingIntent.FLAG_CANCEL_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    alarms.set(AlarmManager.RTC, System.currentTimeMillis() + delayMs, pending)
  }

  /** Remote "reload app": relaunch fresh in ~1s. */
  fun restartNow(context: Context) {
    scheduleRestart(context, 1_000L)
    Process.killProcess(Process.myPid())
    exitProcess(0)
  }
}

/** Installs a process-wide handler: any uncaught crash schedules a relaunch. */
object CrashRestart {
  @Volatile
  private var installed = false

  fun install(context: Context) {
    if (installed) return
    installed = true
    val app = context.applicationContext
    val previous = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
      try {
        Restarter.scheduleRestart(app, Restarter.nextDelay(app))
      } catch (_: Throwable) {
        // Never let the restart logic itself mask the original crash.
      }
      if (previous != null) {
        previous.uncaughtException(thread, error)
      } else {
        Process.killProcess(Process.myPid())
        exitProcess(10)
      }
    }
  }
}
