// 内容脚本 - 在网页中运行

// 常见广告选择器
const adSelectors = [
    '.ad',
    '.ads',
    '.advertisement',
    '.banner-ad',
    '.adsbygoogle',
    '#google_ads_iframe',
    '[class*="google-ad"]',
    '.sidebar-ad',
    '.right-ad',
    '.left-ad',
    '.popup-ad',
    '.modal-ad',
    '.overlay-ad',
    '.video-ad',
    '.preroll-ad',
    '.top-banner',
    '.bottom-banner',
    '.header-ad',
    '.footer-ad',
    'iframe[src*="doubleclick"]',
    'iframe[src*="googlesyndication"]',
    'iframe[src*="advertising"]'
]

// 高置信度广告选择器（直接移除，不做关键词二次判断）
// 覆盖常见盗版视频站同源广告体系：SSP / PGX / AiSuite 漂浮广告 / 底部轮询广告
const certainAdSelectors = [
    '.ad-item',                 // PGX 广告卡片
    '.pgx-card',                // PGX 广告卡片
    '.pgx-slot',                // PGX 广告槽位（含底部 banner、首页弹窗）
    '.ssp-placement',           // SSP 广告位
    '[data-ssp-slot-id]',       // SSP 广告位（含 legacy 兜底模板）
    '.xqbj-component-adfloat',  // AiSuite 漂浮广告
    '#adFloat',                 // 漂浮广告容器
    '[data-pos*="ads"]',        // 按 data-pos 标记的广告位
    '[data-pos*="pop"]',        // 弹窗广告位
    '[data-pk*="ads"]',         // 按 data-pk 标记的广告位
    '[data-pk*="pop"]',         // 弹窗广告位
    '[data-pk*="img_top"]',     // 详情页顶部「预留图片」广告位（article_img_top）
    '[data-pk*="btn_top"]',     // 详情页顶部预留按钮广告位（article_btn_top）
    '[data-pk*="banner"]',      // banner 广告位
    '[data-variant*="banner"]', // banner 变体广告位
    '[id^="banner_home_bottom"]', // 首页底部 banner
    '[id*="_banner_"]'          // 其它 banner 广告位
]

// 自定义选择器
let customSelectors = []

// 元素选择器状态
let pickerMode = false
let hoverElement = null
let highlightDiv = null

// 初始化
function init() {
    console.log('[ADB] 插件已加载')

    // 尽早注入站点定制布局样式（按结构特征识别本站）
    injectSiteStyles()

    // 加载自定义规则
    loadCustomRules()

    // 移除广告
    removeAds()

    // 移除「年满18岁」年龄验证弹窗（兜底，正常情况下 early.js 已从根上阻止）
    bypassAgeVerification()

    // 清除站方自推广内容（下载APP/福利导航/微信QQ群等）
    removeSelfPromotion()

    // 列表页无限滚动（滑到底自动加载下一页）
    setupInfiniteScroll()
    // 兜底：列表分页可能异步渲染/PJAX 切换，延时重试（同一元素幂等，元素变化会重新绑定）
    setTimeout(setupInfiniteScroll, 2000)
    setTimeout(setupInfiniteScroll, 5000)
    setTimeout(setupInfiniteScroll, 10000)

    // 评论区浮动入口（右下角按钮 + 抽屉展开）
    setupCommentFloat()

    // 视频浮动入口：页面加载即自动悬浮（默认出现），并可拖拽/手动开关
    setupVideoFloat()
    autoFloatWhenReady()
    // 视频下载按钮
    setupVideoDownload()
    // 兜底：DPlayer 异步初始化，播放器可能稍后才生成，延时重试（幂等，不会重复创建/悬浮）
    setTimeout(() => { setupVideoFloat(); autoFloatWhenReady(); setupVideoDownload() }, 3000)
    setTimeout(() => { setupVideoFloat(); autoFloatWhenReady(); setupVideoDownload() }, 6000)

    // 监听 DOM 变化
    observeDOMChanges()

    // 创建高亮框
    createHighlightDiv()

    // 立即把预览图聚成瀑布流（避免图片先以原始大图展示、之后才缩小的闪烁）
    gridPreviewImages()
    // 兜底：懒加载/动态内容到位后再聚一次
    setTimeout(gridPreviewImages, 3000)

    // 竖屏视频播放器整体等比缩小（等播放器拿到视频尺寸后再执行；全屏按钮仍可放大）
    setTimeout(compactPortraitVideos, 3000)
    setTimeout(compactPortraitVideos, 6000)
}

// 把正文中连续的「只含一张图、无文字」的段落聚成瀑布流网格，图片更小、并排展示
function gridPreviewImages() {
    try {
        const pc = document.querySelector('.post-content');
        if (!pc) return
        const paras = [...pc.querySelectorAll('p')]
        const imgParas = paras.filter((p) => {
            const imgs = p.querySelectorAll('img')
            if (imgs.length !== 1) return false
            const img = imgs[0]
            const alt = (img.alt || '') + ' ' + (img.title || '')
            // 排除导航图（回家路、地址PDF），这些单独缩小、不进瀑布流
            if (alt.includes('回家') || alt.includes('地址')) return false
            return (p.textContent || '').trim() === ''
        })
        // 按 DOM 顺序把相邻的图片段落分组
        let group = []
        const groups = []
        for (const p of imgParas) {
            const prev = group[group.length - 1]
            if (prev && prev.nextElementSibling === p) {
                group.push(p)
            } else {
                if (group.length) groups.push(group)
                group = [p]
            }
        }
        if (group.length) groups.push(group)
        // 每组包裹进瀑布流容器
        groups.forEach((g) => {
            if (g.length < 2) return
            const wrap = document.createElement('div')
            wrap.className = 'adb-gallery'
            g[0].parentNode.insertBefore(wrap, g[0])
            g.forEach((p) => wrap.appendChild(p))
        })
    } catch (e) {}
}

// 竖屏视频播放器：整体等比缩小（缩的是包含视频区域的整个 .opt-video 框架，不是只缩 .dplayer 画面）。
// 之前只缩 .dplayer 导致外层 .opt-video 仍是全宽 720×1280，播放整体还是很大。
function compactPortraitVideos() {
    try {
        document.querySelectorAll('.dplayer').forEach((d) => {
            const v = d.querySelector('video')
            if (!v || !v.videoWidth || !v.videoHeight) return
            if (v.videoHeight <= v.videoWidth) return
            const targetH = 560
            const targetW = Math.round(targetH * v.videoWidth / v.videoHeight)
            // 缩小外层 .opt-video 容器：改用 CSS 类 + CSS 变量（而非内联 !important），
            // 这样全屏时可用更高特异性的 .opt-shell:fullscreen .opt-video 规则覆盖放大，
            // 否则内联 !important 会压过 :fullscreen，导致点全屏也不放大。
            const optVideo = d.closest('.opt-video')
            if (optVideo) {
                optVideo.classList.add('adb-portrait')
                optVideo.style.setProperty('--adb-pw', targetW + 'px')
                optVideo.style.setProperty('--adb-ph', targetH + 'px')
            }
            // .dplayer 及内部填满父容器（全屏与否都是相对 .opt-video 撑满，始终正确）
            d.style.setProperty('width', '100%', 'important')
            d.style.setProperty('height', '100%', 'important')
            d.style.removeProperty('margin-left')
            d.style.removeProperty('margin-right')
            const wrap = d.querySelector('.dplayer-video-wrap')
            if (wrap) {
                wrap.style.setProperty('width', '100%', 'important')
                wrap.style.setProperty('height', '100%', 'important')
            }
        })
    } catch (e) {}
}

// 是否为目标站：用「结构特征」识别，不用域名/站名/API 等易变标识。
// 这些结构是站方独有的播放器、广告体系、加密图床懒加载、分页结构，比身份标识稳定。
function isTargetSite() {
    try {
        return !!(
            document.querySelector('.opt-video .dplayer') ||                       // 站方竖屏播放器
            document.querySelector('.pgx-slot, .ssp-placement, .page-navigator') || // 站方广告体系 / 分页
            document.querySelector('img[data-xkrkllgl]')                           // 站方加密图床懒加载
        )
    } catch (e) { return false }
}

// 站点定制布局样式：按结构特征(isTargetSite)注入，避免误伤其它网站
const SITE_CSS = `
.post-content img{max-width:100%!important;max-height:420px!important;width:auto!important;height:auto!important;object-fit:contain!important;display:block!important;margin:8px auto!important}
.post-content p{font-size:13px!important;line-height:1.5!important}
img[alt*="回家路"],img[alt*="回家"],img[alt*="最新地址"]{max-width:120px!important;max-height:170px!important;width:auto!important;height:auto!important;display:block!important;margin:6px auto!important}
.adb-gallery{column-width:160px!important;column-gap:10px!important;margin:10px 0!important}
.adb-gallery p{break-inside:avoid!important;margin:0 0 8px!important}
.adb-gallery img{width:100%!important;height:auto!important;max-width:none!important;max-height:none!important;object-fit:contain!important;display:block!important;border-radius:6px!important}
.top_picks_wrapper{overflow:visible!important}
.top_picks{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))!important;gap:10px!important}
.top_picks_item{max-width:none!important;width:100%!important}
.top_picks_item .item_thumb{width:100%!important;max-width:none!important;max-height:none!important;aspect-ratio:16/9!important;overflow:hidden!important;border-radius:8px!important}
.top_picks_item .item_thumb img{width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;object-fit:cover!important}
.top_picks_item .item_title{height:auto!important;max-height:44px!important;overflow:hidden!important}
.opt-video.adb-portrait{width:var(--adb-pw,315px)!important;height:var(--adb-ph,560px)!important;margin-left:auto!important;margin-right:auto!important}
.opt-shell:fullscreen .opt-video.adb-portrait,.opt-shell:-webkit-full-screen .opt-video.adb-portrait{width:100%!important;height:100%!important;margin-left:0!important;margin-right:0!important}
.adb-loading{text-align:center!important;padding:18px 0!important;color:#888!important;font-size:13px!important}
`

// 注入站点定制布局样式（按结构特征识别本站后才注入）
function injectSiteStyles() {
    if (!isTargetSite()) return
    try {
        if (document.getElementById('adb-site-style')) return
        const style = document.createElement('style')
        style.id = 'adb-site-style'
        style.textContent = SITE_CSS
        ;(document.head || document.documentElement).appendChild(style)
    } catch (e) {}
}

// 评论区浮动入口：右下角浮动按钮显示评论数，点击滑出右侧抽屉展开评论区，无需滚动到底部
function setupCommentFloat() {
    if (!isTargetSite()) return
    try {
        const comments = document.getElementById('comments')
        if (!comments) return

        // 注入浮层样式
        if (!document.getElementById('adb-comment-style')) {
            const style = document.createElement('style')
            style.id = 'adb-comment-style'
            style.textContent = [
                '.adb-comment-btn{position:fixed;right:16px;bottom:110px;z-index:2147483600;display:flex;align-items:center;gap:8px;padding:10px 16px;border:none;border-radius:22px;background:#1abc9c;color:#fff;font-size:14px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25)}',
                '.adb-comment-btn:hover{background:#16a085}',
                '.adb-comment-count{min-width:18px;height:18px;line-height:18px;padding:0 6px;border-radius:9px;background:#fff;color:#1abc9c;font-size:12px;font-weight:bold;text-align:center}',
                '.adb-comment-drawer{display:flex;flex-direction:column;position:fixed;top:0;right:0;width:440px;max-width:94vw;height:100vh;z-index:2147483601;background:#fff;box-shadow:-4px 0 24px rgba(0,0,0,.22);transform:translateX(100%);transition:transform .25s ease}',
                '.adb-comment-drawer.adb-open{transform:translateX(0)}',
                '.adb-comment-drawer-header{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid #eee;font-size:16px;font-weight:bold;color:#333}',
                '.adb-comment-drawer-close{width:32px;height:32px;border:none;border-radius:50%;background:#f0f0f0;color:#333;font-size:16px;cursor:pointer}',
                '.adb-comment-drawer-body{flex:1;overflow-y:auto;padding:16px}'
            ].join('\n')
            ;(document.head || document.documentElement).appendChild(style)
        }

        // 浮动按钮
        const btn = document.createElement('button')
        btn.className = 'adb-comment-btn'
        const btnLabel = document.createElement('span')
        btnLabel.textContent = '💬 评论'
        const btnCount = document.createElement('span')
        btnCount.className = 'adb-comment-count'
        btnCount.style.display = 'none'
        btn.appendChild(btnLabel)
        btn.appendChild(btnCount)

        // 抽屉
        const drawer = document.createElement('div')
        drawer.className = 'adb-comment-drawer'
        const header = document.createElement('div')
        header.className = 'adb-comment-drawer-header'
        const headerTitle = document.createElement('span')
        headerTitle.textContent = '💬 评论'
        const closeBtn = document.createElement('button')
        closeBtn.className = 'adb-comment-drawer-close'
        closeBtn.textContent = '✕'
        header.appendChild(headerTitle)
        header.appendChild(closeBtn)
        const body = document.createElement('div')
        body.className = 'adb-comment-drawer-body'
        body.appendChild(comments) // 把评论区整体移进抽屉（保留表单与评论渲染逻辑）
        drawer.appendChild(header)
        drawer.appendChild(body)

        document.body.appendChild(drawer)
        document.body.appendChild(btn)

        btn.addEventListener('click', () => drawer.classList.toggle('adb-open'))
        closeBtn.addEventListener('click', () => drawer.classList.remove('adb-open'))

        // 同步评论数（community.js 异步填充）
        const totalEl = comments.querySelector('[data-community-comment-total]')
        function syncCount() {
            const t = (totalEl && totalEl.textContent || '').trim()
            if (t && btnCount) { btnCount.textContent = t; btnCount.style.display = '' }
        }
        syncCount()
        if (totalEl) {
            new MutationObserver(syncCount).observe(totalEl, { childList: true, characterData: true, subtree: true })
        }
    } catch (e) {}
}

// 视频悬浮小窗的对外接口（由 setupVideoFloat 初始化后填充，供自动悬浮重试调用）
let videoFloatApi = null
// 是否已完成「首屏自动悬浮」：只自动悬浮一次；用户手动收回后不再自动弹出
let autoFloatDone = false

// 播放器就绪后自动悬浮：页面加载即出现，不等用户点击播放（仅一次，收回后不再自动弹）
function autoFloatWhenReady() {
    try {
        if (autoFloatDone) return
        if (!videoFloatApi || videoFloatApi.isFloating()) return
        const optVideo = videoFloatApi.current()
        if (optVideo) { videoFloatApi.enter(optVideo); autoFloatDone = true }
    } catch (e) {}
}

// 视频快捷浮动入口：右下角浮动按钮，一键把播放器搬进「页面内悬浮小窗」。
// 页面内悬浮（position:fixed 跟随滚动），不脱离浏览器、不会跑到系统桌面，与原生画中画不同。
// 默认左侧正中，顶部标题栏可拖拽移动。
function setupVideoFloat() {
    if (!isTargetSite()) return
    try {
        if (!document.querySelector('.dplayer video')) return
        if (document.getElementById('adb-video-btn')) return // 幂等：已创建则不重复

        if (!document.getElementById('adb-video-style')) {
            const style = document.createElement('style')
            style.id = 'adb-video-style'
            style.textContent = [
                '.adb-video-btn{position:fixed;right:16px;bottom:165px;z-index:2147483600;display:flex;align-items:center;gap:8px;padding:10px 16px;border:none;border-radius:22px;background:#e74c3c;color:#fff;font-size:14px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25)}',
                '.adb-video-btn:hover{background:#c0392b}',
                '.adb-video-btn.adb-on{background:#e67e22}',
                '.adb-float-box{position:fixed;left:16px;top:16px;z-index:2147483600;background:#111;border-radius:12px;overflow:hidden;box-shadow:0 8px 32px rgba(0,0,0,.45);display:none;flex-direction:column}',
                '.adb-float-box.adb-open{display:flex}',
                '.adb-float-header{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;height:34px;padding:0 6px 0 12px;background:rgba(0,0,0,.72);color:#fff;font-size:13px;cursor:move;user-select:none;-webkit-user-select:none;touch-action:none}',
                '.adb-float-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
                '.adb-float-close{flex:0 0 auto;width:24px;height:24px;border:none;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;font-size:14px;line-height:1;cursor:pointer}',
                '.adb-float-close:hover{background:rgba(255,255,255,.32)}',
                '.adb-float-fullscreen{flex:0 0 auto;width:24px;height:24px;border:none;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;font-size:13px;line-height:1;cursor:pointer}',
                '.adb-float-fullscreen:hover{background:rgba(255,255,255,.32)}',
                '.adb-float-body{flex:1 1 auto;position:relative;overflow:hidden}',
                '.adb-float-body .opt-video{width:100%!important;height:100%!important;margin:0!important}',
                '.adb-float-body .dplayer,.adb-float-body .dplayer-video-wrap{width:100%!important;height:100%!important}'
            ].join('\n')
            ;(document.head || document.documentElement).appendChild(style)
        }

        // 页面内悬浮小窗：顶部标题栏(可拖拽) + 播放器主体
        const box = document.createElement('div')
        box.id = 'adb-float-box'
        box.className = 'adb-float-box'
        const header = document.createElement('div')
        header.className = 'adb-float-header'
        const title = document.createElement('span')
        title.className = 'adb-float-title'
        title.textContent = '🎬 悬浮播放'
        const close = document.createElement('button')
        close.className = 'adb-float-close'
        close.textContent = '✕'
        close.title = '还原到原位置'
        const fullscreenBtn = document.createElement('button')
        fullscreenBtn.className = 'adb-float-fullscreen'
        fullscreenBtn.textContent = '⛶'
        fullscreenBtn.title = '全屏'
        const actions = document.createElement('div')
        actions.style.cssText = 'display:flex;align-items:center;gap:6px'
        actions.appendChild(fullscreenBtn)
        actions.appendChild(close)
        header.appendChild(title)
        header.appendChild(actions)
        const floatBody = document.createElement('div')
        floatBody.className = 'adb-float-body'
        box.appendChild(header)
        box.appendChild(floatBody)
        document.body.appendChild(box)

        // 手动开关按钮
        const btn = document.createElement('button')
        btn.id = 'adb-video-btn'
        btn.className = 'adb-video-btn'
        btn.textContent = '🎬 悬浮播放'
        document.body.appendChild(btn)

        // 悬浮状态（闭包保存，便于还原原位）
        let floatingOptVideo = null
        let originalParent = null
        let originalNext = null
        let placeholderEl = null   // 原播放位置的「已在小窗播放」占位块
        let hiddenShell = null     // 被隐藏的原播放器外壳(.opt-shell)
        const HEADER_H = 34

        function currentOptVideo() {
            const d = document.querySelector('.opt-video .dplayer')
            return d ? d.closest('.opt-video') : null
        }

        function enterFloat(optVideo) {
            if (!optVideo || floatingOptVideo) return
            const d = optVideo.querySelector('.dplayer')
            const v = d && d.querySelector('video')
            // 默认「展开」成大尺寸：优先复用正文里缩小后的竖屏尺寸，否则按视频宽高比以 500px 高计算
            let w = 280, h = 500
            const pw = parseFloat(optVideo.style.getPropertyValue('--adb-pw'))
            const ph = parseFloat(optVideo.style.getPropertyValue('--adb-ph'))
            if (pw > 0 && ph > 0) {
                w = pw; h = ph
            } else if (v && v.videoWidth && v.videoHeight) {
                h = 500
                w = Math.round(h * v.videoWidth / v.videoHeight)
                if (w > 340) { w = 340; h = Math.round(w * v.videoHeight / v.videoWidth) }
                if (w < 220) { w = 220; h = Math.round(w * v.videoHeight / v.videoWidth) }
            }
            // 高度不超过视口（留 100px 余量），避免小屏溢出
            const maxH = Math.max(260, Math.round((window.innerHeight || 800) - 100))
            if (h > maxH) { const s = maxH / h; h = maxH; w = Math.round(w * s) }
            box.style.width = w + 'px'
            box.style.height = (h + HEADER_H) + 'px'
            // 默认位置：左侧正中（贴左 16px，垂直居中）
            box.style.left = '16px'
            box.style.top = Math.max(8, Math.round(((window.innerHeight || 800) - (h + HEADER_H)) / 2)) + 'px'
            // 记录原位，把整个播放器（含控件）搬进小窗主体
            originalParent = optVideo.parentNode
            originalNext = optVideo.nextSibling
            const shell = optVideo.closest('.opt-shell')
            // 必须在搬走视频「之前」量取外壳尺寸：搬走后外壳高度会塌陷
            const shellRect = shell ? shell.getBoundingClientRect() : null
            floatBody.appendChild(optVideo)
            floatingOptVideo = optVideo

            // 原播放位置放一块「已在小窗播放」占位卡片，避免搬走视频后只剩空壳/控件残影。
            // 主流小窗（B 站/YouTube 迷你播放器）同样是留占位提示而非空壳；点占位即收回。
            if (shell && shell.parentNode) {
                const rect = shellRect || { width: 0, height: 0 }
                placeholderEl = document.createElement('div')
                placeholderEl.className = 'adb-float-placeholder'
                placeholderEl.style.cssText =
                    'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;' +
                    'height:' + Math.max(160, Math.min(Math.round(rect.height) || 280, 340)) + 'px;' +
                    'margin:12px 0;box-sizing:border-box;background:#151515;border:1px dashed #3a3a3a;border-radius:10px;' +
                    'color:#aaa;font-size:14px;cursor:pointer;user-select:none'
                placeholderEl.innerHTML = '<div style="font-size:15px;color:#ddd">🎬 视频正在悬浮小窗播放</div><div style="color:#e74c3c">点此收回</div>'
                placeholderEl.addEventListener('click', exitFloat)
                shell.parentNode.insertBefore(placeholderEl, shell)
                hiddenShell = shell
                hiddenShell._adbOrigDisplay = shell.style.display
                shell.style.display = 'none'
            }

            box.classList.add('adb-open')
            btn.classList.add('adb-on')
        }

        function exitFloat() {
            if (!floatingOptVideo) return
            // 用户手动收回后，本次会话不再自动弹出悬浮（只能手动点按钮）
            autoFloatDone = true
            // 先恢复被隐藏的原播放器外壳、移除占位块，再把播放器搬回原位
            if (hiddenShell) {
                hiddenShell.style.display = hiddenShell._adbOrigDisplay || ''
                hiddenShell = null
            }
            if (placeholderEl) {
                placeholderEl.remove()
                placeholderEl = null
            }
            try {
                if (originalParent) {
                    if (originalNext) originalParent.insertBefore(floatingOptVideo, originalNext)
                    else originalParent.appendChild(floatingOptVideo)
                }
            } catch (e) {}
            floatingOptVideo = null
            originalParent = null
            originalNext = null
            box.classList.remove('adb-open')
            btn.classList.remove('adb-on')
        }

        btn.addEventListener('click', () => {
            if (floatingOptVideo) exitFloat()
            else enterFloat(currentOptVideo())
        })
        close.addEventListener('click', exitFloat)

        // 悬浮窗上的全屏按钮：先还原播放器到原位，再全屏（目标为站方的 .opt-shell）
        fullscreenBtn.addEventListener('click', () => {
            if (!floatingOptVideo) return
            const optVideo = floatingOptVideo
            exitFloat()
            const target = optVideo.closest('.opt-shell') || optVideo
            if (target && typeof target.requestFullscreen === 'function') {
                target.requestFullscreen().catch(() => {})
            }
        })

        // 全屏时先还原播放器：悬浮状态下 .opt-video 已被搬出 .opt-shell（全屏容器），
        // 直接全屏会全屏一个空壳；进入全屏瞬间还原，视频即可正确显示在全屏里。
        document.addEventListener('fullscreenchange', () => {
            if (document.fullscreenElement && floatingOptVideo) exitFloat()
        })

        // 拖拽：按住顶部标题栏移动整个悬浮窗（点 ✕ 不触发拖拽）
        let dragging = false
        let dStartX = 0, dStartY = 0, dStartLeft = 0, dStartTop = 0
        header.addEventListener('pointerdown', (e) => {
            if (e.target.closest('.adb-float-close, .adb-float-fullscreen')) return
            e.preventDefault()
            const rect = box.getBoundingClientRect()
            box.style.left = rect.left + 'px'
            box.style.top = rect.top + 'px'
            dragging = true
            dStartX = e.clientX; dStartY = e.clientY
            dStartLeft = rect.left; dStartTop = rect.top
            if (header.setPointerCapture) header.setPointerCapture(e.pointerId)
        })
        header.addEventListener('pointermove', (e) => {
            if (!dragging) return
            let nx = dStartLeft + (e.clientX - dStartX)
            let ny = dStartTop + (e.clientY - dStartY)
            const vw = window.innerWidth, vh = window.innerHeight
            const bw = box.offsetWidth, bh = box.offsetHeight
            nx = Math.max(-bw + 40, Math.min(vw - 40, nx))
            ny = Math.max(0, Math.min(vh - HEADER_H, ny))
            box.style.left = nx + 'px'
            box.style.top = ny + 'px'
        })
        const endDrag = () => { dragging = false }
        header.addEventListener('pointerup', endDrag)
        header.addEventListener('pointercancel', endDrag)

        // 暴露接口，供 autoFloatWhenReady 在播放器就绪后自动悬浮（页面加载即出现）
        videoFloatApi = {
            isFloating: () => !!floatingOptVideo,
            current: currentOptVideo,
            enter: enterFloat,
            exit: exitFloat
        }
    } catch (e) {}
}

// 视频下载：右下角按钮。抓取到的 m3u8/mp4 地址由后台 webRequest 记录；
// 真正的拉流/合并/存盘在 offscreen 文档里做（MV3 service worker 不能建 blob URL）。
function setupVideoDownload() {
    if (!isTargetSite()) return
    if (!document.querySelector('.dplayer video')) return // 无播放器的页面（列表页）不显示下载按钮
    try {
        if (document.getElementById('adb-save-btn')) return // 幂等
        if (!document.getElementById('adb-save-style')) {
            const style = document.createElement('style')
            style.id = 'adb-save-style'
            style.textContent = [
                '.adb-save-btn{position:fixed;right:16px;bottom:220px;z-index:2147483600;display:flex;align-items:center;gap:8px;padding:10px 16px;border:none;border-radius:22px;background:#2980b9;color:#fff;font-size:14px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25)}',
                '.adb-save-btn:hover{background:#2471a3}',
                '.adb-save-btn:disabled{opacity:.7;cursor:default}',
                '.adb-save-toast{position:fixed;right:16px;bottom:275px;z-index:2147483601;max-width:280px;background:rgba(0,0,0,.84);color:#fff;padding:10px 14px;border-radius:10px;font-size:13px;line-height:1.5;box-shadow:0 4px 16px rgba(0,0,0,.3);display:none;word-break:break-all}',
                '.adb-save-toast.adb-show{display:block}'
            ].join('\n')
            ;(document.head || document.documentElement).appendChild(style)
        }
        const btn = document.createElement('button')
        btn.id = 'adb-save-btn'
        btn.className = 'adb-save-btn'
        btn.textContent = '⬇ 下载视频'
        document.body.appendChild(btn)

        const toast = document.createElement('div')
        toast.className = 'adb-save-toast'
        document.body.appendChild(toast)
        let toastTimer = null
        function showToast(txt, sticky) {
            toast.textContent = txt
            toast.classList.add('adb-show')
            if (toastTimer) clearTimeout(toastTimer)
            if (!sticky) toastTimer = setTimeout(() => toast.classList.remove('adb-show'), 3500)
        }

        btn.addEventListener('click', () => {
            btn.disabled = true
            const v = document.querySelector('.dplayer video')
            const currentSrc = v ? (v.currentSrc || v.src || '') : ''
            chrome.runtime.sendMessage({ action: 'getVideoSources', currentSrc }, (resp) => {
                const candidates = []
                if (resp) {
                    (resp.m3u8 || []).forEach((u) => candidates.push({ url: u, kind: 'hls' }))
                    ;(resp.mp4 || []).forEach((u) => candidates.push({ url: u, kind: 'mp4' }))
                }
                if (currentSrc && !/^blob:/i.test(currentSrc)) {
                    candidates.push({ url: currentSrc, kind: /\.m3u8(\?|$)/i.test(currentSrc) ? 'hls' : 'mp4' })
                }
                // 兜底：页面自身资源加载记录里找（hls.js 拉取的 m3u8 会出现在 Resource Timing）
                try {
                    performance.getEntriesByType('resource').forEach((e) => {
                        const u = e.name
                        if (/\.m3u8(\?|$)/i.test(u)) {
                            if (!candidates.some((c) => c.url === u)) candidates.push({ url: u, kind: 'hls' })
                        } else if (/\.mp4(\?|$)/i.test(u) && !/\.m4s(\?|$)/i.test(u)) {
                            if (!candidates.some((c) => c.url === u)) candidates.push({ url: u, kind: 'mp4' })
                        }
                    })
                } catch (e) {}
                // 优先 m3u8（HLS），其次非分片的 mp4
                const pick =
                    candidates.find((c) => /\.m3u8(\?|$)/i.test(c.url)) ||
                    candidates.find((c) => c.kind === 'mp4' && !/\.m4s(\?|$)/i.test(c.url))
                if (!pick) {
                    showToast('未检测到视频地址。请先点击播放一下视频，再点下载')
                    btn.disabled = false
                    return
                }
                const name = (document.title || 'video').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) || 'video'
                showToast('已开始下载，请稍候…（长视频需要一些时间）', true)
                chrome.runtime.sendMessage({
                    action: 'startVideoDownload',
                    url: pick.url,
                    kind: pick.kind,
                    pageUrl: (resp && resp.pageUrl) || location.href,
                    filename: name
                }, (r) => {
                    if (!r || !r.started) {
                        showToast('启动下载失败：' + (r && r.error ? r.error : '未知错误'))
                        btn.disabled = false
                    }
                })
            })
        })

        // 接收下载进度（后台 offscreen 回传 -> background 转发到本标签页）
        chrome.runtime.onMessage.addListener((msg) => {
            if (!msg || msg.action !== 'videoDownloadProgress') return
            if (msg.type === 'progress') {
                const pct = msg.total ? Math.round((msg.received / msg.total) * 100) : 0
                const mb = msg.bytes ? ' ' + (msg.bytes / 1048576).toFixed(1) + 'MB' : ''
                const detail = msg.total > 1 ? '（' + msg.received + '/' + msg.total + '，' + pct + '%）' : ''
                showToast((msg.message || '下载中…') + detail + mb, true)
            } else if (msg.type === 'done') {
                showToast('✅ 下载完成：' + (msg.filename || '') + (msg.bytes ? '（' + (msg.bytes / 1048576).toFixed(1) + 'MB）' : ''))
                btn.disabled = false
            } else if (msg.type === 'error') {
                showToast('❌ 下载失败：' + (msg.message || '未知错误'))
                btn.disabled = false
            }
        })
    } catch (e) {}
}

// 清除站方自推广内容：下载APP/福利导航/微信QQ群引用块、底部下载按钮、发邮箱要网址文案
function removeSelfPromotion() {
    if (!isTargetSite()) return
    try {
        // 1) 带 rel="sponsored" 的自推广引用块（下载91吃瓜APP / 最强福利导航 / 微信QQ群）
        document.querySelectorAll('blockquote').forEach((bq) => {
            if (bq.querySelector('a[rel*="sponsored"]')) bq.remove()
        })
        // 2) 底部「下载APP」外链按钮（外域赌博域名）
        document.querySelectorAll('.btn-download').forEach((el) => el.remove())
        // 3) 「请截图保存…发邮箱要网址」这句推广文案：只删文字，保留下方导航图（已由 CSS 缩小）
        document.querySelectorAll('.post-content p').forEach((p) => {
            if ((p.textContent || '').includes('获取最新吃瓜网址')) {
                const toRemove = [...p.childNodes].filter((n) => n.nodeType === 3 || n.nodeName === 'BR')
                toRemove.forEach((n) => n.remove())
            }
        })
    } catch (e) {}
}

// 无限滚动：列表页（首页/分类/标签/搜索/归档）滑到底自动加载下一页并追加，替代点「下一页」。
// 追加卡片里的图片用站方 loadBannerDirect 解密加载（走主世界脚本），复用其加密图床逻辑。
//
// 稳定性设计（针对 PJAX 切 tab 后「加载一页就停」）：
// 1. 状态存模块级，每次加载前从「当前 DOM」重读下一页地址/容器，不做闭包快照；
//    分页元素被 PJAX 原地替换内容（仅改 href）也能拿到新地址。
// 2. 用「分页元素 + 下一页 href + 容器」做签名，元素或地址变化都会重绑，避免拿到过期状态。
// 3. 触发用「IntersectionObserver + 滚动 + 加载后自检查」三重保险；每次加载后若分页仍停留在
//    视口底部附近（内容不足一屏/大屏/用户停在底部）则继续加载下一页，
//    避免 IntersectionObserver 只在进出时回调导致停在中间页。
// 4. 分页元素被 PJAX 整体替换（脱离文档）时自动重绑到新元素。
let infiniteScrollObserver = null
let infiniteScrollOnScroll = null
let infiniteScrollState = null
let adbPageIndicator = null

function ensurePageIndicator() {
    if (adbPageIndicator) return adbPageIndicator
    adbPageIndicator = document.createElement('div')
    adbPageIndicator.className = 'adb-page-indicator'
    adbPageIndicator.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:2147483600;background:rgba(0,0,0,.72);color:#fff;padding:6px 14px;border-radius:20px;font-size:13px;line-height:1;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.3)'
    document.body.appendChild(adbPageIndicator)
    return adbPageIndicator
}

function updatePageIndicator(p, total) {
    ensurePageIndicator().textContent = total ? ('已加载 ' + p + ' / ' + total + ' 页') : ('已加载 ' + p + ' 页')
}

// 从当前 DOM 读取分页信息（每次都现读，保证拿到 PJAX 替换后的最新值）
function readPaginationInfo() {
    const pagination = document.querySelector('.page-nav')
    if (!pagination) return null
    const nextLink = pagination.querySelector('.page-navigator li.next a')
    if (!nextLink) return null
    const container = pagination.parentElement
    const pageInfo = pagination.querySelector('.page-info')
    let totalPages = null
    let currentPage = 1
    if (pageInfo) {
        const m = (pageInfo.textContent || '').match(/(\d+)\s*\/\s*(\d+)/)
        if (m) { currentPage = parseInt(m[1], 10); totalPages = parseInt(m[2], 10) }
    }
    return {
        pagination, nextLink, container, pageInfo,
        currentPage, totalPages,
        nextUrl: nextLink.getAttribute('href')
    }
}

function setupInfiniteScroll() {
    if (!isTargetSite()) return
    try {
        const info = readPaginationInfo()
        if (!info) return

        // 已对「同一分页元素 + 同一下一页地址 + 同一容器」设置过则跳过；
        // PJAX 切 tab 无论整体替换元素还是原地改 href，签名变化都会重绑。
        const st = infiniteScrollState
        if (st && st.el === info.pagination && st.url === info.nextUrl && st.ctn === info.container) return

        infiniteScrollState = {
            el: info.pagination, url: info.nextUrl, ctn: info.container,
            pageInfo: info.pageInfo, currentPage: info.currentPage, totalPages: info.totalPages,
            loading: false, finished: false
        }

        ensurePageIndicator()
        updatePageIndicator(info.currentPage, info.totalPages)

        // IntersectionObserver：分页进入视口附近即触发（预加载 1200px）
        if (!infiniteScrollObserver) {
            infiniteScrollObserver = new IntersectionObserver((entries) => {
                entries.forEach((en) => { if (en.isIntersecting) loadNextPage() })
            }, { rootMargin: '0px 0px 1200px 0px' })
        }
        const prev = infiniteScrollObserver._el
        if (prev && prev !== info.pagination) infiniteScrollObserver.unobserve(prev)
        infiniteScrollObserver.observe(info.pagination)
        infiniteScrollObserver._el = info.pagination

        // 滚动/resize 兜底：每次滚动都检查是否接近底部（PJAX 替换后旧 observer 可能失效）
        if (!infiniteScrollOnScroll) {
            infiniteScrollOnScroll = () => loadNextPage()
            window.addEventListener('scroll', infiniteScrollOnScroll, { passive: true })
            window.addEventListener('resize', infiniteScrollOnScroll, { passive: true })
        }

        console.log('[ADB] 无限滚动已启用，下一页:', info.nextUrl)
    } catch (e) {}
}

async function loadNextPage() {
    const st = infiniteScrollState
    if (!st || st.loading || st.finished) return

    // 分页元素/容器被 PJAX 整体替换（脱离文档）→ 重绑到新元素
    if (!st.el.isConnected || !st.ctn.isConnected) {
        setupInfiniteScroll()
        return
    }

    // 从「当前 DOM」重读下一页地址（PJAX 可能原地替换 .page-nav 内部链接）
    const nextLink = st.el.querySelector('.page-navigator li.next a')
    if (!nextLink) { st.finished = true; return }
    const nextUrl = nextLink.getAttribute('href')

    // 滚动兜底需要此检查：分页仍远在视口下方时不加载，避免任意滚动就误触发
    const rect = st.el.getBoundingClientRect()
    if (rect.top > window.innerHeight + 1200) return

    st.loading = true
    let indicator = null
    try {
        // 解析本次要加载的页码（下一页 URL 形如 /page/2/ 或 /category/x/2/）
        const pm = nextUrl.match(/\/(\d+)\/?$/)
        const nextPage = pm ? parseInt(pm[1], 10) : st.currentPage + 1

        indicator = document.createElement('div')
        indicator.className = 'adb-loading'
        indicator.textContent = '正在加载第 ' + nextPage + ' 页…'
        st.ctn.insertBefore(indicator, st.el)

        // 带唯一标记 __adb=1 拉取：本站分页会 301 跨域换域名，DNR 规则(id 500)
        // 会只对带该标记的响应注入 Access-Control-Allow-Origin，从而绕过 CORS，域名无关。
        // 加 15s 超时，避免网络挂起时「正在加载…」一直卡住不结束。
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 15000)
        let res
        try {
            res = await fetch(nextUrl + '?__adb=1', { credentials: 'omit', signal: controller.signal })
        } finally {
            clearTimeout(timer)
        }
        if (!res.ok) throw new Error('HTTP ' + res.status)
        const html = await res.text()

        // PJAX 可能在请求期间切了 tab：若状态已被替换或分页已脱离文档，丢弃本次结果，
        // 避免把旧 tab 的文章/页码写进新 tab 的 DOM。
        if (st !== infiniteScrollState || !st.el.isConnected || !st.ctn.isConnected) return

        const doc = new DOMParser().parseFromString(html, 'text/html')
        const articles = [...doc.querySelectorAll('article[itemtype*="BlogPosting"]')]
        if (!articles.length) {
            // 可能站方改了列表卡片结构，打印片段便于排查
            console.warn('[ADB] 下一页未找到文章卡片，结构可能已变:', nextUrl, '片段:', (html || '').slice(0, 200))
            st.finished = true
            return
        }

        // 从追加的卡片里提取图片 URL + 卡片 id，交给主世界脚本(popup-block.js)调用
        // 站方 loadBannerDirect 加载。不能用动态注入的内联 <script>（会被站方动态 CSP 拦截）。
        const images = []
        articles.forEach((art) => {
            const card = art.querySelector('.post-card')
            art.querySelectorAll('script').forEach((sc) => {
                const m = sc.textContent.match(/loadBannerDirect\(\s*"([^"]+)"/)
                if (m && card && card.id) {
                    images.push({ id: card.id, url: m[1].replace(/\\\//g, '/') })
                }
            })
            st.ctn.insertBefore(art, st.el)
        })

        if (images.length) {
            window.postMessage({ type: 'adb-load-images', images }, '*')
        }

        // 更新「当前 DOM」的下一页链接，供下一次加载重读；并同步模块状态
        const nextNext = doc.querySelector('.page-navigator li.next a')
        if (nextNext) {
            const newHref = nextNext.getAttribute('href')
            nextLink.setAttribute('href', newHref)
            st.url = newHref
        } else {
            st.finished = true
        }

        // 回显页码信息（浮动指示器 + 站方 .page-info 双写）
        st.currentPage = nextPage
        updatePageIndicator(st.currentPage, st.totalPages)
        if (st.pageInfo && st.pageInfo.isConnected) {
            st.pageInfo.textContent = st.totalPages
                ? ' 已加载 ' + st.currentPage + '/' + st.totalPages + ' 页 '
                : ' 已加载 ' + st.currentPage + ' 页 '
        }
        console.log('[ADB] 无限滚动已加载', articles.length, '条')

        // 加载后若分页仍在触发区内（内容不足一屏/用户仍停在底部），继续加载下一页填满视口
        if (!st.finished) {
            const r2 = st.el.getBoundingClientRect()
            if (r2.top < window.innerHeight + 1200) setTimeout(loadNextPage, 60)
        }
    } catch (e) {
        st.finished = true
        console.warn('[ADB] 无限滚动加载失败，已停止自动加载:', e)
        if (indicator) {
            indicator.textContent = ''
            indicator.style.color = '#e74c3c'
            const msg = document.createElement('span')
            msg.textContent = '加载失败（' + (e && e.message ? e.message : e) + '）'
            const retry = document.createElement('button')
            retry.textContent = '点击重试'
            retry.style.cssText = 'margin-left:8px;padding:2px 12px;cursor:pointer;border:1px solid #e74c3c;border-radius:4px;background:#fff;color:#e74c3c'
            retry.addEventListener('click', () => {
                st.finished = false
                if (indicator) indicator.remove()
                loadNextPage()
            })
            indicator.appendChild(msg)
            indicator.appendChild(retry)
            indicator = null
        }
    } finally {
        if (indicator) indicator.remove()
        st.loading = false
    }
}

// 绕过/移除「年满18岁」年龄验证弹窗（满18弹窗）
// 该站通过 localStorage["age-verify-date"] === 今天 判断是否已验证；
// 未验证时会插入全屏遮罩 #age-verify-overlay 并给 <html> 加 age-verify-locked 锁滚动。
function bypassAgeVerification() {
    try {
        function pad(n) { return n < 10 ? '0' + n : String(n); }
        const d = new Date();
        const today = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
        // 写入多个可能的 key（站方可能更换过），日期/标记两种值都兼容
        if (window.localStorage) {
            ['age-verify-date', 'age-verify', 'age_verify', 'ageVerify'].forEach((k) => {
                try { window.localStorage.setItem(k, today); } catch (e) {}
            });
            ['over18', 'isAdult', 'adult', 'age18', '18plus', 'verified'].forEach((k) => {
                try { window.localStorage.setItem(k, '1'); } catch (e) {}
            });
        }
    } catch (e) {}

    try {
        // 移除已知/常见的年龄验证遮罩
        document.querySelectorAll('#age-verify-overlay, .age-verify-overlay, [class*="age-verify"], [id*="age-verify"], [class*="age-gate"], [id*="age-gate"]').forEach((el) => el.remove());
        const root = document.documentElement;
        root.classList.remove('age-verify-pending', 'age-verify-locked');
        if (document.body) {
            document.body.classList.remove('age-verify-locked');
            document.body.style.overflow = '';
        }
    } catch (e) {}

    // 兜底：站方可能整体换了选择器，扫描全屏遮罩中带「满18」文案的元素并移除
    try {
        document.querySelectorAll('[class*="overlay"], [class*="mask"], [class*="modal"], [class*="verify"], [class*="popup"], [class*="dialog"]').forEach((el) => {
            const cs = getComputedStyle(el);
            if (cs && cs.position === 'fixed' && (parseInt(cs.zIndex || '0', 10) >= 1000)) {
                const t = (el.textContent || '').slice(0, 300);
                if (/年满|已满|满18|18岁|成年|周岁/.test(t)) el.remove();
            }
        });
    } catch (e) {}
}

// 加载自定义规则
function loadCustomRules() {
    chrome.storage.local.get(['customSelectors'], (result) => {
        if (result.customSelectors) {
            customSelectors = result.customSelectors
            removeAds()
        }
    })
}

// 移除广告元素
function removeAds() {
    const certainSelectors = [...certainAdSelectors]
    const likelySelectors = [...adSelectors, ...customSelectors]
    let removedCount = 0
    const timestamp = new Date().toLocaleTimeString()

    // 1) 高置信度选择器：直接移除，无需二次判断
    certainSelectors.forEach((selector) => {
        try {
            const elements = document.querySelectorAll(selector)
            elements.forEach((el) => {
                logRemoval(el, selector, timestamp, 'certain')
                el.remove()
                removedCount++
            })
        } catch (e) {
            // 忽略无效选择器
        }
    })

    // 2) 通用选择器：命中后再做关键词判断，降低误伤
    likelySelectors.forEach((selector) => {
        try {
            const elements = document.querySelectorAll(selector)
            elements.forEach((el) => {
                if (isLikelyAd(el)) {
                    logRemoval(el, selector, timestamp, 'likely')
                    el.remove()
                    removedCount++
                }
            })
        } catch (e) {
            // 忽略无效选择器
        }
    })

    if (removedCount > 0) {
        console.log(
            `%c[AdBlocker] 本次共移除 ${removedCount} 个广告元素`,
            'color: #00b894; font-weight: bold;'
        )
        // 通知后台更新统计
        chrome.runtime.sendMessage({
            action: 'elementBlocked'
        })
    }
}

// 记录并输出被移除的元素信息
function logRemoval(el, selector, timestamp, kind) {
    const elInfo = {
        tag: el.tagName,
        class: el.className?.toString() || 'N/A',
        id: el.id || 'N/A',
        src: el.src || el.href || 'N/A',
        text: el.textContent?.substring(0, 50) || 'N/A'
    }

    console.log(
        `%c[AdBlocker] 移除DOM元素 | 时间: ${timestamp} | ${kind}`,
        'color: #ff9f43; font-weight: bold; font-size: 12px;'
    )
    console.log(
        `%c  选择器: ${selector}\n` +
        `  标签: ${elInfo.tag}\n` +
        `  Class: ${elInfo.class}\n` +
        `  ID: ${elInfo.id}\n` +
        `  链接: ${elInfo.src}\n` +
        `  文本: ${elInfo.text}`,
        'color: #a29bfe;'
    )
}

// 判断元素是否可能是广告
function isLikelyAd(element) {
    const text = element.textContent?.toLowerCase() || ''
    const className = element.className?.toString().toLowerCase() || ''
    const id = element.id?.toLowerCase() || ''

    const adKeywords = [
        '广告',
        'ad',
        'advertisement',
        'sponsor',
        '推广',
        'promoted'
    ]

    return adKeywords.some(
        (keyword) =>
            text.includes(keyword) ||
            className.includes(keyword) ||
            id.includes(keyword)
    )
}

// 监听 DOM 变化
function observeDOMChanges() {
    let debounceTimer = null
    const observer = new MutationObserver((mutations) => {
        let needsCleanup = false

        mutations.forEach((mutation) => {
            mutation.addedNodes.forEach((node) => {
                if (node.nodeType === 1) {
                    needsCleanup = true
                }
            })
        })

        if (!needsCleanup) return
        // 节流：DOM 变化频繁（无限滚动/弹幕），合并到 150ms 内只做一次清理
        clearTimeout(debounceTimer)
        debounceTimer = setTimeout(() => {
            removeAds()
            bypassAgeVerification()
            removeSelfPromotion()
            setupInfiniteScroll()
        }, 150)
    })

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    })
}

// 创建高亮框
function createHighlightDiv() {
    highlightDiv = document.createElement('div')
    highlightDiv.style.cssText = `
    position: absolute;
    border: 2px solid #ff0000;
    background-color: rgba(255, 0, 0, 0.1);
    pointer-events: none;
    z-index: 2147483647;
    display: none;
  `
    document.documentElement.appendChild(highlightDiv)
}

// 启动元素选择器
function startElementPicker() {
    pickerMode = true
    document.body.style.cursor = 'crosshair'

    document.addEventListener('mouseover', handleMouseOver)
    document.addEventListener('click', handleClick)
    document.addEventListener('keydown', handleKeyDown)

    showNotification('请点击要拦截的元素，按 ESC 取消')
}

// 停止元素选择器
function stopElementPicker() {
    pickerMode = false
    document.body.style.cursor = ''
    highlightDiv.style.display = 'none'

    document.removeEventListener('mouseover', handleMouseOver)
    document.removeEventListener('click', handleClick)
    document.removeEventListener('keydown', handleKeyDown)
}

// 鼠标悬停事件
function handleMouseOver(e) {
    if (!pickerMode) return

    e.stopPropagation()
    hoverElement = e.target

    const rect = hoverElement.getBoundingClientRect()
    highlightDiv.style.cssText = `
    position: absolute;
    border: 2px solid #ff0000;
    background-color: rgba(255, 0, 0, 0.1);
    pointer-events: none;
    z-index: 2147483647;
    display: block;
    left: ${rect.left + window.scrollX}px;
    top: ${rect.top + window.scrollY}px;
    width: ${rect.width}px;
    height: ${rect.height}px;
  `
}

// 点击事件
function handleClick(e) {
    if (!pickerMode) return

    e.preventDefault()
    e.stopPropagation()

    if (hoverElement) {
        const selector = generateSelector(hoverElement)

        // 添加到自定义规则
        chrome.runtime.sendMessage(
            {
                action: 'addCustomRule',
                selector: selector
            },
            (response) => {
                if (response.success) {
                    customSelectors.push(selector)
                    console.log(
                        '[ADB] 手动移除元素:',
                        hoverElement.tagName,
                        selector
                    )
                    hoverElement.remove()
                    showNotification(`已添加拦截规则: ${selector}`)
                }
            }
        )
    }

    stopElementPicker()
}

// 键盘事件
function handleKeyDown(e) {
    if (e.key === 'Escape') {
        stopElementPicker()
        showNotification('已取消选择')
    }
}

// 生成 CSS 选择器
function generateSelector(element) {
    if (element.id) {
        return `#${element.id}`
    }

    if (element.className) {
        const classes = element.className
            .toString()
            .split(' ')
            .filter((c) => c)
        if (classes.length > 0) {
            return `.${classes.join('.')}`
        }
    }

    return element.tagName.toLowerCase()
}

// 显示通知
function showNotification(message) {
    const notification = document.createElement('div')
    notification.textContent = message
    notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background-color: #333;
    color: white;
    padding: 15px 20px;
    border-radius: 5px;
    z-index: 2147483647;
    font-size: 14px;
    box-shadow: 0 2px 10px rgba(0,0,0,0.3);
  `

    document.body.appendChild(notification)

    setTimeout(() => {
        notification.remove()
    }, 3000)
}

// 监听来自 background 的消息
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'startElementPicker') {
        startElementPicker()
        sendResponse({ success: true })
    } else if (request.action === 'updateCustomRules') {
        customSelectors = request.selectors
        removeAds()
        sendResponse({ success: true })
    }
    return true
})

// 页面加载完成后初始化
// if (document.readyState === 'loading') {
//     document.addEventListener('DOMContentLoaded', init)
// } else {
//     init()
// }
    init()
