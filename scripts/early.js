// 早期注入脚本（document_start）：在页面脚本运行前，预填年龄验证本地标记，
// 让「年满18岁」弹窗不再出现，避免其全屏遮罩阻塞播放/浏览流程。
(function () {
  'use strict';

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  try {
    // 与该站 age-verify.js 使用的 key 一致
    localStorage.setItem('age-verify-date', todayStr());
  } catch (e) {
    // localStorage 不可用时静默忽略
  }
})();
