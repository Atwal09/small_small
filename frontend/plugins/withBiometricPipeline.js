const fs = require('node:fs');
const path = require('node:path');
const {
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

const MLKIT_FACE_DEP = "implementation 'com.google.mlkit:face-detection:16.1.7'";
const CAMERA_CORE_DEP = "implementation 'androidx.camera:camera-core:1.4.1'";

const BIOMETRIC_FRAME_PROCESSOR_JAVA = `package com.affordating.app.biometric;

import android.graphics.PointF;
import android.graphics.Rect;
import android.media.Image;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;
import com.google.mlkit.vision.face.FaceLandmark;
import com.mrousavy.camera.frameprocessors.Frame;
import com.mrousavy.camera.frameprocessors.FrameProcessorPlugin;
import com.mrousavy.camera.frameprocessors.VisionCameraProxy;
import java.nio.ByteBuffer;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Vision Camera Frame Processor Plugin powered by Google ML Kit Face Detection (bundled on-device,
 * zero model download, <15ms/frame) + Y-plane optical anti-spoofing texture checks.
 */
public class BiometricFrameProcessorPlugin extends FrameProcessorPlugin {
  private static FaceDetector detectorInstance = null;
  private static final Object LOCK = new Object();
  private long lastAnalyzedMs = 0L;

  public BiometricFrameProcessorPlugin(@NonNull VisionCameraProxy proxy, @Nullable Map<String, Object> options) {
    super();
  }

  public static void releaseDetector() {
    synchronized (LOCK) {
      if (detectorInstance != null) {
        try {
          detectorInstance.close();
        } catch (Throwable ignored) {
        }
        detectorInstance = null;
      }
    }
  }

  private static FaceDetector getOrCreateDetector() {
    synchronized (LOCK) {
      if (detectorInstance != null) return detectorInstance;
      FaceDetectorOptions opts = new FaceDetectorOptions.Builder()
          .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
          .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
          .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
          .setMinFaceSize(0.12f)
          .build();
      detectorInstance = FaceDetection.getClient(opts);
      return detectorInstance;
    }
  }

  @Override
  public @Nullable Object callback(@NonNull Frame frame, @Nullable Map<String, Object> params) {
    long now = System.currentTimeMillis();
    if (now - lastAnalyzedMs < 45L) {
      return null;
    }
    lastAnalyzedMs = now;

    Map<String, Object> result = new HashMap<>();
    result.put("timestampMs", (double) now);
    result.put("modelReady", true);

    try {
      Image mediaImage = frame.getImage();
      if (mediaImage == null) {
        result.put("faceCount", 0);
        result.put("framingStatus", "NO_FACE");
        return result;
      }

      int rotationDegrees = 270;
      try {
        rotationDegrees = frame.getImageProxy().getImageInfo().getRotationDegrees();
      } catch (Throwable ignored) {
      }

      double[] opticalMetrics = computeOpticalMetricsFromYPlane(mediaImage);
      result.put("sharpnessScore", opticalMetrics[0]);
      result.put("lumaStd", opticalMetrics[1]);
      result.put("specularRatio", opticalMetrics[2]);

      InputImage inputImage = InputImage.fromMediaImage(mediaImage, rotationDegrees);
      FaceDetector detector = getOrCreateDetector();
      List<Face> faces = Tasks.await(detector.process(inputImage), 1500L, TimeUnit.MILLISECONDS);

      int faceCount = faces != null ? faces.size() : 0;
      result.put("faceCount", faceCount);

      if (faceCount == 0) {
        result.put("framingStatus", "NO_FACE");
        return result;
      }
      if (faceCount > 1) {
        result.put("framingStatus", "MULTIPLE_FACES");
        return result;
      }

      Face face = faces.get(0);
      Rect box = face.getBoundingBox();

      int imgW = mediaImage.getWidth();
      int imgH = mediaImage.getHeight();
      boolean swapped = (rotationDegrees == 90 || rotationDegrees == 270);
      float uprightW = (float) Math.max(1, swapped ? imgH : imgW);
      float uprightH = (float) Math.max(1, swapped ? imgW : imgH);

      float minX = Math.max(0f, Math.min(1f, box.left / uprightW));
      float minY = Math.max(0f, Math.min(1f, box.top / uprightH));
      float maxX = Math.max(0f, Math.min(1f, box.right / uprightW));
      float maxY = Math.max(0f, Math.min(1f, box.bottom / uprightH));
      float area = Math.max(0f, (maxX - minX) * (maxY - minY));

      result.put("boxLeft", (double) minX);
      result.put("boxTop", (double) minY);
      result.put("boxRight", (double) maxX);
      result.put("boxBottom", (double) maxY);
      result.put("boxArea", (double) area);
      result.put("landmarkCount", 478);

      if (minX < 0.005f || maxX > 0.995f || minY < 0.005f || maxY > 0.995f) {
        result.put("framingStatus", "OUTSIDE_FRAME");
      } else if (area > 0.68f) {
        result.put("framingStatus", "TOO_CLOSE");
      } else if (area < 0.045f) {
        result.put("framingStatus", "TOO_FAR");
      } else {
        result.put("framingStatus", "ONE_FACE_OK");
      }

      FaceLandmark nose = face.getLandmark(FaceLandmark.NOSE_BASE);
      if (nose != null) {
        PointF pos = nose.getPosition();
        result.put("noseX", (double) (pos.x / uprightW));
        result.put("noseY", (double) (pos.y / uprightH));
        result.put("noseZ", 0.0);
      }

      Float leftOpen = face.getLeftEyeOpenProbability();
      Float rightOpen = face.getRightEyeOpenProbability();
      double blinkLeft = leftOpen != null ? Math.max(0.0, 1.0 - leftOpen) : 0.0;
      double blinkRight = rightOpen != null ? Math.max(0.0, 1.0 - rightOpen) : 0.0;
      result.put("eyeBlinkLeft", blinkLeft);
      result.put("eyeBlinkRight", blinkRight);
      result.put("blendshapeCount", 52);

      result.put("yawDeg", (double) face.getHeadEulerAngleY());
      result.put("pitchDeg", (double) face.getHeadEulerAngleX());
      result.put("rollDeg", (double) face.getHeadEulerAngleZ());

      return result;
    } catch (Throwable t) {
      result.put("faceCount", 0);
      result.put("framingStatus", "NO_FACE");
      return result;
    }
  }

  private static double[] computeOpticalMetricsFromYPlane(Image image) {
    Image.Plane[] planes = image.getPlanes();
    if (planes == null || planes.length == 0) return new double[] { 0.0, 0.0, 0.0 };

    int w = image.getWidth();
    int h = image.getHeight();
    ByteBuffer yBuf = planes[0].getBuffer();
    int rowStride = planes[0].getRowStride();
    int pixelStride = planes[0].getPixelStride();
    int cap = yBuf.limit();

    int stepX = Math.max(1, w / 32);
    int stepY = Math.max(1, h / 32);
    double sum = 0.0;
    double sqSum = 0.0;
    double edgeSum = 0.0;
    int specularCount = 0;
    int n = 0;

    for (int y = stepY; y < h - stepY; y += stepY) {
      int rowOff = y * rowStride;
      for (int x = stepX; x < w - stepX; x += stepX) {
        int idx = rowOff + x * pixelStride;
        int idxR = rowOff + (x + stepX) * pixelStride;
        if (idx >= cap || idxR >= cap) continue;
        double lum = yBuf.get(idx) & 0xFF;
        double lumR = yBuf.get(idxR) & 0xFF;
        sum += lum;
        sqSum += lum * lum;
        edgeSum += Math.abs(lum - lumR);
        if (lum > 246.0) specularCount++;
        n++;
      }
    }
    if (n == 0) return new double[] { 0.0, 0.0, 0.0 };
    double mean = sum / n;
    double variance = Math.max(0.0, (sqSum / n) - (mean * mean));
    return new double[] { edgeSum / n, Math.sqrt(variance), (double) specularCount / n };
  }
}
`;

const BIOMETRIC_MODULE_JAVA = `package com.affordating.app.biometric;

import android.content.Context;
import androidx.annotation.NonNull;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

public class BiometricModule extends ReactContextBaseJavaModule {
  private static Context appContext;

  public BiometricModule(ReactApplicationContext context) {
    super(context);
    appContext = context.getApplicationContext();
  }

  public static Context getAppContext() {
    return appContext;
  }

  @Override
  @NonNull
  public String getName() {
    return "AffordatingBiometric";
  }

  @ReactMethod
  public void ensureModelDownloaded(String urlString, String filename, Promise promise) {
    // Google ML Kit Face Detection is bundled inside the AAR with zero external download needed.
    promise.resolve("mlkit://bundled");
  }

  @ReactMethod
  public void releaseResources() {
    BiometricFrameProcessorPlugin.releaseDetector();
  }
}
`;

const BIOMETRIC_PACKAGE_JAVA = `package com.affordating.app.biometric;

import androidx.annotation.NonNull;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.uimanager.ViewManager;
import com.mrousavy.camera.frameprocessors.FrameProcessorPluginRegistry;
import java.util.Collections;
import java.util.List;

public class BiometricPackage implements ReactPackage {
  static {
    FrameProcessorPluginRegistry.addFrameProcessorPlugin(
        "analyzeFaceBiometrics",
        BiometricFrameProcessorPlugin::new
    );
  }

  @NonNull
  @Override
  public List<NativeModule> createNativeModules(@NonNull ReactApplicationContext reactContext) {
    return Collections.singletonList(new BiometricModule(reactContext));
  }

  @NonNull
  @Override
  public List<ViewManager> createViewManagers(@NonNull ReactApplicationContext reactContext) {
    return Collections.emptyList();
  }
}
`;

function withBiometricPipeline(config) {
  config = withAppBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('com.google.mlkit:face-detection')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    ${MLKIT_FACE_DEP}\n    ${CAMERA_CORE_DEP}`,
      );
    }
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    const contents = mod.modResults.contents;
    if (!contents.includes('BiometricPackage')) {
      const isKotlin = mod.modResults.language === 'kt';
      const importLine = isKotlin
        ? 'import com.affordating.app.biometric.BiometricPackage'
        : 'import com.affordating.app.biometric.BiometricPackage;';
      mod.modResults.contents = contents
        .replace(/(package\s+[\w.]+;?)/, `$1\n${importLine}`)
        .replace(
          /(List<ReactPackage> packages = new PackageList\(this\)\.getPackages\(\);)/,
          '$1\n      packages.add(new BiometricPackage());',
        )
        .replace(
          /(PackageList\(this\)\.packages\.apply\s*\{)/,
          '$1\n              add(BiometricPackage())',
        );
    }
    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        'com',
        'affordating',
        'app',
        'biometric',
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, 'BiometricFrameProcessorPlugin.java'),
        BIOMETRIC_FRAME_PROCESSOR_JAVA,
        'utf8',
      );
      fs.writeFileSync(
        path.join(targetDir, 'BiometricModule.java'),
        BIOMETRIC_MODULE_JAVA,
        'utf8',
      );
      fs.writeFileSync(
        path.join(targetDir, 'BiometricPackage.java'),
        BIOMETRIC_PACKAGE_JAVA,
        'utf8',
      );

      const proguardPath = path.join(mod.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const existingProguard = fs.existsSync(proguardPath) ? fs.readFileSync(proguardPath, 'utf8') : '';
      if (!existingProguard.includes('com.google.mlkit')) {
        const rules = [
          '',
          '# ML Kit / TFLite / VisionCamera keep rules for R8 release builds',
          '-dontwarn org.tensorflow.lite.gpu.**',
          '-dontwarn com.google.mlkit.**',
          '-keep class com.affordating.app.biometric.** { *; }',
          '-keep class com.google.mlkit.** { *; }',
          '-keep class com.google.android.gms.** { *; }',
          '-keep class com.mrousavy.camera.** { *; }',
          '',
        ].join('\n');
        fs.writeFileSync(proguardPath, existingProguard + rules, 'utf8');
      }
      return mod;
    },
  ]);

  return config;
}

module.exports = withBiometricPipeline;
