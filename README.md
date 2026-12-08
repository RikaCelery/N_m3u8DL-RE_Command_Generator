# N_m3u8DL-RE_Command_Generator

[N_m3u8DL-RE](https://github.com/nilaoda/N_m3u8DL-RE) 命令行生成器。

## 使用

打开 [网页生成器](https://rikacelery.github.io/N_m3u8DL-RE_Command_Generator/)，输入链接或文件，选择参数和终端后复制命令。默认不传入没修改的选项；原有 CLI 转 RE 页面独立保留。旧参数如果无法可靠转换，页面会明确标出，转换后请核对这些提示。

## 本地浏览器预览

在仓库根目录运行 `npm run preview`，打开终端显示的 `http://127.0.0.1:8000/`。预览服务只监听本机，不用先安装依赖；不要直接双击 `index.html`，浏览器会限制 `file://` 下的模块加载。端口被占用时可用 `npm run preview -- 8001`。

用真实 Chromium 验证每个字段（包括 PowerShell 和 Bash/Zsh 命令输出）：

~~~sh
npm ci
npx playwright install chromium
npm test
npm run test:browser
~~~

在 WebKit 中用 iPhone 视口验证 HLS 下拉框，可运行 `npx playwright install webkit` 和 `npm run test:webkit`。

测试只检查网页生成的命令，不执行下载。如需使用本机已有的 Chromium，可设置 `CHROMIUM_PATH` 后运行浏览器测试。

## 跟进上游版本

主页的字段来自提交到仓库里的 fields.mjs，而不是手写的 HTML。安装 Node.js 22 或更新版，下载新版 N_m3u8DL-RE，在仓库根目录运行：

~~~sh
node scripts/update-fields.cjs --bin ./N_m3u8DL-RE
~~~

Windows PowerShell 示例：

~~~powershell
node scripts/update-fields.cjs --bin 'C:\Tools\N_m3u8DL-RE.exe'
~~~

脚本读取指定程序的 --help 和 --version，只更新 fields.mjs。检查 git diff 后提交该文件，GitHub Pages 发布后主页就会使用新字段；网页端无需运行工具，也不需要粘贴 help。附加 --check 可只检查数据是否过期，不写文件。

已有完整 help 文本时，也可以离线更新：

~~~sh
node scripts/update-fields.cjs --help-file help.txt --version 0.6.0
~~~

脚本按 N_m3u8DL-RE 的帮助格式读取选项、别名、取值提示和默认值，不会自动推断选项间依赖。已知可重复的参数支持每行输入一个值。测试命令：

~~~sh
node --test tests/update-fields.test.cjs
~~~

内置参数数据由上游 [v0.6.0-beta](https://github.com/nilaoda/N_m3u8DL-RE/releases/tag/v0.6.0-beta) 官方程序生成；选项说明遵循上游 MIT 许可，见 LICENSE.N_m3u8DL-RE。
