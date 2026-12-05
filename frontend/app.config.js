export default {
  expo: {
    name: "NestCU",
    slug: "nestcu",
    version: "1.0.9",
    orientation: "portrait",
    icon: "./assets/icon.png",
    scheme: "nestcu",
    userInterfaceStyle: "automatic",
    jsEngine: "hermes",
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.nestcu.app",
      buildNumber: "1",
      infoPlist: {
        NSLocationWhenInUseUsageDescription: "NestCU uses your location to show the ride route, verify pickup points, and share your live trip with passengers.",
        NSCameraUsageDescription: "NestCU needs camera access to take photos of hostels, books, and tech items.",
        NSPhotoLibraryUsageDescription: "NestCU needs photo library access to upload photos for your listings and profile.",
        NSMicrophoneUsageDescription: "NestCU needs microphone access to record and send voice notes in chat."
      }
    },
    android: {
      package: "com.nestcu.app",
      versionCode: 10,
      googleServicesFile: "./google-services.json",
      softwareKeyboardLayoutMode: "resize",
      permissions: [
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.CAMERA",
        "android.permission.RECORD_AUDIO",
        "android.permission.MODIFY_AUDIO_SETTINGS",
        "android.permission.READ_MEDIA_IMAGES",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE"
      ],
      adaptiveIcon: {
        backgroundColor: "#F5F4EF",
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png"
      }
    },
    web: {
      favicon: "./assets/favicon.png"
    },
    plugins: [
      "expo-secure-store",
      "expo-font",
      "expo-image",
      "expo-status-bar",
      [
        "expo-splash-screen",
        {
          image: "./assets/splash-icon.png",
          resizeMode: "contain",
          backgroundColor: "#F5F4EF"
        }
      ],
      [
        "expo-location",
        {
          locationWhenInUsePermission: "NestCU uses your location to show the ride route, verify pickup points, and share your trip."
        }
      ],
      [
        "expo-image-picker",
        {
          photosPermission: "NestCU needs access to your photos to upload hostel, tech, book listings and profile pictures."
        }
      ],
      [
        "expo-audio",
        {
          microphonePermission: "NestCU needs microphone access to record and send voice notes in chat.",
          enableBackgroundPlayback: false
        }
      ],
      [
        "expo-notifications",
        {
          icon: "./assets/icon.png",
          color: "#2563EB"
        }
      ],
      [
        "expo-build-properties",
        {
          android: {
            enableProguardInReleaseBuilds: false,
            enableShrinkResourcesInReleaseBuilds: false
          }
        }
      ]
    ],
    updates: {
      url: "https://u.expo.dev/7a762984-011f-4000-affd-e388a2de5871"
    },
    runtimeVersion: {
      policy: "appVersion"
    },
    extra: {
      apiUrl: process.env.EXPO_PUBLIC_API_URL || "https://nestcu.onrender.com/api",
      eas: {
        projectId: process.env.EAS_PROJECT_ID || "7a762984-011f-4000-affd-e388a2de5871"
      }
    }
  }
};
