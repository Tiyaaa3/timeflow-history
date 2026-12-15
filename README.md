<div align="center">

<img src="docs/logo.png" width="88" height="88" alt="TimeFlow History 图标">

# TimeFlow History

**在弹窗或侧栏中查看 Chrome 历史记录**

简体中文 · [English](README.en.md)

[![CI](https://github.com/Tiyaaa3/timeflow-history/actions/workflows/ci.yml/badge.svg)](https://github.com/Tiyaaa3/timeflow-history/actions/workflows/ci.yml)
桌面 Chrome 141+ · [隐私说明](PRIVACY.md) · [MIT 许可](LICENSE)

</div>

点击工具栏上的 TimeFlow 图标，就能在弹窗里搜索浏览历史、切回已打开的标签页，或找回刚刚关闭的网页。想边浏览边查找，可以把面板固定到 Chrome 侧栏。

TimeFlow 按**最近查看时间**排序。切回标签页时，即使没有刷新，当前网页也会排到今天的历史记录最前面。Chrome 记录的原始访问时间保持不变。

| 最近查看 | 搜索与高亮 | 最近关闭 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/history.png" width="320" alt="弹窗中的历史记录按日期排列"> | <img src="docs/screenshots/search.png" width="286" alt="深色侧栏中高亮杭州相关结果"> | <img src="docs/screenshots/closed.png" width="286" alt="展开已关闭的窗口，单独恢复其中一页"> |

截图使用虚构的网页和会话数据。界面目前为简体中文。

## 安装

**从源码构建**需要 Node.js 22 或更高版本。

```sh
git clone https://github.com/Tiyaaa3/timeflow-history.git
cd timeflow-history
npm ci
npm run build
```

1. 在 Chrome 中打开 `chrome://extensions/`，开启“开发者模式”。
2. 点击“加载未打包的扩展程序”，选择上一步生成的 `dist/` 目录。
3. 在扩展菜单里把 TimeFlow History 固定到工具栏，点击时钟图标。

**使用打包版本**时，从 [Releases](https://github.com/Tiyaaa3/timeflow-history/releases) 的已发布版本中选择 `timeflow-history-<版本号>.zip`。如果还没有已发布的安装包，可按上面的步骤构建。解压到固定目录，按步骤 1–3 加载含有 `manifest.json` 的文件夹。GitHub 自动生成的源码压缩包需要先构建。

**升级**时沿用原目录，替换扩展文件后到 `chrome://extensions/` 点击“重新加载”。如果看到后台版本不匹配的提示，请先重新加载扩展。

## 日常使用

| 想做什么 | 怎么操作 |
| --- | --- |
| 查找网页 | 直接输入标题或网址片段。向下滚动加载更早的日期，点击日期可以折叠。清空搜索后回到原列表。 |
| 切回打开的网页 | 左键优先复用当前窗口中匹配的标签页，找不到时新开。普通窗口共享同一份个人资料的历史。 |
| 留在当前网页 | 用中键或 Ctrl 加左键在后台打开历史项。能识别的后台访问会等到首次查看后再置顶。 |
| 恢复误关的网页 | 在“最近关闭”展开一个窗口，点击其中一页单独恢复。点击窗口标题恢复整窗。 |
| 复制链接或删除记录 | 右键历史项可以复制链接，或选择“在 Chrome 历史记录中查看”，在原生页面核对日期和网址后删除。 |

**键盘操作**　Ctrl+F 选中搜索词，↑ 和 ↓ 移动焦点。输入关键词后按 Enter 打开第一条历史结果。在“最近关闭”中，第一次按 Enter 定位，第二次才恢复。Esc 依次收起菜单、清空搜索、关闭弹窗。

## 为什么有时与 Chrome 的列表不同？

- **排序**　切回标签页会改变面板中的显示时间。会话内最多保留 256 个查看或后台加载标记。重启浏览器、重新加载扩展或标记被替换后，相关条目按 Chrome 的访问时间显示。此时未查看的后台页面也可能出现。
- **去重**　历史列表只展示 HTTP 和 HTTPS 网页。同一自然日按网址或同一主机下相同的完整标题合并，保留最近的匹配项。不同网页可能使用相同标题，搜索网址片段可以缩小范围。
- **删除**　面板中的一天可能对应另一天的实际访问。TimeFlow 将删除操作交给 Chrome，避免误删同一网址在其他日期的记录。

## 数据与开发

扩展在本机处理浏览数据，不上传给开发者，不注入网页脚本，不在隐身模式下运行。新安装不会创建独立的浏览历史库。[隐私说明](PRIVACY.md) 列出了六项权限、临时存储以及旧版本的数据清理方式。

运行 `npm test` 构建并测试。运行时没有第三方 npm 依赖。

[贡献指南](CONTRIBUTING.md) · [架构说明](docs/architecture.md) · [更新日志](CHANGELOG.md) · [MIT 许可证](LICENSE)
