// offscreen 文档：视频下载执行器（在扩展页环境下运行，可用 DOM / blob URL / Web Crypto）。
// 由 background 通过 runtime 消息调度，负责：拉 m3u8 -> 解析分片 -> (AES-128 解密) -> 合并 -> 存盘。
(function () {
  'use strict';

  chrome.runtime.onMessage.addListener(function (msg) {
    if (!msg || msg.target !== 'offscreen' || msg.action !== 'download') return;
    startDownload(msg).catch(function (e) {
      send(msg.tabId, { type: 'error', message: String((e && e.message) || e) });
    });
  });

  // 向 background 回传进度（background 再转发给对应标签页的 content）
  function send(tabId, data) {
    try {
      chrome.runtime.sendMessage(Object.assign({ target: 'background', action: 'videoDownloadProgress', tabId: tabId }, data));
    } catch (e) {}
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function fetchOpts(pageUrl) {
    var o = { credentials: 'omit', cache: 'no-store' };
    if (pageUrl) {
      try { o.referrer = pageUrl; o.referrerPolicy = 'unsafe-url'; } catch (e) {}
    }
    return o;
  }

  async function fetchText(url, pageUrl) {
    var res = await fetch(url, fetchOpts(pageUrl));
    if (!res.ok) throw new Error('HTTP ' + res.status + '：' + url);
    return await res.text();
  }

  async function fetchBuf(url, pageUrl) {
    var res = await fetch(url, fetchOpts(pageUrl));
    if (!res.ok) throw new Error('HTTP ' + res.status + '：' + url);
    return new Uint8Array(await res.arrayBuffer());
  }

  async function fetchBufRetry(url, pageUrl, tries) {
    var lastErr;
    for (var t = 0; t < (tries || 3); t++) {
      try { return await fetchBuf(url, pageUrl); }
      catch (e) { lastErr = e; await sleep(300 * (t + 1)); }
    }
    throw lastErr;
  }

  function absUrl(u, base) {
    try { return new URL(u, base).href; } catch (e) { return u; }
  }

  function parseAttrs(s) {
    var re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/g, m, o = {};
    while ((m = re.exec(s))) o[m[1]] = m[2].replace(/^"|"$/g, '');
    return o;
  }

  // 解析 m3u8：同时兼容「主播放列表(master)」和「媒体播放列表(media)」
  function parsePlaylist(text, baseUrl) {
    var lines = String(text).split(/\r?\n/);
    var master = [];
    var segments = [];
    var mapUrl = null;
    var key = null;
    var mediaSeq = 0;
    var pendingBw = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (line.indexOf('#EXT-X-STREAM-INF:') === 0) {
        var a = parseAttrs(line.slice(18));
        pendingBw = parseInt(a.BANDWIDTH || '0', 10) || 0;
      } else if (line.indexOf('#EXT-X-MEDIA-SEQUENCE:') === 0) {
        mediaSeq = parseInt(line.slice(22), 10) || 0;
      } else if (line.indexOf('#EXT-X-KEY:') === 0) {
        var ka = parseAttrs(line.slice(11));
        if (ka.METHOD && ka.METHOD !== 'NONE') {
          key = { method: ka.METHOD, uri: ka.URI ? absUrl(ka.URI, baseUrl) : '', iv: ka.IV || '' };
        } else {
          key = null;
        }
      } else if (line.indexOf('#EXT-X-MAP:') === 0) {
        var ma = parseAttrs(line.slice(11));
        if (ma.URI) mapUrl = absUrl(ma.URI, baseUrl);
      } else if (line.charAt(0) === '#') {
        // 其它标签忽略
      } else {
        // 纯 URI 行
        if (pendingBw !== null) {
          master.push({ url: absUrl(line, baseUrl), bw: pendingBw });
          pendingBw = null;
        } else {
          segments.push({ url: absUrl(line, baseUrl), seq: mediaSeq + segments.length, key: key });
        }
      }
    }
    return { master: master, segments: segments, map: mapUrl };
  }

  function hexToBytes(hex) {
    if (hex.length % 2) hex = '0' + hex;
    var arr = new Uint8Array(hex.length / 2);
    for (var i = 0; i < arr.length; i++) arr[i] = parseInt(hex.substr(i * 2, 2), 16) || 0;
    return arr;
  }

  // AES-128-CBC 解密；IV 缺省时用分片序号(media sequence)按 16 字节大端补
  async function decryptSeg(data, keyBytes, ivStr, seq) {
    var iv;
    if (ivStr) {
      var hex = String(ivStr).replace(/^0x/i, '');
      iv = hexToBytes(hex);
      if (iv.length < 16) { var padded = new Uint8Array(16); padded.set(iv, 16 - iv.length); iv = padded; }
      else if (iv.length > 16) iv = iv.slice(iv.length - 16);
    } else {
      iv = new Uint8Array(16);
      var n = seq || 0;
      for (var i = 15; i >= 0; i--) { iv[i] = n & 0xff; n = Math.floor(n / 256); }
    }
    var key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['decrypt']);
    var out = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: iv }, key, data);
    return new Uint8Array(out);
  }

  function sanitizeName(name) {
    return String(name || 'video').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80) || 'video';
  }

  // 保存 blob：优先 chrome.downloads，失败则退化为 <a download>
  async function saveBlob(blob, filename, tabId) {
    var url = URL.createObjectURL(blob);
    var ok = false;
    try {
      if (chrome.downloads && chrome.downloads.download) {
        await chrome.downloads.download({ url: url, filename: filename, saveAs: false });
        ok = true;
      }
    } catch (e) { ok = false; }
    if (!ok) {
      try {
        var a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        ok = true;
      } catch (e) {}
    }
    if (ok) {
      send(tabId, { type: 'done', filename: filename, bytes: blob.size });
    } else {
      send(tabId, { type: 'error', message: '保存失败' });
    }
    // 兜底：延迟回收 blob URL（downloads 需要时间读取）
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 120000);
  }

  async function startDownload(msg) {
    var url = msg.url;
    var pageUrl = msg.pageUrl || '';
    var tabId = msg.tabId;
    var baseName = sanitizeName(msg.filename);
    var isHls = /\.m3u8(\?|$)/i.test(url) || msg.kind === 'hls';

    if (!isHls) {
      // 直链 mp4：直接拉下来保存
      send(tabId, { type: 'progress', received: 0, total: 1, bytes: 0, message: '下载中…' });
      var buf = await fetchBufRetry(url, pageUrl, 2);
      send(tabId, { type: 'progress', received: 1, total: 1, bytes: buf.length, message: '保存中…' });
      await saveBlob(new Blob([buf], { type: 'video/mp4' }), baseName + '.mp4', tabId);
      return;
    }

    // HLS：先取播放列表；若是主列表则选码率最高的一路再取媒体列表
    var text = await fetchText(url, pageUrl);
    var pl = parsePlaylist(text, url);
    var guard = 0;
    while (pl.master.length && !pl.segments.length && guard++ < 5) {
      pl.master.sort(function (a, b) { return b.bw - a.bw; });
      var variantUrl = pl.master[0].url;
      text = await fetchText(variantUrl, pageUrl);
      pl = parsePlaylist(text, variantUrl);
      url = variantUrl;
    }
    if (!pl.segments.length) throw new Error('未解析到视频分片（可能是直播/加密特殊格式）');

    var isFmp4 = !!pl.map;
    var ext = isFmp4 ? '.mp4' : '.ts';
    var mime = isFmp4 ? 'video/mp4' : 'video/mp2t';

    var keyCache = {};
    async function getKey(k) {
      if (!k || !k.uri) return null;
      if (keyCache[k.uri]) return keyCache[k.uri];
      var kb = await fetchBufRetry(k.uri, pageUrl, 3);
      keyCache[k.uri] = kb;
      return kb;
    }

    var pieces = [];
    if (isFmp4) pieces.push(new Blob([await fetchBufRetry(pl.map, pageUrl, 3)]));

    var total = pl.segments.length;
    var done = 0;
    var bytes = 0;
    var results = new Array(total);
    var idx = 0;
    var CONC = 4;

    send(tabId, { type: 'progress', received: 0, total: total, bytes: 0, message: '开始下载 ' + total + ' 个分片…' });

    async function worker() {
      while (true) {
        var i = idx++;
        if (i >= total) break;
        var seg = pl.segments[i];
        var data = await fetchBufRetry(seg.url, pageUrl, 3);
        if (seg.key && seg.key.method) {
          if (seg.key.method !== 'AES-128') throw new Error('不支持的加密方式：' + seg.key.method);
          var kb = await getKey(seg.key);
          if (kb) data = await decryptSeg(data, kb, seg.key.iv, seg.seq);
        }
        results[i] = new Blob([data]); // 逐块转 Blob：大文件由浏览器落盘，降低 JS 堆峰值
        done++;
        bytes += data.length;
        if (done === total || done % 3 === 0) {
          send(tabId, { type: 'progress', received: done, total: total, bytes: bytes, message: '下载中 ' + done + '/' + total });
        }
      }
    }

    var workers = [];
    for (var w = 0; w < Math.min(CONC, total); w++) workers.push(worker());
    await Promise.all(workers);

    var blob = new Blob(pieces.concat(results), { type: mime });
    send(tabId, { type: 'progress', received: total, total: total, bytes: bytes, message: '保存中…' });
    await saveBlob(blob, baseName + ext, tabId);
  }
})();
