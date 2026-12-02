## 1.1.0

### Features

* Add `subtle.digest()` for SHA-256.
* Add HMAC-SHA-256 raw key import, signing, and verification through `subtle`.

The new operations require the matching native Crypto module. The RNG and UUID APIs
remain available as before.

## [1.0.3](https://github.com/[secure]/lynx-crypto/compare/v1.0.2...v1.0.3) (2026-08-29)

### 🐛 Bug Fixes

* Java 11 вместо 17 и сообщения об ошибках на английском ([5e029cb](https://github.com/[secure]/lynx-crypto/commit/5e029cbe8ba3ff2c0ef8825e9b028213ca9756ae))

### 🛠️ Other changes

* bun 1.4.0 в CI и джоба проверки цепочки поставок ([3f7bea9](https://github.com/[secure]/lynx-crypto/commit/3f7bea9dac72c38e449b6031ea205ea7ef7ebd47))

## [1.0.2](https://github.com/[secure]/lynx-crypto/compare/v1.0.1...v1.0.2) (2026-08-21)

### 🐛 Bug Fixes

* собираться на Lynx 3.x, снять пин версии в podspec ([76c8e1d](https://github.com/[secure]/lynx-crypto/commit/76c8e1d7a618ea0d87daa7797e53e59a3a7d58b4)), closes [#ifndef](https://github.com/[secure]/lynx-crypto/issues/ifndef)

### 🛠️ Other changes

* убрать NPM_TOKEN, публикация идёт через OIDC ([c0fd472](https://github.com/[secure]/lynx-crypto/commit/c0fd472159a4fbcdd986dcf3ebd4ddabd7a7cb6b))

## [1.0.1](https://github.com/[secure]/lynx-crypto/compare/v1.0.0...v1.0.1) (2026-08-21)

### 📚 Documentation

* CONTRIBUTING на двух языках, английский основным ([76bdf9c](https://github.com/[secure]/lynx-crypto/commit/76bdf9c5c01e40e064b7a788608ba017a9422953))
* README на английском основным, русский рядом ([93d5ec0](https://github.com/[secure]/lynx-crypto/commit/93d5ec0744e16adad23b3b7f67ba100d7386557f))
* бейджи npm, CI и лицензии в обоих README ([6881411](https://github.com/[secure]/lynx-crypto/commit/6881411af35fdd06e7966c4ebb0b1188cae4ef8f))

## 1.0.0 (2026-08-21)

### ✨ Features

* crypto.getRandomValues и crypto.randomUUID для Lynx ([24304ef](https://github.com/[secure]/lynx-crypto/commit/24304ef00b0af1de58e2159f37d059a3cca5686d))

### 📚 Documentation

* правила коммитов, локальные проверки и обязательный прогон на устройстве ([890de24](https://github.com/[secure]/lynx-crypto/commit/890de245544775ceb42e8976afa022b9b9b170cf))

### 🛠️ Other changes

* добавить dry-run в workflow релиза ([09531d4](https://github.com/[secure]/lynx-crypto/commit/09531d44148d3d613c5921977798eff21f53c671))
