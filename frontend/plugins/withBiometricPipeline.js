const fs = require('node:fs');
const path = require('node:path');
const {
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

const MEDIAPIPE_DEP = "implementation 'com.google.mediapipe:tasks-vision:0.10.21'";
const CAMERA_CORE_DEP = "implementation 'androidx.camera:camera-core:1.4.1'";

const BIOMETRIC_FRAME_PROCESSOR_JAVA = `package com.affordating.app.biometric;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.media.Image;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.google.mediapipe.framework.image.BitmapImageBuilder;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.tasks.components.containers.Category;
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker;
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarkerResult;
import com.mrousavy.camera.frameprocessors.Frame;
import com.mrousavy.camera.frameprocessors.FrameProcessorPlugin;
import com.mrousavy.camera.frameprocessors.VisionCameraProxy;
import java.io.File;
import java.io.FileInputStream;
import java.nio.ByteBuffer;
import java.nio.MappedByteBuffer;
import java.nio.channels.FileChannel;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Vision Camera Frame Processor Plugin running MediaPipe Face Landmarker (478 landmarks +
 * 52 blendshape scores + 4x4 transformation matrix) + optical anti-spoofing texture checks.
 */
public class BiometricFrameProcessorPlugin extends FrameProcessorPlugin {
  private static final String MODEL_FILENAME = "face_landmarker.task";
  private static FaceLandmarker landmarkerInstance = null;
  private static final Object LOCK = new Object();
  private long lastAnalyzedMs = 0L;

  public BiometricFrameProcessorPlugin(@NonNull VisionCameraProxy proxy, @Nullable Map<String, Object> options) {
    super();
  }

  public static void releaseLandmarker() {
    synchronized (LOCK) {
      if (landmarkerInstance != null) {
        landmarkerInstance.close();
        landmarkerInstance = null;
      }
    }
  }

  private FaceLandmarker getOrCreateLandmarker(Context ctx) {
    synchronized (LOCK) {
      if (landmarkerInstance != null) return landmarkerInstance;
      BaseOptions baseOptions = null;
      // 1. Prefer bundled APK asset (instant, zero network wait)
      try (java.io.InputStream assetCheck = ctx.getAssets().open(MODEL_FILENAME)) {
        if (assetCheck != null) {
          baseOptions = BaseOptions.builder()
              .setModelAssetPath(MODEL_FILENAME)
              .build();
        }
      } catch (Throwable ignored) {
        baseOptions = null;
      }

      // 2. Fallback to downloaded model in app internal filesDir via ByteBuffer
      if (baseOptions == null) {
        try {
          File modelFile = new File(ctx.getFilesDir(), MODEL_FILENAME);
          if (!modelFile.exists() || modelFile.length() < 10000L) {
            return null;
          }
          try (FileInputStream fis = new FileInputStream(modelFile);
               FileChannel channel = fis.getChannel()) {
            MappedByteBuffer buffer = channel.map(FileChannel.MapMode.READ_ONLY, 0, channel.size());
            baseOptions = BaseOptions.builder()
                .setModelAssetBuffer(buffer)
                .build();
          }
        } catch (Throwable t) {
          return null;
        }
      }

      try {
        FaceLandmarker.FaceLandmarkerOptions opts =
            FaceLandmarker.FaceLandmarkerOptions.builder()
                .setBaseOptions(baseOptions)
                .setRunningMode(RunningMode.IMAGE)
                .setNumFaces(2)
                .setOutputFaceBlendshapes(true)
                .setOutputFacialTransformationMatrixes(true)
                .build();
        landmarkerInstance = FaceLandmarker.createFromOptions(ctx, opts);
        return landmarkerInstance;
      } catch (Throwable t) {
        return null;
      }
    }
  }

  @Override
  public @Nullable Object callback(@NonNull Frame frame, @Nullable Map<String, Object> params) {
    long now = System.currentTimeMillis();
    if (now - lastAnalyzedMs < 90L) {
      return null;
    }
    lastAnalyzedMs = now;

    Map<String, Object> result = new HashMap<>();
    result.put("timestampMs", (double) now);

    Bitmap bitmap = null;
    try {
      Image mediaImage = frame.getImage();
      if (mediaImage == null) {
        result.put("faceCount", 0);
        result.put("framingStatus", "NO_FACE");
        return result;
      }

      bitmap = yuv420ToBitmap(mediaImage);
      if (bitmap == null) {
        result.put("faceCount", 0);
        result.put("framingStatus", "NO_FACE");
        return result;
      }

      // Compute lightweight optical anti-spoofing metrics on luminance
      double[] opticalMetrics = computeOpticalMetrics(bitmap);
      result.put("sharpnessScore", opticalMetrics[0]);
      result.put("lumaStd", opticalMetrics[1]);
      result.put("specularRatio", opticalMetrics[2]);

      Context ctx = BiometricModule.getAppContext();
      FaceLandmarker landmarker = ctx != null ? getOrCreateLandmarker(ctx) : null;

      if (landmarker == null) {
        result.put("modelReady", false);
        result.put("faceCount", 0);
        result.put("framingStatus", "MODEL_LOADING");
        return result;
      }

      result.put("modelReady", true);
      MPImage mpImage = new BitmapImageBuilder(bitmap).build();
      FaceLandmarkerResult mpResult = landmarker.detect(mpImage);

      int faceCount = mpResult.faceLandmarks().size();
      result.put("faceCount", faceCount);

      if (faceCount == 0) {
        result.put("framingStatus", "NO_FACE");
        return result;
      }
      if (faceCount > 1) {
        result.put("framingStatus", "MULTIPLE_FACES");
        return result;
      }

      List<NormalizedLandmark> landmarks = mpResult.faceLandmarks().get(0);
      result.put("landmarkCount", landmarks.size());

      float minX = 1f, minY = 1f, maxX = 0f, maxY = 0f;
      for (NormalizedLandmark lm : landmarks) {
        if (lm.x() < minX) minX = lm.x();
        if (lm.y() < minY) minY = lm.y();
        if (lm.x() > maxX) maxX = lm.x();
        if (lm.y() > maxY) maxY = lm.y();
      }

      float boxW = maxX - minX;
      float boxH = maxY - minY;
      float area = boxW * boxH;

      result.put("boxLeft", (double) minX);
      result.put("boxTop", (double) minY);
      result.put("boxRight", (double) maxX);
      result.put("boxBottom", (double) maxY);
      result.put("boxArea", (double) area);

      if (minX < 0.03f || maxX > 0.97f || minY < 0.03f || maxY > 0.97f) {
        result.put("framingStatus", "OUTSIDE_FRAME");
      } else if (area > 0.56f) {
        result.put("framingStatus", "TOO_CLOSE");
      } else if (area < 0.06f) {
        result.put("framingStatus", "TOO_FAR");
      } else {
        result.put("framingStatus", "ONE_FACE_OK");
      }

      // Track nose tip & chin for 3D motion / static spoof variance checks
      if (landmarks.size() > 152) {
        result.put("noseX", (double) landmarks.get(1).x());
        result.put("noseY", (double) landmarks.get(1).y());
        result.put("noseZ", (double) landmarks.get(1).z());
      }

      // Extract key blendshape scores out of 52 blendshapes
      double blinkLeft = 0.0;
      double blinkRight = 0.0;
      if (mpResult.faceBlendshapes().isPresent() && !mpResult.faceBlendshapes().get().isEmpty()) {
        List<Category> cats = mpResult.faceBlendshapes().get().get(0);
        result.put("blendshapeCount", cats.size());
        for (Category c : cats) {
          String name = c.categoryName();
          if ("eyeBlinkLeft".equals(name)) blinkLeft = c.score();
          else if ("eyeBlinkRight".equals(name)) blinkRight = c.score();
        }
      }
      result.put("eyeBlinkLeft", blinkLeft);
      result.put("eyeBlinkRight", blinkRight);

      // Extract head pose (yaw, pitch, roll in degrees) from 4x4 facial transformation matrix
      if (mpResult.facialTransformationMatrixes().isPresent()
          && !mpResult.facialTransformationMatrixes().get().isEmpty()) {
        float[] m = mpResult.facialTransformationMatrixes().get().get(0);
        if (m != null && m.length >= 16) {
          double yawRad = Math.atan2(-m[2], Math.sqrt(m[6] * m[6] + m[10] * m[10]));
          double pitchRad = Math.atan2(m[6], m[10]);
          double rollRad = Math.atan2(m[1], m[0]);
          result.put("yawDeg", Math.toDegrees(yawRad));
          result.put("pitchDeg", Math.toDegrees(pitchRad));
          result.put("rollDeg", Math.toDegrees(rollRad));
        }
      }

      return result;
    } catch (Throwable t) {
      result.put("faceCount", 0);
      result.put("framingStatus", "NO_FACE");
      return result;
    } finally {
      if (bitmap != null && !bitmap.isRecycled()) {
        bitmap.recycle();
      }
    }
  }

  private static Bitmap yuv420ToBitmap(Image image) {
    if (image == null || image.getFormat() != ImageFormat.YUV_420_888) return null;
    int width = image.getWidth();
    int height = image.getHeight();
    if (width <= 0 || height <= 0) return null;

    Image.Plane[] planes = image.getPlanes();
    if (planes == null || planes.length < 3) return null;

    ByteBuffer yBuf = planes[0].getBuffer();
    ByteBuffer uBuf = planes[1].getBuffer();
    ByteBuffer vBuf = planes[2].getBuffer();
    int yRowStride = planes[0].getRowStride();
    int yPixelStride = planes[0].getPixelStride();
    int uvRowStride = planes[1].getRowStride();
    int uvPixelStride = planes[1].getPixelStride();
    int vRowStride = planes[2].getRowStride();
    int vPixelStride = planes[2].getPixelStride();

    int step = (width >= 640 || height >= 640) ? 2 : 1;
    int outW = Math.max(1, width / step);
    int outH = Math.max(1, height / step);
    int[] argb = new int[outW * outH];

    int yCap = yBuf.limit();
    int uCap = uBuf.limit();
    int vCap = vBuf.limit();

    for (int j = 0; j < outH; j++) {
      int srcY = j * step;
      int yRowOffset = srcY * yRowStride;
      int uvRow = srcY >> 1;
      int uRowOffset = uvRow * uvRowStride;
      int vRowOffset = uvRow * vRowStride;

      for (int i = 0; i < outW; i++) {
        int srcX = i * step;
        int yIdx = yRowOffset + srcX * yPixelStride;
        int uvCol = srcX >> 1;
        int uIdx = uRowOffset + uvCol * uvPixelStride;
        int vIdx = vRowOffset + uvCol * vPixelStride;

        int y = (yIdx >= 0 && yIdx < yCap) ? (yBuf.get(yIdx) & 0xFF) : 0;
        int u = (uIdx >= 0 && uIdx < uCap) ? (uBuf.get(uIdx) & 0xFF) - 128 : 0;
        int v = (vIdx >= 0 && vIdx < vCap) ? (vBuf.get(vIdx) & 0xFF) - 128 : 0;

        int r = y + ((1436 * v) >> 10);
        int g = y - ((352 * u + 731 * v) >> 10);
        int b = y + ((1815 * u) >> 10);

        if (r < 0) r = 0; else if (r > 255) r = 255;
        if (g < 0) g = 0; else if (g > 255) g = 255;
        if (b < 0) b = 0; else if (b > 255) b = 255;

        argb[j * outW + i] = 0xFF000000 | (r << 16) | (g << 8) | b;
      }
    }

    Bitmap raw = Bitmap.createBitmap(argb, outW, outH, Bitmap.Config.ARGB_8888);
    Matrix matrix = new Matrix();
    matrix.postRotate(270);
    Bitmap rotated = Bitmap.createBitmap(raw, 0, 0, raw.getWidth(), raw.getHeight(), matrix, true);
    if (rotated != raw) raw.recycle();
    return rotated;
  }

  private static double[] computeOpticalMetrics(Bitmap bmp) {
    int w = bmp.getWidth();
    int h = bmp.getHeight();
    int stepX = Math.max(1, w / 32);
    int stepY = Math.max(1, h / 32);
    double sum = 0.0;
    double sqSum = 0.0;
    double edgeSum = 0.0;
    int specularCount = 0;
    int n = 0;

    for (int y = stepY; y < h - stepY; y += stepY) {
      for (int x = stepX; x < w - stepX; x += stepX) {
        int px = bmp.getPixel(x, y);
        double lum = (0.299 * ((px >> 16) & 0xff) + 0.587 * ((px >> 8) & 0xff) + 0.114 * (px & 0xff));
        int pxR = bmp.getPixel(x + stepX, y);
        double lumR = (0.299 * ((pxR >> 16) & 0xff) + 0.587 * ((pxR >> 8) & 0xff) + 0.114 * (pxR & 0xff));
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
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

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
    new Thread(() -> {
      try {
        // Fast path: if bundled inside APK assets, return immediately without network I/O
        try (InputStream assetStream = appContext.getAssets().open(filename)) {
          if (assetStream != null) {
            promise.resolve("asset://" + filename);
            return;
          }
        } catch (Exception ignored) {
          // Not bundled in assets, fall through to cached / download path
        }

        File dest = new File(appContext.getFilesDir(), filename);
        if (dest.exists() && dest.length() > 10000L) {
          promise.resolve(dest.getAbsolutePath());
          return;
        }
        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        conn.connect();
        if (conn.getResponseCode() < 200 || conn.getResponseCode() >= 300) {
          promise.reject("MODEL_DOWNLOAD_FAILED", "HTTP " + conn.getResponseCode());
          return;
        }
        File tmp = new File(appContext.getFilesDir(), filename + ".tmp");
        try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
          byte[] buf = new byte[8192];
          int read;
          while ((read = in.read(buf)) != -1) {
            out.write(buf, 0, read);
          }
        }
        if (!tmp.renameTo(dest)) {
          promise.reject("MODEL_RENAME_FAILED", "Could not finalize downloaded model.");
          return;
        }
        promise.resolve(dest.getAbsolutePath());
      } catch (Exception e) {
        promise.reject("MODEL_ERROR", e.getMessage());
      }
    }).start();
  }

  @ReactMethod
  public void releaseResources() {
    BiometricFrameProcessorPlugin.releaseLandmarker();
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
    if (!mod.modResults.contents.includes('com.google.mediapipe:tasks-vision')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    ${MEDIAPIPE_DEP}\n    ${CAMERA_CORE_DEP}`,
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

      // Bundle face_landmarker.task into android/app/src/main/assets so verification starts instantly
      const bundledModelSrc = path.join(
        mod.modRequest.projectRoot,
        'assets',
        'models',
        'face_landmarker.task',
      );
      if (fs.existsSync(bundledModelSrc)) {
        const assetsDir = path.join(
          mod.modRequest.platformProjectRoot,
          'app',
          'src',
          'main',
          'assets',
        );
        fs.mkdirSync(assetsDir, { recursive: true });
        fs.copyFileSync(bundledModelSrc, path.join(assetsDir, 'face_landmarker.task'));
      }

      const proguardPath = path.join(mod.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const existingProguard = fs.existsSync(proguardPath) ? fs.readFileSync(proguardPath, 'utf8') : '';
      if (!existingProguard.includes('com.google.mediapipe.proto')) {
        const rules = [
          '',
          '# MediaPipe / TFLite / VisionCamera keep rules for R8 release builds',
          '-dontwarn org.tensorflow.lite.gpu.**',
          '-dontwarn com.google.mediapipe.proto.**',
          '-keep class com.affordating.app.biometric.** { *; }',
          '-keep class com.google.mediapipe.** { *; }',
          '-keep class com.google.protobuf.** { *; }',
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
