<div align="center">

<img src="docs/logo.png" width="88" height="88" alt="TimeFlow History 图标">

# TimeFlow History

**在弹窗或侧栏中查看 Chrome 历史记录**

简体中文 · [English](README.en.md)

[![CI](https://github.com/Tiyaaa3/timeflow-history/actions/workflows/ci.yml/badge.svg)](https://github.com/Tiyaaa3/timeflow-history/actions/workflows/ci.yml)
桌面 Chrome 141+ · [隐私说明](PRIVACY.md) · [MIT 许可](LICENSE)

</div>

点一下工具栏上的时钟，就能搜索浏览历史、切回已打开的标签页，或恢复刚关掉的网页。想边看网页边查历史，点一下图钉就能把历史记录固定在侧栏。

**最近看过的网页排在最前面。** 切回之前打开的标签页，网页就会回到今天的列表顶部，无需刷新。这个排序只在 TimeFlow 中生效。

| 最近查看 | 搜索与高亮 | 最近关闭 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/history.png" width="320" alt="弹窗中的历史记录按日期排列"> | <img src="docs/screenshots/search.png" width="286" alt="深色侧栏中高亮杭州相关结果"> | <img src="docs/screenshots/closed.png" width="286" alt="展开已关闭的窗口，单独恢复其中一页"> |

截图使用虚构的网页和会话数据。界面目前为简体中文。

## 安装

可以使用安装包，也可以从源码构建。两种方式都需要桌面版 Chrome 141 或更高版本。

- **使用安装包**　从 [Releases](https://github.com/Tiyaaa3/timeflow-history/releases) 下载 `timeflow-history-<版本号>.zip`，解压到固定目录。若只有 Source code 源码包，请按下面的方法构建。
- **从源码构建**　安装 Node.js 22 或更高版本，在源码目录运行 `npm ci` 和 `npm run build`。也可以用 Git 下载并构建。

```sh
git clone https://github.com/Tiyaaa3/timeflow-history.git
cd timeflow-history
npm ci
npm run build
```

1. 在 Chrome 中打开 `chrome://extensions/`，开启“开发者模式”。
2. 点击“加载未打包的扩展程序”。使用安装包时，选择解压后包含 `manifest.json` 的文件夹。从源码构建时，选择 `dist/` 目录。
3. 在扩展菜单里把 TimeFlow History 固定到工具栏，点击时钟图标。

**升级**时，用新版文件覆盖原目录，再到 `chrome://extensions/` 点击“重新加载”。

## 日常使用

同一 Chrome 个人资料下的普通窗口共享历史记录。点击一条记录时，TimeFlow 只在当前窗口查找已打开的标签页。

| 想做什么 | 怎么操作 |
| --- | --- |
| 查找网页 | 输入标题或网址的一部分。往下滚动可以查看更多记录，点击日期可以折叠或展开当天的记录。 |
| 打开网页 | 点击记录。如果网页已在当前窗口打开，就切回对应的标签页。否则会新开一个标签页。 |
| 在后台打开 | 用鼠标中键点击记录，或按住 Ctrl 再点击。 |
| 恢复误关的标签页 | 在“最近关闭”里，点窗口左边的箭头展开列表，再选中要恢复的标签页。直接点窗口标题会恢复整个窗口。 |
| 复制链接 | 右键点击记录，选择“复制链接”。 |
| 删除记录 | 右键选择“在 Chrome 历史记录中查看”，到 Chrome 历史页核对网址和日期后删除。 |

**键盘操作**　Ctrl+F 选中搜索词，↑ 和 ↓ 移动焦点。在搜索框输入关键词后，按 Enter 打开第一条历史结果。搜索“最近关闭”时，第一次按 Enter 选中结果，再按一次才恢复。Esc 依次收起菜单、清空搜索、关闭弹窗。

## 为什么有时与 Chrome 的列表不同？

- **排序**　TimeFlow 会记住你切回标签页的时间。对于能识别出的后台标签页，等你第一次查看后才把网页排到前面。扩展最多保留 256 条临时标记。标记被替换、重启浏览器或重新加载扩展后，相关网页会按 Chrome 的访问时间显示。
- **合并重复记录**　历史列表只显示 HTTP 和 HTTPS 网页。同一天内，网址相同，或主机名和完整标题都相同的网页，只显示最近的一条。要找同名页面，可以搜索网址中不同的部分。
- **日期**　TimeFlow 显示的是你查看网页的日期，Chrome 记录的是实际访问日期。跨天切回标签页时，两者可能不同。删除前请在 Chrome 历史页确认日期。

## 数据与开发

扩展在本机处理浏览数据，不上传给开发者，不注入网页脚本，不在隐身模式下运行。新安装不会创建独立的浏览历史库。[隐私说明](PRIVACY.md) 列出了六项权限、临时存储以及旧版本的数据清理方式。

运行 `npm test` 构建并测试。运行时没有第三方 npm 依赖。

[贡献指南](CONTRIBUTING.md) · [架构说明](docs/architecture.md) · [更新日志](CHANGELOG.md) · [MIT 许可证](LICENSE)
