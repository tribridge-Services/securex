package com.ashrafabdalla.securex

import java.io.*
import java.security.DigestOutputStream
import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * SECUREX file format "SX1": 'S','X',0x01, 8-byte random nonce prefix, then 1 MiB chunks.
 * Each chunk is AES-256-GCM with nonce = prefix || counter(4 bytes) and AAD = 0x01 for the final chunk, else 0x00.
 * A tampered, reordered or truncated file fails authentication.
 */
object Sx {
  const val CHUNK = 1 shl 20
  private val rnd = SecureRandom()

  fun newKey(): ByteArray = ByteArray(32).also { rnd.nextBytes(it) }

  private fun nonce(prefix: ByteArray, i: Int) =
    prefix + byteArrayOf((i ushr 24).toByte(), (i ushr 16).toByte(), (i ushr 8).toByte(), i.toByte())

  private fun cipher(mode: Int, key: ByteArray, n: ByteArray, fin: Boolean): Cipher {
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, n))
    c.updateAAD(byteArrayOf(if (fin) 1 else 0))
    return c
  }

  private fun readFull(inp: InputStream, n: Int): ByteArray {
    val b = ByteArray(n)
    var off = 0
    while (off < n) {
      val r = inp.read(b, off, n - off)
      if (r < 0) break
      off += r
    }
    return if (off == n) b else b.copyOf(off)
  }

  /** Returns the SHA-256 (hex) of everything written, i.e. of the ciphertext file. */
  fun encrypt(inp: InputStream, out: OutputStream, key: ByteArray): String {
    val md = MessageDigest.getInstance("SHA-256")
    val w = DigestOutputStream(out, md)
    val prefix = ByteArray(8).also { rnd.nextBytes(it) }
    w.write(byteArrayOf('S'.code.toByte(), 'X'.code.toByte(), 1))
    w.write(prefix)
    var cur = readFull(inp, CHUNK)
    if (cur.isEmpty()) throw IOException("empty_file")
    var i = 0
    while (true) {
      val next = if (cur.size == CHUNK) readFull(inp, CHUNK) else ByteArray(0)
      val fin = next.isEmpty()
      w.write(cipher(Cipher.ENCRYPT_MODE, key, nonce(prefix, i), fin).doFinal(cur))
      if (fin) break
      cur = next
      i++
    }
    w.flush()
    return md.digest().joinToString("") { "%02x".format(it) }
  }

  fun decrypt(inp: InputStream, out: OutputStream, key: ByteArray) {
    val h = readFull(inp, 11)
    if (h.size != 11 || h[0] != 'S'.code.toByte() || h[1] != 'X'.code.toByte() || h[2] != 1.toByte()) throw IOException("bad_format")
    val prefix = h.copyOfRange(3, 11)
    val sz = CHUNK + 16
    var cur = readFull(inp, sz)
    if (cur.isEmpty()) throw IOException("truncated")
    var i = 0
    while (true) {
      val next = if (cur.size == sz) readFull(inp, sz) else ByteArray(0)
      val fin = next.isEmpty()
      val pt = try {
        cipher(Cipher.DECRYPT_MODE, key, nonce(prefix, i), fin).doFinal(cur)
      } catch (e: GeneralSecurityException) {
        throw IOException("tampered")
      }
      out.write(pt)
      if (fin) break
      cur = next
      i++
    }
    out.flush()
  }
}
