package dev.lynxlab.crypto

import android.content.Context
import android.util.Base64
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.jsbridge.LynxNativeModule
import com.lynx.react.bridge.Callback
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** Потолок WebCrypto на один вызов getRandomValues(). */
private const val MAX_BYTES = 65536
private const val SUBTLE_BRIDGE_VERSION = 1

/**
 * Android-половина `@lynx-lab/crypto`.
 *
 * Все ошибки спецификации (QuotaExceededError,
 * TypeMismatchError) поднимаются в TypeScript. Ошибка SecureRandom может
 * бросить; JS не считает отсутствующий или некорректный ответ успехом.
 * Судьба броска
 * через мост Lynx не подтверждена ни на одной платформе, а WebCrypto и так
 * относит эти ошибки к JS-слою. Контракт натива один: вернуть ровно
 * byteLength байт CSPRNG в base64 либо пустую строку. TS считает короткое
 * чтение жёстким отказом.
 *
 * Если сборка хоста не запускает процессор аннотаций, регистрировать вручную:
 *
 *     LynxEnv.inst().registerModule("LynxCryptoModule", LynxCryptoModule::class.java)
 */
@LynxNativeModule(name = "LynxCryptoModule")
class LynxCryptoModule(
    context: Context,
) : LynxModule(context) {
    // SecureRandom потокобезопасен и самозасевается. Держим на экземпляр
    // модуля, а не на вызов: дорогая часть это конструирование.
    private val rng = SecureRandom()

    companion object {
        private val worker =
            ThreadPoolExecutor(
                1,
                1,
                30L,
                TimeUnit.SECONDS,
                LinkedBlockingQueue<Runnable>(),
            ).apply { allowCoreThreadTimeOut(true) }
    }

    /**
     * Возврат 'T' (String), параметр 'i' (int). Оба из
     * LynxMethodWrapper.commonTypeToChar, проверено на теге 4.0.1.
     */
    @LynxMethod
    fun randomBytesBase64(byteLength: Int): String {
        if (byteLength <= 0 || byteLength > MAX_BYTES) return ""
        val out = ByteArray(byteLength)
        rng.nextBytes(out)
        return Base64.encodeToString(out, Base64.NO_WRAP)
    }

    /** Возврат 'T'. java.util.UUID.toString() уже lowercase v4. */
    @LynxMethod
    fun randomUUID(): String = UUID.randomUUID().toString()

    @LynxMethod
    fun digestSha256Base64(
        version: Int,
        data: String,
        callback: Callback,
    ) = submit(version, callback) {
        val digest =
            MessageDigest
                .getInstance(
                    "SHA-256",
                ).digest(Base64.decode(data, Base64.NO_WRAP))
        Base64.encodeToString(digest, Base64.NO_WRAP)
    }

    @LynxMethod
    fun signHmacSha256Base64(
        version: Int,
        key: String,
        data: String,
        callback: Callback,
    ) = submit(version, callback) {
        Base64.encodeToString(hmacSha256(key, data), Base64.NO_WRAP)
    }

    @LynxMethod
    fun verifyHmacSha256Base64(
        version: Int,
        key: String,
        signature: String,
        data: String,
        callback: Callback,
    ) = submit(version, callback) {
        val actual = Base64.decode(signature, Base64.NO_WRAP)
        val expected = hmacSha256(key, data)
        if (actual.size != expected.size) return@submit "0"

        // Accumulate all differences for equal-length signatures.
        var difference = 0
        for (index in expected.indices) {
            difference = difference or (actual[index].toInt() xor expected[index].toInt())
        }
        if (difference == 0) "1" else "0"
    }

    private fun hmacSha256(
        key: String,
        data: String,
    ): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(Base64.decode(key, Base64.NO_WRAP), "HmacSHA256"))
        return mac.doFinal(Base64.decode(data, Base64.NO_WRAP))
    }

    private fun submit(
        version: Int,
        callback: Callback,
        operation: () -> String,
    ): String {
        if (version != SUBTLE_BRIDGE_VERSION) return ""
        worker.execute {
            val result =
                try {
                    operation()
                } catch (_: Exception) {
                    ""
                }
            // Delivery is outside the operation catch, so a failed callback isn't retried.
            callback.invoke(result)
        }
        return "queued"
    }
}
