<p align="center"><img src="public/icons/buzhinote-logo.svg" width="92" alt="BuzhiNote logo"></p>

# BuzhiNote · 不止划线

**More than just highlights.**

A local-first reading highlights manager and adaptive review PWA. Revisit meaningful excerpts, organize ideas and preserve your reflections.

[Official website](https://buzhinote.cn/) · [简体中文](README.md) · [Usage](docs/USAGE.md) · [Privacy](PRIVACY.md) · [Changelog](CHANGELOG.md)

## Try online

**[buzhinote.cn](https://buzhinote.cn/)**

Open the website on a phone, tablet or desktop. No installation, account or source download is required. Use fictional samples on an empty library, and return to the welcome screen by removing only sample data.

Source version: **V1.0.0**. The live deployment version is reported at [version.json](https://buzhinote.cn/version.json); a source version alone does not establish that deployment or public distribution is complete.

## Features

- WeRead highlights, thoughts and reading statistics through an explicitly enabled, authorized deployment using your own API key.
- Adaptive scheduled reviews, configurable daily limits, importance levels and stop-review controls.
- Library, chapter filters, free reading and random discovery.
- Topic tags displayed on review cards, reflections and review history.
- Three themes, adjustable typography, bundled fonts, PWA installation and cached offline reading.
- Local JSON backup with integrity checks, restore and Markdown export. No account or automatic cloud sync.

## Data and development

Reading data stays in the current browser. Back up before changing devices, browsers or origins. API keys are stored unencrypted locally or in session storage, and are processed by the backend when synchronizing. Clearing reading data does not clear the key. Existing database, backup and PWA identifiers remain compatible. Never commit personal data or credentials.

See [deployment instructions](docs/DEPLOY.md) for local development and Cloudflare Workers hosting. Proxy forwarding is disabled by default; enable it only in an authorized and trusted deployment. The first connected installation caches approximately 23 MB of fonts, with system font fallback.

## License

Project-owned software uses [MIT](LICENSE); bundled fonts retain their respective SIL OFL licenses. See [font information](public/fonts/README.md) and [third-party notices](docs/THIRD-PARTY-NOTICES.md). BuzhiNote is independent of WeRead. Third-party services and content are not licensed under the application's MIT license.
