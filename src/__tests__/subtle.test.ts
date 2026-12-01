import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type HmacKey, install, type LynxCryptoNative, setNativeModule, subtle } from '../index.js'
import { createFakeCrypto } from '../testing/index.js'

const abc = new Uint8Array([0x61, 0x62, 0x63])
const abcDigest = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
const emptyDigest = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
const hmacKey = new Uint8Array(20).fill(0x0b)
const hmacData = new Uint8Array(Buffer.from('Hi There'))
const expectedMac = 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'
const hmac = { name: 'HMAC', hash: 'SHA-256' }

function backend(): LynxCryptoNative {
    const mac = (key: string, data: string) =>
        createHmac('sha256', Buffer.from(key, 'base64')).update(data, 'base64').digest()
    return {
        ...createFakeCrypto(),
        digestSha256Base64(version, data, callback) {
            expect(version).toBe(1)
            callback(createHash('sha256').update(data, 'base64').digest('base64'))
            return 'queued'
        },
        signHmacSha256Base64(version, key, data, callback) {
            expect(version).toBe(1)
            callback(mac(key, data).toString('base64'))
            return 'queued'
        },
        verifyHmacSha256Base64(version, key, signature, data, callback) {
            expect(version).toBe(1)
            const actual = Buffer.from(signature, 'base64')
            const expected = mac(key, data)
            callback(
                actual.length === expected.length && timingSafeEqual(actual, expected) ? '1' : '0'
            )
            return 'queued'
        },
    }
}

beforeEach(() => setNativeModule(backend()))
afterEach(() => {
    setNativeModule(null)
    vi.unstubAllGlobals()
})

describe('SHA-256', () => {
    it('uses the entire ArrayBuffer including the empty message', async () => {
        expect(Buffer.from(await subtle.digest('sha-256', abc.buffer)).toString('hex')).toBe(
            abcDigest
        )
        expect(
            Buffer.from(await subtle.digest({ name: 'SHA-256' }, new ArrayBuffer(0))).toString(
                'hex'
            )
        ).toBe(emptyDigest)
    })

    it('matches Web Crypto for a detached buffer and view', async () => {
        const bytes = abc.slice()
        const view = new DataView(bytes.buffer)
        structuredClone(bytes.buffer, { transfer: [bytes.buffer] })
        for (const input of [bytes.buffer, view]) {
            expect(Buffer.from(await subtle.digest('SHA-256', input)).toString('hex')).toBe(
                emptyDigest
            )
        }
    })

    it('hashes only the range of a typed view and DataView', async () => {
        const backing = new Uint8Array([0xff, ...abc, 0xee])
        const view = backing.subarray(1, 4)
        Object.defineProperty(view, 'byteOffset', { value: 0 })
        const data = new DataView(backing.buffer, 1, 3)
        for (const input of [view, data]) {
            expect(Buffer.from(await subtle.digest('SHA-256', input)).toString('hex')).toBe(
                abcDigest
            )
        }
    })

    it('rejects unsupported names, invalid arguments and malformed replies', async () => {
        await expect(subtle.digest('SHA-512', abc)).rejects.toMatchObject({
            name: 'NotSupportedError',
        })
        // @ts-expect-error Runtime callers can pass an invalid BufferSource.
        await expect(subtle.digest('SHA-256', 'abc')).rejects.toThrow(TypeError)
        setNativeModule({
            ...backend(),
            digestSha256Base64: (_version, _data, callback) => {
                callback('AAAA')
                return 'queued'
            },
        })
        await expect(subtle.digest('SHA-256', abc)).rejects.toMatchObject({
            name: 'OperationError',
        })
    })

    it('rejects native refusal even when a test bridge delivers a callback synchronously', async () => {
        const accepted = backend().digestSha256Base64
        for (const callbackDuringRefusal of [false, true]) {
            setNativeModule({
                ...backend(),
                digestSha256Base64(version, data, callback) {
                    if (callbackDuringRefusal) accepted?.(version, data, callback)
                    return undefined
                },
            })
            await expect(subtle.digest('SHA-256', abc)).rejects.toMatchObject({
                name: 'OperationError',
                message: 'Native crypto operation was not queued',
            })
        }
    })

    it('captures input before deferred completion and settles only once', async () => {
        setNativeModule({
            ...backend(),
            digestSha256Base64(version, encoded, callback) {
                expect(version).toBe(1)
                queueMicrotask(() => {
                    callback(createHash('sha256').update(encoded, 'base64').digest('base64'))
                    callback('')
                })
                return 'queued'
            },
        })
        const data = abc.slice()
        const result = subtle.digest('SHA-256', data)
        data.fill(99)
        expect(Buffer.from(await result).toString('hex')).toBe(abcDigest)
    })
})

describe('HMAC with SHA-256', () => {
    it('matches RFC 4231 case 1, rejects changes and key data is copied on import', async () => {
        const raw = hmacKey.slice()
        const key = await subtle.importKey('raw', raw, hmac, false, ['verify', 'sign', 'verify'])
        raw.fill(0)
        expect(key).toMatchObject({
            type: 'secret',
            extractable: false,
            usages: ['sign', 'verify'],
            algorithm: { name: 'HMAC', hash: { name: 'SHA-256' }, length: 160 },
        })
        const mac = await subtle.sign('hmac', key, hmacData)
        expect(Buffer.from(mac).toString('hex')).toBe(expectedMac)
        await expect(subtle.verify('HMAC', key, mac, hmacData)).resolves.toBe(true)
        await expect(subtle.verify('HMAC', key, mac, abc)).resolves.toBe(false)
        await expect(subtle.verify('HMAC', key, mac.slice(0, 31), hmacData)).resolves.toBe(false)
        new Uint8Array(mac)[31] = 0xff
        await expect(subtle.verify('HMAC', key, mac, hmacData)).resolves.toBe(false)
    })

    it('invalidates forged or wrong-usage keys', async () => {
        const key = await subtle.importKey('raw', hmacKey, hmac, false, ['sign'])
        const forged: HmacKey = { ...key }
        await expect(subtle.sign('HMAC', forged, abc)).rejects.toMatchObject({
            name: 'InvalidAccessError',
        })
        await expect(subtle.verify('HMAC', key, abc, abc)).rejects.toMatchObject({
            name: 'InvalidAccessError',
        })
        expect(Object.isFrozen(key.usages)).toBe(true)
    })

    it('validates usages and key length and masks unused bits of the final byte', async () => {
        const bytes = new Uint8Array([1, 2, 3])
        await expect(subtle.importKey('raw', bytes, hmac, true, [])).rejects.toMatchObject({
            name: 'SyntaxError',
        })
        await expect(
            subtle.importKey('raw', bytes, { ...hmac, length: 16 }, true, ['sign'])
        ).rejects.toMatchObject({ name: 'DataError' })
        const key = await subtle.importKey('raw', bytes, { ...hmac, length: 18 }, true, ['sign'])
        expect(key.algorithm.length).toBe(18)
        const fractional = await subtle.importKey('raw', bytes, { ...hmac, length: 24.9 }, true, [
            'sign',
        ])
        expect(fractional.algorithm.length).toBe(24)
        const mac = await subtle.sign('HMAC', key, new ArrayBuffer(0))
        expect(Buffer.from(mac).toString('base64')).toBe(
            'GF+mIBBzSEtlR/XJkCSQji7t//igfxlkp3JbO2ZivRs='
        )
    })

    it('redacts native errors and reports a missing native method', async () => {
        const key = await subtle.importKey('raw', hmacKey, hmac, false, ['sign'])
        setNativeModule({
            ...backend(),
            signHmacSha256Base64() {
                throw new Error('test-only secret')
            },
        })
        await expect(subtle.sign('HMAC', key, abc)).rejects.toMatchObject({
            name: 'OperationError',
            message: 'Native crypto operation failed',
        })
        setNativeModule(createFakeCrypto())
        await expect(subtle.sign('HMAC', key, abc)).rejects.toMatchObject({
            name: 'NotSupportedError',
        })
    })
})

it('installs subtle on request while preserving an existing native implementation', () => {
    vi.stubGlobal('crypto', {})
    install()
    expect(globalThis.crypto.subtle).toBe(subtle)
    const existing = { digest: vi.fn() }
    vi.stubGlobal('crypto', { subtle: existing })
    install()
    expect(globalThis.crypto.subtle).toBe(existing)
    const frozen = Object.freeze({ getRandomValues: vi.fn(), randomUUID: vi.fn() })
    vi.stubGlobal('crypto', frozen)
    expect(install).not.toThrow()
    expect(globalThis.crypto).toBe(frozen)
})
