# Keep kotlinx.serialization serializers for release builds that enable shrinking.
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers class dev.xmoruto.app.data.** {
    *** Companion;
}
-keepclasseswithmembers class dev.xmoruto.app.data.** {
    kotlinx.serialization.KSerializer serializer(...);
}
