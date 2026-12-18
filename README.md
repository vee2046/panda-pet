# 🐼 熊猫崽崽 PandaPet

<p>
  <img src="docs/hero.png" alt="熊猫崽崽桌宠" width="720" />
</p>

一只坐在你桌面上的**大熊猫幼崽**。它会安静地陪着你上班，隔一段时间冒一句 30 字以内的暖心话——由 AI 现写，不重复、不说教。

- **Windows 优先**：提供 NSIS 安装版与免安装便携版，版本通过 [GitHub Releases](../../releases) 发布
- **完全可换形象**：支持图片、GIF、APNG、WebP 动图，以及 MP4 / WebM 动态形象（Live 图）
- **按比例裁图**：画面固定 350 : 300，可拖动、可缩放取景，尺寸自定义时比例不变
- **AI 暖心话**：任意 OpenAI 协议接口，填好 API URL 与 API Key 即可使用；不填 Key 也有内置文案兜底
- **轻量不打扰**：透明无边框窗口、置顶显示、可拖拽、可缩放到任意大小，透明区域鼠标穿透

## 界面预览

| 桌面上的样子 | 设置界面 |
| --- | --- |
| <img src="docs/preview.png" width="350" alt="桌宠" /> | <img src="docs/settings.png" width="560" alt="设置界面" /> |

## 下载安装

前往 [Releases](../../releases) 页面下载最新版本：

| 文件 | 说明 |
| --- | --- |
| `PandaPet-Setup-x.y.z.exe` | 安装版，可选安装目录，创建桌面与开始菜单快捷方式 |
| `PandaPet-Portable-x.y.z.exe` | 免安装便携版，双击即用 |

> 应用未做代码签名，Windows SmartScreen 可能提示「未知发布者」，点击「更多信息 → 仍要运行」即可，也可以自行从源码构建。

## 怎么玩

| 操作 | 效果 |
| --- | --- |
| 左键拖动熊猫 | 移动位置（位置会被记住） |
| 单击熊猫 | 让它现在说一句暖心话 |
| 拖动右下角小三角 | 等比例缩放窗口 |
| 右键熊猫 / 托盘图标 | 打开菜单、设置、隐藏、退出 |
| 托盘菜单 | 显示 / 隐藏、鼠标穿透、总在最前、关于、退出 |

- 默认尺寸 **350 × 300**，可在「显示尺寸」里改成 210 ~ 1050 之间的任意宽度，高度按 7 : 6 自动换算，**比例不可修改**。
- 透明区域默认鼠标穿透，不会挡住你点桌面图标；托盘菜单里可以关掉。
- 首次启动约 25 秒后会说第一句，之后按设置的间隔（默认 30 分钟）提醒。

## 换成你自己的形象

打开「设置 → 外观形象」：

1. 点「更换图片 / 动图」，选择文件；
2. 在预览框里**拖动画面调整位置、滚轮或滑杆缩放**，框内所见即桌面上所得；
3. 想回到熊猫，点「恢复默认熊猫」。

支持的格式：

- 静态图：`png` `jpg` `jpeg` `bmp` `webp` `avif` `svg`
- 动图：`gif` `webp`（动图）`apng`
- 动态形象（Live 图）：`mp4` `webm`（推荐 H.264 / VP9；`.mov` 里的 HEVC 可能无法播放）

文件会被复制到应用数据目录，原文件删掉也不影响；单文件上限 150MB。

## 配置 AI 暖心话

「设置 → 暖心话」里填三项即可，接口需兼容 OpenAI 的 `POST /chat/completions`：

| 项目 | 示例 |
| --- | --- |
| API URL | `https://api.openai.com/v1`、`https://api.deepseek.com/v1`、`http://localhost:11434/v1` |
| API Key | `sk-...`（本地服务可留空） |
| 模型 | `gpt-4o-mini`、`deepseek-chat`、`qwen-plus`、`llama3.1` … |

- URL 填到 `/v1` 即可，程序会自动补上 `/chat/completions`；也支持直接填完整的 `.../chat/completions`。
- 点「测试一句」可以立刻验证配置，失败会显示 HTTP 状态与返回内容。
- 没填 Key、请求失败或超时，都会自动改用内置的暖心话，不会打扰你。
- 每句话由模型现写，提示词强制限制在 **30 字以内**，并会带上最近说过的话避免重复。

## 本地开发

```bash
npm install       # 安装依赖
npm start         # 启动应用
npm run assets    # 重新生成应用图标（build/icon.png、src/assets/icon.png）
npm run dist:win  # 本地打 Windows 包（产物在 release/）
```

项目结构：

```
electron/
  main.js          主进程：透明窗口、托盘、尺寸/位置、定时任务
  store.js         配置读写与校验（userData/config.json）
  ai.js            OpenAI 协议请求、30 字清洗、内置兜底文案
  preload.js       受控 IPC 接口
  dev-capture.js   开发用截图工具（PET_CAPTURE_DIR 环境变量启用）
src/
  pet.html/css/js  桌宠窗口：气泡、拖拽、缩放、鼠标穿透
  settings.*       设置窗口：换图裁剪、尺寸、AI 配置
  panda.js         默认熊猫 SVG（自绘，带呼吸/眨眼/摇耳动画）
scripts/make-assets.js  用 Electron 渲染并导出图标
.github/workflows/      构建校验与 Release 发布流水线
```

配置文件位置：

- Windows：`%APPDATA%\PandaPet\config.json`
- macOS：`~/Library/Application Support/PandaPet/config.json`

## 版本发布流程

版本号写在 `package.json` 的 `version` 里，发布时打 tag 即可，GitHub Actions 会自动在 Windows 上打包并把安装包上传到 Release：

```bash
# 1. 修改 package.json 的 version，例如 0.1.1
git commit -am "chore: release v0.1.1"
git push
# 2. 打 tag 并推送，触发 .github/workflows/release.yml
git tag v0.1.1
git push origin v0.1.1
```

流水线产物：`PandaPet-Setup-x.y.z.exe`、`PandaPet-Portable-x.y.z.exe`、`latest.yml`（供后续自动更新使用）。

## 常见问题

**为什么熊猫不出现？** 它默认出现在屏幕右下角；如果被其他窗口挡住，可在托盘菜单里点「显示桌宠」，或勾选「总在最前」。

**为什么点不到熊猫？** 透明区域是鼠标穿透的，只有熊猫本体和气泡可以点。托盘菜单可以关闭穿透。

**AI 一直用内置文案？** 检查 API URL 是否包含 `/v1`、Key 是否有效、模型名是否存在；用「测试一句」能看到具体报错。请求超时时间为 25 秒。

**GIF 不显示动画？** 请确认文件本身是动态 GIF/WebP，静态 GIF 不会动。

**卸载会删除我的配置吗？** 不会，配置文件保留在应用数据目录，重新安装后仍可使用。

## 技术栈

Electron + 原生 HTML/CSS/JS（无前端框架），`electron-builder` 打包，GitHub Actions 自动发布。

## License

[MIT](LICENSE) © 2026 vee2046

> 本项目与任何官方机构无关；AI 生成内容仅供娱乐与情绪陪伴，请以轻松心态使用。