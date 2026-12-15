# 参与开发

欢迎报告问题和提交改进。请用虚构网址和标题描述复现步骤，并附上 Chrome 版本、预期结果和实际结果。提交前请遮盖截图中的个人账号、完整网址、搜索词和浏览记录。

## 准备环境

使用 Node.js 22 或以上版本和桌面 Chrome 141 或以上版本。打包还需要 PowerShell 7。在项目根目录运行以下命令。

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

`npm test` 会先构建扩展，再运行 `test/` 下的测试。修改源码后可运行 `npm run build`，在 `chrome://extensions/` 中重新加载 `dist/`。请直接修改 [src](src) 中的源码，构建时会覆盖输出目录中的同名文件。

- [架构说明](docs/architecture.md) 介绍查询、排序、面板和旧版数据清理。
- 图标源文件为 [assets/icon.svg](assets/icon.svg)。修改图标时，按 [manifest.json](src/manifest.json) 声明的尺寸一并更新透明 PNG。
- 文本文件使用 UTF-8 和 LF，缩进使用两个空格。更新依赖时一并提交锁文件。

## 浏览器验证

在独立的测试配置中加载扩展，使用虚构网页验证搜索、前后台切换、多个普通窗口、最近关闭恢复和滚动加载。固定到侧栏后关闭再打开，检查固定偏好。取消固定后确认弹窗出现并恢复搜索词。清空历史和升级测试请只在隔离配置中操作。

### 可选的 Chrome 回归测试

构建后，在 PowerShell 中单独安装 Puppeteer Core。将下方路径替换为 Chrome for Testing 可执行文件的位置。

```powershell
npm install --prefix .browser-profile/qa --ignore-scripts --no-audit --no-fund puppeteer-core@24.43.1
$env:CHROME_FOR_TESTING = "C:\path\to\chrome-win64\chrome.exe"
node scripts/check-chrome.mjs
```

[回归脚本](scripts/check-chrome.mjs) 使用临时配置和虚构页面，验证并发后台访问、切回排序、部分删除、菜单焦点、连续搜索及升级提示。脚本会删除测试配置中的部分访问，不连接现有浏览器。若测试依赖已装在其他目录，设置 `TIMEFLOW_TEST_TOOLS` 指向包含其 `node_modules` 的目录。

## 打包与提交

`npm run package` 会重新构建和测试，检查文件清单和权限，再逐一核对压缩包中文件的 SHA-256。输出为 `artifacts/timeflow-history-<版本号>.zip`。重复运行会替换同版本安装包。如果构建目录中出现额外文件，请先检查来源，再将其移出。

推送到 main 或创建拉取请求时，[CI](.github/workflows/ci.yml) 会在 Node.js 22 和 24 上执行干净安装、类型检查、测试和打包。浏览器回归测试单独在本机执行。CI 不上传安装包。

提交前检查差异，排除真实浏览数据、签名私钥和本地配置。若改动涉及权限、运行时依赖、数据保留或后台开销，请说明理由和验证方式，并同步更新相关的中英文说明。
