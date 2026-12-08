# Open Chess Hex · 海克斯象棋

在 [网页版](https://lashimao.github.io/open-chess-hex/#/play/bot/stockfish?hex=1&color=w&tc=none) 直接对弈。Windows x64 安装程序在 [Releases](https://github.com/lashimao/open-chess-hex/releases)。

这是 [Open Chess 0.13.1](https://github.com/jupiutrera/open-chess) 的独立衍生项目，保留棋盘、对弈、评估条、复盘、题库及设置。对 Stockfish 开启海克斯后，分别在 1-3、2-3、3-3 选择一张牌。每个槽位可刷新一次。效果按棋局与卡牌规则自动生效。

- Windows 10/11 x64 安装后从桌面「Open Chess - 国际象棋」启动。随包提供原生 Stockfish 19 和 Python 运行时，使用系统中的 Edge 或 Chrome。已有 Open Chess Hex 安装沿用当前用户的棋盘设置和存档。
- 网页在浏览器本机运行 Stockfish 19 完整网络的单线程 WASM。首次加载引擎约需下载 99 MB。每个浏览器独立保存设置和对局。手机也可在浏览器中添加到主屏幕。

## 构建

使用 Node.js 22 或更新版本。执行 npm ci，再用 npm run build 生成 dist/ 中的网页。打开上面的网页版链接即可进入白方海克斯对局。

安装 NSIS 后运行 desktop/windows/build.sh。脚本校验官方运行时和引擎 ZIP 的 SHA-256，再生成 EXE。运行 npm run lint、npm test、npm run typecheck 和 npm run e2e 验证应用。

## 源码与许可证

应用和 Windows 启动代码使用 [GPL-3.0-or-later](LICENSE)。上游的 [致谢、资产来源和功能文档](README.upstream.md) 随仓库保留。

- 原生引擎的 [对应源码](https://github.com/official-stockfish/Stockfish/tree/sf_19) 与 [二进制发布](https://github.com/official-stockfish/Stockfish/releases/tag/sf_19)
- 浏览器引擎的 [对应源码和构建说明](https://github.com/nmrugg/stockfish.js/tree/v19.0.1)。浏览器构建脚本移除了 npm Worker 的下载进度包装，保留原 WASM。
- 随包未修改的 [Python 3.14.2](https://www.python.org/downloads/release/python-3142/) 运行时遵循 Python 软件基金会许可证
- 原有 Fairy-Stockfish 的 [构建和源码入口](engines/fairy-stockfish/README.md)
