# 91吃瓜阅读助手（91cg-reader）

Chrome MV3 浏览器扩展，为 **91吃瓜（91cg）** 站点提供阅读增强与广告拦截。

**English**：A site-specific Chrome MV3 extension for **91cg (91吃瓜)** — ad & popup blocking, infinite scroll, encrypted-image fix, floating video player, and HLS/m3u8 video download.

> **站点专属工具**：目标站域名会频繁更换，因此本插件采用**页面结构识别**而非域名/站名判断，随站点结构稳定生效。
> **主站地址**：https://gitlab.com/91cg666/91cg （域名会更换，最新可用入口以该页为准）

## ✨ 功能

- 🚫 **广告 / 弹窗拦截** — `declarativeNetRequest` 网络请求拦截 + 广告元素移除 + 外域弹窗/跳转拦截
- 🧹 **自推广内容清理** — 下载 APP / 福利导航 / 微信 QQ 群等推广内容
- 🔞 **年龄验证绕过** — 自动跳过「年满 18 岁」遮罩
- ♾️ **无限滚动分页** — 列表页滑到底自动加载下一页，并回显页码
- 🖼️ **加密图床懒加载修复** — 修复超出一页后图片无法加载的问题
- 💬 **评论抽屉** — 右下角浮动按钮，一键展开评论区，无需滚动到底部
- 🎬 **视频悬浮小窗** — 播放器可搬进页面内悬浮窗（默认展开、可拖拽），滚动阅读时持续播放
- 📥 **视频下载** — 自动抓取 HLS(m3u8)/直链 mp4，拉取分片、AES-128 解密、合并后保存（fMP4→`.mp4`，TS→`.ts`）
- 📱 **竖屏播放器适配** — 等比缩小 + 全屏放大
- 🧠 **结构识别** — 不依赖域名，适配站点域名轮换

> 视频下载说明：仅支持常规 HLS（点播）与直链 mp4；不支持直播和 DRM。TS 流保存为 `.ts`，可用 VLC / PotPlayer 播放。

## 🖼️ 效果预览

![视频悬浮与视频下载 改动前后对比示意图](docs/before-after.png)

## 🛠️ 安装

**普通用户（推荐）**：不用编译，直接下载打包好的扩展加载即可 👇

1. 到 [Releases](https://github.com/advence-liz/91cg-reader/releases) 下载最新的 `91cg-reader-vX.Y.Z.zip`
2. 解压到一个固定文件夹（解开后里面能直接看到 `manifest.json`）
3. 打开 `chrome://extensions/` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择该文件夹

详细步骤与使用说明见 **[INSTALL.md](./INSTALL.md)**。

<details>
<summary>开发者：从源码安装</summary>

1. 克隆本仓库
2. `chrome://extensions/` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择仓库根目录

</details>

## 📦 打包与发布（GitHub Actions 自动）

打包由 `.github/workflows/release.yml` 自动完成，**发布即打包**，无需本地手动操作：

- **推送 `main` 分支** → 自动读取 `manifest.json` 版本号并打包，产物作为 Actions 构建产物（Artifact）供下载。
- **推标签 `v*`（如 `v1.1.0`）** → 在打包基础上**自动创建 GitHub Release**，附带 `91cg-reader-v<version>.zip`。
- **手动触发** → Actions 页面选 `Build & Release` → `Run workflow`。

产物命名：`91cg-reader-v<version>.zip`。

> 本地也可 `./build.sh` 打包，输出到 `dist/91cg-reader-v<version>.zip`（与 CI 一致，可选）。

## 🏗️ 技术实现

- **MV3**：`declarativeNetRequest`（含 `modifyHeaders` 跨域绕过）、service worker 后台
- **视频下载**：`webRequest` 抓流地址 + `offscreen` 文档执行分片拉取/AES 解密/合并（service worker 无法创建 blob URL）
- **内容脚本**：隔离世界（isolated world）+ 主世界（MAIN world）双脚本协同，绕过运行时 CSP 注入限制
- **结构识别**：`.opt-video .dplayer`、`.page-navigator`、`img[data-xkrkllgl]` 等站点独有结构，而非域名/站名

## 📁 目录结构

```
.
├── manifest.json          # MV3 清单
├── scripts/               # 内容脚本 / 后台 / 主世界脚本 / offscreen 下载器
├── rules/                 # DNR 静态规则
├── popup/ options/        # 弹窗与设置页
├── icons/                 # 图标
├── .github/workflows/     # GitHub Actions 自动打包 / 发布
├── build.sh               # 本地打包脚本（可选）
└── LICENSE
```

## ⚠️ 免责声明

- 本插件仅用于**个人学习与研究**，旨在改善目标站点的浏览体验。
- 本插件**不隶属于目标站点**，与目标站点及其运营方无任何关联。
- 请遵守当地法律法规；因使用本插件产生的任何后果由使用者自行承担。
- 本插件不收集、不上传任何个人数据。

## 📄 License

[MIT](./LICENSE)
