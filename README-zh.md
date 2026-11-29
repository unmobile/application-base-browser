# Application Base Browser

翻译过来就是"应用程序基座浏览器"，一个基于 Electron 的轻量级"网页壳子"程序，而 Electron 内部其实就是一个 Chromium 浏览器，所以主要功能就是可以非常简单的把网页变成应用程序的样子的浏览器。

把指定的本地/远程站点固定到一个窗口里显示，按说本地的html文件应该也是，毕竟Electron里面的本质就是一个 Chromium 浏览器。
支持窗口模式 / 全屏模式、连接失败提示页、ESC 退出、多显示器定位、命令行诊断参数等。
适合把内部系统、看板、展示页等"钉"在一块屏上长期运行。

---

## 一、为什么要做这个工具

> 本段为纯吐槽，不爱看的可以跳过

起源于两个相关的事儿：

1. Chrome 和 Chromium 内核的浏览器的本质要求声音及有有声视频自动需要有一个叫 MIT 交互评估，简单说是就他会评估你确定经常看这个站点的视频或声音，而且是真实操作，并不是脚本进行自动操作，才允许页面中的音频或有声视频自动播放，对网站的打分可以在浏览器里输入 chrome://media-engagement/ 查看，详细原因可以自己去查，但事实其实也没有那么严格，经过测试基本 F5 刷新一下就可以了。

2. 最近 Deepseek Harness 挺火的，就弄了一个，看还有开启动画挺好看的，还挺有仪式感的，原打算用脚本打开 chrome --app 方式使用应用模式打开使用，但因为问题 1 ，所以开启动画视频或音频就无法播放，只能看静音的，因为浏览器认为你没有交互，所以不允许播放音频，所以就缺少了些仪式感，真是查了好多资料，也试了很多方法，只有唯一的解法，就是不断的打开，反复的访问这个站点，会不断的提高 chrome 对这个站点的打分，然后降低拦截音频自动播放的概率，有说加参数--autoplay-policy=no-user-gesture-required，但也没什么用的，所以一狠心就打算搞这么个工具，为了让使用 DSH 有些仪式感。

至于可以通过修改配置文件中的网站的url地址，可以把任意原网站变成应用这种用法，完全是副产品，原目的仅仅是为了让 DSH 的页面可以在启动时自动播放有声的启动视频动画，以增加仪式感而已。

其实我也知道要想把web网站变成应用直接用 Electron 就可以了，但那不还是得写代码嘛，我这个改一下配置文件就好了。

最后想要说其实解决 Chromium 这类核心的自动播放声音的解法和结果，非常意外发现刚打开时只会播放被静音了的视频，然后无意按了一下 F5 刷新了一下页面，竟然有声音了，然后这个程序的解法就出来了，让程序替我按 F5，也就是 Electron 替我按 F5 刷新，不是用JS脚本在页面里发刷新命令，因为在页面里的刷新指令不被浏览器认为是交互，所以不会计算评分，默认我设置的是刷新1次基本就可以了，配置里也可以修改自动刷新次数，0=不进行自动刷新操作，如果有的站点不可以随便刷新，那就设置成0就可以了；

这种方式只是尽量提高浏览器认可并加分，尽量减少自动播放开启动画声音被拦截静音的概率，但也无法保证会100%解决。

---

## 二、环境准备

### 2.1 版本基准（实测可用）

| 工具 | 版本 |
|---|---|
| Node.js | v24.22.3 |
| npm | 11.19.1 |

只要 Node ≥ 18、npm ≥ 9 一般都可以；上面这组是本仓库开发时实测通过的版本。

### 2.2 方式 A：用系统里已装好的 Node（最简单）

如果你电脑上已经正常安装了 Node / npm，并且 `node -v`、`npm -v` 能正常打印版本，
那么跳过本节，直接看 [第三节 国内源配置](#三国内源配置) 即可。

### 2.3 方式 B：绿色版临时环境（不污染系统，推荐）

如果你不想往系统里装 Node，或者要保持环境干净，可以用一份"解压即用"的绿色版 Node。
约定目录结构如下（与下面批处理配套）：

```
项目根目录/
├─ node/            # 绿色版 Node 的可执行文件目录（node.exe 在这里）
├─ npm-cache/       # npm 缓存目录（自动创建）
├─ npm-global/      # npm 全局目录，含一份 .npmrc（自动创建）
├─ project/         # 本工程源码（package.json / main.js 等在这里）
└─ dev.bat          # 下面的启动脚本
```

把下面内容保存为项目根目录的 `dev.bat`，双击运行：它会**只在当前这个命令行窗口里**临时把
绿色版 Node 的 PATH、缓存、全局目录配置好，关掉窗口就全部还原，不影响系统环境变量。

```bat
@echo off

set BASE_DIR=%cd%\
set PATH=%BASE_DIR%node;%PATH%

set NPM_CONFIG_CACHE=%BASE_DIR%npm-cache
set NPM_CONFIG_PREFIX=%BASE_DIR%npm-global
set NPM_CONFIG_USERCONFIG=%BASE_DIR%npm-global\.npmrc

set PATH=%BASE_DIR%npm-global;%PATH%

cd /d %BASE_DIR%project

echo ========================================
echo  Node.js: %BASE_DIR%node
echo  npm cache: %BASE_DIR%npm-cache
echo  npm global: %BASE_DIR%npm-global
echo  当前目录: %CD%
echo ========================================
echo.

cmd /k
```

> 运行 `dev.bat` 后会进入一个已配好环境的 cmd 窗口（停在 `project/` 目录），
> 后面的 `npm install` / `npm start` 等命令都在这个窗口里执行。

---

## 三、国内源配置

直接走官方源在国内会非常慢甚至超时，分两层配镜像：**npm 依赖镜像** 和 **Electron 二进制镜像**。
两者互相独立，缺一不可——很多人只配了 npm 镜像，结果卡在 Electron 下载。

### 3.1 npm 依赖镜像（装依赖用）

临时只对当前窗口生效（推荐，不污染全局配置）：

```bat
set NPM_CONFIG_REGISTRY=https://registry.npmmirror.com
```

> 注意：网上常见的"把 registry / disturl / electron_mirror 等写进全局 `~/.npmrc`"的做法，
> 在新版 npm 下会刷一堆 `npm warn Unknown user config ...` 警告（因为新版 npm 不再认识这些自定义键）。
> 推荐用上面的**临时环境变量**，或在本项目根目录单独放一份 `.npmrc`，不要写全局。

### 3.2 Electron 二进制镜像（最容易卡）

Electron 的可执行文件不是 npm 包，而是安装后由脚本从另一处下载的，**必须单独设环境变量**，否则下载会极慢或失败。在当前窗口里执行：

```bat
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
set ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
set SASS_BINARY_SITE=https://npmmirror.com/mirrors/node-sass/
```

设好上面这些之后，再执行 `npm install`，npm 依赖和 Electron 二进制都会走国内镜像。

## 四、运行方法

### 4.1 方式一：不编译，用源码直接跑

在配好环境的窗口里（`project/` 目录下）执行：

```bat
npm install
npm start
```

`npm start` 实际执行的是 `electron .`。带诊断参数时，**参数必须写在 `--` 之后**
（`--` 之前的归 npm，之后的原样传给程序）：

```bat
npm start -- --help
npm start -- --version
npm start -- --list-displays
```

也可以绕过 npm 直接跑：

```bat
npx electron . --help
```

#### 命令行诊断参数

| 参数 | 作用 |
|---|---|
| `--help` | 列出全部命令行参数及用法说明 |
| `--version` | 打印程序版本、实际读取的 config 路径、合并后的有效配置（排查"配置生效没生效"最有用） |
| `--list-displays` | 打印每块显示器的「程序内序号 / id / 是否主屏 / 位置 / 分辨率」对照表，然后退出。把你想要那块屏的**序号**填进 `config.json` 的 `window.display` |

> 拔插 / 更换显示器后，程序内序号可能变化，重新跑一次 `--list-displays` 确认即可。

### 4.2 方式二：编译打包成 exe 运行

打包命令：

```bat
npm run build
```

> 若 `package.json` 的 `scripts` 里没有 `build`，可临时用 `npx electron-builder`。

打包产物在 `dist/` 目录下（绿色版 / 安装版由 `package.json` 的 `build` 配置决定）。

打包后的目录里：

- 主程序 exe：双击即可运行；
- `config.json`：在 **exe 同级目录**，可用记事本直接修改，改完**重启程序即生效**，无需重新打包；
  （它被刻意排除在 asar 之外、放在 exe 旁边，就是为了现场可改）；
- `data/`：本浏览器的登录态等用户数据目录，同样在 exe 同级。

打包后用诊断参数：

```bat
Application-Base-Browser.exe --help
Application-Base-Browser.exe --list-displays
```

#### 主要配置项（`config.json`）

| 参数 | 含义 |
|---|---|
| `url` | 要打开的站点地址 |
| `window.mode` | `windowed`（带框，默认）/ `fullscreen`（全屏） |
| `window.maximized` | `true` 时窗口模式启动即最大化（撑满屏但保留边框与任务栏，**仅 `windowed` 生效**） |
| `window.x` / `window.y` / `window.width` / `window.height` | 仅 `windowed` 生效的窗口位置与大小（`maximized:true` 时启动被最大化临时盖住，向下还原后回到这里的尺寸） |
| `window.display` | 全屏时铺到第几块屏（从 1 起；用 `--list-displays` 查序号） |
| `esc.enabled` / `esc.hintText` / `esc.armTimeout` | ESC 退出相关 |
| `error.exitHint` | 错误页上的退出指引文案 |
| `features.autoplay` / `features.disableMediaRouter` / `features.contextMenu` | 自动播放 / 投屏 / 右键菜单开关 |

> 配置文件里以 `_xxx说明` 开头的行是给阅读用的注释，程序读取时自动忽略。
