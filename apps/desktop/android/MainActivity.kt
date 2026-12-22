// Replaces the MainActivity that `tauri android init` generates (see the Android job in .github/workflows/desktop.yml).
package app.nootion.android

import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Since Android 15 apps are drawn edge to edge, under the status bar and the navigation bar. The web view
    // doesn't move its page out of their way (env(safe-area-inset-*) is 0 in many Android web views), so the
    // header sat under the clock and the bottom of the page under the navigation buttons (#127). The window's
    // content is padded by the system bars, the camera cutout and the keyboard instead, and the bars keep the
    // window's background, light or dark like the system.
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
      )
      view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
      // Consumed: the page doesn't get them again as safe-area insets, which would leave a second gap.
      WindowInsetsCompat.CONSUMED
    }
  }
}
