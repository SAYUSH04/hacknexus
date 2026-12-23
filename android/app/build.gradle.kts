import java.util.Properties

plugins {
    id("com.android.application")
}

// The signing key lives outside the repository. Point HNX_KEYSTORE_PROPERTIES at
// a file with storeFile, storePassword, keyAlias and keyPassword.
val signing = Properties().apply {
    val path = System.getenv("HNX_KEYSTORE_PROPERTIES")
    if (path != null) file(path).inputStream().use { load(it) }
}

// The address the app opens. Changing the site's domain means changing this,
// publishing a new APK, and serving assetlinks.json on the new domain.
val siteHost = "hacknexus.vercel.app"

android {
    namespace = "app.vercel.hacknexus"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.vercel.hacknexus" // permanent: a different id is a different app
        minSdk = 23
        targetSdk = 36
        versionCode = 1 // raise by one for every APK you share
        versionName = "1.0.0"

        resValue("string", "site_host", siteHost)
        resValue("string", "launch_url", "https://$siteHost/dashboard?source=android")
        resValue(
            "string",
            "asset_statements",
            """[{\"relation\":[\"delegate_permission/common.handle_all_urls\"],\"target\":{\"namespace\":\"web\",\"site\":\"https://$siteHost\"}}]""",
        )
    }

    buildFeatures {
        resValues = true
    }

    signingConfigs {
        if (signing.isNotEmpty()) {
            create("release") {
                storeFile = file(signing.getProperty("storeFile"))
                storePassword = signing.getProperty("storePassword")
                keyAlias = signing.getProperty("keyAlias")
                keyPassword = signing.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.6.2")
}
