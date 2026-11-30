# 第三方组件与资源清单（第三方资源声明）

整理日 2026-11-30。应用自有软件采用 MIT；不得将字体、微信读书服务及其他第三方权利纳入应用的许可范围。

| 资源 | 文件 | 许可证/来源 | 发布状态 |
| --- | --- | --- | --- |
| Source Han Serif CN | editorial-serif.woff2、reading-serif.woff2 | Adobe，SIL OFL 1.1；保留名 Source | 五个修改版 WOFF2 已修正并通过元数据与兼容检查；保留来源许可 |
| Source Han Sans CN | reading-sans.woff2 | Adobe，SIL OFL 1.1；保留名 Source | 同上 |
| LXGW WenKai Lite | literary-wenkai.woff2、reading-wenkai.woff2 | LXGW、Klee Project，OFL 1.1；原许可列保留名及 Web 字体附加许可 | 已修正名称及核验元数据；保留完整许可及附加条款 |
| DM Sans | dm-sans.ttf | DM Sans Project Authors，OFL 1.1 | 已确认与 Google Fonts 固定提交的原始 TTF 及 OFL blob 一致 |
| DM Serif Text | dm-serif-text.ttf | Adobe、Google，OFL 1.1；保留名 Source | 同上 |
| DM Serif Display | dm-serif-display.ttf | Adobe、Google，OFL 1.1；保留名 Source | 同上 |
| Wrangler | package.json 中开发依赖 | 以实际锁定版本的许可证为准 | 源码包排除 node_modules；实际安装版本及许可证由部署者核验 |
| FontTools / Brotli 等 | 字体构建脚本及工作流 | 以实际使用版本的许可为准 | 仅构建工具，若打包须审计 |
| 微信读书 Skill / Gateway | API 协议、个人返回数据 | 官方 Skill 仓库许可证不等于 API 运营授权 | 公共代理授权未确认；禁止将真实用户数据纳入公开包 |
| 图标、示例及其他文本 | public/icons、public/core.js 等 | 项目图标 SVG 为简单线条设计，示例为三本虚构书籍及十二条示例文字；未核实 PNG 创作来源和权利链 | 公开分发前由权利人确认 |

完整字体版权及许可见 public/fonts/LICENSE-*.txt（6 份）。上游版本说明见 public/fonts/README.md。OFL 官方说明：https://openfontlicense.org/how-to-modify-ofl-fonts/ 。保留名检查：https://openfontlicense.org/ofl-reserved-font-names/ 。

RC2 已修正五个 WOFF2 二进制并验证字符映射、字形数、变量轴与版权记录；详见 FONT-VERIFICATION.md。需检查字体 name 表中家族、全名、PostScript 名、唯一标识、变量实例和 CFF 等名称字段；版权及许可证中的原作者名称应保留。RC2 保留全部字体，自动化元数据核验不等于全面版权认证；仍须确认所有其他资源权利及实际显示。
