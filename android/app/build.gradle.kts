import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val apiBaseUrl: String = (
    project.findProperty("RIM_AZUMI_API_BASE_URL") as String?
        ?: System.getenv("RIM_AZUMI_API_BASE_URL")
        ?: ""
    ).trim().trimEnd('/')

val versionCodeProp: Int = (
    project.findProperty("RIM_AZUMI_VERSION_CODE") as String?
        ?: System.getenv("RIM_AZUMI_VERSION_CODE")
        ?: "1"
    ).toIntOrNull() ?: 1

val versionNameProp: String = (
    project.findProperty("RIM_AZUMI_VERSION_NAME") as String?
        ?: System.getenv("RIM_AZUMI_VERSION_NAME")
        ?: "1.0.0"
    ).ifBlank { "1.0.0" }

val keystorePropertiesFile = rootProject.file("keystore.properties")
val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.exists()) {
        keystorePropertiesFile.inputStream().use { load(it) }
    }
}

val envKeystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
val envKeystorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
val envKeyAlias = System.getenv("ANDROID_KEY_ALIAS")
val envKeyPassword = System.getenv("ANDROID_KEY_PASSWORD")

val hasEnvKeystore = !envKeystorePath.isNullOrBlank() &&
    !envKeystorePassword.isNullOrBlank() &&
    !envKeyAlias.isNullOrBlank() &&
    !envKeyPassword.isNullOrBlank()

val fileStorePath = keystoreProperties.getProperty("storeFile")
val hasFileKeystore = !fileStorePath.isNullOrBlank()

android {
    namespace = "com.rimazumi.app"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "com.rimazumi.app"
        minSdk = 23            // Android 6.0 Marshmallow
        targetSdk = 36         // Android 16 (forward-compatible with Android 17)
        versionCode = versionCodeProp
        versionName = versionNameProp

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables.useSupportLibrary = true

        val escapedApiUrl = apiBaseUrl.replace("\\", "\\\\").replace("\"", "\\\"")
        buildConfigField("String", "API_BASE_URL", "\"$escapedApiUrl\"")
        buildConfigField("String", "APP_SCHEME", "\"rimazumi\"")
    }

    androidResources {
        // Preserve Arabic and English resources.
        localeFilters += listOf("en", "ar")
    }

    signingConfigs {
        if (hasEnvKeystore || hasFileKeystore) {
            create("release") {
                if (hasEnvKeystore) {
                    storeFile = file(envKeystorePath!!)
                    storePassword = envKeystorePassword
                    keyAlias = envKeyAlias
                    keyPassword = envKeyPassword
                } else {
                    storeFile = file(fileStorePath!!)
                    storePassword = keystoreProperties.getProperty("storePassword")
                    keyAlias = keystoreProperties.getProperty("keyAlias")
                    keyPassword = keystoreProperties.getProperty("keyPassword")
                }
            }
        }
    }

    buildTypes {
        debug {
            isDebuggable = true
            isMinifyEnabled = false
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            isDebuggable = false
            isMinifyEnabled = true
            isShrinkResources = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = if (hasEnvKeystore || hasFileKeystore) {
                signingConfigs.getByName("release")
            } else {
                // Fallback debug signature so unsigned local/CI verification builds remain installable.
                signingConfigs.getByName("debug")
            }
        }
    }

    // Produce dedicated arm64-v8a, armeabi-v7a, x86_64, AND universal APKs.
    splits {
        abi {
            isEnable = true
            reset()
            include("arm64-v8a", "armeabi-v7a", "x86_64")
            isUniversalApk = true
        }
    }

    packaging {
        jniLibs {
            useLegacyPackaging = false
            keepDebugSymbols += emptySet()
        }
        resources {
            excludes += setOf(
                "META-INF/DEPENDENCIES",
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/*.kotlin_module"
            )
        }
    }

    buildFeatures {
        buildConfig = true
        viewBinding = false
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        isCoreLibraryDesugaringEnabled = true
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = true
        warningsAsErrors = false
        disable += setOf(
            "GradleDependency",
            "OldTargetApi",
            "AndroidGradlePluginVersion",
            "ObsoleteSdkInt",
            "UnusedResources"
        )
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.10.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("com.google.android.material:material:1.12.0")

    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.6.1")
}
