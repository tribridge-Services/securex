package com.ashrafabdalla.securex

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.view.WindowManager
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.*
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.spec.MGF1ParameterSpec
import java.security.spec.X509EncodedKeySpec
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource

/**
 * Native bridge. Private keys never leave the Android Keystore and file keys never reach JavaScript:
 * encrypt/wrap, unwrap/decrypt and re-wrap all happen here.
 */
class SecureXModule(private val rc: ReactApplicationContext) : ReactContextBaseJavaModule(rc) {
  private val pool = Executors.newFixedThreadPool(3)
  private var pickP: Promise? = null
  private var captureCb: Any? = null

  private val listener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity?, requestCode: Int, resultCode: Int, data: Intent?) {
      if (requestCode != 4711) return
      val p = pickP ?: return
      pickP = null
      val uri = data?.data
      if (resultCode != Activity.RESULT_OK || uri == null) { p.resolve(null); return }
      pool.execute { try { p.resolve(describe(uri)) } catch (e: Throwable) { p.reject("E_PICK", e.message) } }
    }
  }

  init { rc.addActivityEventListener(listener) }

  override fun getName() = "SecureX"
  override fun getConstants(): MutableMap<String, Any> = hashMapOf<String, Any>("cacheDir" to rc.cacheDir.absolutePath)

  private fun <T> async(p: Promise, f: () -> T) {
    pool.execute { try { p.resolve(f()) } catch (e: Throwable) { p.reject("E_SECUREX", e.message ?: e.javaClass.simpleName) } }
  }

  // ---------- file picking ----------
  private fun sniff(b: ByteArray, n: Int): String? {
    fun at(i: Int, s: String) = n >= i + s.length && s.indices.all { b[i + it] == s[it].code.toByte() }
    return when {
      n >= 3 && b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte() && b[2] == 0xFF.toByte() -> "image/jpeg"
      n >= 8 && b[0] == 0x89.toByte() && at(1, "PNG") -> "image/png"
      at(0, "RIFF") && at(8, "WEBP") -> "image/webp"
      at(0, "%PDF") -> "application/pdf"
      at(4, "ftyp") -> if (at(8, "qt")) "video/quicktime" else "video/mp4"
      else -> null
    }
  }

  private fun describe(uri: Uri): WritableMap {
    val cr = rc.contentResolver
    var name = "file"
    var size = 0L
    cr.query(uri, null, null, null, null)?.use { c ->
      if (c.moveToFirst()) {
        val ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (ni >= 0) name = c.getString(ni) ?: "file"
        val si = c.getColumnIndex(OpenableColumns.SIZE)
        if (si >= 0 && !c.isNull(si)) size = c.getLong(si)
      }
    }
    val head = ByteArray(16)
    val n = maxOf(0, cr.openInputStream(uri)?.use { it.read(head) } ?: 0)
    val m = Arguments.createMap()
    m.putString("uri", uri.toString())
    m.putString("name", name)
    m.putDouble("size", size.toDouble())
    m.putString("mime", cr.getType(uri) ?: "")
    m.putString("sniffed", sniff(head, n))
    return m
  }

  @ReactMethod fun pickFile(kind: String, p: Promise) {
    val act = rc.currentActivity ?: return p.reject("E_NOACT", "No activity")
    pickP = p
    val types = if (kind == "image") arrayOf("image/jpeg", "image/png", "image/webp")
    else arrayOf("image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "application/pdf")
    val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
      putExtra(Intent.EXTRA_MIME_TYPES, types)
    }
    act.startActivityForResult(i, 4711)
  }

  // ---------- device key (Android Keystore, RSA-2048 OAEP) ----------
  private val alias = "securex_device_v1"
  private fun ks(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
  private fun oaep() = OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT)
  private fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.NO_WRAP)

  private fun devicePublic(): String {
    val k = ks()
    if (!k.containsAlias(alias)) {
      val g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore")
      g.initialize(
        KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
          .setKeySize(2048)
          .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA1)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
          .build()
      )
      g.generateKeyPair()
    }
    return b64(k.getCertificate(alias).publicKey.encoded)
  }

  private fun wrap(pubB64: String, key: ByteArray): String {
    val pub = KeyFactory.getInstance("RSA").generatePublic(X509EncodedKeySpec(Base64.decode(pubB64, Base64.NO_WRAP)))
    val c = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding")
    c.init(Cipher.ENCRYPT_MODE, pub, oaep())
    return b64(c.doFinal(key))
  }

  private fun unwrap(w: String): ByteArray {
    val priv = ks().getKey(alias, null) as PrivateKey
    val c = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding")
    c.init(Cipher.DECRYPT_MODE, priv, oaep())
    return c.doFinal(Base64.decode(w, Base64.NO_WRAP))
  }

  @ReactMethod fun ensureDeviceKey(p: Promise) = async(p) { devicePublic() }

  /** 256 random bits (base64url, 43 chars). Used as this phone's device ID for the one-device-per-share rule. */
  @ReactMethod fun randomId(p: Promise) = async(p) {
    Base64.encodeToString(Sx.newKey(), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
  }

  @ReactMethod fun rewrap(wrapped: String, newPub: String, p: Promise) = async(p) {
    val k = unwrap(wrapped)
    try { wrap(newPub, k) } finally { k.fill(0) }
  }

  // ---------- encrypt / decrypt ----------
  /** pubs[0] is this device's own key; "" entries mean "recipient has no key yet". Returns wrapped keys in the same order. */
  @ReactMethod fun encryptAndWrap(uri: String, out: String, pubs: ReadableArray, withKey: Boolean, p: Promise) = async(p) {
    val key = Sx.newKey()
    try {
      val f = File(out)
      val input = rc.contentResolver.openInputStream(Uri.parse(uri)) ?: throw IOException("cannot_open")
      val sha = input.use { i -> BufferedOutputStream(FileOutputStream(f)).use { o -> Sx.encrypt(i, o, key) } }
      val w = Arguments.createArray()
      for (k in 0 until pubs.size()) {
        val pk = pubs.getString(k)
        w.pushString(if (pk.isNullOrEmpty()) "" else wrap(pk, key))
      }
      val m = Arguments.createMap()
      m.putString("sha256", sha)
      m.putDouble("size", f.length().toDouble())
      m.putArray("wrapped", w)
      if (withKey) m.putString("key", Base64.encodeToString(key, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING))
      m
    } finally { key.fill(0) }
  }

  /** Browser-delivery links only: returns the file key (base64url) so it can ride in the link fragment. */
  @ReactMethod fun exportKey(wrapped: String, p: Promise) = async(p) {
    val k = unwrap(wrapped)
    try { Base64.encodeToString(k, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING) } finally { k.fill(0) }
  }

  @ReactMethod fun decryptWrapped(inPath: String, wrapped: String, outPath: String, p: Promise) = async(p) {
    val key = unwrap(wrapped)
    try {
      FileInputStream(inPath).buffered().use { i -> FileOutputStream(outPath).buffered().use { o -> Sx.decrypt(i, o, key) } }
    } catch (e: Throwable) {
      File(outPath).delete()
      throw e
    } finally { key.fill(0) }
    null
  }

  // ---------- network + files ----------
  @ReactMethod fun upload(path: String, url: String, contentType: String, p: Promise) = async(p) {
    val f = File(path)
    val c = URL(url).openConnection() as HttpURLConnection
    c.requestMethod = "PUT"; c.doOutput = true; c.connectTimeout = 20000; c.readTimeout = 120000
    c.setFixedLengthStreamingMode(f.length())
    c.setRequestProperty("Content-Type", contentType)
    c.setRequestProperty("Cache-Control", "max-age=3600")
    FileInputStream(f).use { i -> c.outputStream.use { o -> i.copyTo(o, 64 * 1024) } }
    val code = c.responseCode
    c.disconnect()
    if (code !in 200..299) throw IOException("upload_failed_$code")
    null
  }

  @ReactMethod fun download(url: String, out: String, p: Promise) = async(p) {
    val c = URL(url).openConnection() as HttpURLConnection
    c.connectTimeout = 20000; c.readTimeout = 120000
    if (c.responseCode !in 200..299) { val code = c.responseCode; c.disconnect(); throw IOException("download_failed_$code") }
    c.inputStream.use { i -> FileOutputStream(out).use { o -> i.copyTo(o, 64 * 1024) } }
    c.disconnect()
    null
  }

  @ReactMethod fun copyUri(uri: String, out: String, p: Promise) = async(p) {
    (rc.contentResolver.openInputStream(Uri.parse(uri)) ?: throw IOException("cannot_open")).use { i ->
      FileOutputStream(out).use { o -> i.copyTo(o, 64 * 1024) }
    }
    null
  }

  @ReactMethod fun deleteFile(path: String, p: Promise) = async(p) { File(path).delete(); null }

  @ReactMethod fun purgeCache(p: Promise) = async(p) {
    rc.cacheDir.listFiles()?.filter { it.name.startsWith("sx_") }?.forEach { it.delete() }
    null
  }

  // ---------- PDF (Android PdfRenderer) ----------
  @ReactMethod fun pdfPageCount(path: String, p: Promise) = async(p) {
    val fd = ParcelFileDescriptor.open(File(path), ParcelFileDescriptor.MODE_READ_ONLY)
    val r = PdfRenderer(fd)
    try { r.pageCount } finally { r.close(); fd.close() }
  }

  @ReactMethod fun pdfRenderPage(path: String, index: Int, width: Int, out: String, p: Promise) = async(p) {
    val fd = ParcelFileDescriptor.open(File(path), ParcelFileDescriptor.MODE_READ_ONLY)
    val r = PdfRenderer(fd)
    try {
      val pg = r.openPage(index)
      try {
        val h = (width.toFloat() * pg.height / pg.width).toInt().coerceAtLeast(1)
        val bmp = Bitmap.createBitmap(width, h, Bitmap.Config.ARGB_8888)
        bmp.eraseColor(Color.WHITE)
        pg.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bmp.recycle()
      } finally { pg.close() }
    } finally { r.close(); fd.close() }
    out
  }

  // ---------- screen capture protection ----------
  @ReactMethod fun setSecure(on: Boolean) {
    UiThreadUtil.runOnUiThread {
      rc.currentActivity?.window?.let {
        if (on) it.addFlags(WindowManager.LayoutParams.FLAG_SECURE) else it.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
    }
  }

  @ReactMethod fun startCaptureWatch() {
    if (Build.VERSION.SDK_INT < 34) return
    UiThreadUtil.runOnUiThread {
      val act = rc.currentActivity ?: return@runOnUiThread
      if (captureCb != null) return@runOnUiThread
      val cb = Activity.ScreenCaptureCallback {
        rc.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("sxCapture", null)
      }
      captureCb = cb
      act.registerScreenCaptureCallback(act.mainExecutor, cb)
    }
  }

  @ReactMethod fun stopCaptureWatch() {
    if (Build.VERSION.SDK_INT < 34) return
    UiThreadUtil.runOnUiThread {
      val cb = captureCb as? Activity.ScreenCaptureCallback ?: return@runOnUiThread
      rc.currentActivity?.unregisterScreenCaptureCallback(cb)
      captureCb = null
    }
  }

  @ReactMethod fun addListener(name: String) {}
  @ReactMethod fun removeListeners(count: Int) {}

  // ---------- Keystore-encrypted key/value store (auth session, theme) ----------
  private fun prefs() = rc.getSharedPreferences("sx_store", Context.MODE_PRIVATE)
  private fun storeKey(): SecretKey {
    val k = ks()
    if (!k.containsAlias("securex_store_v1")) {
      val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
      g.init(
        KeyGenParameterSpec.Builder("securex_store_v1", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .setKeySize(256).build()
      )
      g.generateKey()
    }
    return k.getKey("securex_store_v1", null) as SecretKey
  }

  @ReactMethod fun storeSet(key: String, value: String, p: Promise) = async(p) {
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(Cipher.ENCRYPT_MODE, storeKey())
    val ct = c.doFinal(value.toByteArray(Charsets.UTF_8))
    prefs().edit().putString(key, b64(c.iv + ct)).apply()
    null
  }

  @ReactMethod fun storeGet(key: String, p: Promise) = async(p) {
    val s = prefs().getString(key, null)
    if (s == null) null else try {
      val raw = Base64.decode(s, Base64.NO_WRAP)
      val c = Cipher.getInstance("AES/GCM/NoPadding")
      c.init(Cipher.DECRYPT_MODE, storeKey(), GCMParameterSpec(128, raw, 0, 12))
      String(c.doFinal(raw, 12, raw.size - 12), Charsets.UTF_8)
    } catch (e: Exception) { null }
  }

  @ReactMethod fun storeRemove(key: String, p: Promise) = async(p) { prefs().edit().remove(key).apply(); null }
}
