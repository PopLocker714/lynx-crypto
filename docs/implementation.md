[English](./implementation.md) · [Русский](./implementation.ru.md)

# Implementation

The existing layout stays small: public TypeScript API → validated native bridge →
Kotlin/Objective-C implementation. RNG and UUID are synchronous on BTS. Android uses
SecureRandom and iOS uses SecRandomCopyBytes and NSUUID. The `subtle` calls pass a
byte snapshot to native background work with a callback. Android uses MessageDigest
and Mac. iOS uses CommonCrypto. Equal-length MAC comparison visits every byte
regardless of the first differing position.
The native call acknowledges queue acceptance synchronously. A rejected call
can fail the promise before callback delivery.

The native API puts a numeric protocol version before the Base64 arguments. Lynx
3.9.0 and 4.0.1 log a string in argument zero and send it to their bridge monitors.
Specialized bridge recording can still capture the complete call. Use synthetic
keys and messages when recording native calls.

String/base64 is the established bridge representation. Lynx copies ArrayBuffers across
the bridge; a TypedArray cannot be mutated in place by native code. The JS wrapper fills
the original view. Full-response validation precedes the existing bounded decoder, so
extra bytes or corrupt input cannot masquerade as a complete native read. This is
transport validation, not a cryptographic primitive.

On iOS SecRandomCopyBytes failure returns an empty string, which JS rejects. Android
provider failure may throw; native exception delivery depends on the host bridge, and
JS also rejects missing or malformed results. Forced native provider failure has not
been verified on a device. All specified WebCrypto argument errors originate in JS.

The Objective-C method names avoid ARC retained-return selector families (`new`, `copy`,
`init`, `alloc`, `mutableCopy`); Lynx invokes them reflectively without ownership transfer.
The LynxNativeModule marker immediately precedes the interface for CocoaPods autolink.
The fallback marker permits Lynx 3.x headers without rewriting the module in Swift.

Research references (reviewed for the pilot; no code copied in this migration):

- [react-native-get-random-values 1.11.0](https://github.com/LinusU/react-native-get-random-values/tree/94ece28d2d8516456d491a646dd896414c181c09): retain the small native-CSPRNG wrapper approach, not its React Native bridge.
- [Expo crypto 15.0.9 / SDK 54](https://github.com/expo/expo/tree/12d6ea8d413e5bc80e8808cca52f47b146d44a90/packages/expo-crypto): compare platform entropy APIs; do not copy Expo module lifecycle into Lynx.
