[English](./api.md) · [Русский](./api.ru.md)

# API и ошибки

`getRandomValues<T extends IntegerTypedArray>(array: T): T` принимает Int8/16/32Array,
Uint8/16/32Array, Uint8ClampedArray, BigInt64Array и BigUint64Array. Заполняет диапазон
байтов view и возвращает тот же объект. Нулевая длина — no-op. Свыше 65 536 байт —
`QuotaExceededError`; нецелочисленные view (включая DataView и float-массивы из другого
realm) — `TypeMismatchError`. Используется DOMException, когда доступен, иначе Error
с тем же именем.

Native-данные должны быть строкой с ровно запрошенным числом декодированных байтов.
Whitespace, URL-safe алфавит и отсутствие padding остаются допустимыми. Недопустимые
символы, padding, короткие и избыточные данные вызывают Error и обнуляют целевой view;
остальные байты исходного буфера не меняются. Нестроковые ответы вызывают TypeError
до изменения массива. Native exception распространяется; запасного генератора нет.

`randomUUID(): UUID` возвращает RFC 4122 version 4 с RFC variant в нижнем регистре.
Некорректные строки и нестроковые native-ответы вызывают Error; объекты не приводятся
к строке. `UUID` сохраняет template-literal тип `${string}-${string}-${string}-${string}-${string}`.

## SHA-256 и HMAC

Именованный экспорт `subtle` предоставляет следующие асинхронные операции.

- `digest('SHA-256', data)` возвращает 32 байта в новом `ArrayBuffer`.
- `importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, extractable, usages)`
  копирует непустой сырой ключ. `usages` содержит `sign`, `verify` или оба значения.
- `sign('HMAC', key, data)` возвращает 32-байтовый MAC.
- `verify('HMAC', key, signature, data)` возвращает `false` при несовпадении подписи.

Вход принимает `ArrayBuffer`, TypedArray и `DataView` с учётом их смещений.
Для криптографических вызовов нужен BTS и нативный модуль этой версии.
Неподдерживаемые алгоритмы или отсутствующий новый метод дают `NotSupportedError`,
ключ без нужного usage даёт `InvalidAccessError`, сбой нативной операции
даёт `OperationError`. Материал ключа хранится в памяти JS на время жизни
ключа. API поддерживает только указанные операции SHA-256 и HMAC, включая
метаданные `extractable`.

`install(): void` добавляет недостающие `getRandomValues`, `randomUUID` и
`subtle` в `globalThis.crypto`. Уже установленные методы и реализация
`subtle` сохраняются. Если объект нельзя расширить, используйте
именованный экспорт `subtle`. Ошибка присваивания передаётся с исходной причиной.
Импорт пакета сам глобал не устанавливает.

`setNativeModule(module: LynxCryptoNative | null): void` подставляет native-замену;
`null` возвращает поиск. `LynxCryptoNative` содержит `randomBytesBase64(number): string`
и `randomUUID(): string`. Результаты проверяются и в runtime. Для поиска native нужны
BTS и регистрация обоих методов.

`createFakeCrypto(options?: FakeCryptoOptions): LynxCryptoNative` доступен только через
`@lynx-lab/crypto/testing`. Опции: `seed?: number`, `truncateTo?: number`, `fail?: boolean`,
`badUuid?: boolean`; каждая допускает явный undefined. Fake использует детерминированный
xorshift32, имитирует короткие/неудачные чтения и неверные UUID и никогда не является CSPRNG.
