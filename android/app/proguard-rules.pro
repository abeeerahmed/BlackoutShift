# Production R8 / ProGuard rules for BLACKOUT SHIFT (Google Play Store Release)

# Preserve Capacitor runtime & plugins
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }

# Preserve MainActivity & NativeGameBridge @JavascriptInterface methods
-keep class com.blackoutshift.game.MainActivity { *; }
-keep class com.blackoutshift.game.MainActivity$* { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve AndroidX SplashScreen
-keep class androidx.core.splashscreen.** { *; }

# Preserve source file & line numbers for Google Play Console crash deobfuscation
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
