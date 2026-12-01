// AstrieOS-Mod in Java. Bauen: ./gradlew modPaket
//   → mod.js (von TeaVM übersetzt, das führt AstrieOS aus) und build/mod-paket/<name>.zip zum Installieren.
import org.teavm.gradle.api.JSModuleType

plugins {
    java
    id("org.teavm") version "0.17.0"
}

repositories {
    mavenCentral()
}

dependencies {
    implementation(teavm.libs.jsoApis)
}

tasks.withType<JavaCompile>().configureEach {
    options.release = 21
    options.encoding = "UTF-8"
}

teavm.js {
    mainClass = "hallo.HalloJava"      // ← deine Klasse mit main()
    moduleType = JSModuleType.NONE      // AstrieOS erwartet eine globale `main`
    asyncEnabled = true                 // nötig, damit Astrie.* und Thread.sleep warten können
    strict = true                       // echte NullPointerException usw. statt JavaScript-Fehlern
    obfuscated = true
    targetFileName = "mod.js"
}

// mod.js neben mod.json legen – so kann die Modding Bibliothek das Release direkt installieren.
val modJs by tasks.registering(Copy::class) {
    dependsOn("generateJavaScript")
    from(layout.buildDirectory.file("generated/teavm/js/mod.js"))
    into(layout.projectDirectory)
}

val modPaket by tasks.registering(Zip::class) {
    dependsOn(modJs)
    archiveFileName = "${project.name}.zip"
    destinationDirectory = layout.buildDirectory.dir("mod-paket")
    from(layout.projectDirectory) {
        include("mod.json", "mod.js", "cover.*", "assets/**", "src/**")
    }
}
