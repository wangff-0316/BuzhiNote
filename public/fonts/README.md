# BuzhiNote 本地字体

字体资源在本站提供，不使用第三方字体 CDN。八个文件使用六份 SIL OFL 1.1 许可证，完整版权及附加条款见 LICENSE-*.txt。

| 文件 | 原始设计 | 用途 |
| --- | --- | --- |
| editorial-serif.woff2 | Source Han Serif CN | 标题 |
| literary-wenkai.woff2 | LXGW WenKai Lite | 文学点缀 |
| reading-serif.woff2 | Source Han Serif CN | 正文 |
| reading-sans.woff2 | Source Han Sans CN | 正文 |
| reading-wenkai.woff2 | LXGW WenKai Lite | 正文 |
| dm-sans.ttf | DM Sans | 拉丁文字 |
| dm-serif-text.ttf | DM Serif Text | 拉丁正文 |
| dm-serif-display.ttf | DM Serif Display | 拉丁标题 |

源版本：adobe-fonts/source-han-serif @ 7889f11bf31170b5d092a083b357c8c8130f89e0；adobe-fonts/source-han-sans @ a4f7cf94edfb9d7ffbdfc4841de276358bd7e0f2；lxgw/LxgwWenKai-Lite @ f87f49eb22d8c87d48982c2a19414e21a0b3ce0b。DM 原始文件及许可证与 google/fonts @ 5026800714d07231937d92eb4cceabf06e05d74e 一致。

五个 WOFF2 修改版使用 BuzhiNote 内部名称，已通过字符映射、字形数量、变量轴、版权记录、保留名称与字体读取检查。可用 scripts/build_editorial_fonts.py 重建，scripts/verify_font_metadata.py 核验元数据。实际字形覆盖不保证全部 Unicode 字符，缺失字形由设备系统字体兜底。首次联网安装时，Service Worker 在独立字体缓存中预下载全部八个文件（约 23 MB），已有缓存不重复下载。下载或配额异常不会阻止阅读外壳安装，未缓存的字体在离线时使用系统字体回退，联网后可重试。详见 [字体验证](../../docs/FONT-VERIFICATION.md) 与 [第三方声明](../../docs/THIRD-PARTY-NOTICES.md)。

应用的 MIT 许可不覆盖字体；各字体版权与 OFL 条款保持独立。
