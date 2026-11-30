<p align="center"><img src="public/icons/buzhinote-logo.svg" width="88" alt="BuzhiNote logo"></p>

<h1 align="center">BuzhiNote · 不止划线</h1>

<p align="center"><strong>More than just highlights.</strong></p>
<p align="center">划线不是阅读的终点。</p>

<p align="center">
  <a href="https://github.com/wangff-0316/BuzhiNote/releases/tag/v1.0.0"><img alt="Release v1.0.0" src="https://img.shields.io/badge/Release-v1.0.0-B15136"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-827B71"></a>
  <a href="#getting-started"><img alt="Progressive Web App" src="https://img.shields.io/badge/PWA-Offline%20ready-827B71"></a>
</p>

<p align="center">
  <a href="https://buzhinote.cn/"><strong>Try online</strong></a> ·
  <a href="README.md">简体中文</a> ·
  <a href="docs/USAGE.md">Usage</a> ·
  <a href="https://github.com/wangff-0316/BuzhiNote/releases">Releases</a>
</p>

## Why BuzhiNote?

Highlights often fade from view as we move on to the next book. What matters is not just saving a passage, but returning to it when it can offer a new perspective.

BuzhiNote is a local-first highlights manager and adaptive review tool. Bring meaningful excerpts back into view, organize ideas, and preserve your reflections at your own pace.

## Product showcase

<p align="center">
  <a href="docs/images/01-welcome.jpg"><img src="docs/images/01-welcome.jpg" alt="Welcome: More than just highlights" width="46%"></a>
  <a href="docs/images/02-review.jpg"><img src="docs/images/02-review.jpg" alt="Daily review: Revisit what matters" width="46%"></a>
</p>

<p align="center">
  <a href="docs/images/03-highlights.jpg"><img src="docs/images/03-highlights.jpg" alt="All highlights: Rediscover marked passages" width="46%"></a>
  <a href="docs/images/04-bookshelf.jpg"><img src="docs/images/04-bookshelf.jpg" alt="Bookshelf: Return to your books" width="46%"></a>
</p>

<p align="center">
  <a href="docs/images/05-insights.jpg"><img src="docs/images/05-insights.jpg" alt="Insights: See the shape of your reading" width="46%"></a>
  <a href="docs/images/06-themes.jpg"><img src="docs/images/06-themes.jpg" alt="Themes: Read in the style you love" width="46%"></a>
</p>

> Promotional artwork reflects V1.0.0 features and fictional sample content. Device frames, status bars and some interface details are illustrative and AI-assisted, not physical-device screenshots. See the [website](https://buzhinote.cn/) for the actual experience.

## Features

| Feature | Experience |
| --- | --- |
| Adaptive review | Configurable daily limits and new-item limits, importance levels, scheduled review intervals and stop-review controls. |
| Free reading | All highlights, random discovery, bookshelf, chapter and importance filters; free reading does not change scheduled review counts. |
| WeRead sync | Use your own API key to sync books, highlights, thoughts and reading statistics in a trusted, authorized deployment with the proxy explicitly enabled. |
| Knowledge & reflection | Topic tags, reflections and review history for books and individual highlights. Review counts are not a measure of memory retention. |
| Reading experience | Warm Paper, Glass and Obsidian Spectrum themes; eight bundled fonts and adjustable typography, spacing and reading density. |
| Local-first data | JSON backup with integrity checks, restore, Markdown export, no account or automatic cloud sync, PWA installation and cached offline reading. |

## Getting started

**[buzhinote.cn](https://buzhinote.cn/)**

1. Open the website on a phone, tablet or desktop. No account, installation or source download is required.
2. Try the fictional samples on an empty library. Exiting the demo removes only sample content.
3. On iPhone, use Safari's Share menu → Add to Home Screen. The first connected installation caches approximately 23 MB of fonts, with system font fallback.
4. To sync WeRead, follow the [usage guide](docs/USAGE.md) in a trusted, authorized deployment with sync enabled.

**Version:** [V1.0.0 release](https://github.com/wangff-0316/BuzhiNote/releases/tag/v1.0.0) · [Changelog](CHANGELOG.md) · [Live version](https://buzhinote.cn/version.json).

## Privacy and data

Reading data stays in the current browser. Back up and verify your JSON file before changing devices, browsers or origins. Existing database, backup and PWA identifiers remain compatible.

API keys are stored unencrypted in local or session storage and processed by the backend during sync. Clearing reading data does not clear the key. Never publish personal data, backups or credentials. Authorization for the public proxy has not been independently confirmed. See [Privacy](PRIVACY.md) and [Security](SECURITY.md).

## Development and deployment

HTML, CSS and JavaScript on the frontend, IndexedDB for local data, and Cloudflare Workers on the backend. See the [deployment guide](docs/DEPLOY.md). Self-hosted proxy forwarding is disabled by default; verify authorization, privacy and rate limiting before enabling it.

The original release archive and checksum manifest are available at the V1.0.0 tag through [Releases](https://github.com/wangff-0316/BuzhiNote/releases).

## Open source and feedback

Report issues or share ideas via [GitHub Issues](https://github.com/wangff-0316/BuzhiNote/issues). Please read [Contributing](CONTRIBUTING.md) and remove personal data from reports.

Project-owned software uses [MIT](LICENSE). Bundled fonts retain their respective SIL OFL licenses; see [font information](public/fonts/README.md) and [third-party notices](docs/THIRD-PARTY-NOTICES.md). BuzhiNote is independent of WeRead. Third-party services, content, trademarks and artwork rights are not covered by the software MIT license. See the [terms](public/terms.html).

---

<p align="center">More than just highlights.</p>
