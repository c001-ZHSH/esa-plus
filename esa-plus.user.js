// ==UserScript==
// @name         校務系統強化包
// @namespace    esa-plus.c001-ZHSH
// @version      2026.12.9.1
// @description  新北市校務行政系統與 e-school 訂餐後台的加強功能。功能程式放在學校的 Google 服務，只有學校帳號、而且只有被開放的人拿得到。
// @match        https://esa.ntpc.edu.tw/*
// @match        *://e-school.tw/*
// @match        *://*.e-school.tw/*
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @connect      www.google.com
// @connect      accounts.google.com
// @sandbox      JavaScript
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/c001-ZHSH/esa-plus/main/esa-plus.meta.js
// @downloadURL  https://raw.githubusercontent.com/c001-ZHSH/esa-plus/main/esa-plus.user.js
// ==/UserScript==

(function () {
  'use strict';
  var W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  if (W.top !== W.self) return;
  if (W.__esaPlusLoaded) return;
  W.__esaPlusLoaded = true;
  var SITE = location.hostname === 'esa.ntpc.edu.tw' ? 'esa' : (/(^|\.)e-school\.tw$/.test(location.hostname) ? 'eschool' : '');
  if (!SITE) return;
  var SRC = 'https://script.google.com/a/macros/mail2.chshs.ntpc.edu.tw/s/AKfycbwLiIondJLJpP__bEwRBajEunQRA4KzDuZGUIMO7CWoAZnqfZgNJwOeT-T0RdMhHysu0Q/exec';
  var KEY = 'esaplus-pack-' + SITE;

  function load() { try { return JSON.parse(GM_getValue(KEY, 'null')); } catch (e) { return null; } }
  function save(p) { try { GM_setValue(KEY, JSON.stringify(p)); } catch (e) {} }

  // 問學校的 Apps Script：我是誰、可以用哪些功能；have＝手上版本，沒變就不重傳程式
  function fetchPack(have, cb) {
    GM_xmlhttpRequest({
      method: 'GET', timeout: 20000,
      url: SRC + '?site=' + SITE + '&have=' + encodeURIComponent(have || ''),
      onload: function (r) {
        var j = null;
        try { j = JSON.parse(r.responseText); } catch (e) {}
        cb(j && j.ok ? j : null, j ? 'error' : 'login');
      },
      onerror: function () { cb(null, 'net'); },
      ontimeout: function () { cb(null, 'net'); }
    });
  }
  function merge(old, j) {
    if (j.code == null) {
      if (!old || old.key !== j.key) return null;   // 理論上不會發生：伺服器只在版本相同時省略程式
      old.email = j.email; old.owner = j.owner; old.t = Date.now();
      return old;
    }
    return { key: j.key, ver: j.ver, email: j.email, owner: j.owner, mods: j.mods, code: j.code, t: Date.now() };
  }

  var ran = false;
  function run(p) {
    if (ran) return;
    ran = true;
    var PACK = { site: SITE, ver: p.ver, email: p.email, owner: p.owner, mods: p.mods, recheck: recheck };
    try { new Function('W', 'PACK', p.code)(W, PACK); }
    catch (e) { console.error('[校務系統強化包]', e); help('強化包啟動失敗：' + e.message); }
  }
  function recheck(cb) {
    var cur = load();
    fetchPack(cur && cur.key, function (j) {
      var n = j && merge(cur, j);
      if (!n) return cb(false);
      save(n);
      cb(true, !cur || n.key !== cur.key);
    });
  }

  // 認不出學校帳號、又沒有上次的版本時，右下角只放一個說明
  function help(why) {
    if (SITE === 'esa') { try { if (!sessionStorage.getItem('KEY_AUTHENTICATION_CODE_ACCESSTOKEN')) return; } catch (e) {} }
    var msg = why === 'net' ? '連不上學校的 Google 服務，請確認網路後重新整理頁面。' :
      why === 'login' ? '強化包要用 Chrome 裡登入的學校 Google 帳號（@mail2.chshs.ntpc.edu.tw）判斷您能用哪些功能。請先在這個 Chrome 登入學校帳號再重新整理頁面；如果同時登入了私人 Gmail，請改用只登入學校帳號的 Chrome 使用者。' :
      why === 'error' ? '學校的強化包服務暫時有問題，請稍後重新整理頁面。' : why;
    var b = document.createElement('button');
    b.textContent = '⚡ 強化包';
    b.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147482000;border:0;border-radius:20px;padding:8px 14px;background:#8a8f99;color:#fff;font:14px "PingFang TC","Microsoft JhengHei",sans-serif;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.25)';
    b.title = msg;
    b.addEventListener('click', function () { alert(msg); });
    (document.body || document.documentElement).appendChild(b);
  }

  // 先問最新的（通常一兩秒）；5 秒還沒回來就先用上次存的版本
  var cached = load();
  var timer = setTimeout(function () { if (cached) run(cached); }, 5000);
  fetchPack(cached && cached.key, function (j, why) {
    clearTimeout(timer);
    var n = j && merge(cached, j);
    if (n) { save(n); run(n); return; }
    if (cached) run(cached); else help(why);
  });
})();
