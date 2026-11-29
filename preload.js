/* =====================================================================
 * preload.js —— 自动刷新期间的"画面遮挡"
 * ---------------------------------------------------------------------
 * 【运行时机】页面里任何脚本、首次绘制之前（每个文档创建都会跑一次），
 *            与站点脚本相比足够早，能可靠地把画面压住，不会出现真实页面闪现。
 * 【判定来源】不自己决定，而是同步问主进程"这个文档要不要遮挡"。主进程按
 *            文档序号回答：前 autorefreshTimes 个刷新文档遮挡，第 (times+1) 个
 *            最终正常页不遮挡。遮挡随序号自然结束，无需"撤销"，不会卡成黑屏。
 * 【遮挡范围】只把 body 的直接子元素（除 .loadding 外）设为透明：
 *            opacity 沿祖先链相乘，压住 body 的子元素即可整屏遮住；同时保住
 *            作为 body 直接子元素的 .loadding 加载层可见，便于刷新多次时显示"加载中"。
 * 【问不到怎么办】宁可露出页面也不卡死：sendSync 异常或主进程未应答 → 视为不遮挡。
 * ===================================================================== */
const { ipcRenderer } = require('electron');

(function () {
    var resp = null;
    try {
        resp = ipcRenderer.sendSync('dsh-occlusion-query');
    } catch (e) {
        resp = null;   // 问不到就不遮挡，避免"该显示却没显示"的黑屏
    }
    var should = !!(resp && resp.mask === true);
    if (!should) return;

    // 遮挡底色：用主进程下发的颜色（默认跟随 config 的 window.backgroundColor）。
    // 强制画到 html/body 背景上——这层在内容之下、在窗口底色之上，于是"刷新的那几次"
    // 整屏就是底色本身，换文档时不再露出 Chromium 的默认白底。底色非法时兜底黑色。
    var color = (resp && typeof resp.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(resp.color))
        ? resp.color : '#000000';
    var css = 'html,body{background:' + color + ' !important;}'
            + 'body > *:not(.loadding){opacity:0 !important;}';
    function inject() {
        var root = document.documentElement;
        if (!root) return false;
        var s = document.createElement('style');
        s.id = '__dsh_autorefresh_hide__';
        s.textContent = css;
        (document.head || root).appendChild(s);
        return true;
    }
    // documentElement 已存在就直接注；否则等它出现的那一刻注（ MutationObserver 兜底）。
    if (!inject()) {
        var obs = new MutationObserver(function () { if (inject()) obs.disconnect(); });
        obs.observe(document, { childList: true, subtree: true });
    }
})();
