plugins { id("com.android.application") }

val site = "https://twkim9777.github.io/apps/workout/"

android {
    namespace = "com.twkim.workout"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.twkim.workout"
        minSdk = 26
        targetSdk = 34
        versionCode = 6          // 올릴 때마다 index.html의 APK_CODE도 같은 숫자로
        versionName = "0.6"
        buildConfigField("String", "SITE", "\"$site\"")
    }
    buildFeatures { buildConfig = true }
    signingConfigs {
        val ks = System.getenv("KEYSTORE")
        if (!ks.isNullOrBlank()) create("fixed") {
            storeFile = file(ks); keyAlias = "workout"
            storePassword = System.getenv("KEYSTORE_PASS"); keyPassword = System.getenv("KEYSTORE_PASS")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("fixed")
        }
        debug { System.getenv("TEST_SITE")?.let { buildConfigField("String", "SITE", "\"$it\"") } }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("art"))
    lint { checkReleaseBuilds = false }
}

// 처음 깔았을 때 쓸 그림. 그 뒤로는 앱이 저장소에서 새 그림을 받아 온다
val copyArt by tasks.registering(Copy::class) {
    from(rootDir.parentFile) { include("cave.png") }
    from(rootDir.parentFile.resolve("widget")) { include("pet.json", "pet.png", "shell.png", "den.json", "den.png", "solo.json", "solo.png") }
    into(layout.buildDirectory.dir("art"))
}
tasks.named("preBuild") { dependsOn(copyArt) }
