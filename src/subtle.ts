import { decodeBase64Into, decodedBase64Length, encodeBase64 } from './base64.js'
import { domError } from './errors.js'
import { type CryptoCallback, getNativeModule, type LynxCryptoNative } from './native.js'
import { typedArrayKind, typedArrayPrototype } from './view.js'

export type CryptoBufferSource = ArrayBuffer | ArrayBufferView<ArrayBuffer>
type Algorithm = string | { readonly name: string }
type HmacImport = { readonly name: string; readonly hash: Algorithm; readonly length?: number }
export type HmacUsage = 'sign' | 'verify'

export interface HmacKey {
    readonly type: 'secret'
    readonly extractable: boolean
    readonly algorithm: {
        readonly name: 'HMAC'
        readonly hash: { readonly name: 'SHA-256' }
        readonly length: number
    }
    readonly usages: readonly HmacUsage[]
}

const MAC_BYTES = 32
const BRIDGE_VERSION = 1
const keyMaterial = new WeakMap<HmacKey, string>()

function readBytes(input: CryptoBufferSource): Uint8Array<ArrayBuffer> {
    if (!ArrayBuffer.isView(input)) {
        const length: number = Reflect.get(ArrayBuffer.prototype, 'byteLength', input)
        return length === 0 ? new Uint8Array() : new Uint8Array(input, 0, length)
    }
    const prototype =
        typeof typedArrayKind?.call(input) === 'string' ? typedArrayPrototype : DataView.prototype
    const buffer: ArrayBuffer = Reflect.get(prototype, 'buffer', input)
    if (Reflect.get(ArrayBuffer.prototype, 'byteLength', buffer) === 0) return new Uint8Array()
    const offset: number = Reflect.get(prototype, 'byteOffset', input)
    const length: number = Reflect.get(prototype, 'byteLength', input)
    return new Uint8Array(buffer, offset, length)
}

function requireAlgorithm(algorithm: Algorithm, expected: 'SHA-256' | 'HMAC'): void {
    const name = typeof algorithm === 'string' ? algorithm : algorithm?.name
    if (typeof name !== 'string') throw new TypeError('Expected an algorithm name')
    if (name.toUpperCase() !== expected) {
        throw domError('NotSupportedError', `Only ${expected} is supported for this operation`)
    }
}

async function callNative<Args extends string[]>(
    select: (
        native: LynxCryptoNative
    ) => ((...args: [number, ...Args, CryptoCallback]) => unknown) | undefined,
    ...args: Args
): Promise<string> {
    const native = getNativeModule()
    const method = select(native)
    if (typeof method !== 'function') {
        throw domError(
            'NotSupportedError',
            'Subtle crypto requires the matching native Crypto module'
        )
    }
    let deliver: CryptoCallback = () => {}
    const pending = new Promise<string | undefined>((resolve) => {
        deliver = (raw) => resolve(typeof raw === 'string' ? raw : undefined)
    })
    let acknowledgement: unknown
    try {
        // Lynx logs a string in argument zero. Keep both keys and input bytes out of that slot.
        acknowledgement = method.call(native, BRIDGE_VERSION, ...args, deliver)
    } catch {
        // Bridge errors can include serialized secret arguments.
        throw domError('OperationError', 'Native crypto operation failed')
    }
    // A host can reject the call and report no callback.
    if (acknowledgement !== 'queued') {
        throw domError('OperationError', 'Native crypto operation was not queued')
    }
    const raw = await pending
    if (!raw) {
        throw domError('OperationError', 'Native crypto operation failed')
    }
    return raw
}

function decodeResult(encoded: string): ArrayBuffer {
    if (decodedBase64Length(encoded) !== MAC_BYTES) {
        throw domError('OperationError', 'Invalid native crypto response')
    }
    const result = new Uint8Array(MAC_BYTES)
    decodeBase64Into(encoded, result)
    return result.buffer
}

function requireKey(key: HmacKey, usage: HmacUsage): string {
    const material = keyMaterial.get(key)
    if (material === undefined || !key.usages.includes(usage)) {
        throw domError('InvalidAccessError', `An imported HMAC key with ${usage} usage is required`)
    }
    return material
}

async function digest(algorithm: Algorithm, data: CryptoBufferSource): Promise<ArrayBuffer> {
    requireAlgorithm(algorithm, 'SHA-256')
    return decodeResult(
        await callNative((native) => native.digestSha256Base64, encodeBase64(readBytes(data)))
    )
}

async function importKey(
    format: 'raw',
    keyData: CryptoBufferSource,
    algorithm: HmacImport,
    extractable: boolean,
    keyUsages: readonly HmacUsage[]
): Promise<HmacKey> {
    if (format !== 'raw')
        throw domError('NotSupportedError', 'Only raw HMAC key import is supported')
    requireAlgorithm(algorithm, 'HMAC')
    requireAlgorithm(algorithm.hash, 'SHA-256')
    const requestedUsages = Array.from(keyUsages)
    if (
        requestedUsages.length === 0 ||
        requestedUsages.some((usage) => usage !== 'sign' && usage !== 'verify')
    ) {
        throw domError('SyntaxError', 'HMAC key usages must include sign or verify only')
    }

    const bytes = readBytes(keyData).slice()
    const dataLength = bytes.byteLength * 8
    const requestedLength = algorithm.length
    if (requestedLength !== undefined && !Number.isFinite(requestedLength)) {
        throw new TypeError('Invalid HMAC key length')
    }
    const length = requestedLength === undefined ? dataLength : Math.trunc(requestedLength)
    if (length < 0 || length > 0xffffffff) {
        throw new TypeError('Invalid HMAC key length')
    }
    if (length === 0 || length <= dataLength - 8 || length > dataLength) {
        throw domError('DataError', 'HMAC key length does not match the raw key')
    }
    const unusedBits = dataLength - length
    if (unusedBits) {
        const last = bytes.length - 1
        bytes[last] = (bytes[last] ?? 0) & (0xff << unusedBits)
    }
    const key: HmacKey = Object.freeze({
        type: 'secret',
        extractable: Boolean(extractable),
        algorithm: Object.freeze({
            name: 'HMAC',
            hash: Object.freeze({ name: 'SHA-256' as const }),
            length,
        }),
        usages: Object.freeze(
            (['sign', 'verify'] as const).filter((usage) => requestedUsages.includes(usage))
        ),
    })
    keyMaterial.set(key, encodeBase64(bytes))
    return key
}

async function sign(
    algorithm: Algorithm,
    key: HmacKey,
    data: CryptoBufferSource
): Promise<ArrayBuffer> {
    requireAlgorithm(algorithm, 'HMAC')
    const material = requireKey(key, 'sign')
    return decodeResult(
        await callNative(
            (native) => native.signHmacSha256Base64,
            material,
            encodeBase64(readBytes(data))
        )
    )
}

async function verify(
    algorithm: Algorithm,
    key: HmacKey,
    signature: CryptoBufferSource,
    data: CryptoBufferSource
): Promise<boolean> {
    requireAlgorithm(algorithm, 'HMAC')
    const material = requireKey(key, 'verify')
    const result = await callNative(
        (native) => native.verifyHmacSha256Base64,
        material,
        encodeBase64(readBytes(signature)),
        encodeBase64(readBytes(data))
    )
    if (result !== '0' && result !== '1') {
        throw domError('OperationError', 'Invalid native crypto response')
    }
    return result === '1'
}

export const subtle = Object.freeze({ digest, importKey, sign, verify })
