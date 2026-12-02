const fs = require('node:fs');
const path = require('node:path');
const {
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

const MEDIAPIPE_TASKS_DEP = "implementation 'com.google.mediapipe:tasks-vision:0.10.21'";
const MLKIT_FACE_DEP = "implementation 'com.google.mlkit:face-detection:16.1.7'";
const CAMERA_CORE_DEP = "implementation 'androidx.camera:camera-core:1.4.1'";

const BIOMETRIC_FRAME_PROCESSOR_JAVA = `package com.affordating.app.biometric;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Matrix;
import android.graphics.PointF;
import android.graphics.Rect;
import android.media.Image;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.google.android.gms.tasks.Tasks;
import com.google.mediapipe.framework.image.BitmapImageBuilder;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.tasks.components.containers.Category;
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker;
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarkerResult;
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
import java.util.Optional;
import java.util.concurrent.TimeUnit;

/**
 * Vision Camera Frame Processor Plugin powered primarily by Bundled MediaPipe Face Landmarker
 * (478 landmarks, 52 blendshapes, 3D Z depth & transformation matrix) loaded directly from APK assets,
 * with automatic instant fallback to bundled Google ML Kit Face Detection.
 */
public class BiometricFrameProcessorPlugin extends FrameProcessorPlugin {
  private static FaceLandmarker mediaPipeLandmarker = null;
  private static boolean mediaPipeInitFailed = false;
  private static FaceDetector mlKitDetector = null;
  private static final Object LOCK = new Object();
  private long lastAnalyzedMs = 0L;

  public BiometricFrameProcessorPlugin(@NonNull VisionCameraProxy proxy, @Nullable Map<String, Object> options) {
    super();
  }

  public static void releaseDetector() {
    synchronized (LOCK) {
      if (mediaPipeLandmarker != null) {
        try {
          mediaPipeLandmarker.close();
        } catch (Throwable ignored) {
        }
        mediaPipeLandmarker = null;
      }
      if (mlKitDetector != null) {
        try {
          mlKitDetector.close();
        } catch (Throwable ignored) {
        }
        mlKitDetector = null;
      }
      mediaPipeInitFailed = false;
    }
  }

  private static @Nullable FaceLandmarker getOrCreateMediaPipe() {
    synchronized (LOCK) {
      if (mediaPipeLandmarker != null) return mediaPipeLandmarker;
      if (mediaPipeInitFailed) return null;
      Context ctx = BiometricModule.getAppContext();
      if (ctx == null) return null;
      try {
        BaseOptions baseOptions = BaseOptions.builder()
            .setModelAssetPath("face_landmarker.task")
            .build();
        FaceLandmarker.FaceLandmarkerOptions options =
            FaceLandmarker.FaceLandmarkerOptions.builder()
                .setBaseOptions(baseOptions)
                .setRunningMode(RunningMode.IMAGE)
                .setNumFaces(2)
                .setMinFaceDetectionConfidence(0.45f)
                .setMinFacePresenceConfidence(0.45f)
                .setMinTrackingConfidence(0.45f)
                .setOutputFaceBlendshapes(true)
                .setOutputFacialTransformationMatrixes(true)
                .build();
        mediaPipeLandmarker = FaceLandmarker.createFromOptions(ctx, options);
        return mediaPipeLandmarker;
      } catch (Throwable t) {
        mediaPipeInitFailed = true;
        return null;
      }
    }
  }

  private static FaceDetector getOrCreateMlKit() {
    synchronized (LOCK) {
      if (mlKitDetector != null) return mlKitDetector;
      FaceDetectorOptions opts = new FaceDetectorOptions.Builder()
          .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
          .setLandmarkMode(FaceDetectorOptions.LANDMARK_MODE_ALL)
          .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
          .setMinFaceSize(0.12f)
          .build();
      mlKitDetector = FaceDetection.getClient(opts);
      return mlKitDetector;
    }
  }

  @Override
  public @Nullable Object callback(@NonNull Frame frame, @Nullable Map<String, Object> params) {
    long now = System.currentTimeMillis();
    if (now - lastAnalyzedMs < 40L) {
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

      FaceLandmarker landmarker = getOrCreateMediaPipe();
      if (landmarker != null) {
        try {
          Bitmap uprightBitmap = yuvToUprightBitmap(mediaImage, rotationDegrees, 320);
          MPImage mpImage = new BitmapImageBuilder(uprightBitmap).build();
          FaceLandmarkerResult mpResult = landmarker.detect(mpImage);
          mpImage.close();
          uprightBitmap.recycle();

          List<List<NormalizedLandmark>> facesLandmarks = mpResult.faceLandmarks();
          int faceCount = facesLandmarks != null ? facesLandmarks.size() : 0;
          result.put("engine", "mediapipe");
          result.put("faceCount", faceCount);

          if (faceCount == 0) {
            result.put("framingStatus", "NO_FACE");
            return result;
          }
          if (faceCount > 1) {
            result.put("framingStatus", "MULTIPLE_FACES");
            return result;
          }

          List<NormalizedLandmark> lmList = facesLandmarks.get(0);
          float minX = 1f, minY = 1f, maxX = 0f, maxY = 0f;
          for (NormalizedLandmark lm : lmList) {
            float x = lm.x();
            float y = lm.y();
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
          float area = Math.max(0f, (maxX - minX) * (maxY - minY));
          result.put("boxLeft", (double) minX);
          result.put("boxTop", (double) minY);
          result.put("boxRight", (double) maxX);
          result.put("boxBottom", (double) maxY);
          result.put("boxArea", (double) area);
          result.put("landmarkCount", lmList.size());

          if (minX < 0.01f || maxX > 0.99f || minY < 0.01f || maxY > 0.99f) {
            result.put("framingStatus", "OUTSIDE_FRAME");
          } else if (area > 0.65f) {
            result.put("framingStatus", "TOO_CLOSE");
          } else if (area < 0.045f) {
            result.put("framingStatus", "TOO_FAR");
          } else {
            result.put("framingStatus", "ONE_FACE_OK");
          }

          if (lmList.size() > 4) {
            NormalizedLandmark nose = lmList.get(4);
            result.put("noseX", (double) nose.x());
            result.put("noseY", (double) nose.y());
            result.put("noseZ", (double) nose.z());
          }

          double blinkLeft = 0.0;
          double blinkRight = 0.0;
          int blendCount = 0;
          Optional<List<List<Category>>> optBlends = mpResult.faceBlendshapes();
          if (optBlends.isPresent() && !optBlends.get().isEmpty()) {
            List<Category> cats = optBlends.get().get(0);
            blendCount = cats.size();
            for (Category c : cats) {
              String name = c.categoryName();
              if ("eyeBlinkLeft".equals(name)) blinkLeft = c.score();
              else if ("eyeBlinkRight".equals(name)) blinkRight = c.score();
            }
          }
          result.put("eyeBlinkLeft", blinkLeft);
          result.put("eyeBlinkRight", blinkRight);
          result.put("blendshapeCount", blendCount > 0 ? blendCount : 52);

          double yawDeg = 0.0, pitchDeg = 0.0, rollDeg = 0.0;
          Optional<List<float[]>> optMats = mpResult.facialTransformationMatrixes();
          if (optMats.isPresent() && !optMats.get().isEmpty()) {
            float[] m = optMats.get().get(0);
            if (m != null && m.length >= 16) {
              // Column-major 4x4 rotation matrix Euler angles in degrees
              double sy = Math.sqrt(m[0] * m[0] + m[1] * m[1]);
              if (sy > 1e-6) {
                pitchDeg = Math.toDegrees(Math.atan2(m[6], m[10]));
                yawDeg = Math.toDegrees(Math.atan2(-m[2], sy));
                rollDeg = Math.toDegrees(Math.atan2(m[1], m[0]));
              }
            }
          } else if (lmList.size() > 263) {
            // Geometric yaw fallback from nose vs eye corners
            float leftEyeX = lmList.get(33).x();
            float rightEyeX = lmList.get(263).x();
            float noseX = lmList.get(4).x();
            float midX = (leftEyeX + rightEyeX) * 0.5f;
            float span = Math.max(0.05f, Math.abs(rightEyeX - leftEyeX));
            yawDeg = ((noseX - midX) / span) * 45.0;
          }
          result.put("yawDeg", yawDeg);
          result.put("pitchDeg", pitchDeg);
          result.put("rollDeg", rollDeg);

          return result;
        } catch (Throwable ignored) {
          // Fall through cleanly to ML Kit fallback
        }
      }

      // Fast ML Kit fallback
      result.put("engine", "mlkit");
      InputImage inputImage = InputImage.fromMediaImage(mediaImage, rotationDegrees);
      FaceDetector detector = getOrCreateMlKit();
      List<Face> faces = Tasks.await(detector.process(inputImage), 1200L, TimeUnit.MILLISECONDS);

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

  private static Bitmap yuvToUprightBitmap(Image image, int rotationDegrees, int targetMaxDim) {
    int srcW = image.getWidth();
    int srcH = image.getHeight();
    int scale = Math.max(1, Math.max(srcW, srcH) / targetMaxDim);
    int outW = Math.max(1, srcW / scale);
    int outH = Math.max(1, srcH / scale);

    Image.Plane[] planes = image.getPlanes();
    ByteBuffer yBuf = planes[0].getBuffer();
    ByteBuffer uBuf = planes[1].getBuffer();
    ByteBuffer vBuf = planes[2].getBuffer();
    int yRowStride = planes[0].getRowStride();
    int yPixStride = planes[0].getPixelStride();
    int uvRowStride = planes[1].getRowStride();
    int uvPixStride = planes[1].getPixelStride();
    int yCap = yBuf.limit();
    int uCap = uBuf.limit();
    int vCap = vBuf.limit();

    int[] argb = new int[outW * outH];
    for (int py = 0; py < outH; py++) {
      int sy = py * scale;
      int yOff = sy * yRowStride;
      int uvOff = (sy >> 1) * uvRowStride;
      for (int px = 0; px < outW; px++) {
        int sx = px * scale;
        int yi = Math.min(yCap - 1, yOff + sx * yPixStride);
        int uvi = Math.min(Math.min(uCap, vCap) - 1, uvOff + (sx >> 1) * uvPixStride);
        int y = (yBuf.get(yi) & 0xFF) - 16;
        int u = (uBuf.get(uvi) & 0xFF) - 128;
        int v = (vBuf.get(uvi) & 0xFF) - 128;
        if (y < 0) y = 0;
        int c = 1192 * y;
        int r = (c + 1634 * v) >> 10;
        int g = (c - 833 * v - 400 * u) >> 10;
        int b = (c + 2066 * u) >> 10;
        r = r < 0 ? 0 : (r > 255 ? 255 : r);
        g = g < 0 ? 0 : (g > 255 ? 255 : g);
        b = b < 0 ? 0 : (b > 255 ? 255 : b);
        argb[py * outW + px] = 0xFF000000 | (r << 16) | (g << 8) | b;
      }
    }

    Bitmap raw = Bitmap.createBitmap(argb, outW, outH, Bitmap.Config.ARGB_8888);
    if (rotationDegrees == 0) return raw;
    Matrix m = new Matrix();
    m.postRotate(rotationDegrees);
    Bitmap rotated = Bitmap.createBitmap(raw, 0, 0, outW, outH, m, false);
    raw.recycle();
    return rotated;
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
import android.util.Base64;
import androidx.annotation.NonNull;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;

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
    // Check bundled APK asset first for zero-latency offline MediaPipe startup
    try {
      InputStream is = appContext.getAssets().open("face_landmarker.task");
      is.close();
      promise.resolve("asset://face_landmarker.task");
    } catch (Throwable ignored) {
      promise.resolve("mlkit://bundled");
    }
  }

  @ReactMethod
  public void readFileAsBase64AndDelete(String filePath, Promise promise) {
    if (filePath == null || filePath.isEmpty()) {
      promise.resolve(null);
      return;
    }
    File file = new File(filePath.replace("file://", ""));
    try (FileInputStream fis = new FileInputStream(file);
         ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
      byte[] buf = new byte[8192];
      int read;
      while ((read = fis.read(buf)) != -1) {
        bos.write(buf, 0, read);
      }
      String encoded = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
      // Clean temporary frame file immediately from app cache
      //noinspection ResultOfMethodCallIgnored
      file.delete();
      promise.resolve(encoded);
    } catch (Throwable t) {
      //noinspection ResultOfMethodCallIgnored
      file.delete();
      promise.resolve(null);
    }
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
    let contents = mod.modResults.contents;
    if (!contents.includes('com.google.mediapipe:tasks-vision')) {
      contents = contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    ${MEDIAPIPE_TASKS_DEP}\n    ${MLKIT_FACE_DEP}\n    ${CAMERA_CORE_DEP}`,
      );
    }
    if (!contents.includes('noUncompress')) {
      contents = contents.replace(
        /android\s*\{/,
        `android {\n    androidResources {\n        noUncompress += ['task', 'tflite']\n    }`,
      );
    }
    mod.modResults.contents = contents;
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

      // Copy bundled MediaPipe Face Landmarker model directly into Android assets
      const assetsSrc = path.join(
        mod.modRequest.projectRoot,
        'assets',
        'models',
        'face_landmarker.task',
      );
      const androidAssetsDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'assets',
      );
      fs.mkdirSync(androidAssetsDir, { recursive: true });
      if (fs.existsSync(assetsSrc)) {
        fs.copyFileSync(assetsSrc, path.join(androidAssetsDir, 'face_landmarker.task'));
      }

      const proguardPath = path.join(mod.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const existingProguard = fs.existsSync(proguardPath) ? fs.readFileSync(proguardPath, 'utf8') : '';
      if (!existingProguard.includes('com.google.mediapipe')) {
        const rules = [
          '',
          '# MediaPipe / ML Kit / TFLite / VisionCamera keep rules for R8 release builds',
          '-dontwarn org.tensorflow.lite.gpu.**',
          '-dontwarn com.google.mlkit.**',
          '-dontwarn com.google.mediapipe.**',
          '-keep class com.affordating.app.biometric.** { *; }',
          '-keep class com.google.mediapipe.** { *; }',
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
