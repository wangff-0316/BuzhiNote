<p align="center"><img src="public/icons/buzhinote-logo.svg" width="88" alt="BuzhiNote logo"></p>

<h1 align="center">不止划线 · BuzhiNote</h1>

<p align="center"><strong>划线不是阅读的终点。</strong></p>
<p align="center">More than just highlights.</p>

<p align="center">
  <a href="https://github.com/wangff-0316/BuzhiNote/releases/tag/v1.0.0"><img alt="Release v1.0.0" src="https://img.shields.io/badge/Release-v1.0.0-B15136"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/License-MIT-827B71"></a>
  <a href="#开始使用"><img alt="Progressive Web App" src="https://img.shields.io/badge/PWA-Offline%20ready-827B71"></a>
</p>

<p align="center">
  <a href="https://buzhinote.cn/"><strong>立即体验</strong></a> ·
  <a href="README_EN.md">English</a> ·
  <a href="docs/USAGE.md">使用指南</a> ·
  <a href="https://github.com/wangff-0316/BuzhiNote/releases">正式发行版</a>
</p>

## 为什么做不止划线

阅读时留下的划线，常常随着下一本书的开始被遗忘。真正值得留下的，不只是摘录本身，而是它在日后的某个时刻重新带来的理解。

不止划线是一款本地优先的阅读划线管理与智能回顾工具。通过自适应间隔回顾，让重要的文字在合适的时间再次出现。它不要求你记住每句话，也不会把阅读变成打卡任务。

## 产品展示

<p align="center">
  <a href="docs/images/01-welcome.jpg"><img src="docs/images/01-welcome.jpg" alt="欢迎页：划线不是阅读的终点" width="46%"></a>
  <a href="docs/images/02-review.jpg"><img src="docs/images/02-review.jpg" alt="今日回顾：让重要的文字再次与你相遇" width="46%"></a>
</p>

<p align="center">
  <a href="docs/images/03-highlights.jpg"><img src="docs/images/03-highlights.jpg" alt="全部划线：重拾阅读中的灵感" width="46%"></a>
  <a href="docs/images/04-bookshelf.jpg"><img src="docs/images/04-bookshelf.jpg" alt="书架：每一本读过的书，都值得重温" width="46%"></a>
</p>

<p align="center">
  <a href="docs/images/05-insights.jpg"><img src="docs/images/05-insights.jpg" alt="阅读沉淀：让阅读成为看得见的积累" width="46%"></a>
  <a href="docs/images/06-themes.jpg"><img src="docs/images/06-themes.jpg" alt="阅读主题：以自己喜欢的方式阅读" width="46%"></a>
</p>

> 品牌宣传图基于 V1.0.0 的实际功能与虚构示例数据，手机外框、系统状态栏及部分界面为宣传示意（含 AI 辅助美化），并非实体设备截图。实际效果以 [官网](https://buzhinote.cn/) 为准。

## 核心功能

| 功能 | 体验 |
| --- | --- |
| 智能回顾 | 自适应间隔安排；自定义每日上限和新引入数量；重要程度影响后续回顾频率，支持停止回顾。 |
| 自由阅读 | 全部划线、随机漫游、书架、章节及重要程度筛选；自由阅读不改变计划回顾次数。 |
| 微信读书同步 | 在可信、已获授权并明确启用代理的部署中，用自己的 API Key 同步书籍、划线、想法与阅读统计。 |
| 知识沉淀 | 主题标签、随想、单书及单条划线回顾历史；回顾次数不等于实际记忆保持率。 |
| 个性化阅读 | 暖纸、玻璃拟态、黑曜光谱；八款内嵌字体、字号、行距和阅读密度设置。 |
| 本地优先 | JSON 完整备份、校验恢复、Markdown 导出；无账号或自动云同步；支持 PWA 与已缓存内容离线阅读。 |

## 开始使用

**[buzhinote.cn](https://buzhinote.cn/)**

1. 手机、平板或电脑浏览器打开官网，无需注册或下载源码。
2. 空书库点击「体验示例」。退出示例只移除示例内容，不影响真实阅读数据。
3. iPhone：在 Safari 分享菜单中选择「添加到主屏幕」。首次联网安装会预缓存约 23 MB 的内嵌字体，失败时回退到系统字体。
4. 在已获授权、启用同步的可信部署中，按照[使用指南](docs/USAGE.md)获取自己的微信读书 API Key，检测连接并同步。

**版本：** [V1.0.0 正式发行](https://github.com/wangff-0316/BuzhiNote/releases/tag/v1.0.0) · [更新日志](CHANGELOG.md) · [线上版本信息](https://buzhinote.cn/version.json)。

## 隐私与数据

书籍、划线及回顾记录保存在当前浏览器。换设备、浏览器或网址前请导出并核验 JSON 备份；应用升级保留已有数据库、备份格式及 PWA 标识，不需要主动清除网站数据。

API Key 按记住选项保存在本地或会话存储，未加密；同步时经后端转发。清空阅读数据不会自动清除 Key。请勿将真实密钥、私人划线或备份提交至 GitHub。公共代理授权尚未独立确认，详见[隐私说明](PRIVACY.md)、[安全说明](SECURITY.md)。

## 开发与部署

前端使用 HTML、CSS、JavaScript，数据存储于 IndexedDB，后端使用 Cloudflare Workers。详见[部署指南](docs/DEPLOY.md)。自行部署默认关闭微信读书代理，只有独立核实授权、隐私及限流配置后才应启用。

源码发行包可在 [Releases](https://github.com/wangff-0316/BuzhiNote/releases) 获取；V1.0.0 原始发行校验清单以该版本标签为准。

## 开源与反馈

欢迎通过 [Issues](https://github.com/wangff-0316/BuzhiNote/issues) 提出使用问题、功能建议或错误报告。提交前请阅读[贡献指南](CONTRIBUTING.md)，并移除个人数据和密钥。

应用自有软件采用 [MIT](LICENSE)，字体保留各自 SIL OFL 许可证（[字体说明](public/fonts/README.md) · [第三方资源声明](docs/THIRD-PARTY-NOTICES.md)）。不止划线并非微信读书官方产品，第三方接口、内容、商标及素材权利不属于软件 MIT 授权范围。详见[使用条款](public/terms.html)。

---

<p align="center">愿每一次划线，都不止于划线。</p>
