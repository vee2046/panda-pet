# 🐼 熊猫崽崽 PandaPet

<p>
  <img src="docs/hero.png" alt="熊猫崽崽桌宠" width="720" />
</p>

一只坐在你桌面上的**大熊猫幼崽**。它会安静地陪着你上班，隔一段时间冒一句 30 字以内的暖心话——由 AI 现写，不重复、不说教。

- **Windows 优先**：提供 NSIS 安装版与免安装便携版，版本通过 [GitHub Releases](../../releases) 发布
- **完全可换形象**：内置「毛绒崽崽」动态形象（6 个姿态轮播）与手绘熊猫两套预设，也支持图片、GIF、APNG、WebP 动图与 MP4 / WebM 动态形象（Live 图）
- **形象历史**：用过的自定义形象自动保留最近 8 个，缩略图一点就能切回来，取景也一并记住
- **按比例裁图**：画面固定 350 : 300，可拖动、可缩放取景，尺寸自定义时比例不变
- **AI 暖心话**：任意 OpenAI 协议接口，填好 API URL 与 API Key 即可使用；不填 Key 也有内置文案兜底
- **轻量不打扰**：透明无边框窗口、置顶显示、可拖拽、可缩放到任意大小，透明区域鼠标穿透
- **自带更新检查**：设置 → 关于里自动检查最新版本，发现更新可一键下载并启动安装（带下载进度条，托盘菜单也能手动检查）
- **开机自启**：设置 → 启动里一键开关，登录系统后静默回来
- **体积很小**：Rust + Tauri 2 + 系统自带 WebView2，安装版 **约 4.1MB**、便携版 **约 7.3MB**（上一版 Electron 是 116MB）

## 界面预览

| 桌面上的样子 | 设置界面 |
| --- | --- |
| <img src="docs/preview.png" width="350" alt="桌宠" /> | <img src="docs/settings.png" width="560" alt="设置界面" /> |

## 下载安装

前往 [Releases](../../releases) 页面下载最新版本：

| 文件 | 大小 | 说明 |
| --- | --- | --- |
| `PandaPet-Setup-x.y.z.exe` | 约 4.1MB | 安装版，可选安装目录，创建桌面与开始菜单快捷方式 |
| `PandaPet-Portable-x.y.z.exe` | 约 7.3MB | 免安装便携版，双击即用 |

> 应用未做代码签名，Windows SmartScreen 可能提示「未知发布者」，点击「更多信息 → 仍要运行」即可，也可以自行从源码构建。
>
> 使用系统自带的 WebView2 渲染界面；Windows 11 与较新的 Windows 10 已内置，极老的系统会在安装时自动下载运行时。

## 怎么玩

| 操作 | 效果 |
| --- | --- |
| 左键拖动熊猫 | 移动位置（位置会被记住） |
| 单击熊猫 | 说一句「再见」，4 秒后连熊猫一起收起，下次到点自己回来 |
| 拖动右下角小三角 | 等比例缩放窗口 |
| 右键熊猫 / 托盘图标 | 打开菜单、设置、隐藏、退出 |
| 托盘菜单 | 显示 / 隐藏、说一句、鼠标穿透、总在最前、检查更新、关于、退出 |

- 暖心话的气泡浮在熊猫**头顶**，冒泡时熊猫会稍微缩小、把头顶让给气泡；气泡不会自己消失，会一直留着，直到你点一下熊猫道别、从托盘隐藏桌宠，或者下一句把它替换掉。
- 点一下熊猫，它会道个别然后**连同整个桌宠一起消失**，等到下一次冒泡时间再自己回来；这段时间里可以从托盘「显示桌宠」叫出来，或者直接关掉提醒让它一直待着。
- 告别语按剩余时间换说法：5 分钟以内「我很快就回来，就一小会儿。」；1 小时以内报分钟「你先忙，20分钟后再来。」；更久才报钟点「你先忙着吧，16点我再回来。」

- 默认尺寸 **350 × 300**，可在「显示尺寸」里改成 210 ~ 1050 之间的任意宽度，高度按 7 : 6 自动换算，**比例不可修改**。
- 透明区域默认鼠标穿透，不会挡住你点桌面图标；托盘菜单里可以关掉。
- 首次启动约 25 秒后会说第一句，之后按设置的间隔（默认 30 分钟）提醒。
- 只允许运行一个实例，再次双击会唤出已经在跑的那只熊猫。

## 开机自启

「设置 → 启动」里打开「开机自动启动」，就会写入系统登录项（Windows 用当前用户的启动项，macOS 用 LaunchAgent），登录后熊猫自动回到桌面，静默运行、不弹窗、不抢焦点。关掉开关会立即从登录项移除；卸载时也会一并清理。

## 换成你自己的形象

打开「设置 → 外观形象」：

0. 顶部两张内置预设卡片可随时切换：「毛绒崽崽」是默认的毛绒写真动画（6 个姿态轮播），「手绘幼崽」是原来的手绘熊猫；
1. 点「更换图片 / 动图」，选择文件；
2. 在预览框里**拖动画面调整位置、滚轮或滑杆缩放**，框内所见即桌面上所得；
3. 想回到熊猫，点「恢复默认熊猫」；换过的自定义形象会留在下方「用过的形象」里，点缩略图即可切回，旁边的「清空记录」会一并清理这些副本。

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

### 提醒方式

「设置 → 暖心话 → 提醒方式」里二选一：

| 方式 | 说明 |
| --- | --- |
| 按间隔 | 每隔 N 分钟说一句（N 可填 1 ~ 240，默认 30） |
| 按整点 | 只在选中的整点说，可多选 0 ~ 23 点，默认 9–18 点，并提供「9–18 点 / 全部 / 清空」快捷选择 |

选「按整点」时，程序会算好距离下一个选中整点还有多久，到点自动说一句；跨天、改配置都会重新计算。

## 版本与更新

- 打开「设置 → 关于」会自动检查一次 GitHub 上的最新 Release，也可以点「检查更新」手动再来一次；
- 有新版本时「关于」旁边会出现小绿点，点「下载并安装」会把安装包下载到临时目录并自动启动它，下载过程中显示进度条与百分比，装完重新打开即可；
- 托盘菜单里也有「检查更新…」，会弹窗告诉你是最新版还是有新版本；
- 检查走的是 `https://api.github.com/repos/vee2046/panda-pet/releases/latest`，匿名请求，遇到网络异常只会提示「检查失败」，不影响桌宠本身。

## 本地开发

需要三样东西：**Rust 工具链**（`rustup` 安装稳定版）、**Node.js 18+**（只用来跑 Tauri CLI）、以及系统 WebView：

- Windows：WebView2 运行时（Win11 自带）
- macOS：Xcode Command Line Tools
- Linux：`webkit2gtk-4.1` 等依赖

```bash
npm install           # 安装 Tauri CLI
npm run dev           # 开发模式启动（会编译 Rust）
npm run build:win     # 打 Windows 安装包（产物在 src-tauri/target/release/bundle/nsis/）
npm run icon          # 用 build/icon.png 重新生成全平台图标
```

项目结构：

```
src-tauri/
  Cargo.toml            Rust 依赖与版本号
  tauri.conf.json       窗口、CSP、打包配置（版本号也要改这里）
  capabilities/         前端可用的最小权限集合
  icons/                由 build/icon.png 生成的图标
  src/main.rs           窗口、托盘、右键菜单、拖拽/缩放、透明区域穿透、定时任务
  src/config.rs         配置读写与校验（appDataDir/config.json）
  src/ai.rs             OpenAI 协议请求、30 字清洗、内置兜底文案
src/
  pet.html/css/js       桌宠窗口：气泡、拖拽、缩放
  settings.html/css/js  设置窗口：换图裁剪、尺寸、AI 配置
  bridge.js             把 Rust 命令适配成 window.petApi，给上面两个页面复用
  panda.js              默认熊猫 SVG（自绘，带呼吸/眨眼/摇耳动画）
.github/workflows/      构建校验与 Release 发布流水线
```

配置文件位置：

- Windows：`%APPDATA%\com.vee2046.pandapet\config.json`
- macOS：`~/Library/Application Support/com.vee2046.pandapet/config.json`

自定义形象会复制到同目录下的 `media/` 里。

## 版本发布流程

版本号写在 `src-tauri/tauri.conf.json` 与 `src-tauri/Cargo.toml` 里（两处保持一致），发布时打 tag 即可，GitHub Actions 会在 Windows 上编译 Rust 并打包上传：

```bash
# 1. 修改两个文件里的 version，例如 0.2.1
git commit -am "chore: release v0.2.1"
git push
# 2. 打 tag 并推送，触发 .github/workflows/release.yml
git tag v0.2.1
git push origin v0.2.1
```

流水线产物：`PandaPet-Setup-x.y.z.exe`、`PandaPet-Portable-x.y.z.exe`。

## 常见问题

**为什么熊猫不出现？** 它默认出现在屏幕右下角；如果被其他窗口挡住，可在托盘菜单里点「显示桌宠」，或勾选「总在最前」。

**为什么点不到熊猫？** 透明区域是鼠标穿透的，只有熊猫本体、气泡和右下角缩放把手可以点。托盘菜单可以关闭穿透。

**AI 一直用内置文案？** 检查 API URL 是否包含 `/v1`、Key 是否有效、模型名是否存在；用「测试一句」能看到具体报错。请求超时时间为 25 秒。

**GIF 不显示动画？** 请确认文件本身是动态 GIF/WebP，静态 GIF 不会动。

**为什么安装包这么小，会不会缺少运行库？** 界面用的是 Windows 自带的 WebView2，不需要把浏览器内核打进安装包；这也是它比 Electron 版本小两个数量级的原因。

**卸载会删除我的配置吗？** 不会，配置文件保留在应用数据目录，重新安装后仍可使用。

## 技术栈

Rust + Tauri 2（系统 WebView2 / WKWebView），原生 HTML/CSS/JS 无前端框架，`tauri build` 打出 NSIS 安装包，GitHub Actions 自动发布。

## License

[MIT](LICENSE) © 2026 vee2046

> 本项目与任何官方机构无关；AI 生成内容仅供娱乐与情绪陪伴，请以轻松心态使用。