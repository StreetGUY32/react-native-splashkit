package splashkit.example

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * Launch matrix only: `adb shell am broadcast -n splashkit.example/.PostNotification` posts a
 * notification that opens MainActivity, so example/launch-matrix/run.sh can test a notification launch.
 */
class PostNotification : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    NotificationManagerCompat.from(context).createNotificationChannel(
      NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_DEFAULT)
        .setName("Launch matrix")
        .build()
    )
    val open = PendingIntent.getActivity(
      context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle(TITLE)
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    context.getSystemService(NotificationManager::class.java).notify(1, notification)
  }

  companion object {
    private const val CHANNEL = "launch-matrix"
    const val TITLE = "Splashkit launch matrix"
  }
}
