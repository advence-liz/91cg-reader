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
    var today = todayStr();
    // 写入多个可能的 key（站方可能更换过）
    ['age-verify-date', 'age-verify', 'age_verify', 'ageVerify'].forEach(function (k) {
      try { localStorage.setItem(k, today); } catch (e) {}
    });
    ['over18', 'isAdult', 'adult', 'age18', '18plus', 'verified'].forEach(function (k) {
      try { localStorage.setItem(k, '1'); } catch (e) {}
    });
  } catch (e) {
    // localStorage 不可用时静默忽略
  }
})();
