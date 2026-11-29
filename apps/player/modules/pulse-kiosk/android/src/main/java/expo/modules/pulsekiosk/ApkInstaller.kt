package expo.modules.pulsekiosk

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

/**
 * Sideload self-update. Uses a PackageInstaller session:
 *  - device owner (kiosk-provisioned): installs silently
 *  - otherwise: Android shows its standard "Install update?" prompt
 * After a successful install Android fires MY_PACKAGE_REPLACED and
 * BootReceiver relaunches the player.
 */
object ApkInstaller {
  private const val PREFS = "pulse_kiosk"
  private const val KEY_STATUS = "last_install_status"

  private fun fileOf(uri: String): File {
    val path = Uri.parse(uri).path ?: uri
    return File(path)
  }

  /** True only in builds that declare REQUEST_INSTALL_PACKAGES (the sideload variant). */
  fun canSelfUpdate(context: Context): Boolean {
    return try {
      @Suppress("DEPRECATION")
      val info = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
      info.requestedPermissions?.contains("android.permission.REQUEST_INSTALL_PACKAGES") == true
    } catch (_: Exception) {
      false
    }
  }

  fun sha256(uri: String): String {
    val digest = MessageDigest.getInstance("SHA-256")
    FileInputStream(fileOf(uri)).use { input ->
      val buffer = ByteArray(1 shl 16)
      while (true) {
        val read = input.read(buffer)
        if (read <= 0) break
        digest.update(buffer, 0, read)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  fun install(context: Context, uri: String): Int {
    val file = fileOf(uri)
    require(file.exists()) { "APK not found: ${file.path}" }
    val installer = context.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(context.packageName)
    if (Build.VERSION.SDK_INT >= 31) {
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    }
    val sessionId = installer.createSession(params)
    installer.openSession(sessionId).use { session ->
      session.openWrite("base.apk", 0, file.length()).use { out ->
        FileInputStream(file).use { it.copyTo(out) }
        session.fsync(out)
      }
      val intent = Intent(context, InstallResultReceiver::class.java)
      val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
      val pending = PendingIntent.getBroadcast(context, sessionId, intent, PendingIntent.FLAG_UPDATE_CURRENT or mutable)
      session.commit(pending.intentSender)
    }
    saveStatus(context, "committed")
    return sessionId
  }

  fun saveStatus(context: Context, status: String) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_STATUS, status).apply()
  }

  fun lastStatus(context: Context): String? =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_STATUS, null)
}

/** Receives the PackageInstaller result; shows the system prompt when user confirmation is required. */
class InstallResultReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999)
    when (status) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        @Suppress("DEPRECATION")
        val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
        if (confirm != null) {
          confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          try {
            context.startActivity(confirm)
          } catch (_: Exception) {
            ApkInstaller.saveStatus(context, "prompt_failed")
            return
          }
        }
        ApkInstaller.saveStatus(context, "awaiting_confirmation")
      }
      PackageInstaller.STATUS_SUCCESS -> ApkInstaller.saveStatus(context, "success")
      else -> {
        val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "status $status"
        ApkInstaller.saveStatus(context, "failed: $message".take(120))
      }
    }
  }
}
