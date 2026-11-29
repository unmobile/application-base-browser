/* =====================================================================
 * Application Browser - 主进程入口
 * ---------------------------------------------------------------------
 * 一句话：这是一个"没有地址栏的浏览器外壳"。它按 config.json 里的参数
 *         打开指定站点，做成像 App 一样的全屏/带框窗口，绿色免安装。
 *
 * 本文件分 8 块，从上到下依次是：
 *   一、读取配置文件         - 把 config.json 读进来，缺啥补啥
 *   二、命令行开关           - 自动播放/投屏等，必须在窗口创建前设
 *   三、用户数据目录         - 登录态 token 存哪
 *   四、挑选目标显示器       - 全屏时铺到第几块屏
 *   五、创建窗口             - 按 mode 决定全屏还是带框
 *   六、错误页               - 加载失败时显示
 *   七、ESC 退出             - 二次确认防误触
 *   八、诊断命令行 + 启动入口
 *
 * 给不懂代码的你：每块开头都有【干什么/为什么/填错会怎样】三句说明，
 * 改配置请改 config.json，不要改这里的代码。
 * ===================================================================== */

const { app, BrowserWindow, screen, Menu, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

/* =====================================================================
 * 一、读取配置文件（config.json）
 * ---------------------------------------------------------------------
 * 【干什么】从程序旁边读一个 config.json，把它和"内置默认值"合并成最终配置。
 * 【为什么】这样现场改地址、改全屏/带框、改屏幕号，只要用记事本改 config.json
 *           重启即可，不用重新打包。
 * 【缺省行为】config.json 不存在、内容写坏、或某一项漏填 - 都不会报错，
 *            自动退回 DEFAULTS 里的默认值，保证"删了配置也能裸跑"。
 * ===================================================================== */

// config.json 的位置：
//   开发态（直接 electron .）-> 放在项目根目录（和 main.js 同级）
//   打包后（双击 exe）       -> 放在 exe 同级目录（和 data 文件夹一样，
//                             不打进 app.asar，所以现场能直接看到并编辑）
function getConfigPath() {
    if (!app.isPackaged) {
        return path.join(__dirname, 'config.json');
    }
    return path.join(path.dirname(app.getPath('exe')), 'config.json');
}

// 内置默认值：所有可配置项的"出厂设置"。
// 这里的值和当初代码里写死的值保持一致，目的是 -
// 万一用户没有 config.json，程序行为和老版本一模一样，安全。
const DEFAULTS = {
    url: 'http://127.0.0.1:3080',          // 唯一站点地址：首屏、失败重试、错误页显示都用它
    window: {
        windowTitle: 'Application Base Browser',  // 显示在窗口标题栏上的名称
        mode: 'windowed',                  // windowed=带框可拖 | fullscreen=全屏。默认带框，防止一上来全屏不知道怎么退出
        maximized: false,                   // windowed 下是否"启动就最大化"（撑满屏但仍显示边框+底部任务栏）。仅 windowed 生效；fullscreen 忽略
        x: 0,                              // 窗口左上角 X（像素）。仅 windowed 生效；fullscreen 忽略
        y: 0,                              // 窗口左上角 Y（像素）。仅 windowed 生效；fullscreen 忽略
        width: 1280,                       // 窗口宽。仅 windowed 生效
        height: 800,                       // 窗口高。仅 windowed 生效
        backgroundColor: '#000000',        // 背景色，站点还没加载出来时先显示这个色，避免白屏闪一下
        display: 1
    },
    esc: {
        enabled: true,                     // 是否启用 ESC 退出
        hintText: '再按一次 ESC 退出程序',  // 站点内第一次按 ESC 时，顶部浮层提示的文字
        armTimeout: 3000                   // 第一次按 ESC 后，隔多少毫秒没按第二次就取消（复位）
    },
    error: {
        exitHint: '按 ESC 或 Alt+F4 退出程序（macOS 按 Command+Q），重新连接请重启本程序'
        // 错误页底部那行"怎么退出"的指引文字
    },
    features: {
        autoplay: true,                    // 是否解除"必须用户点一下才允许播放声音/视频"的限制
        autorefreshTimes: 1,               // 启动自动刷新的【次数】：0=不刷新，1=刷1次，3=刷3次……每完成一次加载再刷下一次，刷够就停。值越大起播越稳，但闪的次数越多
        autorefreshDelay: 0,               // 首次页面加载完成后，隔多少毫秒再自动刷新；exe 冷启动仍偶发静音就调大到 300~500
        autorefreshTimeout: 2000,          // 【刷新超时·毫秒】每次刷新最多等这么久；到点还没加载完就把本轮当作完成、直接刷下一次。0=不启用(一直等加载完)。只作用于被遮挡隐藏的刷新页，最终正常页不受影响
        disableMediaRouter: true,          // 是否关闭投屏（Chromecast 类）功能
        contextMenu: false,                // false = 屏蔽右键（不给右键）；true = 弹出常用右键菜单
        bootGate: true,                    // 就绪门：卡住应用起播，等窗口就绪(显示+聚焦)后再放行（官方桌面版同款机制）
        bootGateFocusDelay: 0            // 页面加载完成后，隔多少毫秒再放行起播；exe 冷启动仍偶发静音就调大到 600~800
    },
    hotkey: {
        fullscreen: { enabled: true, key: 'F11' },   // 测试3：全屏/非全屏来回切换（浏览器那种 F11）
        refresh: { enabled: true, key: 'F5' }      // 测试2：刷新键（普通浏览器那种重新载入）
    }
};

// 把"用户填的 config"和"内置默认值"深合并：
// 用户填了的用用户的，没填的用默认。只往下找对象层级，数组/标量直接覆盖。
function deepMerge(base, over) {
    // 先以 base（默认值）为底，拷一份出来当结果，避免污染 DEFAULTS
    const result = Object.assign({}, base);
    if (!over || typeof over !== 'object') return result;   // over 不是对象就直接用底
    for (const key of Object.keys(over)) {
        const bv = result[key];
        const ov = over[key];
        // 只有"默认值这里是对象、用户这里也是对象"时才递归合并；否则用户的值直接覆盖
        if (bv && typeof bv === 'object' && !Array.isArray(bv) &&
            ov && typeof ov === 'object' && !Array.isArray(ov)) {
            result[key] = deepMerge(bv, ov);
        } else {
            result[key] = ov;
        }
    }
    return result;
}

// 真正读配置：读文件 -> 解析 JSON -> 和默认值合并。任何一步出错都退回默认值。
function loadConfig() {
    try {
        const p = getConfigPath();
        const raw = fs.readFileSync(p, 'utf-8');
        const userCfg = JSON.parse(raw);
        return deepMerge(DEFAULTS, userCfg);
    } catch (e) {
        // 文件不存在 / JSON 写坏了（多个逗号、少个括号等）都会走到这里。
        // 不弹窗打断用户，只在控制台提示一行，然后用默认值继续跑。
        console.warn('[config] 读取或解析 config.json 失败，已使用内置默认值。原因：', e.message);
        return deepMerge(DEFAULTS, {});   // 等于直接用默认值
    }
}

// cfg 是全局唯一的"最终生效配置"，后面所有地方都读它，不再各自解析。
const cfg = loadConfig();

/* =====================================================================
 * 二、命令行开关
 * ---------------------------------------------------------------------
 * 【干什么】告诉底层 Chromium 内核：要不要放开自动播放、要不要关投屏。
 * 【为什么】这两项必须在 app ready（窗口创建）之前设置才生效，所以放在很靠前。
 * 【联动】由 config 的 features.autoplay / features.disableMediaRouter 控制，
 *        关掉了就不追加这个开关。
 * ===================================================================== */
if (cfg.features.autoplay) {
    // 解除自动播放限制：页面里的音视频可以在没有用户点击的情况下自动播
    app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
}
if (cfg.features.disableMediaRouter) {
    // 关掉投屏探测，展示机上不需要，也避免弹出投屏小图标
    app.commandLine.appendSwitch('disable-features', 'MediaRouter');
}

/* =====================================================================
 * 三、用户数据目录（登录态 / token 存哪里）
 * ---------------------------------------------------------------------
 * 【干什么】把 Electron 的 userData 指到程序旁边的 data 文件夹。
 * 【为什么】绿色免安装的核心：登录态跟着程序文件夹走，拷到别的机器还在，
 *           且重装/换机不受系统 AppData 影响。
 * 【路径】开发态=项目下 data；打包后=exe 同级 data。
 * ===================================================================== */
const isDev = !app.isPackaged;
const dataDir = isDev
    ? path.join(__dirname, 'data')
    : path.join(path.dirname(app.getPath('exe')), 'data');
app.setPath('userData', dataDir);

/* =====================================================================
 * 三·补、单实例锁（防止多开 / 防止 data 被抢）
 * ---------------------------------------------------------------------
 * 【干什么】程序启动第一时间问系统："这个程序是不是已经有一个在跑了？"
 *           已经有 -> 本实例立刻安静退出，绝不再开第二个；同时把已经
 *                     开着的那个窗口唤回前台（再点图标/再双击 exe 的
 *                     体验，就变成"切回原来的窗口"，而不是开新的）。
 * 【为什么】你观察到的"开第二个又要输入 token"，根因就在这里：
 *           Electron 会对 userData 目录（就是 data 文件夹）加一把**独占
 *           文件锁**。第一个实例拿着这把锁，第二个实例想用同一个 data
 *           却抢不到干净的登录态 profile，结果就是 token 读不出来、
 *           被迫重新登录，严重时两个实例互相写、登录态损坏。
 *           正确解法不是"想办法让第二个也能读 data"，而是从一开始就
 *           **只允许跑一个实例**，从根上杜绝抢 data。
 * 【诊断参数豁免】--help / --version / --list-displays 这三个"只看信息、
 *           不建窗口、不碰 data"的命令不受单实例限制：就算主程序正开着，
 *           也允许它们照常打印后退出，不挡你现场排查。
 * 【开关】默认强制单实例。万一某台机器真需要同时开多个，把下面 if 块
 *        整段注释掉即可（但会重现 token 打架问题，不建议）。
 * ===================================================================== */
const _argv = process.argv;
const _isDiag = _argv.includes('--help') ||
                _argv.includes('--version') ||
                _argv.includes('--list-displays');
if (!_isDiag && !app.requestSingleInstanceLock()) {
    // 拿不到锁 = 已有实例在运行。本实例直接退出：不建窗、不连站点、不碰 data。
    console.log('[single-instance] 检测到本程序已有实例在运行，本次启动直接退出（不会重复登录、不会动 data）。');
    app.quit();
}
// 拿到锁的"主实例"负责响应"再次启动"：把已有窗口唤回前台。
app.on('second-instance', () => {
    if (win) {
        if (win.isMinimized()) win.restore();
        if (!win.isVisible()) win.show();
        win.focus();
    }
});

/* =====================================================================
 * 运行期状态变量（全局共享的几个小状态）
 * --------------------------------------------------------------------- */
let win = null;            // 主窗口对象
let escArmed = false;      // ESC 是否已"按下第一次、等待第二次"
let escTimer = null;       // 第一次按 ESC 后的复位定时器
let inErrorPage = false;   // 当前窗口是否正停在错误页（防止错误页又触发失败处理的死循环）
let bootGateReleased = false; // 就绪门是否已放行（保证只放行一次）
let autorefreshCount = 0;       // 启动自动刷新【已执行】的次数（配合 features.autorefreshTimes，刷够指定次数就停）
let autorefreshPending = false;     // 当前是否正“等某个隐藏页加载完，以便推进下一次刷新”（超时竞速用标志位）
let autorefreshTimeoutTimer = null; // 当前这一轮刷新的超时定时器 id（超时=不等加载完，直接算本轮完成）

// 自动刷新的"遮挡 + 静音"是否启用：autorefreshTimes>0 才启用。
// autorefreshTimes=0 时根本没有刷新页，不需要遮挡与静音，行为与从前完全一致。
const refreshHideActive = (() => {
    let t = parseInt(cfg.features.autorefreshTimes, 10);
    return Number.isFinite(t) && t > 0;
})();

/* 遮挡机制（本轮改为 preload 方案，杜绝"撤不掉→永久黑屏"）
 * ---------------------------------------------------------------------
 * 上一版用 debugger 往每个文档注一条透明样式、再靠 removeScriptToEvaluateOnNewDocument
 * 撤销。撤销一旦不生效（或注册等待卡住了 loadURL），最终页会被遮成透明、只露出
 * config 的背景色 -> 整屏黑、像卡住不动。这正是你遇到的现象。
 * 现在改由 preload.js 在"每个文档创建、站点任何脚本之前"同步问主进程"要不要遮挡"，
 * 主进程按已加载文档的序号判定：前 autorefreshTimes 个文档遮挡，第 (times+1) 个
 * （最终正常页）天然不遮挡。遮挡由序号自动结束，不再需要"撤销"，也就不会卡死在黑屏。 */
let occlusionDocCount = 0;                  // 已经询问过遮挡的顶层文档数（每个文档的 preload 问一次）
let occlusionEnabled  = refreshHideActive;  // 遮挡总开关：autorefreshTimes=0 时关闭；进错误页时关闭
let autorefreshTimesEff = (() => {          // 解析后的刷新次数（非法值按 0）
    let t = parseInt(cfg.features.autorefreshTimes, 10);
    return (Number.isFinite(t) && t > 0) ? t : 0;
})();
// preload 同步查询：本文档是否该遮挡。前 times 个文档遮挡，第 times+1 个（最终页）不遮挡。
// 遮挡遮罩底色：跟随 config 的窗口背景色（window.backgroundColor），非法值兜底黑色。
// 刷新页会把它强制画成 html/body 背景，使"刷新的那几次"的背景与最终页面底色一致，
// 避免换文档瞬间露出 Chromium 网页内容的默认白底（即你看到的"短白"）。
let occlusionMaskColor = (() => {
    let c = (cfg.window && cfg.window.backgroundColor);
    c = (typeof c === 'string') ? c.trim() : '';
    return /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#000000';
})();

// preload 同步查询：返回 { mask: 本文档是否遮挡, color: 遮挡时强制的背景色 }。
// 前 times 个文档遮挡并强制背景色，第 times+1 个（最终页）mask=false 不遮挡、不改背景。
ipcMain.on('dsh-occlusion-query', (event) => {
    if (!occlusionEnabled) { event.returnValue = { mask: false, color: occlusionMaskColor }; return; }
    occlusionDocCount++;
    event.returnValue = { mask: (occlusionDocCount <= autorefreshTimesEff), color: occlusionMaskColor };
});

/* =====================================================================
 * 四、挑选目标显示器（仅 fullscreen 模式用到）
 * ---------------------------------------------------------------------
 * 【干什么】把"config 里填的第几块屏(从1起)"翻译成真实的显示器对象。
 * 【为什么】Windows 设置里的 1/2/3 和程序内部检测顺序不一定一致，
 *           所以先跑 Application-Browser.exe --list-displays 看清楚程序把哪块屏
 *           排成第几块，再照着填 config。
 * 【越界保护】填的序号超过实际屏数、或填了非数字 -> 回退第 1 块屏，
 *            绝不让窗口跑到所有屏幕之外的"虚空"里。
 * ===================================================================== */
function pickDisplay() {
    const displays = screen.getAllDisplays();           // 当前系统检测到的所有屏（数组）
    let idx = parseInt(cfg.window.display, 10);         // config 里填的屏幕号（从1起）
    if (!Number.isFinite(idx) || idx < 1) idx = 1;      // 填错/填 0/填字母 -> 当 1
    const i = idx - 1;                                  // 数组下标从 0 起
    // 越界就回退第一块屏（displays[0]）。displays 至少有 1 个（无显示器时是虚拟屏），
    // 所以 displays[0] 恒存在，永远有兜底。
    const target = displays[i] || displays[0];
    return target;
}

/* =====================================================================
 * 五、创建窗口（核心：按 mode 决定长什么样）
 * --------------------------------------------------------------------- */
function createWindow() {
    // mode 只认两个合法值；任何非法值（拼错、乱填）一律回退 windowed（更安全，可关窗）
    const mode = (cfg.window.mode === 'fullscreen') ? 'fullscreen' : 'windowed';

    // 先把"两种模式都相同"的部分放进 winOpts
    const winOpts = {
        backgroundColor: cfg.window.backgroundColor,
        title: cfg.window.windowTitle || 'Application Base Browser',
        webPreferences: {
            nodeIntegration: false,                 // 安全：页面里不暴露 Node 能力
            contextIsolation: true,                 // 安全：渲染进程上下文隔离
            // 遮挡脚本走 preload：它在站点任何脚本/首次绘制之前运行（每个文档都跑一次），
            // 并在文档创建时同步问主进程要不要遮挡（判定见上文 occlusion 状态）。
            preload: path.join(__dirname, 'preload.js')
        }
    };
    // 自动播放偏好项：和上面的命令行开关保持一致（features.autoplay 为 true 才设）
    if (cfg.features.autoplay) {
        winOpts.webPreferences.autoplayPolicy = 'no-user-gesture-required';
    }

    if (mode === 'fullscreen') {
        // - 全屏展示模式 -
        // fullscreen 和 kiosk 都设 true：铺满目标屏 + 屏蔽一部分系统干扰，
        // 我们自己的 ESC 退出用 before-input-event 抓，不受 kiosk 影响，仍可退出。
        const b = pickDisplay().bounds;             // 目标屏的坐标与大小
        winOpts.x = b.x;                            // 用目标屏自己的位置定位，
        winOpts.y = b.y;                            // 副屏在主屏左/上时这里是负数，正常，别去校验正负
        winOpts.width = b.width;
        winOpts.height = b.height;
        winOpts.fullscreen = true;
        winOpts.kiosk = true;
        winOpts.frame = false;                      // 全屏无边框
    } else {
        // - 带框窗口模式（默认）-
        // 用 config 的 x/y/width/height。frame:true 才有标题栏，能拖动/关闭/最大化，
        // 这是调试和现场查看最方便的模式。
        winOpts.x = cfg.window.x;
        winOpts.y = cfg.window.y;
        winOpts.width = cfg.window.width;
        winOpts.height = cfg.window.height;
        winOpts.frame = true;
    }

    win = new BrowserWindow(winOpts);
    win.on('page-title-updated', (event) => {
        event.preventDefault();
    });
    // - windowed 下"启动即最大化"（仅当 maximized=true）-
    // 【干什么】让带框窗口一打开就自动最大化，效果等同于你手动点了标题栏的"最大化"按钮。
    // 【效果】窗口撑满整屏，但**底部任务栏照常显示**、标题栏/边框也都在——这正是"窗口最大化"，
    //         和 fullscreen（独占全屏、看不到任务栏、还用 kiosk 屏蔽快捷键）是两回事，别混。
    // 【为什么只在 windowed】fullscreen 已经铺满整屏了，再最大化没意义，所以限定非全屏才执行；
    //                         config 里 maximized 填 true 但 mode 是 fullscreen 时这行会自动跳过，不冲突。
    // 【和 x/y/width/height 的关系】最大化会临时盖掉这几个坐标尺寸；现场点"向下还原"后，
    //                                 窗口会退回 width/height 指定的大小，所以那几个值仍然有意义。
    if (mode !== 'fullscreen' && cfg.window.maximized) {
        win.maximize();
    }

    // - 自动刷新期间的"静音" -
    // 【干什么】autorefreshTimes>0 时，从一启动就把整个 webContents 静音，
    //          避免被浏览器"放过起播"的那些刷新页发出声音；到最后一次刷新时再恢复
    //          （恢复动作在 scheduleNextRefresh 的最后一次 reload 处）。
    // 【为何持久】setAudioMuted 是 webContents 级别的设置，跨 reload/导航仍然保持，
    //          所以整个刷新链都是静音的，直到我们主动取消。
    if (refreshHideActive) {
        win.webContents.setAudioMuted(true);
        console.log('[autorefresh] 已静音：自动刷新期间不出声，最后一次刷新后恢复。');
    }

    // 就绪门：把放行脚本注册进"每个新文档"（addScriptToEvaluateOnNewDocument 比站点
    // 任何脚本都早）。加载不再"等注册完成才发"——调试命令按序入队，紧随其后的 loadURL
    // 产生的首屏文档同样会被注入（与更早能正常工作的版本一致）。遮挡已改由 preload 负责。
    attachBootGate();
    // 首屏也按“隐藏页”对待：autorefresh 启用时先装好超时等待，首屏加载完(或超时)再推进第一次刷新
    if (refreshHideActive) startRefreshWait();
    win.loadURL(cfg.url);

    // 就绪门：主文档加载完成 -> show+focus -> 再等 bootGateFocusDelay 毫秒放行起播
    // 同时：若 autorefreshTimes>0，则每次加载完成延迟 autorefreshDelay 毫秒后再自动刷新一次，直到刷够指定次数
    win.webContents.on('did-finish-load', () => {
        releaseBootGate();
        // 刷新链推进：若此刻正“等隐藏页加载”(autorefreshPending)，则本轮算加载完成，
        // 撤掉超时定时器并推进下一次刷新；最终正常页(未挂 pending)只放行门、不再刷新。
        if (autorefreshPending) {
            autorefreshPending = false;
            clearTimeout(autorefreshTimeoutTimer);
            scheduleNextRefresh();
        }
    });

    // - 右键菜单 -
    // 【关键认知】Electron 不会“自动”弹出系统右键菜单。context-menu 事件只是一个通知，
    //   不 preventDefault 也仍然什么都不弹——想要“能右键”，必须由代码 buildFromTemplate
    //   显式建一个菜单再 popup。所以这里两个分支都要写：
    //     contextMenu=false -> 阻止默认，且完全不建菜单（像 App 一样禁右键）
    //     contextMenu=true  -> 在光标处弹出一个常用菜单（重载/前进后退/剪贴板/缩放/开发者工具等）
    if (!cfg.features.contextMenu) {
        win.webContents.on('context-menu', (e) => e.preventDefault());
    } else {
        win.webContents.on('context-menu', (e, params) => {
            const wc = win.webContents;
            const template = [
                { label: '重新加载', click: () => wc.reload() },
                { label: '强制重新加载', accelerator: 'CmdOrCtrl+Shift+R', click: () => wc.reloadIgnoringCache() },
                { label: '后退', enabled: wc.canGoBack(), click: () => wc.goBack() },
                { label: '前进', enabled: wc.canGoForward(), click: () => wc.goForward() },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { role: 'selectAll' },
                { type: 'separator' },
                { role: 'resetZoom' },
                { role: 'zoomIn' },
                { role: 'zoomOut' },
                { type: 'separator' },
                { role: 'toggleDevTools' },
                { role: 'togglefullscreen' }
            ];
            Menu.buildFromTemplate(template).popup({ window: win });
        });
    }

    // - ESC 退出（二次确认）-
    if (cfg.esc.enabled) {
        win.webContents.on('before-input-event', (event, input) => {
            // 只关心"按键按下"且键是 ESC，其它一律放行
            if (input.type !== 'keyDown' || input.key !== 'Escape') return;

            if (!escArmed) {
                // 第一次按：进入"等待第二次"状态，顶部弹提示，并起一个复位定时器
                escArmed = true;
                showHint(cfg.esc.hintText, cfg.esc.armTimeout);
                // armTimeout 毫秒内没按第二次 -> 取消这次退出意图（防手滑）
                escTimer = setTimeout(() => {
                    escArmed = false;
                    hideHint();
                }, cfg.esc.armTimeout);
            } else {
                // 第二次按：确认退出
                clearTimeout(escTimer);
                app.quit();
            }
        });
    }

    // - 本轮新增：两个快捷键（ F5 刷新 / F11 全屏）-
    // 【为什么用 before-input-event 而不是默认菜单】本版有 Menu.setApplicationMenu(null)，
    //   把 Electron 默认菜单连带它内置的“F5 重新加载 / F11 切换全屏”快捷键一起删了，
    //   这正是你感到“最早 F11 能用、现在不行”的原因。这里用代码把这两个键显式补回来，
    //   并且不受 kiosk 影响（kiosk 只屏蔽部分系统级快捷键，应用内 before-input-event 仍收得到）。
    win.webContents.on('before-input-event', (event, input) => {
        if (input.type !== 'keyDown') return;            // 只关心“按下”

        // —— 1：刷新（F5）——普通浏览器那种重新载入当前页
        if (cfg.hotkey.refresh.enabled && input.key === cfg.hotkey.refresh.key) {
            event.preventDefault();
            console.log('[hotkey] ' + cfg.hotkey.refresh.key + ' → 刷新页面 reload()');
            win.webContents.reload();
            return;
        }

        // —— 2：全屏来回切换（F11）——
        // isFullScreen() 当前 false → 这次进全屏；true → 这次退全屏。
        // 效果就是你要的：进全屏=整屏全是页面无边框；退全屏=把任务栏/开始菜单漏出来、页面铺满桌面。
        if (cfg.hotkey.fullscreen.enabled && input.key === cfg.hotkey.fullscreen.key) {
            event.preventDefault();
            const to = !win.isFullScreen();
            console.log('[hotkey] ' + cfg.hotkey.fullscreen.key + ' → ' + (to ? '进入全屏' : '退出全屏'));
            win.setFullScreen(to);
            return;
        }
    });

    // - 加载失败 -> 直接显示错误页（程序内不做重试循环）-
    // did-fail-load 触发一次 = 主页面真的连不上。策略很简单：失败就立刻跳到本地
    // 错误页并停手。想重连就让现场"关掉程序再打开"——关开一次就等于重试一次，
    // 比在程序里"隔几秒重试几次"直观得多，也避开了"实际失败次数和配置的重试次数
    // 对不上""站点长期挂掉时无限刷屏"这两个老毛病。
    win.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame) return;            // 页面里的图片/iframe 失败不算，只关心主页面
        if (errorCode === -3) return;        // -3=ERR_ABORTED，是"被新导航主动打断"，不是真失败，忽略
        if (inErrorPage) return;             // 已经在错误页了，别再处理，防死循环

        // 主页面加载失败：直接显示错误页（页里会写明失败原因码和描述）
        goErrorPage(errorCode, errorDescription);
    });
}

/* =====================================================================
 * 六、错误页
 * ---------------------------------------------------------------------
 * 【干什么】主页面加载失败后，本地加载 error.html，把失败原因显示出来。
 * 【为什么】全屏时用户看到白屏/黑屏会慌，不知道发生了什么、怎么退出。
 *           给一个明确的"连不上 + 怎么退出"页面，现场就能自救。
 * 【实现】用 loadFile 的 query 把"目标地址/错误码/错误描述/退出指引"传给页面，
 *         页面用 location.search 读出来显示。error.html 是本地文件，不依赖站点，
 *         所以站点彻底挂了它也照样能显示。
 * ===================================================================== */
/* =====================================================================
 * 五·补、就绪门（bootGate）
 * ---------------------------------------------------------------------
 * 【是什么】复刻官方桌面版 apps/desktop 注入的那段 __DSH_BOOT_READY__。
 *          官方不是“晚点加载页面”，而是页面早就加载、boot 进度条 UI 已经渲染，
 *          但应用真正的启动（含开机视频起播）被这个 promise 按住，等壳确认窗口
 *          就绪（显示、拿到前台）才放行起播。这正是你看到的“进度条先出、过一会才播”。
 * 【为什么】video.play() 取消静音，浏览器是在“起播那一刻”判窗口是否在前台。
 *          exe 冷启动那一刻窗口常还没坐稳前台 -> play 被拒 -> 插件降级静音+弹按钮。
 *          就绪门把“起播那一刻”推迟到 show+focus 之后，让窗口稳稳在前台再起播。
 * 【无害性】若你后端那份前端根本不读这个变量，注入和放行都完全无副作用，
 *          页面行为跟没改时一模一样。所以它可放心当基础版常驻。
 * 【开关】features.bootGate=false 可整体关掉；bootGateFocusDelay 调放行前等待时长。
 * ===================================================================== */
function attachBootGate() {
    if (!cfg.features.bootGate) return;
    const dbg = win.webContents.debugger;
    try {
        if (!dbg.isAttached()) dbg.attach('1.3');
    } catch (e) {
        console.warn('[bootGate] debugger attach 失败，就绪门本次不启用：', e.message);
        return;
    }
    // 注入到“每个新文档”最前面，定义就绪门 promise（结构同 Promise.withResolvers：
    //   {promise, resolve, reject}，前端 await .promise，壳调 .resolve()）。
    // 给不支持 Promise.withResolvers 的老内核留等价手写实现。
    const injection =
        'globalThis.__DSH_BOOT_READY__ = (function(){' +
        '  if (typeof Promise !== "undefined" && Promise.withResolvers) return Promise.withResolvers();' +
        '  var r = {}; var p = new Promise(function(res, rej){ r.resolve = res; r.reject = rej; });' +
        '  r.promise = p; return r;' +
        '})();';
    return dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: injection })
        .catch((e) => console.warn('[bootGate] 注入脚本失败，就绪门不生效（无害）：', e.message));
}

function releaseBootGate() {
    if (!cfg.features.bootGate || bootGateReleased) return;
    bootGateReleased = true;   // 只放行一次
    let delay = parseInt(cfg.features.bootGateFocusDelay, 10);
    if (!Number.isFinite(delay) || delay < 0) delay = 0;
    setTimeout(() => {
        try {
            win.show();
            win.focus();
        } catch (e) { /* 窗口已销毁等异常忽略 */ }
        try {
            win.webContents.executeJavaScript(
                'try{var g=globalThis.__DSH_BOOT_READY__;if(g&&g.resolve)g.resolve();}catch(e){}'
            ).catch(() => {});
            console.log('[bootGate] 已放行起播（等待 ' + delay + 'ms 后 focus+resolve）。若启动能看到“先停顿再播”= 门生效。');
        } catch (e) { /* 页面尚未 ready 等情况忽略 */ }
    }, delay);
}

/* =====================================================================
 * 五·补·补、启动自动刷新（autorefresh）
 * ---------------------------------------------------------------------
 * 【干什么】程序启动时，每当页面加载完成(did-finish-load)，就延迟
 *          features.autorefreshDelay 毫秒，像按 F5 那样自动刷新一次；
 *          刷新后是全新页面、会再次触发 did-finish-load，如此循环，
 *          直到累计刷够 features.autorefreshTimes 次为止，之后就正常用、不再自动刷新。
 * 【次数怎么填】features.autorefreshTimes：0=不刷新；1=刷1次；3=刷3次……（填负数/字母等非法值按 0 处理）。
 * 【为什么】配合提升自动播放"有声"的概率：有些站点起播时窗口/音频会话还没完全就绪导致静音，
 *          刷新让它带着已就绪的环境重新起播，更易出声；多次刷新可进一步提升成功率。
 * 【与就绪门的协调】刷新后是新文档，就绪门(bootGate)默认"只放行一次"，
 *          所以每次 reload 之前都把 bootGateReleased 复位，让刷新后的页面起播
 *          仍会被 releaseBootGate 重新放行一次——否则刷新后页面会被就绪门卡住不起播，
 *          反而和 autorefresh 的目的相反。autorefreshTimes=0 时这一段不会执行，零影响。
 * 【观感】每次刷新瞬间页面会闪一下，属预期；隐藏/静音等观感优化留待后续处理。
 * ===================================================================== */
/* 遮挡已迁移到 preload.js（见文件头【遮挡机制】说明）。
 * 这里不再保留调试通道注样式/撤销的任何代码。 */

/* 启动“本轮刷新等待”：给当前需要推进刷新的隐藏页装一个超时兜底定时器。
 * 【干什么】标记“现在正等某个隐藏页加载完，好推进下一次刷新”。
 *          若 features.autorefreshTimeout>0，就起一个定时器：到点还没加载完，
 *          也当作本轮加载完成（调 onRefreshTimeout 去推进下一次刷新）。
 * 【为什么】站点特别慢时可能好几分钟才 did-finish-load；刷 N 次就得等 N 倍时间。
 *          超时给每一次刷新一个等待上限，把最坏耗时锁死。
 * 【只作用隐藏页】本函数只在“还需推进刷新”时被调用；最后一次刷新(产生最终正常页)
 *          之后不再调用它，所以最终正常页没有超时、会完整加载（符合你的要求）。
 * 【填法】autorefreshTimeout=0 或非法值 → 不起定时器，纯等加载完（和从前一样）。 */
function startRefreshWait() {
    autorefreshPending = true;                       // 标记：本轮在等隐藏页加载
    clearTimeout(autorefreshTimeoutTimer);           // 清掉上一轮可能残留的定时器
    let timeout = parseInt(cfg.features.autorefreshTimeout, 10);
    if (!Number.isFinite(timeout) || timeout < 0) timeout = 0;   // 填错/负数 -> 0(不启用)
    if (timeout > 0) {
        autorefreshTimeoutTimer = setTimeout(onRefreshTimeout, timeout);
    }
}

/* 超时回调：本轮隐藏页在 autorefreshTimeout 内没加载完，也当作“本轮完成”去推进下一次刷新。
 * 与 did-finish-load 互斥：谁先到谁推进，另一方看到 autorefreshPending 已被置 false 就自动跳过，
 * 所以不会重复刷新。 */
function onRefreshTimeout() {
    if (!autorefreshPending) return;                 // 已被 did-finish-load 抢先处理，跳过
    autorefreshPending = false;
    clearTimeout(autorefreshTimeoutTimer);
    console.log('[autorefresh] 本轮等待超时：站点未在 autorefreshTimeout 内加载完，按本轮完成处理，继续下一次刷新。');
    scheduleNextRefresh();
}

/* 推进刷新链：决定“还要不要再刷一次”。
 * 被两处调用：① 隐藏页 did-finish-load（加载完成）② onRefreshTimeout（超时兜底）。
 * 若已刷够 autorefreshTimes 次就停手；否则延迟 autorefreshDelay 毫秒后 reload 一次，
 * 并（非最后一次时）再装一轮超时等待，继续等下一个隐藏页。 */
function scheduleNextRefresh() {
    // 读取“刷新次数”：填负数/非数字等非法值一律按 0（=不刷新）处理
    let times = parseInt(cfg.features.autorefreshTimes, 10);
    if (!Number.isFinite(times) || times < 0) times = 0;
    if (times <= 0) return;                       // 0 次 -> 不刷新
    if (autorefreshCount >= times) return;        // 已刷够 -> 不再刷新

    autorefreshCount++;                           // 本次即将刷新，先计数；刷新引发的下一次加载据此判断是否还要刷

    let delay = parseInt(cfg.features.autorefreshDelay, 10);
    if (!Number.isFinite(delay) || delay < 0) delay = 0;   // 填错/负数 -> 当 0(立即刷)

    setTimeout(() => {
        if (!win || win.isDestroyed()) return;
        // 刷新后是新文档，让就绪门对新文档重新放行一次
        bootGateReleased = false;

        // 是否为【最后一次】刷新？是 -> 这次 reload 出来的是最终正常页：
        // 遮挡由 preload 按序号自动判为“不遮挡”(无需撤销)；这里恢复声音，
        // 并且 reload 之后【不再】装超时（最终页要完整加载、慢就慢）。
        const isLastReload = (autorefreshCount >= times);
        if (isLastReload && refreshHideActive) {
            try { win.webContents.setAudioMuted(false); } catch (e) { /* 窗口已销毁等忽略 */ }
            console.log('[autorefresh] 最后一次刷新：已恢复声音；最终页由 preload 判为不遮挡，正常显示且不加超时。');
        }

        console.log('[autorefresh] 自动刷新 第 ' + autorefreshCount + '/' + times + ' 次：延迟 ' + delay + 'ms 后 reload。');
        win.webContents.reload();

        // 非最后一次：reload 出来仍是隐藏页，需等它加载(或超时)推进下一次刷新 -> 再装一轮超时。
        // 最后一次：reload 出来是最终正常页 -> 不装超时（最终页完整加载）。
        if (!isLastReload) startRefreshWait();
    }, delay);
}

function goErrorPage(errorCode, errorDescription) {
    inErrorPage = true;   // 置位：此后 did-fail-load 不再触发重试
    autorefreshPending = false;   // 刷新链提前结束：不再等任何隐藏页
    clearTimeout(autorefreshTimeoutTimer);   // 清掉可能仍在跑的超时定时器
    // 进错误页 = 自动刷新流程提前结束：关掉遮挡 + 恢复声音，保证错误页正常可见。
    occlusionEnabled = false;   // 此后所有文档（含错误页）preload 一律不遮挡
    if (refreshHideActive) { try { win.webContents.setAudioMuted(false); } catch (e) {} }
    win.loadFile(path.join(__dirname, 'error.html'), {
        query: {
            url: cfg.url,
            code: errorCode,
            desc: errorDescription || '',
            hint: cfg.error.exitHint
        }
    });
}

/* =====================================================================
 * 七、ESC 浮层提示（顶部小气泡）
 * ---------------------------------------------------------------------
 * 【干什么】第一次按 ESC 时，在页面顶部显示一行"再按一次 ESC 退出"。
 * 【为什么】不弹窗、不抢焦点、不打断正在播放的内容，纯前端注入一个 div。
 * 【注意】这是注入到"当前页面"里的，进错误页后页面换了，提示也能显示。
 * ===================================================================== */
function showHint(text, duration) {
    if (!win) return;
    win.webContents.executeJavaScript(`
        (function(){
            let h = document.getElementById('esc-hint');
            if (!h) {
                h = document.createElement('div');
                h.id = 'esc-hint';
                h.style.cssText = 'position:fixed;top:24px;left:50%;transform:translateX(-50%);'
                    + 'padding:10px 22px;background:rgba(0,0,0,0.75);color:#fff;'
                    + 'font:14px/1.5 "Microsoft YaHei",sans-serif;border-radius:20px;'
                    + 'z-index:2147483647;pointer-events:none;opacity:0;'
                    + 'transition:opacity .25s;letter-spacing:1px;';
                document.body.appendChild(h);
            }
            h.textContent = ${JSON.stringify(text)};
            h.style.opacity = '1';
        })();
    `).catch(() => {});   // 页面还没 ready 时 executeJS 可能失败，吞掉不影响主流程
}

function hideHint() {
    if (!win) return;
    win.webContents.executeJavaScript(`
        (function(){
            const h = document.getElementById('esc-hint');
            if (h) h.style.opacity = '0';
        })();
    `).catch(() => {});
}


/* =====================================================================
 * 八、诊断命令行 + 启动入口
 * ---------------------------------------------------------------------
 * 【干什么】支持两个"只查询、不启动界面"的参数，方便现场排查：
 *   --list-displays ：打印每块屏的"程序内序号 / id / 主屏 / 位置 / 分辨率"，
 *                     帮你决定 config.window.display 该填几。打印完自动退出。
 *   --version       ：打印程序版本、Electron 版本、config 路径与最终生效配置。
 * 【为什么】显示器序号在不同机器/插拔后会变，光看 Windows 设置对不上，
 *           用这个参数跑一次就准了。
 * 【注意】screen 相关 API 必须在 app ready 之后才能调用，所以这些判断放在
 *         whenReady 里、createWindow 之前；命中就打印并 app.quit()，不进主流程。
 * ===================================================================== */
function printDisplays() {
    const displays = screen.getAllDisplays();
    console.log('==================================================');
    console.log('检测到 ' + displays.length + ' 块显示器。');
    console.log('请把你想用的那块屏对应的【序号】填到 config.json 的 window.display');
    console.log('（序号从 1 开始。注意：拔插/换屏后序号可能变，改完重启程序。）');
    console.log('--------------------------------------------------');
    displays.forEach((d, i) => {
        const b = d.bounds;
        const main = (d.id === screen.getPrimaryDisplay().id) ? '是' : '否';
        const type = (d.internal === undefined) ? '-' : (d.internal ? '内置' : '外接');
        console.log(
            '序号(填config用)=' + (i + 1) +
            ' | Electron内部id=' + d.id +
            ' | 主屏=' + main +
            ' | 位置x,y=' + b.x + ',' + b.y +
            ' | 分辨率=' + b.width + 'x' + b.height +
            ' | 类型=' + type
        );
    });
    console.log('==================================================');
    console.log('提示：位置 x,y 出现负数是正常的（表示那块屏在主屏的左边/上边）。');
}

function printVersion() {
    console.log('==================================================');
    console.log('程序名        : Application Browser');
    console.log('package版本   : ' + require('./package.json').version);
    console.log('Electron版本  : ' + process.versions.electron);
    console.log('Chromium版本  : ' + process.versions.chrome);
    console.log('Node版本      : ' + process.versions.node);
    console.log('config读取路径: ' + getConfigPath());
    console.log('最终生效配置  :');
    console.log(JSON.stringify(cfg, null, 2));   // 把"默认值+用户值合并后"的真实配置打出来
    console.log('==================================================');
}

// 打印"本程序支持哪些命令行参数"的使用说明。
// 【干什么】跑 Application-Browser.exe --help（或开发态 npm start -- --help）时，
//           在终端列出所有可用的命令行参数及各自作用，方便现场不查文档也知道怎么敲。
// 【为什么】参数越加越多后容易记不全，给一个自解释的入口；这个分支命中后只打印、
//           不建窗口、不连站点，打印完自动退出。
// 【维护提示】以后每新增一个命令行参数，记得在 printHelp 里补一行对应说明，
//            保持 --help 的内容和真实支持的参数同步，别出现帮助里写了但实际不认的情况。
function printHelp() {
    console.log('==================================================');
    console.log('Application Browser - 命令行参数说明');
    console.log('--------------------------------------------------');
    console.log('用法：在程序后面加上下面任意一个参数即可。');
    console.log('  开发态示例： npm start -- --list-displays');
    console.log('              npx electron . --version');
    console.log('  打包后示例： Application-Browser.exe --list-displays');
    console.log('  （注意：npm start 时参数必须写在两个减号 -- 的后面，');
    console.log('    否则参数会被 npm 自己吃掉、传不进程序。）');
    console.log('--------------------------------------------------');
    console.log('可用参数：');
    console.log('  --help');
    console.log('        显示本帮助（就是你现在看到的这段），然后退出。');
    console.log('  --version');
    console.log('        打印程序版本、Electron/Chromium/Node 版本、config 读取路径，');
    console.log('        以及默认值与用户配置合并后的"最终生效配置"。');
    console.log('        用于排查"配置到底生效没有"。');
    console.log('  --list-displays');
    console.log('        打印当前每块显示器的"程序内序号 / 内部id / 是否主屏 /');
    console.log('        位置x,y / 分辨率 / 类型"，打印完退出。');
    console.log('        用于确定 config.json 里 window.display 该填几。');
    console.log('        （序号在不同机器、拔插、换屏后可能变，以本命令输出为准。）');
    console.log('--------------------------------------------------');
    console.log('不带任何参数 = 正常启动，按 config.json 打开站点。');
    console.log('==================================================');
}

app.whenReady().then(() => {
    const argv = process.argv;   // 命令行参数数组

    // - 诊断参数优先：命中就打印并退出，绝不建窗、绝不连站点 -
    // --help 放最前面，优先级最高：只要带了 --help 就只打印帮助并退出。
    // （沿用本版精确匹配：必须原样写 --help，和 --version / --list-displays 一致。）
    if (argv.includes('--help')) {
        printHelp();
        app.quit();
        return;
    }
    if (argv.includes('--list-displays')) {
        printDisplays();
        app.quit();
        return;
    }
    if (argv.includes('--version')) {
        printVersion();
        app.quit();
        return;
    }

    // - 去掉窗口里的菜单 -
    // 【干什么】移除 Electron 默认自带的那条菜单栏（Windows 上窗口顶部的
    //           File / Edit / View / Window / Help 那一排，View 里还藏着"强制重新加载、
    //           开发者工具、放大缩小"等条目）。
    // 【为什么】本项目是"像 App 一样的浏览器外壳"，不要这套系统菜单；用户只要外框
    //           （标题栏/边框，能拖动、能关闭），不要里面那条菜单。
    // 【怎么做】setApplicationMenu(null) = 告诉 Electron"不设任何应用菜单"，那条菜单栏
    //           就整条消失；窗口的外框(frame)不受影响，照常保留，照样能拖动和关闭。
    //           全屏(kiosk)模式本来就没有这条菜单，这一行对它也无副作用。
    // 【平台提示】macOS 上菜单固定显示在屏幕最顶端、不完全受这行控制；本项目主用
    //             Windows，无需在意。
    Menu.setApplicationMenu(null);

    // - 正常启动 -
    console.log('[Application Browser] 启动。config路径=' + getConfigPath());
    console.log('[Application Browser] userData=' + app.getPath('userData'));
    createWindow();

    app.on('activate', () => {
        // macOS 上点 Dock 图标且没有窗口时重建（本项目主用 Windows，保留兼容）
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

// 所有窗口关闭就退出（非 macOS）
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
