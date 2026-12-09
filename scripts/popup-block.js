// 运行于页面「主世界」(world: MAIN) 的弹窗/跳转拦截脚本。
// 目标站会在点击时通过 window.open 打开外域广告、或触发内联「首页返利闸门」脚本开新标签，
// 这些不产生独立网络请求、DNR 拦不到，只能在主世界覆盖 window.open + 拦截外域 _blank 链接。
// 注意：主世界脚本无法使用 chrome.* API，因此这里只做纯 DOM/窗口层面拦截。
(function () {
  'use strict';

  var host = (location.hostname || '').toLowerCase();

  // 目标站识别：用结构特征（域名/站名/API 等标识都会变，不能用它们判断）。
  // 惰性判断——在 window.open 被调用时才检查，此时结构元素已就绪。
  function isTargetSite() {
    try {
      return !!(document.querySelector('.opt-video .dplayer, .pgx-slot, .ssp-placement, .page-navigator, img[data-xkrkllgl]'));
    } catch (e) {
      return false;
    }
  }

  // 判断是否为「站外」地址（非本站或其子域）
  function isExternal(url) {
    try {
      var u = new URL(url, location.href);
      var uh = u.hostname.toLowerCase();
      return uh !== host && uh.slice(-(host.length + 1)) !== '.' + host;
    } catch (e) {
      return false;
    }
  }

  // 覆盖 window.open：目标站外域弹窗一律拦截（返回 null），其它站点/同源站内跳转放行
  var origOpen = window.open;
  window.open = function (url) {
    if (isTargetSite() && typeof url === 'string' && url && isExternal(url)) {
      return null;
    }
    try {
      return origOpen.apply(window, arguments);
    } catch (e) {
      return null;
    }
  };

  // 捕获阶段拦截 <a target="_blank"> 指向外域的链接点击（仅目标站）
  document.addEventListener('click', function (e) {
    if (!isTargetSite()) return;
    var t = e.target;
    var a = t && t.closest ? t.closest('a[target="_blank"]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href && isExternal(href)) {
      e.preventDefault();
    }
  }, true);

  // 接收内容脚本(隔离世界)发来的图片加载请求，在主世界调用站方 loadBannerDirect。
  // 站方会在运行时注入 CSP(script-src 无 unsafe-inline)，会拦截动态注入的内联 <script>，
  // 所以改由本脚本(manifest 注入的主世界内容脚本，不受页面 CSP 限制)来执行图片加载。
  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    var data = event.data;
    if (!data || data.type !== 'adb-load-images' || !Array.isArray(data.images)) return;
    if (!isTargetSite()) return;
    try {
      data.images.forEach(function (img) {
        var card = document.getElementById(img.id);
        if (card && typeof window.loadBannerDirect === 'function') {
          window.loadBannerDirect(img.url, '', card, '-1', card.offsetWidth, card.offsetHeight);
        }
      });
    } catch (e) {}
  });
})();
