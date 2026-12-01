#import "LynxCryptoModule.h"
#import <CommonCrypto/CommonDigest.h>
#import <CommonCrypto/CommonHMAC.h>
#import <Security/Security.h>

static const NSInteger SubtleBridgeVersion = 1;

static NSData *HmacSHA256(NSString *encodedKey, NSString *encodedData) {
    NSData *key = [[NSData alloc] initWithBase64EncodedString:encodedKey options:0];
    NSData *data = [[NSData alloc] initWithBase64EncodedString:encodedData options:0];
    if (key.length == 0 || data == nil) {
        return nil;
    }
    uint8_t mac[CC_SHA256_DIGEST_LENGTH];
    CCHmac(kCCHmacAlgSHA256, key.bytes, key.length, data.bytes, data.length, mac);
    return [NSData dataWithBytes:mac length:sizeof(mac)];
}

@implementation LynxCryptoModule

// `name` и `methodLookup` это классовые свойства протокола LynxModule.
// Строки подписи на iOS не существует вовсе: диспетчеризация это чистая
// рефлексия NSMethodSignature по этим селекторам.
+ (NSString *)name {
    return @"LynxCryptoModule";
}

+ (NSDictionary<NSString *, NSString *> *)methodLookup {
    return @{
        @"randomBytesBase64" : NSStringFromSelector(@selector(randomBytesBase64:)),
        @"randomUUID" : NSStringFromSelector(@selector(randomUUID)),
        @"digestSha256Base64" : NSStringFromSelector(@selector(digestSha256Base64:data:callback:)),
        @"signHmacSha256Base64" :
            NSStringFromSelector(@selector(signHmacSha256Base64:key:data:callback:)),
        @"verifyHmacSha256Base64" :
            NSStringFromSelector(@selector(verifyHmacSha256Base64:key:signature:data:callback:)),
    };
}

// Lynx пробует оба инициализатора; в протоколе они @optional.
- (instancetype)init {
    return [super init];
}

- (instancetype)initWithParam:(id)param {
    (void)param;
    return [self init];
}

/**
 * Параметр NSInteger, возврат NSString (_C_ID).
 *
 * Ни одно имя метода не использует ARC selector family (new/copy/init/
 * alloc/mutableCopy). PerformMethodInvocation делает
 * `[inv getReturnValue:&rawResult]` и затем `(__bridge id)` без передачи
 * владения, поэтому +1 возврат утёк бы или пере-освободился.
 */
- (NSString *)randomBytesBase64:(NSInteger)byteLength {
    if (byteLength <= 0 || byteLength > 65536) {
        return @"";
    }
    NSMutableData *data = [NSMutableData dataWithLength:(NSUInteger)byteLength];
    if (data == nil) {
        return @"";
    }
    int status = SecRandomCopyBytes(kSecRandomDefault, (size_t)byteLength, data.mutableBytes);
    if (status != errSecSuccess) {
        // Никогда не отдаём частично заполненный буфер. TS считает "" жёстким
        // отказом и бросает.
        return @"";
    }
    return [data base64EncodedStringWithOptions:0];
}

- (NSString *)randomUUID {
    // Foundation возвращает UPPERCASE, а спецификация требует lowercase.
    return [[[NSUUID UUID] UUIDString] lowercaseString];
}

- (NSString *)digestSha256Base64:(NSInteger)version
                            data:(NSString *)encodedData
                        callback:(LynxCallbackBlock)callback {
    if (version != SubtleBridgeVersion) {
        return @"";
    }
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSData *data = [[NSData alloc] initWithBase64EncodedString:encodedData options:0];
        if (data == nil || data.length > UINT32_MAX) {
            callback(@"");
            return;
        }
        uint8_t digest[CC_SHA256_DIGEST_LENGTH];
        CC_SHA256(data.bytes, (CC_LONG)data.length, digest);
        callback([[NSData dataWithBytes:digest
                                 length:sizeof(digest)] base64EncodedStringWithOptions:0]);
    });
    return @"queued";
}

- (NSString *)signHmacSha256Base64:(NSInteger)version
                               key:(NSString *)encodedKey
                              data:(NSString *)encodedData
                          callback:(LynxCallbackBlock)callback {
    if (version != SubtleBridgeVersion) {
        return @"";
    }
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSData *mac = HmacSHA256(encodedKey, encodedData);
        callback([mac base64EncodedStringWithOptions:0] ?: @"");
    });
    return @"queued";
}

- (NSString *)verifyHmacSha256Base64:(NSInteger)version
                                 key:(NSString *)encodedKey
                           signature:(NSString *)encodedSignature
                                data:(NSString *)encodedData
                            callback:(LynxCallbackBlock)callback {
    if (version != SubtleBridgeVersion) {
        return @"";
    }
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSData *signature = [[NSData alloc] initWithBase64EncodedString:encodedSignature options:0];
        NSData *expected = HmacSHA256(encodedKey, encodedData);
        if (signature == nil || expected == nil) {
            callback(@"");
            return;
        }
        if (signature.length != expected.length) {
            callback(@"0");
            return;
        }

        // Keep every byte comparison, independently of where the signature differs.
        const uint8_t *actualBytes = signature.bytes;
        const uint8_t *expectedBytes = expected.bytes;
        volatile uint8_t difference = 0;
        for (NSUInteger index = 0; index < expected.length; index++) {
            difference |= actualBytes[index] ^ expectedBytes[index];
        }
        callback(difference == 0 ? @"1" : @"0");
    });
    return @"queued";
}

@end
