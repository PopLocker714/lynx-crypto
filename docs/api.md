[English](./api.md) · [Русский](./api.ru.md)

# API and errors

`getRandomValues<T extends IntegerTypedArray>(array: T): T` accepts Int8/16/32Array,
Uint8/16/32Array, Uint8ClampedArray, BigInt64Array and BigUint64Array. It fills the
view's byte range and returns the same object. Zero bytes is a no-op. More than 65,536
bytes throws `QuotaExceededError`; non-integer views (including DataView and float
arrays from another realm) throw `TypeMismatchError`. Error names use DOMException
when available, otherwise an Error with the same name.

Native data must be a string containing exactly the requested number of decoded bytes.
Whitespace, URL-safe alphabet and omitted padding remain accepted. Invalid characters,
invalid padding, short data and extra bytes throw Error and zero the target view;
other bytes in the backing buffer are unchanged. Non-string responses throw TypeError
before mutation. A native exception propagates; no fallback random generator is used.

`randomUUID(): UUID` returns lowercase RFC 4122 version 4 with the RFC variant.
Malformed strings and non-string native results throw Error; objects are never coerced.
`UUID` retains the template-literal type `${string}-${string}-${string}-${string}-${string}`.

## SHA-256 and HMAC

The named `subtle` export provides the following asynchronous operations.

- `digest('SHA-256', data)` returns 32 bytes in a new `ArrayBuffer`.
- `importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, extractable, usages)`
  owns a copy of the non-empty raw key. Pass `sign`, `verify`, or both in `usages`.
- `sign('HMAC', key, data)` returns the 32-byte MAC.
- `verify('HMAC', key, signature, data)` returns `false` for a mismatched MAC.

Inputs accept `ArrayBuffer`, TypedArray and `DataView`, respecting each view's
byte range. Operations use the matching native build on BTS. Unsupported
algorithms or missing native methods reject with `NotSupportedError`. A key
without the required usage rejects with `InvalidAccessError`. Native failures
reject with `OperationError`. Key material stays in JS memory for the lifetime
of the key. The API covers the SHA-256 and HMAC operations above and exposes
`extractable` as key metadata.

`install(): void` adds missing `getRandomValues`, `randomUUID` and `subtle` to
`globalThis.crypto`. Existing functions and an existing `subtle` are preserved. An object that
cannot be extended can use the named `subtle` export.
Assignment failure throws with the original cause. Importing the module does not
mutate global state.

`setNativeModule(module: LynxCryptoNative | null): void` injects a native substitute;
`null` restores lookup. `LynxCryptoNative` exposes `randomBytesBase64(number): string`
and `randomUUID(): string`. Return values are still checked at runtime. Native lookup
requires BTS and both methods to be registered.

`createFakeCrypto(options?: FakeCryptoOptions): LynxCryptoNative` is available only from
`@lynx-lab/crypto/testing`. Options: `seed?: number`, `truncateTo?: number`, `fail?: boolean`,
`badUuid?: boolean`; each also accepts explicit undefined. The fake uses deterministic
xorshift32, can simulate short/failed reads and invalid UUIDs, and is never a CSPRNG.
