# RC2 字体实际验收

构建记录：字体历史 CI 已验证（不包含私有仓库链接）。
修正提交：41de261（仅修改五个 WOFF2）。修正后 npm test 176/176 通过，0 失败。
校验过程：FontTools 读取和保存字体，验证字符映射、字形数量、变量轴、版权/许可记录未变，检查修改版名称字段及 CFF 名称，八个文件均可读取且有版权记录，六份 OFL 文本保留。

| 文件 | SHA-256 | 字形数 |
| --- | --- | ---: |
| editorial-serif.woff2 | 1a53c25bd688ea4a0dfabc739990d53d6b3ffc884547d328cfe353d1819efcd5 | 1191 |
| literary-wenkai.woff2 | 0d7500cf3f6c750d2822ea3940e8cd0a53aa17a2540e552467c8337ccfbb3ce2 | 367 |
| reading-serif.woff2 | 020c560b0fdbf08c46b23365696691daf75730c9df8bc954283c62256714eb5d | 28790 |
| reading-sans.woff2 | 021f01847bef20cd40b6fba668d4ff5364242aada20b5baa3ef85e85d1c05ea9 | 28798 |
| reading-wenkai.woff2 | 20ee408f26b6673d917491c79d1d013d7466958811eafce1d669e994a1905d9a | 20976 |
| dm-sans.ttf | 8cd08d97e89c24d0aa92edd2f0f4c8ee6195eee9b7c9f154865a58b02f0c1c0d | 486 |
| dm-serif-text.ttf | 94b5fa7bac0f406cb3149512037f37ea21b55cecd732c3fd3a076260441399cd | 355 |
| dm-serif-display.ttf | 8cc3643535edf039aa5d95440a8542735e9197e4f4b8d9303e980fefbf5ab616 | 355 |

## DM 来源比对

上游：https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl

| 文件 | 上游目录 / 文件 | 与候选一致的 Git blob SHA |
| --- | --- | --- |
| dm-sans.ttf | dmsans/DMSans[opsz,wght].ttf | c672f98060af9b2c85fca704ebd5ad9a8717c1df |
| dm-serif-text.ttf | dmseriftext/DMSerifText-Regular.ttf | a8adbe2a9b66c477841e52fd69c96934263f0873 |
| dm-serif-display.ttf | dmserifdisplay/DMSerifDisplay-Regular.ttf | bc5ed0cea657f264ea9c2a11a54da62ed619c5da |
| LICENSE-DM-Sans.txt | dmsans/OFL.txt | 4430b85ac62998e2edb914360f9ebdfe43f4deaa |
| LICENSE-DM-Serif-Text.txt | dmseriftext/OFL.txt | be384f0ec9b54c6fed236106d3f6dfa029780b1b |
| LICENSE-DM-Serif-Display.txt | dmserifdisplay/OFL.txt | be384f0ec9b54c6fed236106d3f6dfa029780b1b |

GitHub API 固定提交目录与候选树逐一比对；DM 未修改。此验证不代表五个 WOFF2 已经从固定上游源重新构建，也不代表全面视觉等价或法律认证。保留完整六份许可证。
