[English](./implementation.md) · [Русский](./implementation.ru.md)

# Реализация

Структура остаётся небольшой: публичный TypeScript API → проверяемый native bridge →
Kotlin/Objective-C. RNG и UUID синхронны на BTS. Android использует SecureRandom,
iOS — SecRandomCopyBytes и NSUUID. Вызовы `subtle` передают снимок байтов в
фоновую операцию с callback. На Android используются MessageDigest и Mac, на iOS
CommonCrypto. При проверке MAC одинаковой длины нативный код сравнивает каждый
байт независимо от позиции первого отличия.
Нативный вызов синхронно подтверждает постановку в очередь. Если хост
отклонит вызов без callback, Promise завершится ошибкой.

Первый аргумент нативного API — числовая версия протокола. Lynx 3.9.0 и 4.0.1
отправляют первый аргумент в лог и монитор моста, если это строка. Запись всех
вызовов моста может сохранить полные аргументы. Для такой записи используйте
тестовые ключи и сообщения.

String/base64 — существующее представление bridge. Lynx копирует ArrayBuffer через
мост; native не может изменять TypedArray на месте. JS-обёртка заполняет исходный view.
Полная валидация ответа предшествует прежнему ограниченному decoder: лишние байты и
повреждённый ввод не превращаются в успешное полное чтение. Это проверка транспорта,
а не криптографический примитив.

На iOS отказ SecRandomCopyBytes возвращает пустую строку, которую JS отклоняет. На
Android отказ provider может бросить исключение; его доставка зависит от bridge host,
а JS также отклоняет отсутствующий или повреждённый ответ. Принудительный отказ native
provider на устройстве не проверен. Ошибки аргументов WebCrypto формируются в JS.

Имена Objective-C-методов не входят в ARC selector families с retained return (`new`,
`copy`, `init`, `alloc`, `mutableCopy`): Lynx вызывает их через reflection без передачи
владения. Маркер LynxNativeModule стоит непосредственно перед interface для CocoaPods
autolink. Fallback-маркер поддерживает заголовки Lynx 3.x без переписывания на Swift.

Исследованные аналоги (в этой миграции код не копировался):

- [react-native-get-random-values 1.11.0](https://github.com/LinusU/react-native-get-random-values/tree/94ece28d2d8516456d491a646dd896414c181c09): сохраняем небольшой wrapper над native CSPRNG, не переносим React Native bridge.
- [Expo crypto 15.0.9 / SDK 54](https://github.com/expo/expo/tree/12d6ea8d413e5bc80e8808cca52f47b146d44a90/packages/expo-crypto): сравниваем платформенные API энтропии, не переносим lifecycle Expo-модуля в Lynx.
