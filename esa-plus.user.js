// ==UserScript==
// @name         校務系統強化包
// @namespace    esa-plus.c001-ZHSH
// @version      2026.12.8.1827
// @description  新北市校務行政系統與 e-school 訂餐後台的加強功能：假單快速審核、場地批次預約、陳情案件批次匯出、選社結果匯出、批次編輯商品、訂餐報表產生器
// @match        https://esa.ntpc.edu.tw/*
// @match        *://e-school.tw/*
// @match        *://*.e-school.tw/*
// @noframes
// @grant        GM_xmlhttpRequest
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
  // 有用到 Tampermonkey 的 GM_xmlhttpRequest，程式跑在隔離環境；W＝真正的網頁 window（各功能借用網頁的 angular 等要靠它）
  var W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  if (W.top !== W.self) return;
  if (W.__esaPlusLoaded) return;
  W.__esaPlusLoaded = true;
  // 這支程式在哪個網站：esa＝校務系統、eschool＝e-school 訂餐後台
  var SITE = location.hostname === 'esa.ntpc.edu.tw' ? 'esa' : (/(^|\.)e-school\.tw$/.test(location.hostname) ? 'eschool' : '');
  if (!SITE) return;
  var PACK_VER = '2026.12.8.1827';
  var UPDATE_URL = 'https://raw.githubusercontent.com/c001-ZHSH/esa-plus/main/esa-plus.user.js';
  var ACL_URL = 'https://script.google.com/a/macros/mail2.chshs.ntpc.edu.tw/s/AKfycbwLiIondJLJpP__bEwRBajEunQRA4KzDuZGUIMO7CWoAZnqfZgNJwOeT-T0RdMhHysu0Q/exec';
  var MODULES = [
    { id: "lrv-root", name: "假單快速審核", icon: "📝", hint: "任何頁面都可以開", panel: "lrv-root", site: "esa", auto: false, run: function () { (function (window) {
(function () {
  var VER = '1.3';
  var ROOT_ID = 'lrv-root';

  if (location.hostname !== 'esa.ntpc.edu.tw') {
    alert('請先登入新北市校務行政系統（esa.ntpc.edu.tw），再從「⚡ 強化包」開這個功能。');
    return;
  }
  var old = document.getElementById(ROOT_ID);
  if (old) { old.__lrvClose && old.__lrvClose(); }

  /* ---------- 小工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var WD = '日一二三四五六';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }
  function fromYmd(s) { s = String(s); return new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)); }
  function rocToDate(s) { var p = String(s).split('-'); return new Date(+p[0] + 1911, +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function md(d) { return (d.getMonth() + 1) + '/' + d.getDate() + '(' + WD[d.getDay()] + ')'; }
  function fmtTime(s) { // 20261007082208331 → 10/07(三) 08:22
    if (!s) return '';
    s = String(s);
    var d = fromYmd(s.slice(0, 8));
    return md(d) + ' ' + s.slice(8, 10) + ':' + s.slice(10, 12);
  }
  function dayDiff(a, b) { return Math.round((fromYmd(ymd(b)) - fromYmd(ymd(a))) / 86400000); }

  var STATUS = { '1': '審核中', '9': '已核准', '2': '已退回', '3': '補登', '4': '退回補件' };
  function statusOf(r) { return r.del === '1' ? '已註銷' : (STATUS[r.sign_status] || ('狀態' + r.sign_status)); }
  function statusCls(r) {
    if (r.del === '1') return 'st-del';
    return { '1': 'st-rev', '9': 'st-ok', '2': 'st-no', '4': 'st-no' }[r.sign_status] || 'st-rev';
  }
  var LIBCOLOR = { S: '#e5534b', V: '#2f81f7', B: '#2da44e', M: '#6e7781', E: '#d6409f', '4': '#8250df' };
  function libColor(code) { return LIBCOLOR[code] || '#d18616'; }

  /* ---------- 與校務系統溝通 ---------- */
  function token() { return sessionStorage.getItem('KEY_AUTHENTICATION_CODE_ACCESSTOKEN'); }
  function withTimeout(p, ms, what) {
    return new Promise(function (ok, no) {
      var t = setTimeout(function () { no(new Error(what + '逾時（' + ms / 1000 + ' 秒沒有回應）')); }, ms);
      p.then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); no(e); });
    });
  }
  function api(path, para) {
    var tk = token();
    if (!tk) return Promise.reject(new Error('找不到登入資訊，請重新登入校務系統'));
    var body = { type: 'request', version: '1.0', format: 'json', name: 'function_name', para: Object.assign({ web: '1' }, para) };
    return withTimeout(fetch('/web-absent/service/oauth_data/' + path, {
      method: 'POST',
      headers: { 'Content-type': 'application/json', 'Authorization': 'Bearer ' + tk, 'Accept': 'application/json' },
      body: JSON.stringify(body)
    }), 25000, '連線').then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error('登入已逾時，請重新登入校務系統後再從「⚡ 強化包」開一次');
      if (!r.ok) throw new Error('校務系統回應錯誤（HTTP ' + r.status + '）');
      return r.json();
    }).then(function (j) {
      if (j.status && j.status !== 'success') {
        var m = String(j.message || j.status);
        if (m.indexOf('0x') === 0) m = m.slice(m.indexOf(':') + 1);
        throw new Error(m);
      }
      return j;
    });
  }
  function listOf(j) { return (j && j.result && j.result.list) || []; }
  function extraOf(j) { return (j && j.result && j.result.extra) || {}; }

  /* ---------- 狀態 ---------- */
  var S = {
    list: [],          // 待我簽核的假單
    selId: null,
    checked: {},       // id → true
    files: {},         // eid → {state,url,kind,name,err,p}
    hist: {},          // stdid → {state,list,err,p}
    sem: null,         // 本學期 {start_date,end_date,seyear,sesem}
    lookback: 7,       // 天數，或 'sem'
    results: {},       // id → {ok,msg}
    viewing: null,     // 右欄正在看的附件：{eid,label}；null＝目前假單
    rot: 0, zoom: 100,  // zoom：100＝剛好放進預覽框，25～400
    memos: null,
    busy: false,
    mode: 'pending',   // pending＝待我簽核；query＝假單查詢
    qlist: [],         // 查詢結果（已套用篩選）
    qraw: [],          // 查詢結果（伺服器原始）
    qloading: false,
    selByMode: {},
    opts: { classes: [], libs: [] },
    students: {},      // classid → 學生清單
    q: null            // 查詢條件，見 initQ()
  };
  try { var lb = localStorage.getItem('lrv-lookback'); if (lb) S.lookback = lb === 'sem' ? 'sem' : (+lb || 7); } catch (e) {}

  /* 節次欄位：從資料裡的 abslib_lsns 收集，沒有就用預設 */
  var SLOTS = [];
  function abbr(name) { var m = /^第(.+)節$/.exec(name); return m ? m[1] : name.charAt(0); }
  function buildSlots(list) {
    var map = {};
    list.forEach(function (r) {
      (r.abslib_lsns || []).forEach(function (a) { (a.jary || []).forEach(function (j) { map[j.absorder] = j.name; }); });
    });
    var keys = Object.keys(map).map(Number).sort(function (a, b) { return a - b; });
    if (keys.length < 4) {
      ['早自習', '早自習', '第一節', '第二節', '第三節', '第四節', '午休', '第五節', '第六節', '第七節', '第八節', '第九節']
        .forEach(function (n, i) { if (map[i] == null) map[i] = n; });
      keys = Object.keys(map).map(Number).sort(function (a, b) { return a - b; });
    }
    SLOTS = keys.map(function (k) { return { o: k, name: map[k], ab: abbr(map[k]) }; });
  }
  /* 「早、早、一、二…」→ 對到哪幾個欄位（依序比對簡稱） */
  function slotHits(daylsn) {
    var toks = String(daylsn || '').split('、').filter(Boolean), hits = {}, from = 0;
    toks.forEach(function (t) {
      for (var i = from; i < SLOTS.length; i++) {
        if (SLOTS[i].ab === t) { hits[i] = true; from = i + 1; return; }
      }
    });
    return hits;
  }
  function lsnCount(r) {
    return (r.aldate_ary || []).filter(function (a) { return a.del !== '1'; })
      .reduce(function (s, a) { return s + String(a.daylsn || '').split('、').filter(Boolean).length; }, 0);
  }
  function liveDates(r) {
    return (r.aldate_ary || []).filter(function (a) { return a.del !== '1'; }).map(function (a) { return rocToDate(a.date); });
  }
  function fileName(r) {
    var f = r.file1 || '';
    f = f.slice(f.lastIndexOf('/') + 1);
    return f.slice(f.indexOf('-') + 1);
  }
  function L() { return S.mode === 'query' ? S.qlist : S.list; }  // 目前左邊清單
  function cur() { return L().filter(function (r) { return r.id === S.selId; })[0]; }
  function done(r) { return !!(S.results[r.id] && S.results[r.id].ok); }

  /* ---------- 附件 ---------- */
  function loadFile(r) {
    if (!r || !r.file1 || !r.eid) return Promise.resolve(null);
    var f = S.files[r.eid];
    if (f) return f.p;
    f = S.files[r.eid] = { state: 'loading', name: fileName(r) };
    var ext = (f.name.split('.').pop() || '').toLowerCase();
    f.p = api('stdleave/select', { eid: r.eid, idx: 1, method: 'downloadfile' }).then(function (j) {
      var uuid = extraOf(j).uuid;
      if (!uuid) throw new Error('系統沒有給下載碼');
      return withTimeout(fetch('/oauth_download/service/binary/' + uuid), 60000, '下載附件');
    }).then(function (res) {
      if (!res.ok) throw new Error('附件下載失敗（HTTP ' + res.status + '）');
      var ct = (res.headers.get('content-type') || '').toLowerCase();
      return res.blob().then(function (b) { return { b: b, ct: ct }; });
    }).then(function (x) {
      var kind = 'other', type = x.ct;
      if (/pdf/.test(x.ct) || ext === 'pdf') { kind = 'pdf'; type = 'application/pdf'; }
      else if (/heic|heif/.test(x.ct) || ext === 'heic' || ext === 'heif') { kind = 'heic'; type = 'image/heic'; }
      else if (/^image\//.test(x.ct) || /^(jpe?g|png|gif|webp|bmp)$/.test(ext)) {
        kind = 'image';
        if (type === 'image/jpg' || !/^image\//.test(type)) type = ext === 'png' ? 'image/png' : 'image/jpeg';
      }
      f.kind = kind;
      f.size = x.b.size;
      f.url = URL.createObjectURL(new Blob([x.b], { type: type }));
      f.state = 'ok';
      return f;
    }).catch(function (e) { f.state = 'err'; f.err = e.message; return f; });
    return f.p;
  }
  /* ---------- 學生請假紀錄 ---------- */
  function histRange(r) {
    var semStart = S.sem ? fromYmd(S.sem.start_date) : addDays(new Date(), -150);
    var semEnd = S.sem ? fromYmd(S.sem.end_date) : addDays(new Date(), 150);
    var first = fromYmd(r.sdate);
    var start = addDays(first, -31);
    if (semStart < start) start = semStart;
    var end = semEnd < addDays(new Date(), 60) ? addDays(new Date(), 60) : semEnd;
    return { sdate: ymd(start), edate: ymd(end) };
  }
  function loadHist(r) {
    if (!r || !r.stdid) return Promise.resolve(null);
    var h = S.hist[r.stdid];
    if (h) return h.p;
    h = S.hist[r.stdid] = { state: 'loading' };
    var rg = histRange(r);
    h.p = api('stdleave/select', { method: 'normal', sdate: rg.sdate, edate: rg.edate, stdid: r.stdid, clsno: '' })
      .then(function (j) {
        h.list = listOf(j).filter(function (x) { return String(x.stdid) === String(r.stdid); });
        h.state = 'ok';
        return h;
      }).catch(function (e) { h.state = 'err'; h.err = e.message; return h; });
    return h.p;
  }
  /* 清單捲到哪裡才抓那幾張的附件縮圖與請假紀錄（一次一個，不塞爆系統） */
  var fileQ = [], histQ = [], fileBusy = false, histBusy = false, listTimer = null;
  function scheduleList() {
    if (listTimer) return;
    listTimer = setTimeout(function () { listTimer = null; renderList(); }, 120);
  }
  function pump() {
    if (!alive) return;
    if (!fileBusy && fileQ.length) {
      var r = fileQ.shift();
      if (S.files[r.eid]) return pump();
      fileBusy = true;
      loadFile(r).then(function () {
        fileBusy = false; scheduleList();
        var vt = viewTarget(); if (vt && vt.rec.eid === r.eid) renderPreview();
        pump();
      });
    }
    if (!histBusy && histQ.length) {
      var h = histQ.shift();
      if (S.hist[h.stdid]) return pump();
      histBusy = true;
      loadHist(h).then(function () {
        histBusy = false; scheduleList();
        var c = cur(); if (c && c.stdid === h.stdid) renderDetail();
        pump();
      });
    }
  }
  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      var id = +en.target.getAttribute('data-id');
      var r = L().filter(function (x) { return x.id === id; })[0];
      if (!r) return;
      if (r.file1 && !S.files[r.eid]) fileQ.push(r);
      if (r.stdid && !S.hist[r.stdid]) histQ.push(r);
    });
    pump();
  }, { rootMargin: '300px' }) : null;
  function cutoffFor(r) {
    if (S.lookback === 'sem') return S.sem ? fromYmd(S.sem.start_date) : addDays(fromYmd(r.sdate), -150);
    return addDays(fromYmd(r.sdate), -S.lookback);
  }
  // 視窗期內（含之後）的其他假單
  function nearby(r) {
    var h = S.hist[r.stdid];
    if (!h || h.state !== 'ok') return null;
    var cut = ymd(cutoffFor(r));
    return h.list.filter(function (x) { return x.id !== r.id && String(x.edate) >= cut; })
      .sort(function (a, b) { return String(b.sdate).localeCompare(String(a.sdate)); });
  }
  function countable(x) { return x.del !== '1' && x.sign_status !== '2' && x.sign_status !== '4'; }

  /* ---------- 介面 ---------- */
  var CSS = [
    '#lrv-root{position:fixed;inset:0;z-index:2147483000;background:#f4f6fa;color:#1f2328;font:14px/1.5 "PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif;display:flex;flex-direction:column}',
    '#lrv-root *{box-sizing:border-box}',
    '#lrv-root button{font:inherit;cursor:pointer;border:1px solid #c9d1d9;background:#fff;border-radius:6px;padding:4px 10px;color:#1f2328}',
    '#lrv-root button:hover{background:#f0f3f6}',
    '#lrv-root button:disabled{opacity:.45;cursor:not-allowed}',
    '#lrv-root .b-ok{background:#1f883d;border-color:#1f883d;color:#fff;font-weight:bold}',
    '#lrv-root .b-ok:hover{background:#1a7f37}',
    '#lrv-root .b-no{background:#fff;border-color:#e5534b;color:#cf222e}',
    '#lrv-root .b-no:hover{background:#ffebe9}',
    '.lrv-top{display:flex;align-items:center;gap:10px;padding:8px 14px;background:#3b4a7a;color:#fff;flex-wrap:wrap}',
    '.lrv-top h1{font-size:17px;margin:0 8px 0 0}',
    '.lrv-top .sp{flex:1}',
    '.lrv-top select{font:inherit;border-radius:6px;padding:3px 6px}',
    '.lrv-top label{display:flex;align-items:center;gap:4px}',
    '.lrv-tabs{display:flex;gap:0;border:1px solid #8b96c4;border-radius:7px;overflow:hidden}',
    '#lrv-root .lrv-tabs button{border:0;border-radius:0;background:transparent;color:#dfe4f5;padding:4px 14px}',
    '#lrv-root .lrv-tabs button.on{background:#fff;color:#3b4a7a;font-weight:bold}',
    '.lrv-q{background:#fff;border-bottom:1px solid #d0d7de;padding:6px 14px;font-size:13.5px}',
    '.lrv-q .qrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:3px 0}',
    '.lrv-q .qrow>b{width:34px;color:#3b4a7a}',
    '.lrv-q input[type=date],.lrv-q select{font:inherit;padding:2px 6px;border:1px solid #c9d1d9;border-radius:6px;background:#fff}',
    '.lrv-q label{display:inline-flex;align-items:center;gap:3px;cursor:pointer;white-space:nowrap}',
    '.lrv-q label input{width:15px;height:15px}',
    '.lrv-q .libc{border:1px solid #d0d7de;border-radius:12px;padding:0 9px 0 5px}',
    '.lrv-q .roc{color:#57606a}',
    '.lrv-q .qbtn{padding:1px 8px!important;font-size:12.5px}',
    '.lrv-q .clsw{position:relative}',
    '#lrv-root .lrv-q .clsbtn{min-width:150px;text-align:left;max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.lrv-q .clsp{position:absolute;top:calc(100% + 4px);left:0;z-index:5;background:#fff;border:1px solid #c9d1d9;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:8px 10px;width:min(720px,92vw);max-height:60vh;overflow:auto}',
    '.lrv-q .clsh{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-bottom:6px;border-bottom:1px solid #eaeef2;margin-bottom:4px}',
    '.lrv-q .clsr{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:5px 0;border-bottom:1px dashed #eaeef2}',
    '.lrv-q .gra{font-weight:bold;color:#3b4a7a;min-width:92px}',
    '.lrv-q .clsc{border:1px solid #d0d7de;border-radius:12px;padding:0 8px 0 4px;font-size:13px}',
    '.lrv-q .clsc.on{background:#ddf4ff;border-color:#54aeff}',
    '.lrv-main{flex:1;display:grid;grid-template-columns:300px minmax(380px,1fr) minmax(360px,1.05fr);min-height:0}',
    '.lrv-col{overflow:auto;min-height:0}',
    '.lrv-list{border-right:1px solid #d0d7de;background:#fff}',
    '.lrv-lhead{position:sticky;top:0;background:#fff;border-bottom:1px solid #d0d7de;padding:8px 10px;display:flex;align-items:center;gap:8px;z-index:1}',
    '.lrv-card{display:flex;gap:8px;padding:9px 10px;border-bottom:1px solid #eaeef2;cursor:pointer;align-items:flex-start}',
    '.lrv-card:hover{background:#f6f8fa}',
    '.lrv-card.sel{background:#ddf4ff;box-shadow:inset 4px 0 #0969da}',
    '.lrv-card input{margin-top:4px;width:17px;height:17px}',
    '.lrv-card .who{font-weight:bold}',
    '.lrv-card .meta{color:#57606a;font-size:12.5px}',
    '.lrv-card .thumb{width:46px;height:46px;border-radius:4px;object-fit:cover;border:1px solid #d0d7de;flex:none;background:#f6f8fa;display:flex;align-items:center;justify-content:center;font-size:11px;color:#57606a}',
    '.lrv-card .flag{display:inline-block;font-size:12px;border-radius:10px;padding:0 7px;margin-top:2px}',
    '.flag-warn{background:#fff1e5;color:#bc4c00}',
    '.flag-info{background:#eef1f5;color:#57606a}',
    '.res-ok{background:#dafbe1!important}',
    '.res-no{background:#ffebe9!important}',
    '.lib{display:inline-block;color:#fff;border-radius:4px;padding:0 6px;font-size:12.5px;font-weight:bold}',
    '.lrv-detail{padding:14px 16px}',
    '.lrv-box{background:#fff;border:1px solid #d0d7de;border-radius:8px;padding:12px 14px;margin-bottom:12px}',
    '.lrv-box h3{margin:0 0 8px;font-size:14.5px;color:#3b4a7a}',
    '.lrv-hd{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
    '.lrv-hd .nm{font-size:20px;font-weight:bold}',
    '.lrv-acts{display:flex;gap:8px;margin-top:10px}',
    '.lrv-acts button{padding:7px 18px;font-size:15px}',
    'table.lrv-grid{border-collapse:collapse;width:100%;font-size:13px}',
    'table.lrv-grid th,table.lrv-grid td{border:1px solid #d0d7de;text-align:center;padding:3px 2px}',
    'table.lrv-grid th{background:#f6f8fa;font-weight:normal;color:#57606a;font-size:12px}',
    'table.lrv-grid td.d{white-space:nowrap;padding:3px 6px;text-align:left;font-weight:bold}',
    'table.lrv-grid td.on{color:#fff;font-weight:bold}',
    'table.lrv-grid tr.wk td.d{color:#cf222e}',
    'table.lrv-grid tr.cx td{text-decoration:line-through;color:#8c959f}',
    '.lrv-steps{display:flex;flex-wrap:wrap;gap:4px;align-items:center}',
    '.step{border-radius:16px;padding:2px 10px;font-size:13px;border:1px solid #d0d7de;background:#f6f8fa;color:#57606a}',
    '.step.done{background:#dafbe1;border-color:#4ac26b;color:#116329}',
    '.step.now{background:#fff8c5;border-color:#d4a72c;color:#7d4e00;font-weight:bold}',
    '.step small{display:block;font-size:11px;font-weight:normal}',
    '.arr{color:#8c959f}',
    '.lrv-strip{display:flex;flex-wrap:wrap;gap:2px;margin:6px 0 10px}',
    '.lrv-strip div{width:30px;text-align:center;font-size:11px;border-radius:4px;padding:2px 0;background:#f6f8fa;color:#8c959f;border:2px solid transparent;line-height:1.25}',
    '.lrv-strip div.we{background:#eaeef2}',
    '.lrv-strip div.lv{color:#fff;font-weight:bold}',
    '.lrv-strip div.me{border-color:#1f2328}',
    '.lrv-strip div.today{outline:2px dashed #0969da;outline-offset:-1px}',
    'table.lrv-hist{border-collapse:collapse;width:100%;font-size:13px}',
    'table.lrv-hist td,table.lrv-hist th{border-bottom:1px solid #eaeef2;padding:4px 4px;text-align:left;vertical-align:top}',
    'table.lrv-hist th{color:#57606a;font-weight:normal;font-size:12px}',
    '.st{border-radius:10px;padding:0 7px;font-size:12px;white-space:nowrap}',
    '.st-ok{background:#dafbe1;color:#116329}.st-rev{background:#fff8c5;color:#7d4e00}.st-no{background:#ffebe9;color:#a40e26}.st-del{background:#eaeef2;color:#6e7781;text-decoration:line-through}',
    '.lrv-sum span{display:inline-block;margin:2px 10px 2px 0}',
    '.lrv-prev{border-left:1px solid #d0d7de;background:#2d333b;color:#cdd9e5;display:flex;flex-direction:column}',
    '.lrv-pbar{display:flex;gap:6px;align-items:center;padding:7px 10px;background:#22272e;flex-wrap:wrap}',
    '.lrv-pbar button{background:#373e47!important;color:#cdd9e5!important;border-color:#545d68!important;padding:2px 9px!important}',
    '.lrv-pbar .t{flex:1;font-size:13px;min-width:120px}',
    '.lrv-pbar .rot{font-size:17px!important;line-height:1.1;padding:1px 9px!important}',
    '.lrv-pbody{flex:1;overflow:auto;padding:8px;min-height:0;display:flex;flex-direction:column}',
    '.lrv-imgbox{position:relative;margin:auto;flex:none}',
    '.lrv-imgbox img{position:absolute;top:0;left:0;transform-origin:0 0;background:#fff;cursor:zoom-in;max-width:none}',
    '.lrv-zoom{display:flex;align-items:center;gap:5px;font-size:13px}',
    '.lrv-zoom input{width:130px;accent-color:#539bf5;cursor:pointer}',
    '.lrv-zoom #lrv-zv{min-width:42px;text-align:right}',
    '.lrv-pbody iframe{width:100%;height:100%;border:0;background:#fff}',
    '.lrv-msg{padding:30px;text-align:center;color:#8c959f}',
    '.lrv-modal{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:2147483001}',
    '.lrv-modal .in{background:#fff;border-radius:10px;padding:18px 20px;width:min(560px,92vw);max-height:85vh;overflow:auto;color:#1f2328}',
    '.lrv-modal h2{margin:0 0 10px;font-size:18px}',
    '.lrv-modal textarea{width:100%;min-height:80px;font:inherit;padding:6px;border:1px solid #c9d1d9;border-radius:6px}',
    '.lrv-modal .memo{display:inline-block;margin:3px 4px 3px 0;padding:2px 8px;border-radius:12px;background:#eef1f5;cursor:pointer;font-size:13px}',
    '.lrv-modal .row{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}',
    '.lrv-modal ol{padding-left:22px;margin:6px 0}',
    '.lrv-err{background:#ffebe9;color:#a40e26;padding:8px 12px;border-bottom:1px solid #f5b7b1}',
    '.lrv-kbd{font-size:12px;color:#cdd9e5;opacity:.85}',
    '@media (max-width:1100px){.lrv-main{display:block;overflow:auto}.lrv-list{max-height:40vh;border-right:0;border-bottom:1px solid #d0d7de}.lrv-detail{overflow:visible}.lrv-prev{height:75vh;border-left:0}}'  // 窄螢幕：上下排、整頁捲動
  ].join('\n');

  var root = document.createElement('div');
  root.id = ROOT_ID;
  root.innerHTML = '<style>' + CSS + '</style>' +
    '<div class="lrv-top">' +
    '<h1>假單快速審核</h1><span class="lrv-tabs"><button id="lrv-tab-p" class="on">待我簽核</button><button id="lrv-tab-q">假單查詢</button></span><span class="sp"></span>' +
    '<label>請假紀錄看<select id="lrv-lb">' +
    '<option value="7">前 7 天</option><option value="14">前 14 天</option><option value="30">前 30 天</option><option value="sem">本學期</option>' +
    '</select></label>' +
    '<button id="lrv-reload" title="重新讀取">↻ 重新整理</button>' +
    '<button id="lrv-batch" class="b-ok">批次核准勾選的 0 筆</button>' +
    '<button id="lrv-close" title="關閉面板（Esc）">✕ 關閉</button>' +
    '</div>' +
    '<div id="lrv-qbar" class="lrv-q" style="display:none"></div>' +
    '<div id="lrv-err"></div>' +
    '<div class="lrv-main">' +
    '<div class="lrv-col lrv-list" id="lrv-list"></div>' +
    '<div class="lrv-col lrv-detail" id="lrv-detail"></div>' +
    '<div class="lrv-col lrv-prev" id="lrv-prev"></div>' +
    '</div>';
  document.body.appendChild(root);
  var alive = true;
  var $ = function (id) { return document.getElementById(id); };
  $('lrv-lb').value = String(S.lookback);

  function showErr(msg) { $('lrv-err').innerHTML = msg ? '<div class="lrv-err">⚠️ ' + esc(msg) + '</div>' : ''; }

  /* 左：清單 */
  function renderList() {
    if (!alive) return;
    var el = $('lrv-list'), list = L();
    var n = list.length;
    var nChk = list.filter(function (r) { return S.checked[r.id]; }).length;
    var nPend = S.list.filter(function (r) { return !done(r); }).length;
    $('lrv-tab-p').textContent = '待我簽核' + (S.loading ? '' : '（' + nPend + '）');
    $('lrv-tab-p').className = S.mode === 'pending' ? 'on' : '';
    $('lrv-tab-q').className = S.mode === 'query' ? 'on' : '';
    $('lrv-batch').textContent = '批次核准勾選的 ' + nChk + ' 筆';
    $('lrv-batch').disabled = !nChk || S.busy;
    if (io) io.disconnect();
    if (!n) {
      var msg = S.mode === 'query'
        ? (S.qloading ? '查詢中…' : (S.qraw.length ? '查到 ' + S.qraw.length + ' 筆，但都被上方的勾選條件篩掉了' : '這段期間沒有符合的假單'))
        : (S.loading ? '讀取中…' : '目前沒有待您簽核的假單 🎉');
      el.innerHTML = '<div class="lrv-msg">' + msg + '</div>';
      return;
    }
    var allChk = list.every(function (r) { return S.checked[r.id] || !r.signable || done(r); });
    var h = '<div class="lrv-lhead"><label><input type="checkbox" id="lrv-all"' + (allChk ? ' checked' : '') + '> 全選</label>' +
      '<span style="color:#57606a;font-size:12px">' + (S.mode === 'query' ? '共 ' + n + ' 筆・' : '') + '↑↓ 切換・空白鍵勾選</span></div>';
    list.forEach(function (r) {
      var f = r.file1 ? S.files[r.eid] : null, th;
      if (!r.file1) th = '<div class="thumb">無附件</div>';
      else if (f && f.state === 'ok' && f.kind === 'image') th = '<img class="thumb" src="' + f.url + '">';
      else if (f && f.state === 'ok' && f.kind === 'pdf') th = '<div class="thumb">PDF</div>';
      else if (f && f.state === 'err') th = '<div class="thumb">附件✕</div>';
      else th = '<div class="thumb">📎…</div>';
      var nb = r.stdid ? nearby(r) : null, flag = '';
      if (nb) {
        var c = nb.filter(countable);
        var before = c.filter(function (x) { return String(x.sdate) < String(r.sdate); });
        var after = c.filter(function (x) { return String(x.sdate) >= String(r.sdate); });
        var days = before.reduce(function (s, x) { return s + (x.days || 0); }, 0);
        flag = (before.length ? '<span class="flag flag-warn">' + lbLabel() + '請過 ' + before.length + ' 張（' + days + ' 日）</span> '
          : '<span class="flag flag-info">' + lbLabel() + '沒請假</span> ') +
          (after.length ? '<span class="flag flag-info">之後還有 ' + after.length + ' 張</span>' : '');
      }
      var res = S.results[r.id];
      var dts = liveDates(r);
      var range = dts.length ? md(dts[0]) + (dts.length > 1 ? '～' + md(dts[dts.length - 1]) : '') : '';
      h += '<div class="lrv-card' + (r.id === S.selId ? ' sel' : '') + (res ? (res.ok ? ' res-ok' : ' res-no') : '') + '" data-id="' + r.id + '">' +
        '<input type="checkbox" data-chk="' + r.id + '"' + (S.checked[r.id] ? ' checked' : '') + (r.signable ? '' : ' disabled title="目前不是輪到您簽核"') + '>' +
        '<div style="flex:1;min-width:0">' +
        '<div class="who">' + esc(r.classname || '') + ' ' + esc(r.stdno || '') + ' ' + esc(r.stdname || '團體假單') + '</div>' +
        '<div class="meta"><span class="lib" style="background:' + libColor(r.abslib) + '">' + esc(r.abslibname) + '</span> ' +
        r.days + '日 ' + lsnCount(r) + '節・' + esc(range) + '</div>' +
        (S.mode === 'query' ? '<div class="meta"><span class="st ' + statusCls(r) + '">' + statusOf(r) +
          (r.sign_status === '1' && r.del !== '1' && r.curr_sign_posname ? '・' + esc(r.curr_sign_posname) : '') + '</span>' +
          (r.signable && !done(r) ? ' <b style="color:#bc4c00;font-size:12px">輪到您</b>' : '') + '</div>' : '') +
        (res ? '<div class="meta" style="color:' + (res.ok ? '#116329' : '#a40e26') + '">' + esc(res.msg) + '</div>' : flag) +
        '</div>' + th + '</div>';
    });
    el.innerHTML = h;
    if (io) Array.prototype.forEach.call(el.querySelectorAll('.lrv-card'), function (c) {
      var r = list.filter(function (x) { return x.id === +c.getAttribute('data-id'); })[0];
      if (r && ((r.file1 && !S.files[r.eid]) || (r.stdid && !S.hist[r.stdid]))) io.observe(c);
    });
  }
  function lbLabel() { return S.lookback === 'sem' ? '本學期' : '前' + S.lookback + '天'; }

  /* 中：詳細資料 */
  function gridHtml(r) {
    var rows = r.aldate_ary || [];
    var h = '<table class="lrv-grid"><tr><th>日期</th>';
    SLOTS.forEach(function (s) { h += '<th title="' + esc(s.name) + '">' + esc(s.ab) + '</th>'; });
    h += '<th>節</th></tr>';
    var col = libColor(r.abslib);
    rows.forEach(function (a) {
      var d = rocToDate(a.date), hits = slotHits(a.daylsn), cnt = 0;
      var cx = a.del === '1';
      h += '<tr class="' + (d.getDay() === 0 || d.getDay() === 6 ? 'wk ' : '') + (cx ? 'cx' : '') + '"><td class="d">' + md(d) +
        (a.std ? ' <span style="font-weight:normal">' + esc(a.std) + '</span>' : '') + '</td>';
      SLOTS.forEach(function (s, i) {
        if (hits[i]) { cnt++; h += '<td class="on" style="background:' + (cx ? '#afb8c1' : col) + '">●</td>'; }
        else h += '<td></td>';
      });
      h += '<td><b>' + cnt + '</b></td></tr>';
      if (a.actlsn) h += '<tr><td colspan="' + (SLOTS.length + 2) + '" style="text-align:left">另有：' + esc(a.actlsn) + '</td></tr>';
    });
    h += '</table>';
    return h;
  }
  function stepsHtml(r) {
    var sh = r.sign_history || [];
    if (!sh.length) return '<span style="color:#57606a">（沒有簽核流程資料）</span>';
    var h = '<div class="lrv-steps"><span class="step done">家長申請<small>' + esc(fmtTime(r.con_time)) + '</small></span>';
    var nowShown = false;
    sh.forEach(function (s) {
      var cls = 'step', sub;
      if (s.res) { cls += ' done'; sub = fmtTime(s.res); }
      else if (!nowShown && r.sign_status === '1' && r.del !== '1') { cls += ' now'; sub = '待簽核'; nowShown = true; }
      else sub = '尚未';
      h += '<span class="arr">→</span><span class="' + cls + '">' + esc(s.posname) + '<small>' + esc(sub) + '</small></span>';
    });
    h += '</div>';
    if (r.sign_status === '2' || r.sign_status === '4' || r.del === '1') {
      h += '<div style="margin-top:6px;color:#a40e26">' + esc(r.del === '1' ? ((r.del_posname || '') + ' ' + (r.del_username || '') + ' 已註銷 ' + (r.del_memo || '')) : (r.last_history || '')) + '</div>';
    }
    return h;
  }
  function stripHtml(r, list) {
    var start = cutoffFor(r);
    var dts = liveDates(r);
    var end = dts.length ? dts[dts.length - 1] : fromYmd(r.edate);
    (list || []).forEach(function (x) { liveDates(x).forEach(function (d) { if (d > end && dayDiff(end, d) <= 14) end = d; }); });
    if (dayDiff(start, end) > 140) start = addDays(end, -140);
    var map = {};
    (list || []).filter(countable).forEach(function (x) {
      liveDates(x).forEach(function (d) { map[ymd(d)] = { c: libColor(x.abslib), t: x.abslibname + '・' + statusOf(x) }; });
    });
    var mine = {};
    dts.forEach(function (d) { mine[ymd(d)] = 1; map[ymd(d)] = { c: libColor(r.abslib), t: r.abslibname + '（這張假單）' }; });
    var today = ymd(new Date());
    var h = '<div class="lrv-strip">';
    for (var d = new Date(start.getTime()); d <= end; d = addDays(d, 1)) {
      var k = ymd(d), m = map[k], we = d.getDay() === 0 || d.getDay() === 6;
      h += '<div class="' + (we ? 'we ' : '') + (m ? 'lv ' : '') + (mine[k] ? 'me ' : '') + (k === today ? 'today' : '') + '"' +
        (m ? ' style="background:' + m.c + '"' : '') + ' title="' + esc(md(d) + (m ? ' ' + m.t : '')) + '">' +
        (d.getMonth() + 1) + '/' + d.getDate() + '<br>' + WD[d.getDay()] + '</div>';
    }
    return h + '</div>';
  }
  function histHtml(r) {
    if (!r.stdid) return '<div style="color:#57606a">團體假單沒有個人請假紀錄。</div>';
    var h = S.hist[r.stdid];
    if (!h || h.state === 'loading') return '<div style="color:#57606a">讀取請假紀錄中…</div>';
    if (h.state === 'err') return '<div style="color:#a40e26">請假紀錄讀取失敗：' + esc(h.err) + ' <button data-act="rehist">重試</button></div>';
    var nb = nearby(r) || [];
    var out = '';
    // 本學期統計
    if (S.sem) {
      var ss = S.sem.start_date, se = S.sem.end_date, by = {};
      h.list.filter(function (x) { return countable(x) && String(x.sdate) >= ss && String(x.sdate) <= se; }).forEach(function (x) {
        var k = x.abslibname || x.abslib;
        by[k] = by[k] || { d: 0, l: 0, n: 0, c: libColor(x.abslib), pend: 0 };
        by[k].d += x.days || 0; by[k].l += lsnCount(x); by[k].n++;
        if (x.sign_status === '1') by[k].pend++;
      });
      var ks = Object.keys(by);
      out += '<div class="lrv-sum"><b>本學期（' + esc(S.sem.seyear + '-' + S.sem.sesem) + '）累計：</b>' +
        (ks.length ? ks.map(function (k) {
          return '<span><span class="lib" style="background:' + by[k].c + '">' + esc(k) + '</span> ' + by[k].n + ' 張・' + by[k].d + ' 日・' + by[k].l + ' 節' +
            (by[k].pend ? '<small style="color:#7d4e00">（含審核中 ' + by[k].pend + ' 張）</small>' : '') + '</span>';
        }).join('') : '無') +
        '<div style="font-size:12px;color:#8c959f">（含這張；不含已退回、已註銷）</div></div>';
    }
    out += stripHtml(r, h.list.filter(function (x) { return x.id !== r.id; }));
    if (!nb.length) return out + '<div style="color:#57606a">' + lbLabel() + '起沒有其他假單。</div>';
    out += '<table class="lrv-hist"><tr><th>日期</th><th>假別</th><th>日／節</th><th>狀態</th><th>事由</th><th>附件</th></tr>';
    nb.forEach(function (x) {
      var dts = liveDates(x);
      var dtxt = dts.length ? md(dts[0]) + (dts.length > 1 ? '～' + md(dts[dts.length - 1]) : '') : md(fromYmd(x.sdate));
      var inList = S.list.some(function (y) { return y.id === x.id; });
      out += '<tr><td style="white-space:nowrap">' + esc(dtxt) + (inList ? '<br><small style="color:#0969da">也在待審清單</small>' : '') + '</td>' +
        '<td><span class="lib" style="background:' + libColor(x.abslib) + '">' + esc(x.abslibname) + '</span></td>' +
        '<td>' + x.days + '／' + lsnCount(x) + '</td>' +
        '<td><span class="st ' + statusCls(x) + '">' + statusOf(x) + '</span></td>' +
        '<td>' + esc(x.lsnmemo || '') + '</td>' +
        '<td>' + (x.file1 ? '<button data-viewfile="' + x.id + '">看附件</button>' : '<span style="color:#8c959f">無</span>') + '</td></tr>';
    });
    return out + '</table>';
  }
  function renderDetail() {
    if (!alive) return;
    var el = $('lrv-detail'), r = cur();
    if (!r) { el.innerHTML = '<div class="lrv-msg">' + (S.loading ? '讀取中…' : '從左邊選一張假單') + '</div>'; return; }
    var res = S.results[r.id];
    var h = '<div class="lrv-box"><div class="lrv-hd">' +
      '<span class="nm">' + esc(r.stdname || '團體假單') + '</span>' +
      '<span>' + esc(r.classname || '') + ' ' + esc(r.stdno ? r.stdno + '號' : '') + '</span>' +
      '<span class="lib" style="background:' + libColor(r.abslib) + ';font-size:15px">' + esc(r.abslibname) + '</span>' +
      '<b>' + r.days + ' 日・' + lsnCount(r) + ' 節</b></div>' +
      '<div style="margin-top:6px">事由：<b>' + esc(r.lsnmemo || '（未填）') + '</b></div>' +
      '<div style="color:#57606a;font-size:13px">申請：' + esc((r.con_pos_name || '') + ' ' + (r.con_username || '')) + '・' + esc(fmtTime(r.con_time)) +
      (r.op_env ? '・由' + esc(r.op_env) + '申請' : '') + '</div>' +
      (res ? '<div style="margin-top:6px;font-weight:bold;color:' + (res.ok ? '#116329' : '#a40e26') + '">' + esc(res.msg) + '</div>' : '') +
      '<div class="lrv-acts">' +
      '<button class="b-ok" data-act="approve"' + (r.signable && !S.busy && !(res && res.ok) ? '' : ' disabled') + '>✓ 核准</button>' +
      '<button class="b-no" data-act="reject"' + (r.signable && !S.busy && !(res && res.ok) ? '' : ' disabled') + '>↩ 退回…</button>' +
      (r.signable ? '' : '<span style="color:#57606a;align-self:center">' + (r.sign_status === '1' && r.del !== '1' ? '目前輪到：' + esc(r.curr_sign_posname || '其他人') + '，不是您' : '這張假單' + statusOf(r)) + '</span>') +
      '</div></div>' +
      '<div class="lrv-box"><h3>請假日期與節次</h3>' + gridHtml(r) + '</div>' +
      '<div class="lrv-box"><h3>簽核進度</h3>' + stepsHtml(r) + '</div>' +
      '<div class="lrv-box"><h3>這位學生的請假紀錄（' + lbLabel() + '起）</h3>' + histHtml(r) + '</div>';
    el.innerHTML = h;
  }

  /* 右：附件預覽 */
  function viewTarget() {
    var r = cur();
    if (!r) return null;
    if (S.viewing && r.stdid) {
      var h = S.hist[r.stdid];
      var x = h && h.list && h.list.filter(function (y) { return y.id === S.viewing; })[0];
      if (x) return { rec: x, other: true };
    }
    return { rec: r, other: false };
  }
  function renderPreview() {
    if (!alive) return;
    var el = $('lrv-prev'), t = viewTarget();
    if (!t) { el.innerHTML = '<div class="lrv-msg">附件預覽</div>'; return; }
    var x = t.rec, f = x.file1 ? S.files[x.eid] : null;
    var dts = liveDates(x);
    var label = t.other ? '⚠️ 正在看「' + (dts.length ? md(dts[0]) : '') + ' ' + x.abslibname + '」那張的附件' : '附件：' + (x.file1 ? fileName(x) : '無');
    var bar = '<div class="lrv-pbar"><span class="t">' + esc(label) + '</span>' +
      (t.other ? '<button data-act="backfile">↩ 回到這張假單的附件</button>' : '') +
      (f && f.state === 'ok' && (f.kind === 'image' || f.kind === 'heic') ? '<button class="rot" data-act="rotl" title="向左轉">⟲</button><button class="rot" data-act="rotr" title="向右轉">⟳</button>' +
        '<span class="lrv-zoom"><button data-act="zout" title="縮小（-）">－</button>' +
        '<input type="range" id="lrv-zr" min="25" max="400" step="5" value="' + S.zoom + '" title="拖曳調整放大比例">' +
        '<button data-act="zin" title="放大（+）">＋</button><span id="lrv-zv">' + S.zoom + '%</span>' +
        '<button data-act="zfit" title="剛好放進框裡（0）">符合</button></span>' : '') +
      (f && f.state === 'ok' ? '<button data-act="newtab">新分頁開</button><a id="lrv-dl" href="' + f.url + '" download="' + esc(f.name) + '" style="display:none"></a><button data-act="dl">存檔</button>' : '') +
      '</div>';
    var body;
    if (!x.file1) body = '<div class="lrv-msg">這張假單沒有附件</div>';
    else if (!f || f.state === 'loading') { body = '<div class="lrv-msg">附件讀取中…</div>'; loadFile(x).then(function () { renderPreview(); renderList(); }); }
    else if (f.state === 'err') body = '<div class="lrv-msg">附件讀取失敗：' + esc(f.err) + '<br><br><button data-act="refile">重試</button></div>';
    else if (f.kind === 'pdf') body = '<iframe src="' + f.url + '#view=FitH"></iframe>';
    else if (f.kind === 'image' || f.kind === 'heic') {
      body = '<div class="lrv-imgbox" id="lrv-imgbox"><img id="lrv-img" src="' + f.url + '"></div>';
    } else body = '<div class="lrv-msg">這種檔案（' + esc(f.name) + '）無法直接預覽，請按上方「存檔」或「新分頁開」。</div>';
    el.innerHTML = bar + '<div class="lrv-pbody" id="lrv-pbody">' + body + '</div>' +
      '<div class="lrv-pbar lrv-kbd">快速鍵：↑↓ 換假單・空白 勾選・Enter 核准・R 旋轉・＋－ 縮放・0 符合框・觸控板捏合或 ⌘＋滾輪 也能縮放</div>';
    var img = $('lrv-img');
    if (img) {
      img.onerror = function () {
        $('lrv-pbody').innerHTML = '<div class="lrv-msg">這個瀏覽器無法顯示此圖片格式' + (f.kind === 'heic' ? '（iPhone 的 HEIC 照片，Chrome 不支援）' : '') +
          '。<br>請按上方「存檔」後用「預覽程式」開啟，或改用 Safari 開校務系統再從「⚡ 強化包」開一次。</div>';
      };
      img.onload = layoutImg;
      if (img.complete && img.naturalWidth) layoutImg();
      // 點圖片：在點的位置放大到 200%；已放大時點一下回到符合框
      img.onclick = function (e) {
        var bx = $('lrv-imgbox').getBoundingClientRect();
        setZoom(S.zoom > 100 ? 100 : 200, { rx: (e.clientX - bx.left) / bx.width, ry: (e.clientY - bx.top) / bx.height, px: e.clientX, py: e.clientY });
      };
      var zr = $('lrv-zr');
      if (zr) { zr.oninput = function () { setZoom(+zr.value); }; zr.onchange = function () { zr.blur(); }; }  // 放開後還給 ↑↓ 換假單
      // 觸控板捏合（瀏覽器會送 ctrl＋滾輪）或按住 ⌘／Ctrl 滾滾輪：以游標位置為中心縮放
      $('lrv-pbody').addEventListener('wheel', function (e) {
        if (!(e.ctrlKey || e.metaKey)) return;
        e.preventDefault();
        var bx = $('lrv-imgbox').getBoundingClientRect();
        var factor = Math.min(1.2, Math.max(1 / 1.2, Math.exp(-e.deltaY * 0.01)));  // 觸控板很細、滑鼠滾輪一格很大，每次最多 ±20%
        setZoom(S.zoom * factor, { rx: (e.clientX - bx.left) / bx.width, ry: (e.clientY - bx.top) / bx.height, px: e.clientX, py: e.clientY });
      }, { passive: false });
    }
  }

  /* 依縮放比例與旋轉角度排版圖片（不重畫整個預覽，拖拉桿才會順） */
  function layoutImg() {
    var img = $('lrv-img'), box = $('lrv-imgbox'), pb = $('lrv-pbody');
    if (!img || !box || !pb || !img.naturalWidth) return;
    var nw = img.naturalWidth, nh = img.naturalHeight, side = S.rot % 180 !== 0;
    var bw = side ? nh : nw, bh = side ? nw : nh;
    var cw = Math.max(50, pb.clientWidth - 16), ch = Math.max(50, pb.clientHeight - 16);
    var sc = Math.min(cw / bw, ch / bh) * S.zoom / 100;
    var w = nw * sc, h = nh * sc;
    img.style.width = w + 'px';
    img.style.height = h + 'px';
    img.style.transform = {
      0: 'none',
      90: 'rotate(90deg) translateY(-' + h + 'px)',
      180: 'rotate(180deg) translate(-' + w + 'px,-' + h + 'px)',
      270: 'rotate(270deg) translateX(-' + w + 'px)'
    }[S.rot];
    box.style.width = (side ? h : w) + 'px';
    box.style.height = (side ? w : h) + 'px';
    img.style.cursor = S.zoom > 100 ? 'zoom-out' : 'zoom-in';
    var zr = $('lrv-zr'), zv = $('lrv-zv');
    if (zr && +zr.value !== S.zoom) zr.value = S.zoom;
    if (zv) zv.textContent = S.zoom + '%';
  }
  // 改縮放比例；at 有給就讓那一點留在游標下，沒給就維持畫面中心
  function setZoom(z, at) {
    var pb = $('lrv-pbody'), box = $('lrv-imgbox');
    z = Math.round(Math.min(400, Math.max(25, z)));
    if (!pb || !box) { S.zoom = z; return; }
    var pr = pb.getBoundingClientRect(), bx = box.getBoundingClientRect();
    if (!at) {
      at = { px: pr.left + pb.clientWidth / 2, py: pr.top + pb.clientHeight / 2 };
      at.rx = (at.px - bx.left) / bx.width; at.ry = (at.py - bx.top) / bx.height;
    }
    S.zoom = z;
    layoutImg();
    var nb = box.getBoundingClientRect();
    pb.scrollLeft += (nb.left + at.rx * nb.width) - at.px;
    pb.scrollTop += (nb.top + at.ry * nb.height) - at.py;
  }
  window.addEventListener('resize', layoutImg);

  function renderAll() { renderList(); renderDetail(); renderPreview(); }
  function select(id) {
    if (S.selId === id) return;
    S.selId = id; S.viewing = null; S.rot = 0; S.zoom = 100;
    renderAll();
    var r = cur();
    if (r) { loadHist(r).then(function () { if (S.selId === r.id) renderDetail(); }); }
    var c = document.querySelector('#lrv-list .lrv-card.sel');
    if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- 對話框 ---------- */
  function modal(html, onReady) {
    var m = document.createElement('div');
    m.className = 'lrv-modal';
    m.innerHTML = '<div class="in">' + html + '</div>';
    root.appendChild(m);
    var settled = false;
    return new Promise(function (ok) {
      function done(v) { if (settled) return; settled = true; m.remove(); ok(v); }
      m.addEventListener('click', function (e) { if (e.target === m) done(null); });
      m.__done = done;
      onReady && onReady(m, done);
    });
  }
  function confirmBox(title, bodyHtml, okText) {
    return modal('<h2>' + esc(title) + '</h2>' + bodyHtml + '<div class="row"><button data-x="no">取消</button><button class="b-ok" data-x="ok">' + esc(okText) + '</button></div>',
      function (m, done) {
        m.querySelector('[data-x=no]').onclick = function () { done(false); };
        m.querySelector('[data-x=ok]').onclick = function () { done(true); };
        m.querySelector('[data-x=ok]').focus();
      });
  }
  function rejectBox(r) {
    var memosP = S.memos ? Promise.resolve(S.memos) :
      api('stdleave/select', { method: 'memo', type: 'reject' }).then(function (j) { S.memos = extraOf(j).memos || []; return S.memos; }).catch(function () { return []; });
    return memosP.then(function (memos) {
      var chips = memos.map(function (m, i) {
        var t = typeof m === 'string' ? m : (m.memo || m.content || m.name || '');
        return '<span class="memo" data-m="' + i + '">' + esc(t) + '</span>';
      }).join('');
      return modal('<h2>退回 ' + esc((r.classname || '') + ' ' + (r.stdname || '')) + ' 的' + esc(r.abslibname) + '</h2>' +
        '<div>請填寫退回理由（家長會看到）：</div><textarea id="lrv-memo"></textarea>' +
        (chips ? '<div style="margin-top:6px;font-size:13px;color:#57606a">常用理由（點一下帶入）：</div>' + chips : '') +
        '<div class="row"><button data-x="no">取消</button><button class="b-no" data-x="ok">確定退回</button></div>',
        function (m, done) {
          var ta = m.querySelector('#lrv-memo');
          ta.focus();
          m.querySelectorAll('.memo').forEach(function (c) {
            c.onclick = function () { var v = memos[+c.getAttribute('data-m')]; ta.value = typeof v === 'string' ? v : (v.memo || v.content || v.name || ''); ta.focus(); };
          });
          m.querySelector('[data-x=no]').onclick = function () { done(null); };
          m.querySelector('[data-x=ok]').onclick = function () {
            if (!ta.value.trim()) { ta.style.borderColor = '#cf222e'; ta.placeholder = '退回一定要填理由'; return; }
            done(ta.value.trim());
          };
        });
    });
  }

  /* ---------- 核准／退回 ---------- */
  function audit(r, result, memo) {
    var para = { id: r.id, method: 'auditleave', result: result };
    if (memo) para.sign_memo = memo;
    return api('stdleave/update', para).then(function (j) {
      return { ok: true, msg: extraOf(j).message || '' };
    }, function (e) { return { ok: false, msg: e.message }; });
  }
  // 送完後重讀清單，用「還在不在待簽清單裡」確認是否真的成功
  function verifyAfter(ids, okText, sent) {
    return api('stdleave/select', { method: 'unapproved', clsno: '' }).then(function (j) {
      var still = {};
      listOf(j).forEach(function (x) { still[x.id] = true; });
      ids.forEach(function (id) {
        var s = sent[id];
        if (!still[id]) S.results[id] = { ok: true, msg: '✓ ' + okText + (s && s.msg ? '（' + s.msg + '）' : '') };
        else S.results[id] = { ok: false, msg: '✕ 沒有成功' + (s && s.msg ? '：' + s.msg : '（系統沒有說明原因）') };
      });
    }).catch(function (e) {
      ids.forEach(function (id) {
        var s = sent[id];
        S.results[id] = s && s.ok ? { ok: true, msg: '已送出' + okText + '（無法重新確認：' + e.message + '）' } : { ok: false, msg: '✕ ' + (s ? s.msg : e.message) };
      });
    });
  }
  function runBatch(recs, result, memo, okText) {
    S.busy = true; renderAll();
    var sent = {}, i = 0;
    function next() {
      if (i >= recs.length) return Promise.resolve();
      var r = recs[i++];
      S.results[r.id] = { ok: true, msg: '處理中…（' + i + '/' + recs.length + '）' };
      renderList();
      return audit(r, result, memo).then(function (x) { sent[r.id] = x; return next(); });
    }
    return next().then(function () {
      return verifyAfter(recs.map(function (r) { return r.id; }), okText, sent);
    }).then(function () {
      S.busy = false;
      recs.forEach(function (r) { if (S.results[r.id].ok) delete S.checked[r.id]; });
      var good = recs.filter(function (r) { return S.results[r.id].ok; }).length;
      showErr(good === recs.length ? '' : (recs.length - good) + ' 筆沒有成功，請看清單上紅底的說明。');
      // 自動跳到下一張還沒處理的
      var cr = cur();
      if (cr && S.results[cr.id] && S.results[cr.id].ok) {
        var nx = L().filter(function (x) { return x.signable && !done(x); })[0];
        if (nx) { select(nx.id); return; }
      }
      renderAll();
    });
  }
  function approveOne(r) {
    if (!r || !r.signable || S.busy) return;
    runBatch([r], '1', null, '已核准');
  }
  function rejectOne(r) {
    if (!r || !r.signable || S.busy) return;
    rejectBox(r).then(function (memo) { if (memo) runBatch([r], '2', memo, '已退回'); });
  }
  function batchApprove() {
    var recs = L().filter(function (r) { return S.checked[r.id] && r.signable && !done(r); });
    if (!recs.length || S.busy) return;
    var li = recs.map(function (r) {
      return '<li>' + esc((r.classname || '') + ' ' + (r.stdno || '') + ' ' + (r.stdname || '團體假單')) + '・' + esc(r.abslibname) + ' ' + r.days + ' 日' + (r.file1 ? '' : ' <b style="color:#bc4c00">（無附件）</b>') + '</li>';
    }).join('');
    confirmBox('批次核准 ' + recs.length + ' 筆假單', '<ol>' + li + '</ol><div style="color:#57606a;font-size:13px">會一筆一筆送出，送完再重新讀取確認。</div>', '確定核准 ' + recs.length + ' 筆')
      .then(function (yes) { if (yes) runBatch(recs, '1', null, '已核准'); });
  }

  /* ---------- 讀取 ---------- */
  function load() {
    S.loading = true; showErr(''); renderAll();
    var semP = api('nabsyearsem/select', {}).then(function (j) {
      var t = ymd(new Date()), l = listOf(j);
      S.sem = l.filter(function (x) { return x.start_date <= t && t <= x.end_date; })[0] || l[0] || null;
    }).catch(function () { S.sem = null; });
    var listP = api('stdleave/select', { method: 'unapproved', clsno: '' }).then(function (j) {
      var l = listOf(j).sort(function (a, b) { return String(a.sdate).localeCompare(String(b.sdate)); });
      return l;
    });
    return Promise.all([semP, listP]).then(function (a) {
      S.list = a[1];
      buildSlots(S.list.concat(S.qraw));
      S.loading = false;
      if (S.mode !== 'pending') { renderList(); return; }
      if (!S.list.some(function (r) { return r.id === S.selId; })) S.selId = null;
      var first = S.selId || (S.list[0] && S.list[0].id);
      S.selId = null;
      renderAll();
      if (first) select(first);
    }).catch(function (e) {
      S.loading = false;
      showErr(e.message);
      renderAll();
    });
  }

  /* ---------- 假單查詢 ---------- */
  function initQ() {
    var t = new Date(), saved = {};
    try { saved = JSON.parse(localStorage.getItem('lrv-q') || '{}') || {}; } catch (e) {}
    S.q = {
      sdate: addDays(t, -14), edate: addDays(t, 14), classids: (saved.classids || []).map(String), stdid: '',
      libs: saved.libs || {}, review: saved.review !== false, reviewDays: saved.reviewDays || '0',
      approved: !!saved.approved, returned: !!saved.returned, deleted: !!saved.deleted, mine: !!saved.mine
    };
  }
  function saveQ() {
    var q = S.q;
    try { localStorage.setItem('lrv-q', JSON.stringify({ classids: q.classids, libs: q.libs, review: q.review, reviewDays: q.reviewDays, approved: q.approved, returned: q.returned, deleted: q.deleted, mine: q.mine })); } catch (e) {}
  }
  function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function rocText(d) { return (d.getFullYear() - 1911) + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()); }
  function loadOptions() {
    if (S.optsP) return S.optsP;
    S.optsP = api('selectoption/select', { bascls: '1', bascls_with_year: '1', simbollib: '1' }).then(function (j) {
      var x = extraOf(j);
      S.opts.classes = x.basclses || [];
      S.opts.libs = (x.simbollibs || []).filter(function (l) { return l.status == null || l.status === '1'; });
      renderQBar();
    }).catch(function (e) { S.optsP = null; showErr('讀不到年班／假別選項：' + e.message); });
    return S.optsP;
  }
  function loadStudents(classid) {
    if (!classid) return Promise.resolve([]);
    if (S.students[classid]) return Promise.resolve(S.students[classid]);
    return api('selectoption/select', { classid: classid, student: '1' }).then(function (j) {
      return (S.students[classid] = extraOf(j).students || []);
    }).catch(function (e) { showErr('讀不到學生名單：' + e.message); return []; });
  }
  /* 年班多選：常用組合存在這台電腦的瀏覽器裡（每位老師在自己電腦存自己的） */
  function groups() { try { return JSON.parse(localStorage.getItem('lrv-clsgroups') || '[]') || []; } catch (e) { return []; } }
  function saveGroups(g) { try { localStorage.setItem('lrv-clsgroups', JSON.stringify(g)); } catch (e) {} }
  function sameSet(a, b) { return a.length === b.length && a.every(function (x) { return b.indexOf(x) >= 0; }); }
  function curGroup() { var ids = S.q.classids; return ids.length ? groups().filter(function (g) { return sameSet(g.ids, ids); })[0] : null; }
  function clsName(id) { var c = S.opts.classes.filter(function (x) { return String(x.classid) === String(id); })[0]; return c ? c.classname : id; }
  function gradeOf(c) { var m = /^(.{1,2}年)/.exec(c.classname || ''); return m ? m[1] : (c.year ? c.year + '年級' : '其他'); }
  function clsLabel() {
    var ids = S.q.classids, g = curGroup();
    if (!ids.length) return '全部年班';
    if (g) return '組合：' + g.name + '（' + ids.length + ' 班）';
    var names = ids.map(clsName);
    return names.length <= 3 ? names.join('、') : names.slice(0, 2).join('、') + '…等 ' + names.length + ' 班';
  }
  function clsPanel() {
    var ids = S.q.classids, by = {}, order = [];
    S.opts.classes.forEach(function (c) { var g = gradeOf(c); if (!by[g]) { by[g] = []; order.push(g); } by[g].push(c); });
    var g = curGroup();
    var h = '<div class="clsp"><div class="clsh">可以複選。已選 <b>' + ids.length + '</b> 班' +
      '<span style="flex:1"></span><button class="qbtn" id="q-clsclear">全部清除</button>' +
      '<button class="qbtn" id="q-grpsave"' + (ids.length ? '' : ' disabled') + '>＋ 存成常用組合</button>' +
      (g ? '<button class="qbtn" id="q-grpdel">刪除「' + esc(g.name) + '」</button>' : '') +
      '<button class="qbtn b-ok" id="q-clsdone">完成</button></div>';
    if (!order.length) h += '<div class="roc" style="padding:8px">年班清單讀取中…</div>';
    order.forEach(function (gr) {
      var list = by[gr], all = list.every(function (c) { return ids.indexOf(String(c.classid)) >= 0; });
      h += '<div class="clsr"><label class="gra"><input type="checkbox" data-grade="' + esc(gr) + '"' + (all ? ' checked' : '') + '>' + esc(gr) + '全選</label>' +
        list.map(function (c) {
          var on = ids.indexOf(String(c.classid)) >= 0;
          return '<label class="clsc' + (on ? ' on' : '') + '"><input type="checkbox" data-cls="' + esc(c.classid) + '"' + (on ? ' checked' : '') + '>' + esc(c.classname) + '</label>';
        }).join('') + '</div>';
    });
    return h + '</div>';
  }
  var qTimer = null;
  function queryLater() { clearTimeout(qTimer); qTimer = setTimeout(runQuery, 700); }  // 連續勾好幾班時，停手後才查
  function classesChanged() {
    var q = S.q;
    q.stdid = '';
    saveQ();
    if (q.classids.length === 1) loadStudents(q.classids[0]).then(function () { renderQBar(); });
    renderQBar(); queryLater();
  }
  function renderQBar() {
    var q = S.q, el = $('lrv-qbar');
    var libs = S.opts.libs.length ? S.opts.libs : Object.keys(LIBCOLOR).map(function (k) { return { value: k, label: '' }; });
    var one = q.classids.length === 1 ? q.classids[0] : '';
    var gs = groups(), cg = curGroup();
    var grpSel = '<select id="q-grp" title="套用存好的班級組合"><option value="">常用組合…</option>' + gs.map(function (g, i) {
      return '<option value="' + i + '"' + (cg && cg.name === g.name ? ' selected' : '') + '>' + esc(g.name) + '（' + g.ids.length + ' 班）</option>';
    }).join('') + '</select>';
    var stds = '<option value="">' + (q.classids.length > 1 ? '-多個班時不能選學生-' : '-全部學生-') + '</option>' + (S.students[one] || []).map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (String(t.id) === String(q.stdid) ? ' selected' : '') + '>' + esc(t.no) + '號 ' + esc(t.name) + '</option>';
    }).join('');
    var days = ['0', '1', '3', '5', '7'].map(function (d) { return '<option' + (d === String(q.reviewDays) ? ' selected' : '') + '>' + d + '</option>'; }).join('');
    function ck(id, on, text, style) { return '<label' + (style ? ' style="' + style + '"' : '') + '><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '>' + text + '</label>'; }
    el.innerHTML =
      '<div class="qrow"><b>日期</b><input type="date" id="q-sd" value="' + isoDate(q.sdate) + '"> ～ <input type="date" id="q-ed" value="' + isoDate(q.edate) + '">' +
      '<span class="roc">（' + rocText(q.sdate) + ' ～ ' + rocText(q.edate) + '）</span>' +
      '<button class="qbtn" data-q="today">今天</button><button class="qbtn" data-q="week">本週</button><button class="qbtn" data-q="2w">前後兩週</button><button class="qbtn" data-q="sem">本學期</button></div>' +
      '<div class="qrow"><b>假別</b>' + libs.map(function (l) {
        var name = l.label || l.name || l.text || l.value;
        return '<label class="libc"><input type="checkbox" data-lib="' + esc(l.value) + '"' + (q.libs[l.value] ? ' checked' : '') + '><span class="lib" style="background:' + libColor(l.value) + '">' + esc(name) + '</span></label>';
      }).join('') + '<span class="roc">（都不勾＝全部假別）</span></div>' +
      '<div class="qrow"><b>請假</b><span class="clsw"><button class="clsbtn" id="q-clsbtn">' + esc(clsLabel()) + ' ▾</button>' + (S.clsOpen ? clsPanel() : '') + '</span>' +
      (gs.length ? grpSel : '') +
      '<select id="q-std"' + (one ? '' : ' disabled') + '>' + stds + '</select>' +
      '<button id="q-go" class="b-ok">🔍 查詢</button><span class="roc" id="q-info"></span></div>' +
      '<div class="qrow"><b>假單</b>' +
      '<label><input type="checkbox" id="q-rev"' + (q.review ? ' checked' : '') + '>簽核中 超過<select id="q-days">' + days + '</select>天以上未簽核</label>' +
      ck('q-ok', q.approved, '已簽核') + ck('q-ret', q.returned, '已退回') + ck('q-del', q.deleted, '已註銷') +
      ck('q-mine', q.mine, '只顯示我待簽核假單', 'color:#a40e26') + '</div>';
    qInfo();
  }
  function qInfo() {
    var el = $('q-info');
    if (!el) return;
    el.textContent = S.qloading ? '查詢中…' : (S.qraw.length || S.qlist.length ? '系統查到 ' + S.qraw.length + ' 筆，符合勾選條件 ' + S.qlist.length + ' 筆' : '');
  }
  function runQuery() {
    var q = S.q, my = (S.qSeq = (S.qSeq || 0) + 1);
    S.qloading = true; showErr(''); qInfo(); renderList();
    clearTimeout(qTimer);
    var base = { method: 'normal', sdate: ymd(q.sdate), edate: ymd(q.edate) };
    var cls = q.classids.length ? q.classids.slice() : [''];
    var out = [], errs = [], i = 0;
    // 系統一次只能查一個班：多個班就一班一班查（同時最多 3 個），再合併
    function worker() {
      if (i >= cls.length) return Promise.resolve();
      var c = cls[i++];
      var para = Object.assign({}, base, { stdid: cls.length === 1 && q.stdid ? Number(q.stdid) : null, clsno: c });
      return api('stdleave/select', para).then(function (j) { out = out.concat(listOf(j)); },
        function (e) { errs.push((c ? clsName(c) : '查詢') + '：' + e.message); }).then(worker);
    }
    return Promise.all([worker(), worker(), worker()]).then(function () {
      if (my !== S.qSeq) return;  // 有更新的查詢，丟掉這次的結果
      if (errs.length && !out.length) throw new Error(errs.join('；'));
      var seen = {};
      S.qraw = out.filter(function (r) { if (seen[r.id]) return false; seen[r.id] = 1; return true; })
        .sort(function (a, b) { return String(b.sdate).localeCompare(String(a.sdate)) || (b.id - a.id); });
      S.qloading = false;
      showErr(errs.length ? '有 ' + errs.length + ' 個班查詢失敗：' + errs.join('；') : '');
      applyQ();
    }).catch(function (e) {
      if (my !== S.qSeq) return;
      S.qloading = false; S.qraw = []; S.qlist = [];
      showErr('查詢失敗：' + e.message); qInfo(); renderAll();
    });
  }
  // 跟系統一樣的篩選規則（假別、狀態、超過幾天未簽、只顯示我待簽）
  function applyQ() {
    var q = S.q, st = [];
    if (q.review) st.push('1');
    if (q.approved) st.push('9');
    if (q.returned) { st.push('2'); st.push('4'); }
    var libsOn = Object.keys(q.libs).filter(function (k) { return q.libs[k]; });
    var today = new Date();
    S.qlist = S.qraw.filter(function (r) {
      if (libsOn.length && libsOn.indexOf(r.abslib) < 0) return false;
      var hit = st.indexOf(r.sign_status) >= 0;
      hit = q.deleted ? (hit || r.del === '1') : (hit && r.del !== '1');
      if (!hit) return false;
      if (q.mine && !r.signable) return false;
      if (r.del !== '1' && r.sign_status === '1' && +q.reviewDays > 0) {
        var from = fromYmd(String(r.con_time).slice(0, 8));
        var to = r.last_sign_time ? fromYmd(String(r.last_sign_time).slice(0, 8)) : today;
        if (Math.abs(dayDiff(from, to)) < +q.reviewDays) return false;
      }
      return true;
    });
    buildSlots(S.list.concat(S.qraw));
    qInfo();
    if (S.mode === 'query') {
      var keep = S.selId && S.qlist.some(function (r) { return r.id === S.selId; });
      if (!keep) { S.selId = null; renderAll(); if (S.qlist[0]) select(S.qlist[0].id); }
      else renderAll();
    }
  }
  function quickRange(k) {
    var t = new Date(), q = S.q;
    if (k === 'today') { q.sdate = t; q.edate = t; }
    else if (k === 'week') { var mon = addDays(t, -((t.getDay() + 6) % 7)); q.sdate = mon; q.edate = addDays(mon, 6); }
    else if (k === '2w') { q.sdate = addDays(t, -14); q.edate = addDays(t, 14); }
    else if (k === 'sem') {
      if (!S.sem) { showErr('讀不到本學期日期'); return; }
      q.sdate = fromYmd(S.sem.start_date); q.edate = fromYmd(S.sem.end_date);
    }
    renderQBar(); runQuery();
  }
  function setMode(m) {
    if (S.mode === m) return;
    S.selByMode[S.mode] = S.selId;
    S.mode = m; S.selId = null; S.viewing = null;
    $('lrv-qbar').style.display = m === 'query' ? '' : 'none';
    if (m === 'query') {
      if (!S.q) initQ();
      if (!$('q-sd')) renderQBar();
      loadOptions();
      if (!S.qInit) { S.qInit = true; runQuery(); }
    }
    renderAll();
    var want = S.selByMode[m], list = L();
    var id = want && list.some(function (r) { return r.id === want; }) ? want : (list[0] && list[0].id);
    if (id) select(id);
  }
  root.addEventListener('change', function (e) {
    var t = e.target, q = S.q;
    if (!q || !t.closest || !t.closest('.lrv-q')) return;
    if (t.id === 'q-sd' || t.id === 'q-ed') {
      if (!t.value) return;
      var p = t.value.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
      if (t.id === 'q-sd') q.sdate = d; else q.edate = d;
      if (q.sdate > q.edate) { if (t.id === 'q-sd') q.edate = q.sdate; else q.sdate = q.edate; }
      renderQBar(); runQuery();
    } else if (t.getAttribute('data-cls') != null) {
      var cid = t.getAttribute('data-cls');
      q.classids = q.classids.filter(function (x) { return x !== cid; });
      if (t.checked) q.classids.push(cid);
      classesChanged();
    } else if (t.getAttribute('data-grade') != null) {
      var gr = t.getAttribute('data-grade');
      var gids = S.opts.classes.filter(function (c) { return gradeOf(c) === gr; }).map(function (c) { return String(c.classid); });
      q.classids = q.classids.filter(function (x) { return gids.indexOf(x) < 0; });
      if (t.checked) q.classids = q.classids.concat(gids);
      classesChanged();
    } else if (t.id === 'q-grp') {
      var g = groups()[+t.value];
      if (!g) return;
      q.classids = g.ids.slice();
      classesChanged(); clearTimeout(qTimer); runQuery();
    } else if (t.id === 'q-std') {
      q.stdid = t.value; runQuery();
    } else {
      var lib = t.getAttribute('data-lib');
      if (lib) q.libs[lib] = t.checked;
      else if (t.id === 'q-rev') q.review = t.checked;
      else if (t.id === 'q-days') q.reviewDays = t.value;
      else if (t.id === 'q-ok') q.approved = t.checked;
      else if (t.id === 'q-ret') q.returned = t.checked;
      else if (t.id === 'q-del') q.deleted = t.checked;
      else if (t.id === 'q-mine') q.mine = t.checked;
      saveQ(); applyQ();
    }
  });

  function saveGroupBox() {
    var ids = S.q.classids.slice();
    var names = ids.map(clsName).join('、');
    modal('<h2>存成常用組合</h2><div style="font-size:13px;color:#57606a;margin-bottom:6px">' + esc(names) + '</div>' +
      '<div>組合名稱（例如：王老師責任班級）：</div><input id="lrv-gname" style="width:100%;font:inherit;padding:6px;border:1px solid #c9d1d9;border-radius:6px">' +
      '<div class="row"><button data-x="no">取消</button><button class="b-ok" data-x="ok">儲存</button></div>', function (m, done) {
      var inp = m.querySelector('#lrv-gname');
      inp.focus();
      function ok() {
        var n = inp.value.trim();
        if (!n) { inp.style.borderColor = '#cf222e'; return; }
        done(n);
      }
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } });
      m.querySelector('[data-x=no]').onclick = function () { done(null); };
      m.querySelector('[data-x=ok]').onclick = ok;
    }).then(function (n) {
      if (!n) return;
      var g = groups().filter(function (x) { return x.name !== n; });
      g.push({ name: n, ids: ids });
      saveGroups(g);
      S.clsOpen = false; renderQBar();
    });
  }

  /* ---------- 事件 ---------- */
  function close() {
    alive = false;
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', layoutImg);
    Object.keys(S.files).forEach(function (k) { if (S.files[k].url) URL.revokeObjectURL(S.files[k].url); });
    root.remove();
    // 讓原本的假單頁面重新查詢，畫面才會同步
    try {
      var fr = document.getElementById('absentOrder');
      var d = fr && fr.contentDocument;
      var b = d && Array.prototype.filter.call(d.querySelectorAll('button'), function (x) { return x.textContent.trim() === '查詢'; })[0];
      if (b && Object.keys(S.results).length) b.click();
    } catch (e) {}
  }
  root.__lrvClose = close;

  root.addEventListener('click', function (e) {
    var t = e.target;
    if (S.q && S.clsOpen && !(t.closest && t.closest('.clsw'))) { S.clsOpen = false; renderQBar(); }  // 點外面就收起年班選單
    if (t.id === 'q-clsbtn') { S.clsOpen = !S.clsOpen; return renderQBar(); }
    if (t.id === 'q-clsdone') { S.clsOpen = false; renderQBar(); clearTimeout(qTimer); return runQuery(); }
    if (t.id === 'q-clsclear') { S.q.classids = []; return classesChanged(); }
    if (t.id === 'q-grpsave') return saveGroupBox();
    if (t.id === 'q-grpdel') {
      var dg = curGroup();
      if (dg) confirmBox('刪除常用組合', '<div>確定刪除「' + esc(dg.name) + '」？（只刪組合，不影響任何假單）</div>', '刪除').then(function (yes) {
        if (yes) { saveGroups(groups().filter(function (g) { return g.name !== dg.name; })); renderQBar(); }
      });
      return;
    }
    if (t.id === 'lrv-close') return close();
    if (t.id === 'lrv-reload') { S.results = {}; S.hist = {}; return S.mode === 'query' ? Promise.all([load(), runQuery()]) : load(); }
    if (t.id === 'lrv-tab-p') return setMode('pending');
    if (t.id === 'lrv-tab-q') return setMode('query');
    var qa = t.getAttribute && t.getAttribute('data-q');
    if (qa) return quickRange(qa);
    if (t.id === 'q-go') return runQuery();
    if (t.id === 'lrv-batch') return batchApprove();
    if (t.id === 'lrv-all') {
      var on = t.checked;
      L().forEach(function (r) { if (r.signable && !done(r)) { if (on) S.checked[r.id] = true; else delete S.checked[r.id]; } });
      return renderList();
    }
    var chk = t.getAttribute && t.getAttribute('data-chk');
    if (chk) {
      if (t.checked) S.checked[chk] = true; else delete S.checked[chk];
      e.stopPropagation();
      return renderList();
    }
    var card = t.closest && t.closest('.lrv-card');
    if (card) return select(+card.getAttribute('data-id'));
    var vf = t.getAttribute && t.getAttribute('data-viewfile');
    if (vf) { S.viewing = +vf; S.rot = 0; S.zoom = 100; return renderPreview(); }
    var act = t.getAttribute && t.getAttribute('data-act');
    if (!act) return;
    var r = cur();
    if (act === 'approve') approveOne(r);
    else if (act === 'reject') rejectOne(r);
    else if (act === 'backfile') { S.viewing = null; S.rot = 0; S.zoom = 100; renderPreview(); }
    else if (act === 'rotl') { S.rot = (S.rot + 270) % 360; layoutImg(); }
    else if (act === 'rotr') { S.rot = (S.rot + 90) % 360; layoutImg(); }
    else if (act === 'zin') setZoom(S.zoom + 25);
    else if (act === 'zout') setZoom(S.zoom - 25);
    else if (act === 'zfit') setZoom(100);
    else if (act === 'newtab' || act === 'dl') {
      var vt = viewTarget(), f = vt && S.files[vt.rec.eid];
      if (!f || !f.url) return;
      if (act === 'newtab') window.open(f.url, '_blank');
      else $('lrv-dl').click();
    } else if (act === 'refile') {
      var vt2 = viewTarget(); if (vt2) { delete S.files[vt2.rec.eid]; renderPreview(); }
    } else if (act === 'rehist') { if (r) { delete S.hist[r.stdid]; loadHist(r).then(renderDetail); renderDetail(); } }
  });
  $('lrv-lb').addEventListener('change', function () {
    S.lookback = this.value === 'sem' ? 'sem' : +this.value;
    try { localStorage.setItem('lrv-lookback', String(S.lookback)); } catch (e) {}
    renderList(); renderDetail();
  });
  function onKey(e) {
    if (!alive) return;
    var modalEl = root.querySelector('.lrv-modal');
    if (e.key === 'Escape') { e.preventDefault(); if (modalEl) modalEl.__done(null); else if (S.clsOpen) { S.clsOpen = false; renderQBar(); } else close(); return; }
    if (modalEl) return;
    var tg = e.target || {}, tag = tg.tagName || '';
    if (tg.closest && tg.closest('.lrv-q')) return;  // 在查詢條件列裡打字、勾選時不攔
    if (/INPUT|TEXTAREA|SELECT/.test(tag) && tg.type !== 'checkbox') return;
    var list = L(), idx = list.findIndex(function (r) { return r.id === S.selId; });
    if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); if (list[idx + 1]) select(list[idx + 1].id); }
    else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); if (idx > 0) select(list[idx - 1].id); }
    else if (e.key === ' ') {
      e.preventDefault();
      var r = cur();
      if (r && r.signable && !(S.results[r.id] && S.results[r.id].ok)) { if (S.checked[r.id]) delete S.checked[r.id]; else S.checked[r.id] = true; renderList(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      var r2 = cur();
      if (!r2 || !r2.signable || S.busy || (S.results[r2.id] && S.results[r2.id].ok)) return;
      confirmBox('核准這張假單？', '<div>' + esc((r2.classname || '') + ' ' + (r2.stdname || '')) + '・' + esc(r2.abslibname) + ' ' + r2.days + ' 日</div>' +
        '<div style="color:#57606a;font-size:13px">再按一次 Enter 確定，Esc 取消</div>', '確定核准')
        .then(function (yes) { if (yes) approveOne(r2); });
    }
    else if (e.key === 'r' || e.key === 'R') { S.rot = (S.rot + 90) % 360; layoutImg(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(S.zoom + 25); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setZoom(S.zoom - 25); }
    else if (e.key === '0') { e.preventDefault(); setZoom(100); }
  }
  document.addEventListener('keydown', onKey, true);

  load();
})();

}).call(W, W); } },
{ id: "vbPanel", name: "場地批次預約", icon: "🏫", hint: "先進入【新】場地預約", panel: "vbPanel", site: "esa", auto: false, run: function () { (function (window) {
(function () {
  'use strict';

  var VER = '1.6';
  var PANEL_ID = 'vbPanel';
  var PENDING_KEY = 'vb_pending_restore';

  if (document.getElementById(PANEL_ID)) {
    document.getElementById(PANEL_ID).style.display = 'block';
    return;
  }

  /* ---------- 找到頁面本身的 Angular 服務 ---------- */
  // 場地預約可能直接是整頁，也可能被包在校務系統外框的 iframe 裡（module-list2），所以每一層都找
  var ds = null, mainScope = null, angular = null;
  function scan(w, depth) {
    if (depth > 4 || (ds && mainScope)) return;
    var doc, ng;
    try { doc = w.document; ng = w.angular; } catch (e) { return; }  // 別的網站的框架讀不到，跳過
    if (ng && ng.element) {
      var els = doc.querySelectorAll('.ng-scope'), fds = null, fms = null;
      for (var i = 0; i < els.length; i++) {
        var inj = ng.element(els[i]).injector();
        if (!fds && inj && inj.has('webClassmgtDatas')) fds = inj.get('webClassmgtDatas');
        var sc = ng.element(els[i]).scope();
        if (!fms && sc && sc.main && sc.main.ca && sc.main.ca.id) fms = sc;
        if (fds && fms) break;
      }
      if (fds && fms) { ds = fds; mainScope = fms; angular = ng; return; }
    }
    var fr = doc.querySelectorAll('iframe,frame');
    for (var j = 0; j < fr.length; j++) { try { scan(fr[j].contentWindow, depth + 1); } catch (e) {} }
  }
  scan(window, 0);
  if (!ds || !mainScope) {
    alert('找不到場地預約系統。\n請先進入校務系統的「【新】場地預約」頁面（等清單出現），再從「⚡ 強化包」開這個功能。');
    return;
  }
  var main = mainScope.main;

  /* ---------- 小工具 ---------- */
  function $(sel, root) { return (root || panel).querySelector(sel); }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'style') e.style.cssText = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    if (text != null) e.textContent = text;
    return e;
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function withTimeout(p, ms, label) {
    return Promise.race([
      Promise.resolve(p),
      new Promise(function (_, rej) { setTimeout(function () { rej(new Error(label + '逾時（' + ms / 1000 + ' 秒沒有回應）')); }, ms); })
    ]);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }
  function parseYmd(s) { return new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)); }
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  function rocDate(s) {
    var d = parseYmd(s);
    return (d.getFullYear() - 1911) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) + '(' + WEEK[d.getDay()] + ')';
  }
  function hm(t) { return t.slice(0, 2) + ':' + t.slice(2, 4); }
  function norm01(v) { return v === '1' ? '1' : '0'; }

  /* ---------- 呼叫系統 API ---------- */
  function apiListVenues() {
    return withTimeout(ds.select('lsnsub', { start: 1, end: 999 }), 20000, '讀取場地清單').then(function (r) { return r.list || []; });
  }
  function apiCheck(venueId, date, stime, etime) {
    return withTimeout(new Promise(function (res, rej) {
      ds.scadat_ischeck({ method: 'format2', lsnsubid: venueId, scadat_date: date, scadat_date_end: date, stime: stime, etime: etime, _orig: true },
        function (d) { res(d); }, function (e) { rej(new Error('檢核失敗')); });
    }), 15000, '檢核');
  }
  // 查某場地某天的預約（用來告訴使用者是被誰、哪個時段佔走）
  function apiDayBookings(venueId, date) {
    return withTimeout(new Promise(function (res) {
      ds.getClassmgtScadat({ lsnsubid: venueId, scadat_date: date, scadat_date_end: date, _orig: true },
        function (d) { res((d && d.list) || []); }, function () { res([]); });
    }), 15000, '查詢既有預約').catch(function () { return []; });
  }
  function conflictNote(venueId, slot) {
    return apiDayBookings(venueId, slot.date).then(function (list) {
      var hits = list.filter(function (x) {
        return x.lsnsubchk !== '2' && x.lsnsubchk !== '3' && x.stime < slot.etime && slot.stime < x.etime;
      }).map(function (x) {
        return hm(x.stime) + '～' + hm(x.etime) + ' ' + (x.title || '') + (x.creatoridtxt ? '（' + x.creatoridtxt + '）' : '');
      });
      return hits.length ? '已被借用：' + hits.join('；') : '已被借用（可能是課表上的課，或審核中的申請）';
    });
  }
  function apiInsert(para) {
    return withTimeout(new Promise(function (res, rej) {
      ds.insetClassmgtScadat2(para, function (d) { res(d); }, function (e) { rej(new Error('送出失敗（HTTP ' + (e && e.status) + '）')); });
    }), 20000, '送出預約');
  }
  function apiUpdateVenue(para) {
    return withTimeout(ds.update('lsnsub', para), 15000, '修改場地設定');
  }
  function getMyParticipant() {
    var key = main.config && main.config.disable_rfid ? 'uuid' : 'dept_id';
    return withTimeout(ds.select('schdept', {}), 15000, '讀取處室').then(function (r) {
      var depts = r.list || [];
      var dept = null;
      for (var i = 0; i < depts.length; i++) {
        if (depts[i][key] === main.myDeptID || depts[i].uuid === main.myDeptID) { dept = depts[i]; break; }
      }
      if (!dept) throw new Error('找不到您的處室');
      var p = {}; p[key] = dept[key];
      return withTimeout(new Promise(function (res, rej) {
        ds.getTeasrvBySchdept(p, res, function () { rej(new Error('讀取處室人員失敗')); });
      }), 15000, '讀取處室人員');
    }).then(function (teas) {
      var myId = +main.ca.id;
      for (var i = 0; i < teas.length; i++) {
        if (teas[i].teaid === myId) return { idno: teas[i].idno, name: teas[i].teaname, usertype: 'sch' };
      }
      throw new Error('在處室名單裡找不到您本人');
    });
  }

  /* ---------- 場地設定：跟「修改 → 儲存」送出的欄位一模一樣 ---------- */
  function buildVenuePara(v, override) {
    var cycle = v.no_reserve_type === '3' && v.not_reserve_stime5;
    var p = {
      lsnsub_id: v.id,
      classroom: v.classroom,
      classplace: v.classplace,
      teaid: v.teaid,
      mode: v.mode,
      status: norm01(v.status),
      r_open: norm01(v.r_open),
      clsnum: v.clsnum,
      connum: v.connum,
      equipment: v.equipment,
      classrule: v.classrule,
      term: v.term || '0',
      classroom_type: v.classroom_type,
      disable_notify: v.disable_notify,
      term_date: v.term_date,
      term_sdate: v.term_sdate,
      not_reserve_stime5: cycle ? v.not_reserve_stime5 : null,
      not_reserve_etime5: cycle ? v.not_reserve_etime5 : null,
      classid: v.classid
    };
    if (override) for (var k in override) p[k] = override[k];
    return p;
  }
  function sameSetting(a, b) {
    return a.mode === b.mode && (a.term || '0') === (b.term || '0') &&
      (a.term_date || '') === (b.term_date || '') && (a.term_sdate || '') === (b.term_sdate || '') &&
      norm01(a.status) === norm01(b.status) && norm01(a.r_open) === norm01(b.r_open) &&
      String(a.teaid) === String(b.teaid);
  }
  function hasNoReservePeriods(v) {
    return (v.no_reserve_periods && v.no_reserve_periods.length) || v.no_reserve_type;
  }
  function isOpenMode(m) { return m === '3' || m === '4'; } // 彈性時間開放預約 / 彈性時間審核預約
  function unlockOverride(v) {
    var o = { term: '0', term_date: undefined, term_sdate: undefined };
    if (!isOpenMode(v.mode)) o.mode = '3';
    return o;
  }
  // 依系統的算法：本週日的前一天 + term 週
  function limitDate(v) {
    var t = v.term || '0';
    if (t === '0') return null;
    if (t === '-1') return v.term_date || null;
    var d = new Date(); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - d.getDay() - 1 + 7 * (+t));
    return ymd(d);
  }
  function needUnlock(v, date) {
    if (!isOpenMode(v.mode)) return true;
    if ((v.term || '0') === '-1' && v.term_sdate && date < v.term_sdate) return true;
    var lim = limitDate(v);
    return !!(lim && date > lim);
  }
  function modeLabel(v) {
    if (v.mode === '0') return { t: '不開放', c: '#c0392b' };
    if (v.mode === '1' || v.mode === '2') return { t: '依課表', c: '#8e44ad' };
    var t = v.term || '0';
    var tail = v.mode === '4' ? '審核制' : '';
    if (t === '0') return { t: (tail || '開放') + '・不限期', c: '#27ae60' };
    if (t === '-1') return { t: (tail ? tail + '・' : '') + '指定期間', c: '#d35400' };
    return { t: (tail ? tail + '・' : '') + t + '週內', c: '#d35400' };
  }

  /* ---------- 暫開 / 還原（含落地保險） ---------- */
  function loadPending() {
    try { return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}'); } catch (e) { return {}; }
  }
  function savePending(obj) {
    try {
      if (Object.keys(obj).length) localStorage.setItem(PENDING_KEY, JSON.stringify(obj));
      else localStorage.removeItem(PENDING_KEY);
    } catch (e) { /* 存不了也照樣跑，只是少一層保險 */ }
  }
  function markPending(v) { var p = loadPending(); p[v.id] = v; savePending(p); }
  function clearPending(id) { var p = loadPending(); delete p[id]; savePending(p); }

  // 還原並重新讀取確認；失敗會重試，最多 3 次
  function restoreVenue(orig, onSent) {
    var attempt = 0;
    function once() {
      attempt++;
      return apiUpdateVenue(buildVenuePara(orig)).then(function () {
        if (onSent) onSent();
        return apiListVenues();
      }).then(function (list) {
        var now = null;
        for (var i = 0; i < list.length; i++) if (list[i].id === orig.id) now = list[i];
        if (!now || !sameSetting(now, orig)) throw new Error('還原後讀回來的設定不一致');
        clearPending(orig.id);
        return true;
      }).catch(function (e) {
        if (attempt < 3) return sleep(800).then(once);
        throw e;
      });
    }
    return once();
  }

  /* ---------- 面板 ---------- */
  var css = el('style', null,
    '#' + PANEL_ID + '{position:fixed;top:60px;right:16px;width:560px;max-width:calc(100vw - 32px);max-height:calc(100vh - 80px);overflow:auto;' +
    'z-index:2147483000;background:#fff;border:2px solid #2c7be5;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.25);' +
    'font:14px/1.5 "PingFang TC","Microsoft JhengHei",sans-serif;color:#222}' +
    '#' + PANEL_ID + ' *{box-sizing:border-box}' +
    '#' + PANEL_ID + ' .vb-head{position:sticky;top:0;background:#2c7be5;color:#fff;padding:8px 12px;display:flex;align-items:center;gap:8px;z-index:2}' +
    '#' + PANEL_ID + ' .vb-head b{flex:1;font-size:16px}' +
    '#' + PANEL_ID + ' .vb-x{background:none;border:0;color:#fff;font-size:22px;cursor:pointer;line-height:1}' +
    '#' + PANEL_ID + ' .vb-sec{padding:10px 12px;border-bottom:1px solid #e5e9f0}' +
    '#' + PANEL_ID + ' .vb-sec h4{margin:0 0 6px;font-size:14px;color:#2c7be5}' +
    '#' + PANEL_ID + ' .vb-venues{max-height:220px;overflow:auto;border:1px solid #dde3ec;border-radius:6px;padding:4px 6px}' +
    '#' + PANEL_ID + ' .vb-venues label{display:flex;align-items:center;gap:6px;padding:2px 0;cursor:pointer}' +
    '#' + PANEL_ID + ' .vb-tag{font-size:12px;color:#fff;border-radius:4px;padding:0 5px;white-space:nowrap}' +
    '#' + PANEL_ID + ' input[type=text],#' + PANEL_ID + ' input[type=date],#' + PANEL_ID + ' select,#' + PANEL_ID + ' textarea{font-size:14px;padding:4px 6px;border:1px solid #c5ccd6;border-radius:5px}' +
    '#' + PANEL_ID + ' .vb-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0}' +
    '#' + PANEL_ID + ' button.vb-btn{font-size:14px;border:0;border-radius:5px;padding:6px 12px;cursor:pointer;color:#fff;background:#2c7be5}' +
    '#' + PANEL_ID + ' button.vb-btn:disabled{opacity:.5;cursor:default}' +
    '#' + PANEL_ID + ' button.vb-green{background:#27ae60}' +
    '#' + PANEL_ID + ' button.vb-gray{background:#8592a3}' +
    '#' + PANEL_ID + ' button.vb-red{background:#c0392b}' +
    '#' + PANEL_ID + ' .vb-slots span{display:inline-flex;align-items:center;gap:4px;background:#eef4ff;border:1px solid #c9dcff;border-radius:12px;padding:1px 8px;margin:2px}' +
    '#' + PANEL_ID + ' .vb-slots a{color:#c0392b;cursor:pointer;text-decoration:none;font-weight:bold}' +
    '#' + PANEL_ID + ' table{border-collapse:collapse;width:100%;font-size:13px}' +
    '#' + PANEL_ID + ' td,#' + PANEL_ID + ' th{border:1px solid #dde3ec;padding:3px 6px;text-align:left;vertical-align:top}' +
    '#' + PANEL_ID + ' th{background:#f3f6fa}' +
    '#' + PANEL_ID + ' .ok{color:#1e8449;font-weight:bold}' +
    '#' + PANEL_ID + ' .warn{color:#b9770e;font-weight:bold}' +
    '#' + PANEL_ID + ' .bad{color:#c0392b;font-weight:bold}' +
    '#' + PANEL_ID + ' tr.skip td{background:#fff8e1}' +
    '#' + PANEL_ID + ' tr.fail td{background:#fdecea}' +
    '#' + PANEL_ID + ' .vb-alarm{background:#c0392b;color:#fff;padding:10px 12px}' +
    '#' + PANEL_ID + ' .vb-alarm button{margin-top:6px;background:#fff;color:#c0392b;font-weight:bold}' +
    '#' + PANEL_ID + ' .vb-sum{padding:8px 10px;border-radius:6px;margin-bottom:6px;font-weight:bold}' +
    '#' + PANEL_ID + ' .vb-log{font-size:12px;color:#555;white-space:pre-wrap;max-height:120px;overflow:auto;background:#f8f9fb;border-radius:5px;padding:4px 6px;margin-top:6px}'
  );
  document.head.appendChild(css);

  var panel = el('div', { id: PANEL_ID });
  panel.innerHTML =
    '<div class="vb-head"><b>場地批次預約 v' + VER + '</b><button class="vb-x" title="關閉">×</button></div>' +
    '<div class="vb-alarm-box"></div>' +
    '<div class="vb-sec"><h4>① 勾選場地（可複選）</h4>' +
    '  <div class="vb-row"><input type="text" class="vb-filter" placeholder="輸入關鍵字篩選，例如 電腦、4F" style="flex:1">' +
    '  <button class="vb-btn vb-gray vb-none">全不選</button></div>' +
    '  <div class="vb-venues">讀取場地清單中…</div>' +
    '  <div style="font-size:12px;color:#666;margin-top:4px">橘色＝有預約期限；紅色＝不開放預約。這兩種若超出限制，送出時會<b>暫時開放約 1～2 秒</b>，預約完立刻改回。</div>' +
    '</div>' +
    '<div class="vb-sec"><h4>② 選時段，加到勾選的場地</h4>' +
    '  <div style="font-size:12px;color:#666;margin-bottom:4px">每個場地時段不同時：勾 A 場地 → 選時段 → 加入；改勾 B 場地 → 選另一個時段 → 加入。勾好幾個場地再加入，就是同時段一起借。</div>' +
    '  <div class="vb-row">日期 <input type="date" class="vb-date">' +
    '   <select class="vb-st"></select> 到 <select class="vb-et"></select></div>' +
    '  <div class="vb-row"><label><input type="checkbox" class="vb-rep"> 每週重複，直到</label> <input type="date" class="vb-repend" disabled>' +
    '   <button class="vb-btn vb-add">＋ 加入</button></div>' +
    '  <div style="font-weight:bold;margin-top:6px">已加入的預約清單：</div>' +
    '  <div class="vb-slots"></div>' +
    '</div>' +
    '<div class="vb-sec"><h4>③ 預約內容（所有場地共用）</h4>' +
    '  <div class="vb-row"><span style="color:#c0392b;width:64px">預約事由</span><input type="text" class="vb-title" style="flex:1"></div>' +
    '  <div class="vb-row"><span style="width:64px">預約說明</span><textarea class="vb-memo" rows="2" style="flex:1"></textarea></div>' +
    '  <div class="vb-row"><span style="width:64px">通行人員</span><span class="vb-me">（讀取中…）</span></div>' +
    '</div>' +
    '<div class="vb-sec"><div class="vb-row">' +
    '  <button class="vb-btn vb-check">檢核</button>' +
    '  <button class="vb-btn vb-green vb-go">送出預約</button>' +
    '  <span class="vb-status" style="color:#666"></span></div>' +
    '  <div class="vb-result"></div>' +
    '</div>';
  document.body.appendChild(panel);

  var state = { venues: [], pickedIds: {}, slots: [], running: false, me: null };

  $('.vb-x').onclick = function () {
    if (state.running) { alert('正在處理中，請等跑完再關閉。'); return; }
    panel.style.display = 'none';
  };
  window.addEventListener('beforeunload', function (e) {
    if (state.running) { e.preventDefault(); e.returnValue = ''; }
  });

  // 時間下拉：06:00～22:00，每 10 分鐘
  (function fillTimes() {
    var st = $('.vb-st'), et = $('.vb-et');
    for (var h = 6; h <= 22; h++) for (var m = 0; m < 60; m += 10) {
      if (h === 22 && m > 0) break;
      var v = pad(h) + pad(m), t = pad(h) + ':' + pad(m);
      st.appendChild(el('option', { value: v }, t));
      et.appendChild(el('option', { value: v }, t));
    }
    st.value = '0810'; et.value = '1000';
    var today = new Date();
    $('.vb-date').value = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
  })();

  $('.vb-rep').onchange = function () { $('.vb-repend').disabled = !this.checked; };

  /* ---------- 場地清單 ---------- */
  function renderVenues() {
    var box = $('.vb-venues'), kw = $('.vb-filter').value.trim().toLowerCase();
    box.innerHTML = '';
    state.venues.forEach(function (v) {
      if (kw && v.classroom.toLowerCase().indexOf(kw) === -1) return;
      var lab = el('label');
      var cb = el('input', { type: 'checkbox' });
      cb.checked = !!state.pickedIds[v.id];
      cb.onchange = function () { if (cb.checked) state.pickedIds[v.id] = true; else delete state.pickedIds[v.id]; updateAddLabel(); };
      var tag = modeLabel(v);
      lab.appendChild(cb);
      lab.appendChild(el('span', null, v.classroom));
      lab.appendChild(el('span', { class: 'vb-tag', style: 'background:' + tag.c }, tag.t));
      if (hasNoReservePeriods(v)) lab.appendChild(el('span', { class: 'vb-tag', style: 'background:#7f8c8d' }, '有未開放時段'));
      box.appendChild(lab);
    });
    if (!box.children.length) box.textContent = '沒有符合的場地';
  }
  $('.vb-filter').oninput = renderVenues;
  $('.vb-none').onclick = function () { state.pickedIds = {}; renderVenues(); updateAddLabel(); };
  function updateAddLabel() {
    var n = picked().length;
    $('.vb-add').textContent = n ? '＋ 加入到勾選的 ' + n + ' 個場地' : '＋ 加入（請先勾場地）';
  }
  function venueById(id) {
    for (var i = 0; i < state.venues.length; i++) if (state.venues[i].id === id) return state.venues[i];
    return null;
  }

  function loadVenues() {
    return apiListVenues().then(function (list) {
      state.venues = list.slice(); // 沿用系統的排列順序（跟場地設定管理一樣）
      renderVenues();
    }).catch(function (e) { $('.vb-venues').textContent = '讀取場地清單失敗：' + e.message; });
  }

  /* ---------- 日期時段 ---------- */
  function renderSlots() {
    var box = $('.vb-slots');
    box.innerHTML = '';
    var groups = {}, order = [];
    state.slots.forEach(function (sl) {
      if (!groups[sl.venueId]) { groups[sl.venueId] = []; order.push(sl.venueId); }
      groups[sl.venueId].push(sl);
    });
    order.forEach(function (vid) {
      var v = venueById(vid);
      var row = el('div', { style: 'margin:3px 0' });
      row.appendChild(el('b', { style: 'margin-right:4px' }, (v ? v.classroom : '場地' + vid) + '：'));
      groups[vid].sort(function (a, b) { return (a.date + a.stime).localeCompare(b.date + b.stime); });
      groups[vid].forEach(function (sl) {
        var chip = el('span', null, rocDate(sl.date) + ' ' + hm(sl.stime) + '～' + hm(sl.etime) + ' ');
        var x = el('a', { title: '移除' }, '×');
        x.onclick = function () { state.slots.splice(state.slots.indexOf(sl), 1); renderSlots(); };
        chip.appendChild(x);
        row.appendChild(chip);
      });
      box.appendChild(row);
    });
    if (!state.slots.length) box.appendChild(el('div', { style: 'color:#999' }, '尚未加入任何預約'));
    else {
      var clr = el('a', { style: 'font-size:12px;color:#c0392b;cursor:pointer' }, '清空清單');
      clr.onclick = function () { if (confirm('確定清空已加入的預約清單？')) { state.slots = []; renderSlots(); } };
      box.appendChild(clr);
    }
  }
  $('.vb-add').onclick = function () {
    var d = $('.vb-date').value.replace(/-/g, ''), st = $('.vb-st').value, et = $('.vb-et').value;
    var venues = picked();
    if (!venues.length) { alert('請先在 ① 勾選要加入這個時段的場地'); return; }
    if (!d) { alert('請選擇日期'); return; }
    if (st >= et) { alert('結束時間要晚於開始時間'); return; }
    var dates = [d];
    if ($('.vb-rep').checked) {
      var end = $('.vb-repend').value.replace(/-/g, '');
      if (!end || end < d) { alert('請選擇「重複到」的日期（要在起始日期之後）'); return; }
      var cur = parseYmd(d);
      for (;;) {
        cur.setDate(cur.getDate() + 7);
        var s = ymd(cur);
        if (s > end) break;
        dates.push(s);
      }
    }
    var added = 0, total = 0;
    venues.forEach(function (v) {
      dates.forEach(function (dd) {
        total++;
        var dup = state.slots.some(function (x) { return x.venueId === v.id && x.date === dd && x.stime < et && st < x.etime; });
        if (!dup) { state.slots.push({ venueId: v.id, date: dd, stime: st, etime: et }); added++; }
      });
    });
    if (added < total) alert('有 ' + (total - added) + ' 筆跟清單裡同場地的時段重疊，已略過。');
    renderSlots();
  };
  renderSlots();
  updateAddLabel();

  /* ---------- 檢核 ---------- */
  // 勾選狀態用場地 id 記，場地資料重新讀取後也不會跟畫面脫鉤
  function picked() { return state.venues.filter(function (v) { return state.pickedIds[v.id]; }); }

  // 回傳每一筆 {v, slot, verdict: 'ok'|'unlock'|'taken'|'closed'|'blocked'|'error', note}
  function checkAll(onProgress) {
    var jobs = [];
    state.slots.forEach(function (sl) {
      var v = venueById(sl.venueId);
      if (v) jobs.push({ v: v, slot: sl });
    });
    var done = 0;
    return jobs.reduce(function (p, job) {
      return p.then(function () {
        return apiCheck(job.v.id, job.slot.date, job.slot.stime, job.slot.etime).then(function (d) {
          var info = d && d.extra && d.extra.reserve_info;
          if (!info) { job.verdict = 'error'; job.note = '檢核沒有回傳結果'; }
          else if (info.is_reserved) {
            job.verdict = 'taken'; job.note = '已被借用';
            return conflictNote(job.v.id, job.slot).then(function (n) { job.note = n; });
          }
          else if (info.not_reserve) { job.verdict = 'closed'; job.note = '該時段設定為不開放'; }
          else if (needUnlock(job.v, job.slot.date)) {
            if (hasNoReservePeriods(job.v)) { job.verdict = 'blocked'; job.note = '此場地有「未開放預約時段」設定，外掛不自動暫開，請手動處理'; }
            else { job.verdict = 'unlock'; job.note = isOpenMode(job.v.mode) ? '超過預約期限，送出時會暫時開放' : '場地不開放預約，送出時會暫時開放'; }
          } else { job.verdict = 'ok'; job.note = info.is_checking ? '可預約（已有審核中的申請）' : '可預約'; }
        }).catch(function (e) { job.verdict = 'error'; job.note = e.message; })
          .then(function () { done++; onProgress && onProgress(done, jobs.length); });
      });
    }, Promise.resolve()).then(function () { return jobs; });
  }

  var VERDICT_CLASS = { ok: 'ok', unlock: 'warn', taken: 'bad', closed: 'bad', blocked: 'bad', error: 'bad' };

  function renderTable(rows, cols) {
    var t = el('table'), tr = el('tr');
    cols.forEach(function (c) { tr.appendChild(el('th', null, c)); });
    t.appendChild(tr);
    rows.forEach(function (r) {
      var row = el('tr', r.rowClass ? { class: r.rowClass } : null);
      r.cells.forEach(function (c, i) {
        var td = el('td', null, c);
        if (i === r.cells.length - 1 && r.cls) td.className = r.cls;
        row.appendChild(td);
      });
      t.appendChild(row);
    });
    return t;
  }

  function validate(needTitle) {
    if (!state.slots.length) { alert('預約清單是空的：請先勾場地、選時段，再按「加入」'); return false; }
    if (needTitle && !$('.vb-title').value.trim()) { alert('請輸入預約事由'); $('.vb-title').focus(); return false; }
    return true;
  }
  function setBusy(b, msg) {
    state.running = b;
    $('.vb-check').disabled = b; $('.vb-go').disabled = b;
    $('.vb-status').textContent = msg || '';
  }

  $('.vb-check').onclick = function () {
    if (!validate(false)) return;
    setBusy(true, '檢核中…');
    checkAll(function (d, n) { $('.vb-status').textContent = '檢核中… ' + d + '/' + n; }).then(function (jobs) {
      var res = $('.vb-result');
      res.innerHTML = '';
      var c = { ok: 0, unlock: 0, skip: 0 };
      jobs.forEach(function (j) {
        if (j.verdict === 'ok') c.ok++; else if (j.verdict === 'unlock') c.unlock++; else c.skip++;
      });
      res.appendChild(el('div', { class: 'vb-sum', style: 'background:#eef4ff' },
        '共 ' + jobs.length + ' 筆：可直接預約 ' + c.ok + '、需暫時開放 ' + c.unlock + '、會跳過 ' + c.skip));
      res.appendChild(renderTable(jobs.map(function (j) {
        return {
          rowClass: VERDICT_CLASS[j.verdict] === 'bad' ? 'skip' : '',
          cls: VERDICT_CLASS[j.verdict],
          cells: [j.v.classroom, rocDate(j.slot.date), hm(j.slot.stime) + '～' + hm(j.slot.etime), j.note]
        };
      }), ['場地', '日期', '時間', '檢核結果']));
    }).finally(function () { setBusy(false); });
  };

  /* ---------- 送出 ---------- */
  function insertOne(v, slot, participant) {
    return apiInsert({
      lsnsubid: v.id,
      scadat_date: slot.date,
      scadat_date_end: slot.date,
      stime: slot.stime,
      etime: slot.etime,
      title: $('.vb-title').value.trim(),
      memo: $('.vb-memo').value,
      participant: participant
    }).then(function (d) {
      if (d && d.value > 0) return { ok: true };
      return { ok: false, msg: (d && d.extra && d.extra.error_message) || '預約失敗' };
    }).catch(function (e) { return { ok: false, msg: e.message, unknown: true }; });
  }
  function isLimitError(msg) { return /不可超過|不可以超過|不可早於|期限|不開放/.test(msg || ''); }

  $('.vb-go').onclick = function () {
    if (!validate(true)) return;
    if (!state.me) { alert('還沒讀到您的通行人員資料，請稍等一下再按。'); return; }
    var log = [];
    var logBox;
    function L(s) { log.push(s); if (logBox) { logBox.textContent = log.join('\n'); logBox.scrollTop = 1e9; } }

    setBusy(true, '檢核中…');
    var res = $('.vb-result');
    res.innerHTML = '';
    logBox = el('div', { class: 'vb-log' });
    res.appendChild(logBox);

    var participant = JSON.stringify({ schs: [state.me], stds: [], sols: [] });
    var results = []; // {v, slot, status: 'ok'|'skip'|'fail', note}
    var alarms = [];

    // 送出前重新讀一次場地設定：順便確認登入還有效，也讓「原設定」是最新的（避免還原成舊資料）
    apiListVenues().then(function (list) {
      var fresh = {};
      list.forEach(function (v) { fresh[v.id] = v; });
      state.venues = state.venues.map(function (v) {
        var f = fresh[v.id];
        if (!f) return v;
        return f;
      });
      renderVenues();
    }, function (e) {
      throw new Error('無法連線到系統（可能登入已逾時，請重新整理頁面再登入）：' + e.message);
    }).then(function () {
      return checkAll(function (d, n) { $('.vb-status').textContent = '檢核中… ' + d + '/' + n; });
    }).then(function (jobs) {
      var nOk = 0, nUnlock = 0, venuesToUnlock = {};
      jobs.forEach(function (j) {
        if (j.verdict === 'ok') nOk++;
        if (j.verdict === 'unlock') { nUnlock++; venuesToUnlock[j.v.id] = j.v.classroom; }
      });
      var skipped = jobs.length - nOk - nUnlock;
      var names = Object.keys(venuesToUnlock).map(function (k) { return venuesToUnlock[k]; });
      var vnames = [];
      jobs.forEach(function (j) { if (vnames.indexOf(j.v.classroom) === -1) vnames.push(j.v.classroom); });
      var msg = '清單裡的場地：' + vnames.join('、') + '\n\n即將送出 ' + (nOk + nUnlock) + ' 筆預約' + (skipped ? '（另有 ' + skipped + ' 筆會跳過）' : '') + '。';
      if (names.length) msg += '\n\n以下場地會「暫時開放 → 預約 → 立刻改回」：\n・' + names.join('\n・');
      msg += '\n\n確定要送出嗎？';
      if (nOk + nUnlock === 0) {
        var why = {};
        jobs.forEach(function (j) { why[j.note] = (why[j.note] || 0) + 1; });
        alert('沒有可以預約的時段（全部會跳過）。\n\n原因：\n' +
          Object.keys(why).map(function (k) { return '・' + k + '：' + why[k] + ' 筆'; }).join('\n') +
          '\n\n詳細請看面板下方表格。');
      }
      else if (!confirm(msg)) { L('已取消，沒有送出任何預約。'); jobs = []; }

      jobs.forEach(function (j) {
        if (j.verdict !== 'ok' && j.verdict !== 'unlock') results.push({ v: j.v, slot: j.slot, status: 'skip', note: '跳過：' + j.note });
      });
      var todo = jobs.filter(function (j) { return j.verdict === 'ok' || j.verdict === 'unlock'; });

      // 依場地分組，一個場地一個場地處理（一次只暫開一個）
      var byVenue = [];
      todo.forEach(function (j) {
        var g = null;
        for (var i = 0; i < byVenue.length; i++) if (byVenue[i].v.id === j.v.id) g = byVenue[i];
        if (!g) { g = { v: j.v, direct: [], unlock: [] }; byVenue.push(g); }
        (j.verdict === 'unlock' ? g.unlock : g.direct).push(j.slot);
      });

      var step = 0, total = todo.length;
      function progress() { $('.vb-status').textContent = '送出中… ' + step + '/' + total; }

      return byVenue.reduce(function (p, g) {
        return p.then(function () {
          // 1) 不需要暫開的先直接送；若伺服器回「超過期限」，改列入暫開
          return g.direct.reduce(function (pp, slot) {
            return pp.then(function () {
              return insertOne(g.v, slot, participant).then(function (r) {
                if (r.ok) { step++; progress(); results.push({ v: g.v, slot: slot, status: 'ok', note: g.v.mode === '4' || g.v.mode === '2' ? '已送出，待管理人審核' : '預約成功' }); }
                else if (isLimitError(r.msg) && !hasNoReservePeriods(g.v)) { g.unlock.push(slot); L(g.v.classroom + ' ' + rocDate(slot.date) + '：伺服器回「' + r.msg + '」，改用暫時開放'); }
                else { step++; progress(); results.push({ v: g.v, slot: slot, status: 'fail', note: (r.unknown ? '狀態不明，請到列表確認：' : '失敗：') + r.msg }); }
              });
            });
          }, Promise.resolve()).then(function () {
            if (!g.unlock.length) return;
            // 2) 暫開 → 預約 → 還原
            var orig = g.v;
            var t0 = Date.now();
            L(orig.classroom + '：暫時開放中…');
            markPending(orig);
            return apiUpdateVenue(buildVenuePara(orig, unlockOverride(orig))).then(function () {
              return Promise.all(g.unlock.map(function (slot) {
                return insertOne(orig, slot, participant).then(function (r) {
                  step++; progress();
                  if (r.ok) results.push({ v: orig, slot: slot, status: 'ok', note: orig.mode === '4' ? '已送出，待管理人審核（曾暫時開放）' : '預約成功（曾暫時開放）' });
                  else results.push({ v: orig, slot: slot, status: 'fail', note: (r.unknown ? '狀態不明，請到列表確認：' : '失敗：') + r.msg });
                });
              }));
            }, function (e) {
              g.unlock.forEach(function (slot) { step++; results.push({ v: orig, slot: slot, status: 'fail', note: '暫時開放失敗，未預約：' + (e && e.message || e) }); });
            }).then(function () {
              // 不論成功失敗都一定還原
              var tClosed = null;
              return restoreVenue(orig, function () { if (!tClosed) tClosed = Date.now(); }).then(function () {
                L(orig.classroom + '：已改回原設定並確認（開放約 ' + (((tClosed || Date.now()) - t0) / 1000).toFixed(1) + ' 秒）');
              }, function (e) {
                alarms.push(orig);
                L('‼️ ' + orig.classroom + '：還原失敗！' + (e && e.message || e));
              });
            });
          });
        });
      }, Promise.resolve());
    }).then(function () {
      showResults(results, alarms, log);
    }).catch(function (e) {
      L('發生錯誤：' + (e && e.message || e));
      showResults(results, alarms, log);
    }).finally(function () {
      setBusy(false);
      showPendingAlarm();
    });
  };

  function showResults(results, alarms, log) {
    var res = $('.vb-result');
    res.innerHTML = '';
    var nOk = 0, nSkip = 0, nFail = 0;
    results.forEach(function (r) { if (r.status === 'ok') nOk++; else if (r.status === 'skip') nSkip++; else nFail++; });
    var bg = nFail ? '#fdecea' : (nSkip ? '#fff8e1' : '#e8f8ef');
    res.appendChild(el('div', { class: 'vb-sum', style: 'background:' + bg },
      '完成：成功 ' + nOk + ' 筆' + (nSkip ? '、跳過 ' + nSkip + ' 筆' : '') + (nFail ? '、失敗 ' + nFail + ' 筆' : '') +
      (nSkip || nFail ? '（黃底／紅底的列請留意）' : '')));
    if (alarms.length) {
      res.appendChild(el('div', { class: 'vb-sum', style: 'background:#c0392b;color:#fff' },
        '注意：' + alarms.map(function (v) { return v.classroom; }).join('、') + ' 的設定沒有成功改回！請按上方紅色區塊的「立即還原」。'));
    }
    var order = { fail: 0, skip: 1, ok: 2 };
    results.sort(function (a, b) { return order[a.status] - order[b.status] || (a.slot.date + a.slot.stime).localeCompare(b.slot.date + b.slot.stime); });
    res.appendChild(renderTable(results.map(function (r) {
      return {
        rowClass: r.status === 'fail' ? 'fail' : (r.status === 'skip' ? 'skip' : ''),
        cls: r.status === 'ok' ? 'ok' : (r.status === 'skip' ? 'warn' : 'bad'),
        cells: [r.v.classroom, rocDate(r.slot.date), hm(r.slot.stime) + '～' + hm(r.slot.etime), r.note]
      };
    }), ['場地', '日期', '時間', '結果']));
    if (log.length) {
      var lb = el('div', { class: 'vb-log' }, log.join('\n'));
      res.appendChild(lb);
    }
    res.appendChild(el('div', { style: 'font-size:12px;color:#666;margin-top:6px' },
      '系統畫面上的預約列表不會自動更新，請重新整理頁面或切換一下日期就會看到。'));
  }

  /* ---------- 未還原的警告 ---------- */
  function showPendingAlarm() {
    var box = $('.vb-alarm-box');
    box.innerHTML = '';
    var pending = loadPending();
    var ids = Object.keys(pending);
    if (!ids.length) return;
    var a = el('div', { class: 'vb-alarm' });
    a.appendChild(el('div', { style: 'font-weight:bold;font-size:15px' }, '⚠️ 有場地的設定還沒改回原狀'));
    ids.forEach(function (id) {
      var v = pending[id];
      a.appendChild(el('div', null, '・' + v.classroom + '：原本是「' + (v.mode_txt || ('模式' + v.mode)) + '」，預約期限 ' +
        ((v.term || '0') === '0' ? '不限制' : (v.term === '-1' ? '指定期間' : v.term + ' 週內'))));
    });
    var btn = el('button', { class: 'vb-btn' }, '立即還原');
    btn.onclick = function () {
      btn.disabled = true; btn.textContent = '還原中…';
      ids.reduce(function (p, id) {
        return p.then(function () { return restoreVenue(pending[id]); });
      }, Promise.resolve()).then(function () {
        alert('已全部改回原設定，並確認無誤。');
        loadVenues();
      }, function (e) {
        alert('還原失敗：' + (e && e.message || e) + '\n\n請到「場地設定管理 → 修改」手動改回上面列出的設定。');
      }).finally(showPendingAlarm);
    };
    a.appendChild(btn);
    box.appendChild(a);
  }

  /* ---------- 啟動 ---------- */
  showPendingAlarm();
  loadVenues();
  getMyParticipant().then(function (me) {
    state.me = me;
    $('.vb-me').textContent = me.name + '（您本人）';
  }).catch(function (e) {
    $('.vb-me').textContent = '讀取失敗：' + e.message;
  });
})();

}).call(W, W); } },
{ id: "pex-root", name: "陳情案件批次匯出", icon: "📮", hint: "先打開陳情案件管理", panel: "pex-root", site: "esa", auto: false, run: function () { (function (window) {
(function () {
  'use strict';
  var VER = '1.6';
  var ID = 'pex-root';
  var old = document.getElementById(ID);
  // 同一版：叫回原本的面板；不同版（剛換新書籤）：拿掉舊面板，重建新版
  if (old && old.getAttribute('data-ver') === VER) { old.style.display = ''; return; }
  if (old) old.remove();

  if (!/esa\.ntpc\.edu\.tw$/.test(location.host) && !window.__PEX_MOCK__) {
    alert('請先登入新北校務系統，打開「陳情案件管理」後再從「⚡ 強化包」開這個功能。');
    return;
  }

  /* ---------- 系統介面 ---------- */
  var API = '/web-petition/res/oauth_data';
  var STATUS = { 0: '案件暫存', 2: '退回承辦業務科', 3: '教育局派案', 4: '學校承辦處室受理中', 6: '學校已回覆', 7: '局端退回學校承辦科室受理中', 8: '教育局結案', 9: '封存' };

  function token() {
    var t = null;
    try { t = sessionStorage.getItem('KEY_AUTHENTICATION_CODE_ACCESSTOKEN'); } catch (e) {}
    if (!t) {
      var fs = document.querySelectorAll('iframe');
      for (var i = 0; i < fs.length && !t; i++) {
        try { t = fs[i].contentWindow.sessionStorage.getItem('KEY_AUTHENTICATION_CODE_ACCESSTOKEN'); } catch (e) {}
      }
    }
    return t;
  }
  function op(obj) { return '_b_' + encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(obj))))); }
  function headers() {
    // 防火牆要求 GET 也要帶 Content-Type: application/json，少了會被擋（Request Rejected）
    return { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json', Accept: 'application/json, text/plain, */*' };
  }
  function getJSON(path) {
    return fetch(path, { headers: headers(), credentials: 'include' }).then(function (r) {
      return r.text().then(function (t) {
        var j;
        try { j = JSON.parse(t); } catch (e) {
          if (/Request Rejected/.test(t)) throw new Error('被系統防火牆擋下，請稍候再試');
          throw new Error('系統回應不是資料（可能登入逾時，請重新整理頁面再從「⚡ 強化包」開一次）');
        }
        if (r.status === 401 || r.status === 403 || (j && j.status === 'fail')) {
          throw new Error((j && j.message) || '沒有權限，可能登入逾時，請重新整理頁面');
        }
        return j;
      });
    });
  }
  function apiList(sdate, edate) {
    return getJSON(API + '/pt_case/getptcase?operator=' + op({ ptLib: '', sdate: sdate, edate: edate, tab: 'all' }) + '&page_start=0&page_end=4999');
  }
  function apiCase(uuid) {
    return getJSON(API + '/pt_case/getptcase?operator=' + op({ uuid: uuid })).then(function (a) { return a[0] || {}; });
  }
  function apiReply(uuid) {
    return getJSON(API + '/pt_reply/getptreply?operator=' + op({ case_uuid: uuid })).then(function (a) { return a || []; });
  }
  // 附件：先拿下載憑證，再取檔（系統「案件附件」點下載也是這樣）
  function apiAttach(fileUuid) {
    return getJSON(API + '/pt_attach/down_load/token/' + encodeURIComponent(fileUuid)).then(function (a) {
      if (!a || !a[0] || !a[0].token) throw new Error('拿不到下載憑證');
      return fetch('/web-root/open/file/d/' + a[0].token, { credentials: 'include' });
    }).then(function (r) {
      if (!r.ok) throw new Error('下載失敗（' + r.status + '）');
      var ct = r.headers.get('content-type') || '';
      if (/text\/html/.test(ct)) throw new Error('系統回傳的不是檔案');
      return r.arrayBuffer();
    }).then(function (b) { return new Uint8Array(b); });
  }
  function apiPdf(c) {
    return getJSON(API + '/export/pdf/case?operator=' + op({ case_uuid: c.uuid, sign_info: '' })).then(function (a) {
      if (!a || !a[0] || !a[0].token) throw new Error('系統沒有產生 PDF');
      return fetch('/web-root/open/file/d/' + a[0].token, { credentials: 'include' });
    }).then(function (r) {
      if (!r.ok) throw new Error('PDF 下載失敗（' + r.status + '）');
      return r.arrayBuffer();
    }).then(function (buf) {
      var head = new Uint8Array(buf.slice(0, 5));
      if (String.fromCharCode.apply(null, head) !== '%PDF-') throw new Error('拿到的不是 PDF');
      return new Uint8Array(buf);
    });
  }

  /* ---------- 小工具 ---------- */
  function $(s, r) { return (r || root).querySelector(s); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ymd(s) { s = String(s || ''); return s.length >= 8 ? s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6, 8) : ''; }
  function ymdhm(s) { s = String(s || ''); return s.length >= 12 ? ymd(s) + ' ' + s.slice(8, 10) + ':' + s.slice(10, 12) : ymd(s); }
  function today(off) { var d = new Date(); d.setDate(d.getDate() + (off || 0)); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function stamp() { return today().replace(/-/g, ''); }
  function safeFile(s) {
    s = String(s || '附件').replace(/[\\\/:*?"<>|\r\n\t]/g, '_').replace(/\s+/g, ' ').trim();
    var dot = s.lastIndexOf('.'), ext = dot > 0 && s.length - dot <= 6 ? s.slice(dot) : '', stem = ext ? s.slice(0, dot) : s;
    return stem.slice(0, 50) + ext;
  }
  function parseFiles(v) { try { var a = typeof v === 'string' ? JSON.parse(v || '[]') : v; return Array.isArray(a) ? a.filter(function (f) { return f && f.file_uuid; }) : []; } catch (e) { return []; } }
  function safeName(s) { return String(s || '').replace(/[\\\/:*?"<>|\r\n\t]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60); }
  function caseNo(c) { return String(c.case_no || '').trim(); }
  function created(c) { return ymd(c.submit_time || c.con_time); }
  function statusStr(c) { return STATUS[c.status] || ('狀態' + c.status); }
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  }
  // 系統存的 HTML 內文：只留排版，拿掉腳本與事件
  function cleanHTML(h) {
    var d = new DOMParser().parseFromString('<div>' + (h || '') + '</div>', 'text/html');
    d.querySelectorAll('script,style,iframe,object,embed,link,meta,form').forEach(function (n) { n.remove(); });
    d.querySelectorAll('*').forEach(function (n) {
      [].slice.call(n.attributes).forEach(function (a) {
        if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
      });
    });
    return d.body.firstChild.innerHTML;
  }
  // HTML 內文轉純文字，保留分段與編號（給 Excel／表格用）
  // 陳情內容摘要（100 字內）：去掉公文套語與項次，保留重點，句子盡量在標點處收尾
  var SUM_MAX = 100;
  function summarize(t) {
    var s = String(t || '').replace(/\s+/g, '');
    s = s.replace(/^(本案|有關)?陳情(案件)?(重點|內容|要旨|事項|摘要)(如下|略以|說明)?[：:，,]?/, '')
      .replace(/^(本案|有關)?陳情(案件)?(如下|略以)[：:，,]?/, '').replace(/^有關/, '');
    // 結尾的「請貴校就陳情人所提事項回應…感謝」等套語
    s = s.replace(/(請貴校|請學校|請校方)?(就|針對)?(陳情人|本案)?(所提|陳情)?(事項|內容|情事)?(予以|逕予|妥處|查明)?[^。]{0,20}(回應|回復|回覆|說明|妥處)[^。]{0,30}(感謝|謝謝)[。！]?$/, '');
    s = s.replace(/(感謝|謝謝)(您|貴校)?[。！]?$/, '');
    // 項次：一、二、（一）(1) 1. ① → 用「；」串起來
    s = s.replace(/(^|[。；：:])\s*(?:[一二三四五六七八九十]+、|[（(][一二三四五六七八九十\d]+[）)]|\d+[、.．]|[①-⑩])/g, function (m, p) { return p ? (p === '。' ? '；' : p === ':' ? '：' : p) : ''; });
    s = s.replace(/^[；，、]+/, '').replace(/；{2,}/g, '；');
    if (s.length <= SUM_MAX) return s;
    var head = s.slice(0, SUM_MAX - 1);
    var cut = Math.max(head.lastIndexOf('。'), head.lastIndexOf('；'));
    if (cut >= 60) return s.slice(0, cut + 1).replace(/；$/, '。');
    cut = Math.max(head.lastIndexOf('，'), head.lastIndexOf('、'));
    if (cut >= 70) return s.slice(0, cut) + '…';
    return head + '…';
  }
  function htmlToText(h) {
    if (!h) return '';
    var d = new DOMParser().parseFromString('<div>' + h + '</div>', 'text/html');
    d.querySelectorAll('br').forEach(function (b) { b.replaceWith('\n'); });
    d.querySelectorAll('ol').forEach(function (ol) {
      var n = parseInt(ol.getAttribute('start') || '1', 10);
      [].forEach.call(ol.children, function (li) { if (li.tagName === 'LI') li.insertBefore(d.createTextNode((n++) + '. '), li.firstChild); });
    });
    d.querySelectorAll('ul > li').forEach(function (li) { li.insertBefore(d.createTextNode('・'), li.firstChild); });
    d.querySelectorAll('p,li,div,h1,h2,h3,h4,tr').forEach(function (b) { b.appendChild(d.createTextNode('\n')); });
    return d.body.textContent.replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function pool(items, n, fn, onEach) {
    var i = 0, done = 0, out = new Array(items.length);
    return new Promise(function (res) {
      if (!items.length) return res(out);
      function next() {
        if (i >= items.length) return;
        var k = i++;
        Promise.resolve().then(function () { return fn(items[k], k); })
          .then(function (v) { out[k] = { ok: true, v: v }; }, function (e) { out[k] = { ok: false, e: e }; })
          .then(function () { done++; onEach && onEach(done, items.length); if (done === items.length) res(out); else next(); });
      }
      for (var j = 0; j < n; j++) next();
    });
  }

  /* ---------- ZIP（不壓縮，中文檔名） ---------- */
  var CRC = (function () { var t = [], c; for (var n = 0; n < 256; n++) { c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function makeZip(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    var d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF,
      dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = f.data, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
      c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var csize = central.reduce(function (s, a) { return s + a.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, csize, true); e.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/zip' });
  }

  /* ---------- 介面 ---------- */
  var CSS = [
    '#pex-root{position:fixed;inset:0;z-index:2147483000;background:rgba(20,30,40,.55);font:14px/1.5 "PingFang TC","Microsoft JhengHei",sans-serif;color:#222}',
    '#pex-root *{box-sizing:border-box}',
    '#pex-box{position:absolute;inset:16px;background:#fff;border-radius:10px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.35)}',
    '#pex-head{background:#1f2d3a;color:#fff;padding:10px 16px;display:flex;align-items:center;gap:12px}',
    '#pex-head b{font-size:17px}#pex-head .ver{opacity:.6;font-size:12px}',
    '#pex-head .x{margin-left:auto;background:#c0392b;color:#fff;border:0;border-radius:6px;padding:4px 12px;cursor:pointer;font-size:14px}',
    '#pex-filter,#pex-act{padding:10px 16px;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;border-bottom:1px solid #e3e6ea}',
    '#pex-act{background:#f4f8fb}',
    '#pex-root input,#pex-root select{font:inherit;padding:4px 6px;border:1px solid #bbb;border-radius:5px}',
    '#pex-root button.b{font:inherit;border:0;border-radius:6px;padding:6px 12px;cursor:pointer;background:#2b7bb9;color:#fff}',
    '#pex-root button.b.g{background:#1e8449}#pex-root button.b.o{background:#b9770e}#pex-root button.b.l{background:#e7ebef;color:#222}',
    '#pex-root button.b:disabled{opacity:.45;cursor:default}',
    '#pex-sel{font-weight:bold;color:#2b7bb9;min-width:80px}',
    '#pex-cols{display:none;padding:8px 16px;background:#fffbea;border-bottom:1px solid #f0e2a8;gap:4px 16px;flex-wrap:wrap}',
    '#pex-cols label{white-space:nowrap;cursor:pointer}',
    '#pex-msg{padding:6px 16px;min-height:30px;font-size:13px;color:#555;border-bottom:1px solid #e3e6ea}',
    '#pex-msg .err{color:#c0392b}',
    '#pex-main{flex:1;display:flex;min-height:0}',
    '#pex-wrap{flex:1 1 55%;overflow:auto;min-width:0}',
    '#pex-prev{flex:0 0 45%;overflow:auto;border-left:3px solid #d6dde4;padding:0 18px 24px;background:#fcfcfd;outline:none}',
    '#pex-prev .pvhead{position:sticky;top:0;background:#fcfcfd;padding:12px 0 8px;border-bottom:1px solid #e3e6ea;margin-bottom:8px;z-index:1}',
    '#pex-prev .pvt{font-size:17px;font-weight:bold;margin-bottom:6px}',
    '#pex-prev .pvbar{display:flex;gap:12px;align-items:center;flex-wrap:wrap}',
    '#pex-prev .hint{color:#888;font-size:12px}',
    '#pex-prev .err{color:#c0392b}',
    '#pex-prev table.pvmeta{border-collapse:collapse;font-size:13px;margin-bottom:6px}',
    '#pex-prev table.pvmeta th{text-align:left;color:#666;font-weight:normal;padding:2px 12px 2px 0;white-space:nowrap;vertical-align:top}',
    '#pex-prev table.pvmeta td{padding:2px 0}',
    '#pex-prev h4{margin:14px 0 6px;padding-left:8px;border-left:4px solid #2b7bb9;font-size:14px}',
    '#pex-prev .doc{font-size:14px;line-height:1.75}#pex-prev .doc p{margin:0 0 6px}#pex-prev .doc ol,#pex-prev .doc ul{margin:0 0 6px;padding-left:22px}#pex-prev .doc img{max-width:100%}',
    '#pex-tbl td.cb{text-align:center;width:40px}',
    '#pex-tbl td.dt{white-space:nowrap}',
    '#pex-tbl .nm{font-weight:bold}',
    '#pex-root button.b.p{background:#7d3c98}',
    '#pex-tbl .ai{display:inline-block;background:#7d3c98;color:#fff;border-radius:3px;font-size:10px;padding:0 4px;margin-right:4px;vertical-align:1px}',
    '#pex-prev .aibox{background:#f6effa;border:1px solid #e2cfee;border-radius:8px;padding:8px 10px;margin:8px 0}',
    '#pex-prev .aibox textarea{width:100%;min-height:64px;font:inherit;font-size:14px;line-height:1.6;border:1px solid #d5c3e3;border-radius:6px;padding:6px;resize:vertical;background:#fff}',
    '#pex-prev .aibox .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:4px}',
    '#pex-msg button{margin-left:8px}',
    '#pex-tbl .snip{color:#888;font-size:12px;line-height:1.4;margin-top:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '#pex-tbl tr.act td{box-shadow:inset 0 2px 0 #2b7bb9,inset 0 -2px 0 #2b7bb9}#pex-tbl tr.act td:first-child{box-shadow:inset 4px 0 0 #2b7bb9,inset 0 2px 0 #2b7bb9,inset 0 -2px 0 #2b7bb9}',
    '@media (max-width:900px){#pex-main{flex-direction:column}#pex-prev{flex-basis:45%;border-left:0;border-top:3px solid #d6dde4}}',
    '#pex-tbl{border-collapse:collapse;width:100%}',
    '#pex-tbl th{position:sticky;top:0;background:#2c3e50;color:#fff;font-weight:normal;padding:7px 8px;text-align:left;white-space:nowrap;cursor:pointer}',
    '#pex-tbl td{padding:6px 8px;border-bottom:1px solid #eceff2;vertical-align:top}',
    '#pex-tbl tr.on td{background:#e8f3fc}',
    '#pex-tbl tbody tr{cursor:pointer}#pex-tbl tbody tr:hover td{background:#f5f9fc}',
    '#pex-tbl td.no{white-space:nowrap;font-family:Menlo,Consolas,monospace;font-size:13px}',
    '#pex-tbl .late{color:#c0392b;font-size:12px}',
    '#pex-root input[type=checkbox]{width:17px;height:17px;vertical-align:middle;cursor:pointer}'
  ].join('\n');

  var COLS = [
    { k: 'no', t: '案件編號', on: 1, f: caseNo },
    { k: 'date', t: '建立日期', on: 1, f: created },
    { k: 'name', t: '案件主旨', on: 1, f: function (c) { return c.case_name || ''; } },
    { k: 'sum', t: '陳情內容摘要', on: 1, ai: 1, f: function (c) { var a = aiText(c); return a != null ? a : (c._sumRule ? summarize(c.context || c._ctx || '') : ''); } },
    { k: 'lib', t: '案件類別', f: function (c) { return c.pt_lib_str || ''; } },
    { k: 'dept', t: '承辦科室', f: function (c) { return c.submit_dept || c.ledit_dept || ''; } },
    { k: 'tea', t: '承辦人', f: function (c) { return c.submit_tea || c.ledit_tea || ''; } },
    { k: 'pos', t: '負責職稱', f: function (c) { return c.sch_pos || ''; } },
    { k: 'due', t: '截止時間', f: function (c) { return ymdhm(c.edate) + (c.is_expired === '1' ? '（已超時）' : ''); } },
    { k: 'rtime', t: '學校回覆時間', f: function (c) { return ymdhm(c.sch_reply_time); } },
    { k: 'st', t: '狀態', f: statusStr },
    { k: 'ctx', t: '陳情內容', need: 1, f: function (c) { return c._ctx != null ? c._ctx : (c.context || ''); } },
    { k: 'reply', t: '學校回覆內容', need: 1, f: function (c) { return c._reply || ''; } }
  ];

  var all = [], view = [], sel = {}, sortKey = 'date', sortDesc = true, busy = false;

  var style = el('style', { text: CSS });
  var root = el('div', { id: ID });
  root.setAttribute('data-ver', VER);
  root.appendChild(style);
  var box = el('div', { id: 'pex-box' });
  root.appendChild(box);
  document.body.appendChild(root);

  box.appendChild(el('div', { id: 'pex-head' }, [
    el('b', { text: '陳情案件批次匯出' }), el('span', { 'class': 'ver', text: 'v' + VER + '　只讀取、不修改任何案件' }),
    el('button', { 'class': 'x', text: '關閉', onclick: function () { root.style.display = 'none'; } })
  ]));

  var fS = el('input', { type: 'date', value: '2020-01-01' });
  var fE = el('input', { type: 'date', value: today(1) });
  var fLib = el('select'), fSt = el('select'), fKw = el('input', { type: 'search', placeholder: '編號／主旨／內容關鍵字', style: 'width:220px' });
  box.appendChild(el('div', { id: 'pex-filter' }, [
    el('label', null, ['建立日期 ', fS, ' ～ ', fE]),
    el('button', { 'class': 'b l', text: '重新讀取', onclick: load }),
    el('label', null, ['類別 ', fLib]),
    el('label', null, ['狀態 ', fSt]),
    fKw
  ]));
  [fLib, fSt].forEach(function (s) { s.addEventListener('change', render); });
  fKw.addEventListener('input', render);

  var selInfo = el('span', { id: 'pex-sel', text: '已選 0 件' });
  var bXls = el('button', { 'class': 'b g', text: '匯出清單 Excel', onclick: function () { exportList('csv'); } });
  var bCopy = el('button', { 'class': 'b g', text: '複製清單表格', title: '貼到 Word／試算表會是表格', onclick: function () { exportList('copy'); } });
  var bTxt = el('button', { 'class': 'b g', text: '複製文字清單', title: '案件編號：…（日期）／案件主旨：… 的格式', onclick: function () { exportList('text'); } });
  var bCol = el('button', { 'class': 'b l', text: '清單欄位 ▾', onclick: function () { cols.style.display = cols.style.display === 'flex' ? 'none' : 'flex'; } });
  var bPdf = el('button', { 'class': 'b', text: '下載系統 PDF（ZIP）', onclick: exportPdfZip });
  var fAtt = el('input', { type: 'checkbox' }); fAtt.checked = true;
  var bPrint = el('button', { 'class': 'b o', text: '彙整成一份（可列印／存 PDF）', onclick: exportCombined });
  var bAI = el('button', { 'class': 'b p', text: 'AI 摘要（本機）', title: '用這台電腦上的 AI 幫勾選的案件寫 100 字內摘要，資料不會上傳', onclick: function () { genAI(selected(), false).catch(function (e) { say(e.message, true); }); } });
  box.appendChild(el('div', { id: 'pex-act' }, [
    selInfo,
    el('button', { 'class': 'b l', text: '全選目前列出', onclick: function () { view.forEach(function (c) { sel[c.uuid] = 1; }); render(); } }),
    el('button', { 'class': 'b l', text: '全部取消', onclick: function () { sel = {}; render(); } }),
    el('span', { style: 'color:#aaa', text: '｜' }), bAI, bCol, bXls, bCopy, bTxt,
    el('span', { style: 'color:#aaa', text: '｜' }), bPdf, el('label', { title: '陳情附件與學校回覆附件，每件放一個資料夾' }, [fAtt, ' 連同附件']), bPrint
  ]));

  var cols = el('div', { id: 'pex-cols' }, [el('b', { text: '清單要包含的欄位：' })]);
  COLS.forEach(function (c) {
    var cb = el('input', { type: 'checkbox' });
    cb.checked = !!c.on;
    cb.addEventListener('change', function () { c.on = cb.checked ? 1 : 0; });
    cols.appendChild(el('label', null, [cb, ' ' + c.t + (c.need ? '（需逐件讀取）' : '')]));
  });
  box.appendChild(cols);

  var msg = el('div', { id: 'pex-msg' });
  box.appendChild(msg);
  function say(t, err) { msg.innerHTML = err ? '<span class="err">' + esc(t) + '</span>' : esc(t); }

  var tbl = el('table', { id: 'pex-tbl' });
  var pv = el('div', { id: 'pex-prev' }, [el('p', { 'class': 'hint', text: '點左邊任一列，這裡會顯示案件內容與學校回覆。' })]);
  box.appendChild(el('div', { id: 'pex-main' }, [el('div', { id: 'pex-wrap' }, [tbl]), pv]));
  root.tabIndex = -1;
  root.focus();

  var HEAD = [['', ''], ['no', '案件編號'], ['date', '建立日期'], ['name', '主旨（下方灰字為內容摘要）'], ['lib', '案件類別'], ['st', '狀態']];
  function sortVal(c, k) {
    if (k === 'date') return String(c.submit_time || c.con_time || '');
    if (k === 'due') return String(c.edate || '');
    if (k === 'rtime') return String(c.sch_reply_time || '');
    var col = COLS.filter(function (x) { return x.k === k; })[0];
    return col ? col.f(c) : '';
  }

  function fillSelect(s, values, label) {
    var cur = s.value;
    s.innerHTML = '';
    s.appendChild(el('option', { value: '', text: label }));
    values.forEach(function (v) { s.appendChild(el('option', { value: v, text: v })); });
    if (values.indexOf(cur) >= 0) s.value = cur;
  }

  function render() {
    var lib = fLib.value, st = fSt.value, kw = fKw.value.trim().toLowerCase();
    view = all.filter(function (c) {
      if (lib && c.pt_lib_str !== lib) return false;
      if (st === '__todo' && (c.status === '6' || c.status === '8' || c.status === '9')) return false;
      if (st === '__late' && c.is_expired !== '1') return false;
      if (st && st.slice(0, 2) !== '__' && statusStr(c) !== st) return false;
      if (kw && (caseNo(c) + ' ' + c.case_name + ' ' + (c.context || '')).toLowerCase().indexOf(kw) < 0) return false;
      return true;
    });
    view.sort(function (a, b) {
      var x = sortVal(a, sortKey), y = sortVal(b, sortKey);
      return (x < y ? -1 : x > y ? 1 : 0) * (sortDesc ? -1 : 1);
    });
    tbl.innerHTML = '';
    var allCb = el('input', { type: 'checkbox', title: '全選／取消目前列出' });
    allCb.checked = view.length > 0 && view.every(function (c) { return sel[c.uuid]; });
    allCb.addEventListener('click', function (e) {
      e.stopPropagation();
      view.forEach(function (c) { if (allCb.checked) sel[c.uuid] = 1; else delete sel[c.uuid]; });
      render();
    });
    var hr = el('tr');
    HEAD.forEach(function (h) {
      var th = el('th', null, h[0] ? [h[1] + (sortKey === h[0] ? (sortDesc ? ' ▼' : ' ▲') : '')] : [allCb]);
      if (h[0]) th.addEventListener('click', function () { if (sortKey === h[0]) sortDesc = !sortDesc; else { sortKey = h[0]; sortDesc = h[0] === 'date' || h[0] === 'due' || h[0] === 'rtime'; } render(); });
      hr.appendChild(th);
    });
    tbl.appendChild(el('thead', null, [hr]));
    var tb = el('tbody');
    rowOf = {};
    view.forEach(function (c) {
      var cb = el('input', { type: 'checkbox' });
      cb.checked = !!sel[c.uuid];
      var cbTd = el('td', { 'class': 'cb', title: '勾選／取消' }, [cb]);
      var snipBox = el('div', { 'class': 'snip' });
      paintSnip(snipBox, c);
      var tr = el('tr', null, [
        cbTd,
        el('td', { 'class': 'no', text: caseNo(c) }),
        el('td', { 'class': 'dt', text: created(c) }),
        el('td', null, [el('div', { 'class': 'nm', text: c.case_name || '' }), snipBox]),
        el('td', { text: c.pt_lib_str || '' }),
        el('td', { 'class': 'dt' }, [statusStr(c), c.is_expired === '1' ? el('div', { 'class': 'late', text: '（已超時）' }) : null])
      ]);
      tr._c = c; tr._cb = cb; tr._snip = snipBox;
      rowOf[c.uuid] = tr;
      paintRow(c);
      // 勾選框那一格：勾選；其他地方：預覽
      cbTd.addEventListener('click', function (e) { e.stopPropagation(); toggle(c); });
      tr.addEventListener('click', function () { preview(c); });
      tb.appendChild(tr);
    });
    tbl.appendChild(tb);
    updateSel();
    if (active && !rowOf[active.uuid]) active = null;
    if (!active && view.length) preview(view[0]); else if (active) paintRow(active);
  }
  var rowOf = {}, active = null;
  function paintRow(c) {
    var tr = rowOf[c.uuid];
    if (!tr) return;
    tr.className = (sel[c.uuid] ? 'on' : '') + (active === c ? ' act' : '');
    tr._cb.checked = !!sel[c.uuid];
  }
  function toggle(c) {
    if (sel[c.uuid]) delete sel[c.uuid]; else sel[c.uuid] = 1;
    paintRow(c);
    updateSel();
    var allCb = tbl.querySelector('thead input');
    if (allCb) allCb.checked = view.length > 0 && view.every(function (x) { return sel[x.uuid]; });
    if (active === c) paintPrevBtn();
  }

  /* ---------- 預覽 ---------- */
  var prevSeq = 0;
  function preview(c) {
    var prev = active;
    active = c;
    if (prev && prev !== c) paintRow(prev);
    paintRow(c);
    var tr = rowOf[c.uuid];
    if (tr && tr.scrollIntoView) tr.scrollIntoView({ block: 'nearest' });
    var my = ++prevSeq;
    pv.innerHTML = '';
    var selBtn = el('button', { 'class': 'b', id: 'pex-pvsel', onclick: function () { toggle(c); } });
    pv.appendChild(el('div', { 'class': 'pvhead' }, [
      el('div', { 'class': 'pvt', text: c.case_name || '' }),
      el('div', { 'class': 'pvbar' }, [selBtn, el('span', { 'class': 'hint', text: '鍵盤：↑↓ 換一件，空白鍵 勾選' })])
    ]));
    paintPrevBtn();
    var files = [];
    try { files = (typeof c.case_files === 'string' ? JSON.parse(c.case_files) : c.case_files) || []; } catch (e) {}
    var meta = [
      ['案件編號', caseNo(c)], ['建立日期', created(c)], ['案件類別', c.pt_lib_str],
      ['承辦', (c.submit_dept || '') + '　' + (c.submit_tea || '')],
      ['截止時間', ymdhm(c.edate) + (c.is_expired === '1' ? '（已超時）' : '')],
      ['學校回覆', ymdhm(c.sch_reply_time) || '—'], ['狀態', statusStr(c)]
    ];
    if (files.length) meta.push(['附件', files.map(function (f) { return f.file_name; }).join('、')]);
    pv.appendChild(el('table', { 'class': 'pvmeta' }, meta.map(function (m) { return el('tr', null, [el('th', { text: m[0] }), el('td', { text: m[1] || '' })]); })));
    pv.appendChild(aiBox(c));
    var body = el('div', { 'class': 'pvbody' }, [el('p', { 'class': 'hint', text: '讀取內容中…' })]);
    pv.appendChild(body);
    pv.scrollTop = 0;
    loadDetail(c).then(function () {
      if (my !== prevSeq) return; // 已經換看別件了
      var full = c._full || {}, reps = c._replies || [];
      body.innerHTML = '<h4>案件內容</h4><div class="doc">' + (full.detail ? cleanHTML(full.detail) : esc(full.context || c.context || '')) + '</div>' +
        '<h4>學校回覆</h4>' + (reps.length ? reps.map(function (x) {
          return '<div class="hint">回覆人：' + esc(x.reply_name) + '　' + esc(ymdhm(x.reply_time)) + '</div><div class="doc">' +
            (x.detail ? cleanHTML(x.detail) : esc(x.reply_context)) + '</div>';
        }).join('<hr>') : '<p class="hint">（尚無學校回覆）</p>');
    }).catch(function (err) {
      if (my !== prevSeq) return;
      body.innerHTML = '<p class="err">讀取失敗：' + esc(err.message) + '</p><h4>清單裡的摘要</h4><div class="doc">' + esc(c.context || '') + '</div>';
    });
  }
  function paintPrevBtn() {
    var b = document.getElementById('pex-pvsel');
    if (!b || !active) return;
    var on = !!sel[active.uuid];
    b.textContent = on ? '✓ 已勾選（按此取消）' : '勾選這件';
    b.className = 'b' + (on ? ' g' : '');
  }
  function loadDetail(c) {
    if (c._full) return Promise.resolve();
    if (!c._loading) {
      c._loading = Promise.all([apiCase(c.uuid), apiReply(c.uuid)]).then(function (a) { setDetail(c, a); })
        .catch(function (e) { c._loading = null; throw e; });
    }
    return c._loading;
  }
  function setDetail(c, a) {
    c._full = a[0]; c._replies = a[1];
    c._ctx = a[0].detail ? htmlToText(a[0].detail) : (a[0].context || c.context || '');
    c._reply = a[1].map(function (x) { return x.detail ? htmlToText(x.detail) : (x.reply_context || ''); }).join('\n\n');
  }
  root.addEventListener('keydown', function (e) {
    var t = e.target.tagName;
    if (t === 'INPUT' && e.target.type !== 'checkbox' || t === 'SELECT' || t === 'TEXTAREA' || !view.length) return;
    var i = active ? view.indexOf(active) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      i = Math.max(0, Math.min(view.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      preview(view[i]);
    } else if (e.key === ' ' && active) {
      e.preventDefault();
      toggle(active);
    }
  });

  function selected() {
    // 依目前畫面排序輸出；被篩選掉但仍勾選的放在最後
    var shown = view.filter(function (c) { return sel[c.uuid]; });
    var rest = all.filter(function (c) { return sel[c.uuid] && shown.indexOf(c) < 0; });
    return shown.concat(rest);
  }
  function updateSel() {
    var n = selected().length;
    selInfo.textContent = '已選 ' + n + ' 件';
    [bXls, bCopy, bTxt, bPdf, bPrint, bAI].forEach(function (b) { b.disabled = busy || !n; });
  }

  function load() {
    var s = fS.value.replace(/-/g, ''), e = fE.value.replace(/-/g, '');
    if (!token()) { say('找不到登入資訊：請先在校務系統打開「陳情案件管理」，再從「⚡ 強化包」開一次。', true); return; }
    say('讀取案件清單中…');
    apiList(s, e).then(function (list) {
      var seen = {};
      all = (list || []).filter(function (c) { if (!c.uuid || seen[c.uuid] || c.is_deleted === '1') return false; seen[c.uuid] = 1; return true; });
      fillSelect(fLib, uniq(all.map(function (c) { return c.pt_lib_str; })), '全部類別');
      var sts = uniq(all.map(statusStr));
      fillSelect(fSt, sts, '全部狀態');
      fSt.insertBefore(el('option', { value: '__late', text: '只看已超時' }), fSt.options[1]);
      fSt.insertBefore(el('option', { value: '__todo', text: '只看待辦理' }), fSt.options[1]);
      render();
      say('共 ' + all.length + ' 件（' + ymd(s) + ' ～ ' + ymd(e) + '）。點一列看右邊預覽，點最左邊方框勾選（或用 ↑↓ 換件、空白鍵勾選）；點欄位標題可排序。');
    }).catch(function (err) { say('讀取失敗：' + err.message, true); });
  }
  function uniq(a) { var o = {}, r = []; a.forEach(function (x) { if (x && !o[x]) { o[x] = 1; r.push(x); } }); return r; }

  function setBusy(b) { busy = b; updateSel(); }

  /* ---------- 匯出清單 ---------- */
  function exportList(kind, opts) {
    opts = opts || {};
    var list = selected();
    if (!list.length) return;
    if (kind === 'text') {
      var txt = list.map(function (c) {
        return '案件編號：' + caseNo(c) + ' (' + created(c) + ')\n案件主旨：' + (c.case_name || '');
      }).join('\n\n');
      copyText(txt, null).then(function () { say('已複製 ' + list.length + ' 件的文字清單，可直接貼上。'); });
      return;
    }
    var cs = COLS.filter(function (c) { return c.on; });
    if (!cs.length) { say('請至少勾選一個清單欄位（按「清單欄位 ▾」）。', true); return; }
    var needMore = cs.some(function (c) { return c.need; });
    var needAI = cs.some(function (c) { return c.ai; }) ? list.filter(function (c) { return aiText(c) == null && !c._sumRule; }) : [];
    if (needAI.length && !opts.skipAI) {
      // 有案件還沒有 AI 摘要：先產生（小幫手視窗要在點擊當下開）
      genAI(needAI, false).then(function () { exportList(kind, { skipAI: 1 }); }, function (err) {
        askFallback(err.message, needAI, function () { exportList(kind, { skipAI: 1 }); });
      });
      return;
    }
    var prep = needMore ? fetchDetails(list) : Promise.resolve();
    setBusy(true);
    prep.then(function () {
      var rows = list.map(function (c) { return cs.map(function (col) { return col.f(c); }); });
      var head = cs.map(function (c) { return c.t; });
      var sumCol = cs.filter(function (c) { return c.ai; })[0];
      var blank = sumCol ? list.filter(function (c) { return !sumCol.f(c); }).length : 0;
      var note = blank ? '（其中 ' + blank + ' 件沒有摘要，欄位留白）' : '';
      if (kind === 'csv') {
        var q = function (v) { v = String(v == null ? '' : v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
        var csv = '﻿' + [head].concat(rows).map(function (r) { return r.map(q).join(','); }).join('\r\n');
        download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), '陳情案件清單_' + stamp() + '_' + list.length + '件.csv');
        say('已下載 ' + list.length + ' 件的清單（.csv，用 Excel 開啟即可）' + note + '。');
      } else {
        var html = '<table border="1" style="border-collapse:collapse;font-family:標楷體,DFKai-SB,serif"><tr>' +
          head.map(function (h) { return '<th style="background:#ddd;padding:4px">' + esc(h) + '</th>'; }).join('') + '</tr>' +
          rows.map(function (r) { return '<tr>' + r.map(function (v) { return '<td style="padding:4px;vertical-align:top">' + esc(v).replace(/\n/g, '<br>') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
        var tsv = [head].concat(rows).map(function (r) { return r.map(function (v) { return String(v).replace(/[\t\r\n]+/g, ' '); }).join('\t'); }).join('\n');
        return copyText(tsv, html).then(function () { say('已複製 ' + list.length + ' 件的表格，貼到 Word 或試算表就是表格' + note + '。'); }, function () {
          // 等 AI 太久，瀏覽器不再當作是你按的 → 請再按一次
          msg.innerHTML = '';
          msg.appendChild(document.createTextNode('表格已整理好（' + list.length + ' 件）。'));
          msg.appendChild(el('button', { 'class': 'b g', text: '按這裡複製', onclick: function () { copyText(tsv, html).then(function () { say('已複製 ' + list.length + ' 件的表格，貼到 Word 或試算表就是表格。'); }, function (e) { say('複製失敗：' + e.message, true); }); } }));
        });
      }
    }).catch(function (err) { say('匯出失敗：' + err.message, true); }).then(function () { setBusy(false); });
  }
  // 逐件讀「完整內文」與「學校回覆」，讀過的記住不重讀
  /* ---------- 本機 AI 摘要（透過「本機 AI 小幫手」127.0.0.1:8795 → Ollama，資料不出這台電腦） ---------- */
  var AI = { origin: 'http://127.0.0.1:8795', win: null, seq: 0, wait: {} };
  var AIKEY = 'pex-ai-v1', aiStore = {};
  try { aiStore = JSON.parse(localStorage.getItem(AIKEY) || '{}') || {}; } catch (e) { aiStore = {}; }
  function aiSave() { try { localStorage.setItem(AIKEY, JSON.stringify(aiStore)); } catch (e) {} }
  function srcKey(c) { var t = String(c.context || ''); return t.length + ':' + t.slice(0, 30); }
  function aiText(c) { var a = aiStore[c.uuid]; return a && a.src === srcKey(c) ? a.s : null; }
  window.addEventListener('message', function (e) {
    if (e.origin !== AI.origin || !e.data || !e.data.__ocr) return;
    var d = e.data, w = AI.wait[d.id];
    if (!w) return;
    if (d.type === 'progress') return;
    delete AI.wait[d.id];
    if (d.type === 'error') w.rej(new Error(d.message)); else w.res(d);
  });
  function aiSend(m, ms) {
    var id = ++AI.seq; m.__ocr = 1; m.id = id;
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { delete AI.wait[id]; rej(new Error('timeout')); }, ms || 120000);
      AI.wait[id] = { res: function (d) { clearTimeout(t); res(d); }, rej: function (e) { clearTimeout(t); rej(e); } };
      try { AI.win.postMessage(m, AI.origin); } catch (err) { clearTimeout(t); delete AI.wait[id]; rej(err); }
    });
  }
  // 必須在按鈕點擊當下呼叫（開小視窗）
  function aiConnect() {
    if (!AI.win || AI.win.closed) {
      AI.win = window.open(AI.origin + '/', 'caseOcrHelper', 'width=480,height=300');
      if (!AI.win) return Promise.reject(new Error('瀏覽器擋住了 AI 小幫手視窗：請在網址列右邊允許這個網站開啟彈出式視窗，再按一次。'));
      try { window.focus(); } catch (e) {}
    }
    var tries = 0;
    var ping = function () {
      return aiSend({ type: 'ping', want: 'text' }, 1000).catch(function () {
        if (++tries > 12) throw new Error('連不上「本機 AI 小幫手」。AI 摘要只能在裝了小幫手和 Ollama 的那台 Mac 上使用（請確認選單列有 Ollama 圖示）。');
        return new Promise(function (r) { setTimeout(r, 500); }).then(ping);
      });
    };
    return ping().then(function (d) {
      if (!d.model) throw new Error(d.error ? d.error + '，請從「應用程式」打開 Ollama。' : '本機沒有 AI 模型（qwen3-vl）。');
      return d;
    });
  }
  function genAI(list, force) {
    var todo = list.filter(function (c) { return force || aiText(c) == null; });
    if (!todo.length) { say('勾選的案件都已經有 AI 摘要了。（要重寫某件，請在右邊預覽按「重新產生」）'); return Promise.resolve(); }
    var conn = aiConnect();
    setBusy(true);
    var done = 0, fail = [];
    return conn.then(function () { return fetchDetails(todo).catch(function () {}); }).then(function () {
      return todo.reduce(function (p, c) {
        return p.then(function () {
          say('AI 摘要中 ' + (done + 1) + '／' + todo.length + '：' + caseNo(c) + '（本機處理，每件約 2～6 秒）…');
          var text = c._ctx || c.context || '';
          if (!text.trim()) { fail.push(caseNo(c) + '（沒有內容）'); done++; return; }
          return aiSend({ type: 'summary', text: text, max: SUM_MAX, name: caseNo(c) }, 180000).then(function (d) {
            var t = String(d.text || '').replace(/\s+/g, '').trim();
            if (t.length > SUM_MAX) t = summarizeCut(t);
            aiStore[c.uuid] = { s: t, src: srcKey(c), m: d.model, at: Date.now() };
            aiSave(); done++;
            refreshAI(c);
          }, function (e) { fail.push(caseNo(c) + '（' + e.message + '）'); done++; });
        });
      }, Promise.resolve());
    }).then(function () {
      setBusy(false);
      if (fail.length === todo.length) throw new Error('AI 摘要全部失敗：' + fail.join('、'));
      say('AI 摘要完成 ' + (todo.length - fail.length) + ' 件' + (fail.length ? '，失敗 ' + fail.length + ' 件：' + fail.join('、') : '') +
        '。AI 可能寫錯，請在右邊預覽對照原文，可直接修改。');
    }, function (e) { setBusy(false); throw e; });
  }
  function askFallback(reason, list, go) {
    msg.innerHTML = '';
    msg.appendChild(el('span', { 'class': 'err', text: reason + '　有 ' + list.length + ' 件沒有 AI 摘要：' }));
    msg.appendChild(el('button', { 'class': 'b l', text: '這幾件摘要欄留白，繼續匯出', onclick: function () { go(); } }));
    msg.appendChild(el('button', { 'class': 'b l', text: '改用簡易摘要（截取原文）', onclick: function () { list.forEach(function (c) { c._sumRule = 1; }); go(); } }));
  }
  function paintSnip(box, c) {
    var a = aiText(c);
    box.innerHTML = '';
    if (a != null) { box.appendChild(el('span', { 'class': 'ai', text: 'AI' })); box.appendChild(document.createTextNode(a)); }
    else box.textContent = summarize(c.context || '');
  }
  function refreshAI(c) {
    var tr = rowOf[c.uuid];
    if (tr) paintSnip(tr._snip, c);
    if (active === c) { var old = pv.querySelector('.aibox'); if (old) old.replaceWith(aiBox(c)); }
  }
  function aiBox(c) {
    var a = aiStore[c.uuid] && aiText(c) != null ? aiStore[c.uuid] : null;
    var box = el('div', { 'class': 'aibox' }, [el('b', { text: 'AI 摘要' }), el('span', { 'class': 'hint', text: a ? '　' + (a.edited ? '已手動修改' : '本機 ' + (a.m || 'AI') + ' 產生') + '，匯出清單時使用' : '　尚未產生' })]);
    if (a) {
      var ta = el('textarea');
      ta.value = a.s;
      ta.addEventListener('input', function () { a.s = ta.value.replace(/\s+/g, ' ').trim(); a.edited = 1; aiSave(); var tr = rowOf[c.uuid]; if (tr) paintSnip(tr._snip, c); cnt.textContent = a.s.length + ' 字'; });
      ta.addEventListener('keydown', function (e) { e.stopPropagation(); });
      var cnt = el('span', { 'class': 'hint', text: a.s.length + ' 字' });
      box.appendChild(ta);
      box.appendChild(el('div', { 'class': 'row' }, [cnt, el('button', { 'class': 'b l', text: '重新產生', onclick: function () { genAI([c], true).catch(function (e) { say(e.message, true); }); } }),
        el('span', { 'class': 'hint', text: 'AI 可能寫錯，請對照下方原文。' })]));
    } else {
      box.appendChild(el('div', { 'class': 'row' }, [el('button', { 'class': 'b p', text: '產生這件的 AI 摘要', onclick: function () { genAI([c], true).catch(function (e) { say(e.message, true); }); } })]));
    }
    return box;
  }
  function summarizeCut(t) {
    var head = t.slice(0, SUM_MAX - 1), cut = Math.max(head.lastIndexOf('。'), head.lastIndexOf('；'));
    if (cut >= 60) return t.slice(0, cut + 1);
    cut = Math.max(head.lastIndexOf('，'), head.lastIndexOf('、'));
    return (cut >= 70 ? t.slice(0, cut) : head) + '…';
  }

  function fetchDetails(list) {
    var todo = list.filter(function (c) { return !c._full; });
    return pool(todo, 3, loadDetail, function (d, n) { say('讀取案件內容與學校回覆 ' + d + '／' + n + '…'); }).then(function (res) {
      var bad = res.filter(function (r) { return !r.ok; });
      if (bad.length && bad.length === res.length) throw bad[0].e;
    });
  }
  function copyText(text, html) {
    if (html && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      return navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' })
      })]).catch(function () { return fallbackCopy(text, html); });
    }
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(function () { return fallbackCopy(text, html); });
    return fallbackCopy(text, html);
  }
  function fallbackCopy(text, html) {
    return new Promise(function (res, rej) {
      var h = function (e) { e.preventDefault(); e.clipboardData.setData('text/plain', text); if (html) e.clipboardData.setData('text/html', html); };
      document.addEventListener('copy', h);
      var ok = document.execCommand('copy');
      document.removeEventListener('copy', h);
      ok ? res() : rej(new Error('瀏覽器不允許複製'));
    });
  }

  /* ---------- 批次下載 PDF ---------- */
  function exportPdfZip() {
    var list = selected();
    if (!list.length) return;
    var withAtt = fAtt.checked;
    setBusy(true);
    var used = {}, nAtt = 0, attFail = [];
    function uniqName(n) { var b = n, k = 2, dot = n.lastIndexOf('.'); while (used[n]) n = dot > 0 ? b.slice(0, dot) + '_' + (k++) + b.slice(dot) : b + '_' + (k++); used[n] = 1; return n; }
    pool(list, 2, function (c) {
      var pdf = apiPdf(c).catch(function () { return apiPdf(c); }); // 失敗自動再試一次
      if (!withAtt) return pdf.then(function (d) { return { pdf: d, atts: [] }; });
      return pdf.then(function (d) {
        // 附件清單：陳情附件在案件資料裡，學校回覆附件在回覆資料裡
        return loadDetail(c).catch(function () {}).then(function () {
          var atts = parseFiles(c.case_files).map(function (f) { return { f: f, kind: '陳情附件' }; });
          (c._replies || []).forEach(function (r) { parseFiles(r.reply_files).forEach(function (f) { atts.push({ f: f, kind: '回覆附件' }); }); });
          return atts.reduce(function (p, a) {
            return p.then(function (got) {
              return apiAttach(a.f.file_uuid).catch(function () { return apiAttach(a.f.file_uuid); }).then(function (data) {
                got.push({ kind: a.kind, name: a.f.file_name, data: data }); return got;
              }, function (e) { attFail.push(caseNo(c) + ' ' + a.f.file_name + '（' + e.message + '）'); return got; });
            });
          }, Promise.resolve([])).then(function (got) { return { pdf: d, atts: got }; });
        });
      });
    }, function (d, n) { say('下載 ' + d + '／' + n + ' 件' + (withAtt ? '（PDF＋附件）' : ' PDF') + '…（每件約 1～3 秒，附件多會久一點）'); }).then(function (res) {
      var files = [], fail = [], okN = 0;
      res.forEach(function (r, i) {
        var c = list[i];
        if (!r.ok) { fail.push(caseNo(c) + '（' + r.e.message + '）'); return; }
        okN++;
        var base = safeName(caseNo(c) + '_' + (c.case_name || ''));
        // 不分資料夾，用檔名辨識：主檔＝案件編號_主旨.pdf；附件＝主檔名-陳情附件／-回覆附件.副檔名（多個就加 1、2…）
        var main = uniqName(base + '.pdf');
        files.push({ name: main, data: r.v.pdf });
        var stem = main.slice(0, -4), atts = r.v.atts;
        // 陳情附件、回覆附件分開標示、各自編號（只有一個就不加數字）
        ['陳情附件', '回覆附件'].forEach(function (kind) {
          var group = atts.filter(function (a) { return a.kind === kind; });
          group.forEach(function (a, k) {
            var m = /\.([A-Za-z0-9]{1,5})$/.exec(a.name || ''), ext = m ? '.' + m[1].toLowerCase() : '';
            files.push({ name: uniqName(stem + '-' + kind + (group.length > 1 ? (k + 1) : '') + ext), data: a.data });
            nAtt++;
          });
        });
      });
      if (!okN) { say('全部失敗：' + fail.join('、'), true); return; }
      var zip = makeZip(files), zname = '陳情案件PDF_' + stamp() + '_' + okN + '件.zip';
      download(zip, zname);
      msg.innerHTML = '';
      msg.appendChild(document.createTextNode('已打包 ' + okN + ' 件 PDF' + (withAtt ? '＋附件 ' + nAtt + ' 個（檔名後面標「-陳情附件」「-回覆附件」）' : '') +
        '，共 ' + (zip.size / 1048576).toFixed(1) + ' MB（' + zname + '）。沒看到下載的話按這裡：'));
      msg.appendChild(el('button', { 'class': 'b l', text: '再下載一次', onclick: function () { download(zip, zname); } }));
      if (fail.length) msg.appendChild(el('div', { 'class': 'err', text: '以下 ' + fail.length + ' 件失敗：' + fail.join('、') }));
      if (attFail.length) msg.appendChild(el('div', { 'class': 'err', text: '以下 ' + attFail.length + ' 個附件下載失敗（其餘已打包）：' + attFail.join('、') }));
    }).catch(function (err) { say('下載失敗：' + err.message, true); }).then(function () { setBusy(false); });
  }

  /* ---------- 彙整成一份 ---------- */
  function exportCombined() {
    var list = selected();
    if (!list.length) return;
    var win = window.open('', '_blank'); // 一定要在點擊當下開，否則會被擋彈出視窗
    if (!win) { say('瀏覽器擋了新視窗：請允許此網站的彈出式視窗後再按一次。', true); return; }
    win.document.write('<meta charset="utf-8"><title>彙整中…</title><p style="font:16px sans-serif;padding:30px">讀取 ' + list.length + ' 件案件內容中，請稍候…</p>');
    setBusy(true);
    fetchDetails(list).catch(function () {}).then(function () {
      var html = buildReport(list);
      win.document.open(); win.document.write(html); win.document.close();
      var fail = list.filter(function (c) { return !c._full; }).length;
      say('彙整完成，已在新分頁開啟（' + list.length + ' 件' + (fail ? '，其中 ' + fail + ' 件讀取失敗' : '') + '）。在新分頁按「列印／存成 PDF」。');
    }).catch(function (err) { say('彙整失敗：' + err.message, true); }).then(function () { setBusy(false); });
  }

  function buildReport(list) {
    var title = '陳情案件彙整（' + list.length + ' 件）';
    var css = [
      'body{font-family:"標楷體","DFKai-SB","BiauKai","PingFang TC","Microsoft JhengHei",serif;color:#000;margin:0;background:#f2f2f2}',
      '.bar{position:sticky;top:0;background:#1f2d3a;color:#fff;padding:10px 20px;font:14px sans-serif;display:flex;gap:16px;align-items:center;z-index:5}',
      '.bar button{font:inherit;padding:6px 14px;border:0;border-radius:6px;background:#2b7bb9;color:#fff;cursor:pointer}',
      '.page{background:#fff;width:210mm;margin:12px auto;padding:16mm 16mm;box-shadow:0 1px 4px rgba(0,0,0,.2)}',
      'h1{font-size:20pt;text-align:center;margin:0 0 4mm}.sub{text-align:center;font-size:11pt;color:#444;margin-bottom:6mm}',
      'table{border-collapse:collapse;width:100%;font-size:11.5pt}',
      'td,th{border:1px solid #555;padding:4px 6px;vertical-align:top}th{background:#eee;font-weight:bold}',
      '.meta th{width:24mm;text-align:left;white-space:nowrap}',
      'h2{font-size:15pt;margin:0 0 3mm;border-bottom:2px solid #000;padding-bottom:2mm}',
      'h3{font-size:12.5pt;margin:5mm 0 2mm;padding-left:2mm;border-left:4px solid #555}',
      '.body{font-size:12pt;line-height:1.7}.body p{margin:0 0 2mm}',
      '.body img{max-width:100%}',
      '.case + .case{margin-top:0}',
      '.err{color:#c0392b}',
      '@media print{body{background:#fff}.bar{display:none}.page{box-shadow:none;margin:0;width:auto;padding:0}' +
      '.case{page-break-before:always}.flow .case{page-break-before:auto;margin-top:10mm}@page{size:A4;margin:15mm}}'
    ].join('\n');
    var idx = '<table><tr><th style="width:8mm">#</th><th>案件編號</th><th>建立日期</th><th>案件主旨</th><th>案件類別</th><th>狀態</th></tr>' +
      list.map(function (c, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + esc(caseNo(c)) + '</td><td>' + esc(created(c)) + '</td><td>' + esc(c.case_name) + '</td><td>' + esc(c.pt_lib_str) + '</td><td>' + esc(statusStr(c)) + '</td></tr>';
      }).join('') + '</table>';
    var cases = list.map(function (c, i) {
      var ok = !!c._full, full = c._full || {}, replies = c._replies || [];
      var files = [];
      try { files = (typeof full.case_files === 'string' ? JSON.parse(full.case_files) : full.case_files) || []; } catch (e) {}
      var meta = [
        ['案件編號', caseNo(c)], ['建立日期', created(c)], ['案件主旨', c.case_name], ['案件類別', c.pt_lib_str],
        ['承辦科室', (c.submit_dept || '') + '　' + (c.submit_tea || '')], ['截止時間', ymdhm(c.edate) + (c.is_expired === '1' ? '（已超時）' : '')],
        ['狀態', statusStr(c)]
      ];
      var body = ok ? (full.detail ? cleanHTML(full.detail) : esc(full.context || c.context || '').replace(/\n/g, '<br>')) : '<p class="err">（讀取失敗，以下為清單裡的摘要）</p>' + esc(c.context || '');
      var rep = replies.length ? replies.map(function (x) {
        return '<p style="font-size:11pt;color:#333">回覆人：' + esc(x.reply_name) + '　回覆時間：' + esc(ymdhm(x.reply_time)) + '</p>' +
          '<div class="body">' + (x.detail ? cleanHTML(x.detail) : esc(x.reply_context).replace(/\n/g, '<br>')) + '</div>';
      }).join('<hr>') : '<p style="color:#666">（尚無學校回覆）</p>';
      return '<div class="page case"><h2>' + (i + 1) + '. ' + esc(c.case_name) + '</h2>' +
        '<table class="meta">' + meta.map(function (m) { return '<tr><th>' + m[0] + '</th><td>' + esc(m[1]) + '</td></tr>'; }).join('') +
        (files.length ? '<tr><th>案件附件</th><td>' + files.map(function (f) { return esc(f.file_name); }).join('、') + '</td></tr>' : '') + '</table>' +
        '<h3>案件內容</h3><div class="body">' + body + '</div>' +
        '<h3>學校回覆</h3>' + rep + '</div>';
    }).join('');
    return '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + '</title><style>' + css + '</style></head><body>' +
      '<div class="bar"><b>' + esc(title) + '</b><label><input type="checkbox" id="flow"> 案件之間不換頁（較省紙）</label>' +
      '<button onclick="window.print()">列印／存成 PDF</button><span style="opacity:.7">存 PDF：列印視窗的「目的地」選「另存為 PDF」</span></div>' +
      '<div id="all"><div class="page"><h1>陳情案件彙整</h1><div class="sub">共 ' + list.length + ' 件　製表日期：' + today().replace(/-/g, '/') + '</div>' + idx + '</div>' + cases + '</div>' +
      '<script>document.getElementById("flow").onchange=function(){document.getElementById("all").className=this.checked?"flow":""}<\/script>' +
      '</body></html>';
  }

  load();
})();

}).call(W, W); } },
{ id: "__clubDumpPanel", name: "選社結果匯出", icon: "🎯", hint: "先進入線上選社 → 學生選社結果", panel: "__clubDumpPanel", site: "esa", auto: false, run: function () { (function (window) {
(function () {
  'use strict';
  if (window.__clubDumpRunning) { alert('已經在執行中了，請看畫面上的面板。'); return; }
  window.__clubDumpRunning = true;

  var HEADERS = ['社團', '狀態', '選社順序', '班級', '座號', '姓名', '選社時間'];
  // ALLOW_WRITE=false 時（發給同仁的版本）不會有「寫入試算表」按鈕
  var ALLOW_WRITE = false;
  // 寫入用的 Apps Script 網址（校內限定，會用你的學校帳號身分執行）
  var GAS_URL = '';
  var rows = [];       // 全部學生資料
  var clubStats = [];  // 每個社團抓到幾筆
  var stopped = false;

  /* ---------- 小工具 ---------- */
  function txt(el) {
    if (!el) return '';
    return (el.textContent || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // 抓一頁回來，自動判斷是 UTF-8 還是 Big5（這個系統兩種都有）
  // 判斷順序：HTTP 標頭 → 網頁裡的 meta → 都沒有就先試 UTF-8，出現亂碼符號再改用 Big5
  function fetchDoc(url) {
    var ct = '';
    return fetch(url, { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      ct = res.headers.get('content-type') || '';
      return res.arrayBuffer();
    }).then(function (buf) {
      function norm(c) {
        c = (c || '').toLowerCase();
        if (c === 'big5-hkscs' || c === 'cp950' || c === 'ms950' || c === 'big-5') c = 'big5';
        return c;
      }
      function dec(cs) {
        try { return new TextDecoder(cs).decode(buf); }
        catch (e) { return new TextDecoder('utf-8').decode(buf); }
      }
      var charset = '';
      var m = ct.match(/charset\s*=\s*["']?\s*([\w-]+)/i);
      if (m) charset = norm(m[1]);
      if (!charset) {
        var head = new TextDecoder('windows-1252').decode(buf.slice(0, 4096));
        var m2 = head.match(/charset\s*=\s*["']?\s*([\w-]+)/i);
        if (m2) charset = norm(m2[1]);
      }
      var text;
      if (charset) {
        text = dec(charset);
      } else {
        text = dec('utf-8');
        // 沒有任何宣告時的保險：UTF-8 解出一堆「�」就代表其實是 Big5
        if ((text.match(/\uFFFD/g) || []).length > 3) text = dec('big5');
      }
      return new DOMParser().parseFromString(text, 'text/html');
    });
  }

  /* ---------- 從社團清單頁找出所有社團 ---------- */
  // 清單列長這樣：<tr onclick="location.href='viewonline1-detail.jsp?clbopnid=721&mod=1'">
  function parseClubList(doc) {
    var out = [];
    var trs = doc.querySelectorAll('tr[onclick]');
    for (var i = 0; i < trs.length; i++) {
      var oc = trs[i].getAttribute('onclick') || '';
      var m = oc.match(/viewonline1-detail\.jsp\?clbopnid=(\d+)/);
      if (!m) continue;
      var cells = trs[i].cells;
      if (cells.length < 3) continue;
      // 社團名稱那格裡面還有灰色的指導老師，要先拿掉
      var c = cells[1].cloneNode(true);
      var grey = c.querySelector('font[color]');
      if (grey) grey.parentNode.removeChild(grey);
      var name = txt(c);
      if (!name) name = '(未命名 ' + m[1] + ')';
      out.push({ id: m[1], name: name, quota: txt(cells[2]), no: txt(cells[0]) });
    }
    return out;
  }

  /* ---------- 從社團明細頁抓出學生 ---------- */
  function parseDetail(doc, clubName) {
    var trs = doc.querySelectorAll('tr');
    var headerRow = null, idx = null;

    // 先找標題列（含「選社時間」那一列），再依標題文字對出欄位位置，
    // 這樣萬一某些社團欄位數不同也不會抓錯欄。
    for (var i = 0; i < trs.length && !headerRow; i++) {
      var cs = trs[i].cells;
      if (!cs || cs.length < 5) continue;
      var texts = [];
      for (var j = 0; j < cs.length; j++) texts.push(txt(cs[j]));
      if (texts.indexOf('選社時間') < 0 || texts.indexOf('座號') < 0) continue;
      headerRow = trs[i];
      idx = {};
      for (var k = 0; k < texts.length; k++) {
        if (texts[k]) idx[texts[k]] = k;
      }
    }
    if (!headerRow) return null; // 沒有名單表格

    var want = ['狀態', '選社順序', '班級', '座號', '姓名', '選社時間'];
    var n = headerRow.cells.length;
    var out = [];
    for (var r = 0; r < trs.length; r++) {
      var row = trs[r];
      if (row === headerRow) continue;
      if (!row.cells || row.cells.length !== n) continue;
      var first = txt(row.cells[0]);
      if (!/^\d+$/.test(first)) continue;   // 第一欄是序號才算資料列
      var rec = [clubName];
      for (var w = 0; w < want.length; w++) {
        var pos = idx[want[w]];
        var v = (pos == null || !row.cells[pos]) ? '' : txt(row.cells[pos]);
        if (v === '------') v = '';         // 指定入社的沒有選社時間
        rec.push(v);
      }
      out.push(rec);
    }
    return out;
  }

  /* ---------- 畫面 ---------- */
  var panel = document.createElement('div');
  panel.id = '__clubDumpPanel';
  panel.style.cssText = 'position:fixed;right:16px;top:16px;width:460px;max-height:88vh;z-index:2147483647;' +
    'background:#fff;border:2px solid #2b6cb0;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);' +
    'font-family:-apple-system,"PingFang TC",sans-serif;font-size:13px;color:#222;display:flex;flex-direction:column;overflow:hidden';
  panel.innerHTML =
    '<div style="background:#2b6cb0;color:#fff;padding:9px 12px;font-weight:bold;display:flex;align-items:center">' +
      '<span style="flex:1">選社結果匯出</span>' +
      '<span id="__cdClose" style="cursor:pointer;padding:0 6px;font-size:16px">×</span>' +
    '</div>' +
    '<div style="padding:12px;overflow:auto">' +
      '<div id="__cdStatus" style="font-weight:bold;margin-bottom:6px">準備中…</div>' +
      '<div style="background:#e2e8f0;border-radius:6px;height:12px;overflow:hidden;margin-bottom:10px">' +
        '<div id="__cdBar" style="background:#38a169;height:100%;width:0%;transition:width .2s"></div></div>' +
      '<div id="__cdBtns" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">' +
        (ALLOW_WRITE ? '<button id="__cdSend" style="padding:7px 14px;cursor:pointer;background:#2b6cb0;color:#fff;border:0;border-radius:5px;font-weight:bold" disabled>寫入 Google 試算表</button>' : '') +
        '<button id="__cdCopy" style="padding:7px 12px;cursor:pointer" disabled>複製</button>' +
        '<button id="__cdCsv" style="padding:7px 12px;cursor:pointer" disabled>下載 CSV</button>' +
        '<button id="__cdStop" style="padding:7px 12px;cursor:pointer">停止</button>' +
      '</div>' +
      '<div id="__cdLog" style="font-family:monospace;font-size:11px;white-space:pre-wrap;background:#f7fafc;' +
        'border:1px solid #e2e8f0;border-radius:6px;padding:8px;max-height:38vh;overflow:auto"></div>' +
    '</div>';
  (document.body || document.documentElement).appendChild(panel);

  var $ = function (id) { return document.getElementById(id); };
  var elStatus = $('__cdStatus'), elBar = $('__cdBar'), elLog = $('__cdLog');
  function log(s) { elLog.textContent += s + '\n'; elLog.scrollTop = elLog.scrollHeight; }
  function status(s) { elStatus.textContent = s; }

  $('__cdClose').onclick = function () { stopped = true; window.__clubDumpRunning = false; panel.remove(); };
  $('__cdStop').onclick = function () { stopped = true; log('※ 已要求停止…'); };

  /* ---------- 輸出 ---------- */
  function toTSV() {
    // 座號「08」直接貼進試算表會被當成數字變成 8，前面加一撇讓它保持文字
    var si = HEADERS.indexOf('座號');
    var lines = [HEADERS.join('\t')];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i].slice();
      if (/^0\d+$/.test(r[si])) r[si] = "'" + r[si];
      lines.push(r.join('\t'));
    }
    return lines.join('\n');
  }
  function toCSV() {
    function q(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var lines = [HEADERS.map(q).join(',')];
    for (var i = 0; i < rows.length; i++) lines.push(rows[i].map(q).join(','));
    return '﻿' + lines.join('\r\n');   // BOM：Excel 開才不會亂碼
  }

  $('__cdCopy').onclick = function () {
    var ta = document.createElement('textarea');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    ta.value = toTSV();
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    this.textContent = ok ? '已複製 ✓ 去試算表按 Cmd+V' : '複製失敗，請用下載 CSV';
  };
  $('__cdCsv').onclick = function () {
    var blob = new Blob([toCSV()], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    var d = new Date();
    var p = function (x) { return ('0' + x).slice(-2); };
    a.download = '選社結果_' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  };

  // 寫入試算表：用表單送到新分頁。
  // 這樣請求會帶著你在瀏覽器裡的學校帳號身分，不會被跨網域規則擋掉，
  // 而且送完會直接在新分頁看到「已寫入幾筆」。
  if (ALLOW_WRITE) $('__cdSend').onclick = function () {
    var f = document.createElement('form');
    f.method = 'POST';
    f.action = GAS_URL;
    f.target = '_blank';
    f.style.display = 'none';
    var inp = document.createElement('input');   // 用 createElement，不用 innerHTML
    inp.type = 'hidden';
    inp.name = 'payload';
    inp.value = JSON.stringify({ mode: 'replace', headers: HEADERS, rows: rows });
    f.appendChild(inp);
    document.body.appendChild(f);
    f.submit();
    setTimeout(function () { f.parentNode && f.parentNode.removeChild(f); }, 3000);
    log('※ 已送出 ' + rows.length + ' 筆到試算表，請看新開的分頁。');
    this.textContent = '已送出（看新分頁）';
  };

  /* ---------- 查學生：直接查已抓回來的資料，不用再連線 ---------- */

  // 「二年十八班」→ 218，用來把班級排成正常順序
  function classKey(name) {
    var cn = '零一二三四五六七八九';
    function num(s) {
      if (!s) return 0;
      var v;
      if (s.indexOf('十') >= 0) {
        var p = s.split('十');
        v = (p[0] ? cn.indexOf(p[0]) : 1) * 10 + (p[1] ? cn.indexOf(p[1]) : 0);
      } else {
        v = cn.indexOf(s);
      }
      return v < 0 ? 0 : v;
    }
    var m = String(name).match(/^(.+?)年(.+?)班$/);
    return m ? num(m[1]) * 100 + num(m[2]) : 9999;
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function buildQuery() {
    var wrap = document.createElement('div');
    wrap.style.cssText = 'border-top:2px solid #e2e8f0;margin-top:12px;padding-top:10px';

    var title = document.createElement('div');
    title.textContent = '查學生的選社狀況';
    title.style.cssText = 'font-weight:bold;margin-bottom:6px';

    // 模糊搜尋：姓名、班級、座號、班級代號都能打，空白分隔可以多條件
    var box = document.createElement('input');
    box.type = 'text';
    box.placeholder = '搜尋：姓名 / 班級 / 座號（例：陳湘、一年五班、105 30）';
    box.style.cssText = 'width:100%;box-sizing:border-box;padding:6px;font-size:13px;margin-bottom:6px';

    var line = document.createElement('div');
    line.style.cssText = 'display:flex;gap:6px;margin-bottom:8px';
    var selC = document.createElement('select');
    var selS = document.createElement('select');
    selC.style.cssText = 'width:40%;padding:5px;font-size:13px';
    selS.style.cssText = 'flex:1;padding:5px;font-size:13px';
    line.appendChild(selC); line.appendChild(selS);

    var listBox = document.createElement('div');
    listBox.style.cssText = 'display:none;max-height:150px;overflow:auto;border:1px solid #e2e8f0;' +
      'border-radius:6px;margin-bottom:8px;font-size:12px';

    var res = document.createElement('div');
    res.style.cssText = 'font-size:12px;background:#f7fafc;border:1px solid #e2e8f0;border-radius:6px;padding:8px;min-height:40px';
    res.textContent = '打字搜尋，或用下面的選單選班級。';

    wrap.appendChild(title); wrap.appendChild(box); wrap.appendChild(line);
    wrap.appendChild(listBox); wrap.appendChild(res);
    elLog.parentNode.insertBefore(wrap, elLog);

    /* ---- 建學生索引（一個學生一筆，含可搜尋字串）---- */
    var students = [], byKey = {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var key = r[3] + '|' + r[4] + '|' + r[5];
      if (!byKey[key]) {
        var code = String(classKey(r[3]));          // 一年五班 → 105、二年十八班 → 218
        byKey[key] = {
          cls: r[3], seat: r[4], name: r[5], code: code, n: 0,
          // 可搜尋字串：班名、座號、姓名、班級代號、代號+座號 都塞進去
          hay: (r[3] + ' ' + r[4] + ' ' + r[5] + ' ' + code + ' ' + code + r[4]).toLowerCase()
        };
        students.push(byKey[key]);
      }
      byKey[key].n++;
    }
    students.sort(function (a, b) {
      return classKey(a.cls) - classKey(b.cls) ||
             (parseInt(a.seat, 10) || 0) - (parseInt(b.seat, 10) || 0);
    });

    /* ---- 顯示一位學生的志願表 ---- */
    function renderStudent(st) {
      var mine = [];
      for (var i = 0; i < rows.length; i++) {
        if (rows[i][3] === st.cls && rows[i][4] === st.seat && rows[i][5] === st.name) mine.push(rows[i]);
      }
      mine.sort(function (a, b) {
        var oa = a[1] === '指定' ? -1 : (parseInt(a[2], 10) || 999);
        var ob = b[1] === '指定' ? -1 : (parseInt(b[2], 10) || 999);
        return oa - ob;
      });
      var assigned = 0, wishes = 0;
      for (var m = 0; m < mine.length; m++) { if (mine[m][1] === '指定') assigned++; else wishes++; }

      var h = '<div style="font-weight:bold;margin-bottom:6px">' +
              esc(st.cls) + '　' + esc(st.seat) + '　' + esc(st.name) + '</div>';
      h += '<div style="margin-bottom:6px;color:#4a5568">填了 ' + wishes + ' 個志願' +
           (assigned ? '，另有 ' + assigned + ' 筆指定入社' : '') + '</div>';
      h += '<table style="width:100%;border-collapse:collapse;font-size:12px">' +
           '<tr style="background:#FFEAC4"><th style="border:1px solid #cbd5e0;padding:3px">順序</th>' +
           '<th style="border:1px solid #cbd5e0;padding:3px">社團</th>' +
           '<th style="border:1px solid #cbd5e0;padding:3px">選社時間</th></tr>';
      for (var r2 = 0; r2 < mine.length; r2++) {
        var isFixed = mine[r2][1] === '指定';
        h += '<tr' + (isFixed ? ' style="background:#fefcbf"' : '') + '>' +
             '<td style="border:1px solid #cbd5e0;padding:3px;text-align:center">' +
               (isFixed ? '指定' : esc(mine[r2][2])) + '</td>' +
             '<td style="border:1px solid #cbd5e0;padding:3px">' + esc(mine[r2][0]) + '</td>' +
             '<td style="border:1px solid #cbd5e0;padding:3px;text-align:center">' + esc(mine[r2][6] || '—') + '</td>' +
             '</tr>';
      }
      res.innerHTML = h + '</table>';
    }

    /* ---- 下拉選單 ---- */
    function fillStudents(cls) {
      selS.innerHTML = '';
      selS.appendChild(new Option('選學生…', ''));
      if (!cls) { selS.disabled = true; return 0; }
      var n = 0;
      for (var i = 0; i < students.length; i++) {
        if (students[i].cls !== cls) continue;
        selS.appendChild(new Option(students[i].seat + '　' + students[i].name,
                                    students[i].cls + '|' + students[i].seat + '|' + students[i].name));
        n++;
      }
      selS.disabled = false;
      return n;
    }

    var classes = [], seenC = {};
    for (var c = 0; c < students.length; c++) {
      if (!seenC[students[c].cls]) { seenC[students[c].cls] = 1; classes.push(students[c].cls); }
    }
    selC.appendChild(new Option('選班級…', ''));
    for (var k = 0; k < classes.length; k++) selC.appendChild(new Option(classes[k], classes[k]));
    fillStudents('');

    selC.onchange = function () {
      var n = fillStudents(selC.value);
      res.textContent = selC.value ? ('這個班有 ' + n + ' 位學生有選社紀錄，請選學生。') : '請選班級。';
    };
    selS.onchange = function () {
      if (!selS.value) { res.textContent = '請選學生。'; return; }
      renderStudent(byKey[selS.value]);
    };

    /* ---- 模糊搜尋 ---- */
    function pick(st) {
      listBox.style.display = 'none';
      box.value = '';
      selC.value = st.cls; fillStudents(st.cls);
      selS.value = st.cls + '|' + st.seat + '|' + st.name;
      renderStudent(st);
    }

    box.oninput = function () {
      var q = box.value.trim().toLowerCase();
      if (!q) { listBox.style.display = 'none'; return; }
      var terms = q.split(/\s+/);
      var hit = [];
      for (var i = 0; i < students.length && hit.length < 60; i++) {
        var ok = true;
        for (var t = 0; t < terms.length; t++) {
          if (students[i].hay.indexOf(terms[t]) < 0) { ok = false; break; }
        }
        if (ok) hit.push(students[i]);
      }
      listBox.innerHTML = '';
      listBox.style.display = 'block';
      if (!hit.length) {
        var none = document.createElement('div');
        none.style.cssText = 'padding:8px;color:#718096';
        none.textContent = '找不到符合的學生（只會找有選社紀錄的人）';
        listBox.appendChild(none);
        return;
      }
      for (var h2 = 0; h2 < hit.length; h2++) {
        (function (st) {
          var row = document.createElement('div');
          row.style.cssText = 'padding:5px 8px;border-bottom:1px solid #edf2f7;cursor:pointer;display:flex;gap:8px';
          row.onmouseover = function () { row.style.background = '#ebf8ff'; };
          row.onmouseout = function () { row.style.background = ''; };
          row.onclick = function () { pick(st); };
          var a = document.createElement('span');
          a.style.cssText = 'flex:1';
          a.textContent = st.cls + '　' + st.seat + '　' + st.name;
          var b = document.createElement('span');
          b.style.cssText = 'color:#718096';
          b.textContent = st.n + ' 筆';
          row.appendChild(a); row.appendChild(b);
          listBox.appendChild(row);
        })(hit[h2]);
      }
      // 只剩一個人就直接顯示，不用再點
      if (hit.length === 1) renderStudent(hit[0]);
    };
  }

  /* ---------- 主流程 ---------- */
  function findClubBase() {
    // 先看畫面上哪個 frame 已經開著社團頁，沿用它的網址；找不到就用預設路徑
    var wins = [];
    (function walk(w, d) {
      if (d > 4) return;
      wins.push(w);
      var fr;
      try { fr = w.document.querySelectorAll('iframe,frame'); } catch (e) { return; }
      for (var i = 0; i < fr.length; i++) {
        try { if (fr[i].contentWindow) walk(fr[i].contentWindow, d + 1); } catch (e) {}
      }
    })(window.top, 0);
    for (var i = 0; i < wins.length; i++) {
      var href = '';
      try { href = wins[i].location.href; } catch (e) { continue; }
      if (href.indexOf('/jsp/club/') >= 0) return href.replace(/\/[^\/]*$/, '/');
    }
    return location.origin + '/jsp/club/';
  }

  (function run() {
    var base = findClubBase();
    log('資料來源：' + base);
    status('讀取社團清單…');

    fetchDoc(base + 'viewonline1.jsp?clbopnid=0&top=yes').then(function (doc) {
      var clubs = parseClubList(doc);
      if (!clubs.length) throw new Error('清單頁沒抓到社團，請先切到「線上選社 → 學生選社結果」再從「⚡ 強化包」開一次');
      log('共 ' + clubs.length + ' 個社團\n');

      var i = 0;
      (function step() {
        if (stopped || i >= clubs.length) return finish(clubs);
        var club = clubs[i];
        status('(' + (i + 1) + '/' + clubs.length + ') ' + club.name);
        elBar.style.width = Math.round(i / clubs.length * 100) + '%';

        fetchDoc(base + 'viewonline1-detail.jsp?clbopnid=' + club.id + '&mod=1').then(function (d2) {
          var got = parseDetail(d2, club.name);
          if (got === null) {
            log('⚠ ' + club.name + '：找不到名單表格');
            clubStats.push({ name: club.name, n: 0, warn: true });
          } else {
            for (var k = 0; k < got.length; k++) rows.push(got[k]);
            log('✓ ' + club.name + '　' + got.length + ' 人　(系統顯示 ' + club.quota + ')');
            clubStats.push({ name: club.name, n: got.length, quota: club.quota });
          }
        }).catch(function (e) {
          log('✗ ' + club.name + '：讀取失敗 ' + e.message);
          clubStats.push({ name: club.name, n: 0, warn: true });
        }).then(function () {
          i++;
          setTimeout(step, 120);   // 稍微間隔，不要打太快
        });
      })();
    }).catch(function (e) {
      status('失敗');
      log('✗ ' + e.message);
      window.__clubDumpRunning = false;
    });
  })();

  function finish(clubs) {
    elBar.style.width = '100%';
    var warn = clubStats.filter(function (c) { return c.warn; });
    status((stopped ? '已停止（' : '完成：') + clubs.length + ' 社 / ' + rows.length + ' 筆' + (stopped ? '）' : ''));
    log('\n===== 統計 =====');
    log('社團數：' + clubStats.length + '　學生資料：' + rows.length + ' 筆');
    if (warn.length) log('讀取有問題的社團：' + warn.map(function (c) { return c.name; }).join('、'));
    log(ALLOW_WRITE ? '現在可以按「寫入 Google 試算表」，或按「複製」自己貼。'
                    : '現在可以按「複製」，到 Google 試算表按 Cmd+V。');
    buildQuery();
    $('__cdCopy').disabled = false;
    $('__cdCsv').disabled = false;
    if (ALLOW_WRITE) $('__cdSend').disabled = false;
    $('__cdStop').disabled = true;
    window.__clubDumpRunning = false;
  }
})();

}).call(W, W); } },
{ id: "bulkDatePanel", name: "批次編輯商品", icon: "📦", hint: "e-school 商品清單頁；點一次之後會自動開", panel: "bulkDatePanel", site: "eschool", auto: true, run: function () { (function (window) {
(function () {
  'use strict';

  if (window.__bulkDateEditLoaded) return;
  window.__bulkDateEditLoaded = true;

  var TOP_ALERT = window.alert, TOP_CONFIRM = window.confirm;
  var LOGKEY = 'bulkDateEditLog_v5';

  var mode = 'settings';   // settings | items | compare | photos | retire | running
  var stopFlag = false;
  var status = '';
  var items = [];          // 逐項設定用
  var pendingOpts = null;  // 進入逐項設定時記下的共同設定
  var cmpStage = 'input';  // 比對流程：input | parsed | result
  var vendorText = '';
  var vendorItems = [];
  var vendorSkipped = [];
  var showSkipped = false;
  var showRaw = false;
  var suggestions = [];
  var photoResult = [];
  var sysShops = [], sysCats = [];
  var newOpts = { shelf: 'on', week: ['1', '2', '3', '4', '5'] };
  var missingAction = 'safe';   // safe = 走安全下架流程；now = 直接下架
  var cmpDates = { saleMode: 'keep', saleDate: '', stopMode: 'keep', stopDate: '' };
  var retireList = [];
  var retDates = { d1: '', d2: '' };
  var retChecked = false;
  var afterRunMode = 'settings';
  var afterRunHook = null;

  function getLog() { try { return JSON.parse(sessionStorage.getItem(LOGKEY)) || []; } catch (e) { return []; } }
  function addLog(line) {
    var l = getLog(); l.push(line);
    if (l.length > 400) l = l.slice(-400);
    sessionStorage.setItem(LOGKEY, JSON.stringify(l));
  }
  function clearLog() { sessionStorage.removeItem(LOGKEY); }

  // ---------- 找出真正放內容的那個 document ----------
  function allDocs() {
    var out = [];
    function walk(d, depth) {
      if (!d || depth > 5) return;
      out.push(d);
      var fr = d.querySelectorAll('iframe,frame');
      for (var i = 0; i < fr.length; i++) {
        try { var cd = fr[i].contentDocument; if (cd) walk(cd, depth + 1); } catch (e) { }
      }
    }
    try { walk(document, 0); } catch (e) { }
    return out;
  }

  function workDoc() {
    var docs = allDocs(), listDoc = null;
    for (var i = 0; i < docs.length; i++) {
      if (isEditDoc(docs[i])) return { doc: docs[i], type: 'edit' };
      if (!listDoc && isListDoc(docs[i])) listDoc = docs[i];
    }
    return listDoc ? { doc: listDoc, type: 'list' } : { doc: null, type: null };
  }

  function panelDoc() {
    if (document.body && document.body.tagName !== 'FRAMESET') return document;
    var docs = allDocs();
    for (var i = 0; i < docs.length; i++) {
      if (docs[i].body && docs[i].body.tagName !== 'FRAMESET' && (isListDoc(docs[i]) || isEditDoc(docs[i]))) return docs[i];
    }
    for (var j = 0; j < docs.length; j++) {
      if (docs[j].body && docs[j].body.tagName !== 'FRAMESET') return docs[j];
    }
    return document;
  }

  // ---------- 通用小工具 ----------
  function txt(el) { return (el.textContent || '').replace(/\s+/g, ' ').trim(); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function inPanel(el) {
    try { return !!(el && el.closest && el.closest('#bulkDatePanel')); } catch (e) { return false; }
  }

  function leafMatching(D, re) {
    var nodes = D.querySelectorAll('td,th,span,label,div,b,strong,p,font');
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].children.length === 0 && !inPanel(nodes[i]) && re.test(txt(nodes[i]))) out.push(nodes[i]);
    }
    return out;
  }

  function nextInputAfter(D, el, selector) {
    var all = D.querySelectorAll('input');
    for (var i = 0; i < all.length; i++) {
      var inp = all[i];
      if (inPanel(inp)) continue;
      if (el.compareDocumentPosition(inp) & Node.DOCUMENT_POSITION_FOLLOWING) {
        if (inp.matches(selector)) return inp;
      }
    }
    return null;
  }

  function findFieldByLabel(D, re, selector) {
    var labels = leafMatching(D, re);
    for (var i = 0; i < labels.length; i++) {
      var inp = nextInputAfter(D, labels[i], selector);
      if (inp) return inp;
    }
    return null;
  }

  function findButton(D, label) {
    var cands = D.querySelectorAll('input[type=submit],input[type=button],button,a');
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (inPanel(c)) continue;
      var v = (c.getAttribute('value') || '') + ' ' + txt(c);
      if (v.replace(/[\s\u3000]/g, '').indexOf(label.replace(/[\s\u3000]/g, '')) >= 0) return c;
    }
    return null;
  }

  function findGrid(D) {
    var tables = D.querySelectorAll('table'), best = null;
    for (var i = 0; i < tables.length; i++) {
      if (inPanel(tables[i])) continue;
      var t = txt(tables[i]);
      if (t.indexOf('商品名稱') >= 0 && t.indexOf('上架狀態') >= 0) {
        if (!best || tables[i].textContent.length < best.textContent.length) best = tables[i];
      }
    }
    return best;
  }

  function isListDoc(D) { try { return !!findGrid(D); } catch (e) { return false; } }
  function isEditDoc(D) {
    try {
      return leafMatching(D, /^販售日期[：:]?$/).length > 0 && leafMatching(D, /^停售日期[：:]?$/).length > 0;
    } catch (e) { return false; }
  }

  function rowEditLink(tr) {
    var link = tr.querySelector('a[href*="btn_edit"],a[onclick*="btn_edit"],input[name*="btn_edit"],a[href*="__doPostBack"]');
    if (link) return link;
    var links = tr.querySelectorAll('a,input[type=image]');
    return links.length ? links[links.length - 1] : null;
  }

  function postbackTarget(el) {
    if (!el) return null;
    var s = (el.getAttribute('href') || '') + ' ' + (el.getAttribute('onclick') || '');
    var m = s.match(/__doPostBack\(\s*['"]([^'"]+)['"]/);
    return m ? m[1] : null;
  }

  function collectRows(D, onlyChecked) {
    var grid = findGrid(D);
    if (!grid) return [];
    var rows = grid.querySelectorAll('tr'), out = [];
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i];
      var cb = tr.querySelector('input[type=checkbox]');
      var cells = tr.querySelectorAll('td');
      if (!cb || cells.length < 5) continue;
      if (onlyChecked && !cb.checked) continue;
      var link = rowEditLink(tr);
      if (!link) continue;
      out.push({
        shop: txt(cells[1]),
        name: txt(cells[2]),
        cat: cells.length > 3 ? txt(cells[3]) : '',
        price: cells.length > 4 ? txt(cells[4]) : '',
        qty: cells.length > 5 ? txt(cells[5]) : '',
        shelf: cells.length > 6 ? txt(cells[6]) : '',
        target: postbackTarget(link),
        tr: tr
      });
    }
    return out;
  }

  function findRowIn(D, item) {
    var rows = collectRows(D, false);
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].shop === item.shop && rows[i].name === item.name) return rows[i];
    }
    for (var j = 0; j < rows.length; j++) {
      if (item.target && rows[j].target === item.target) return rows[j];
    }
    return null;
  }

  // ---------- 表單序列化與送出 ----------
  function serializeForm(form) {
    var pairs = [];
    var els = form.querySelectorAll('input,select,textarea');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var name = el.getAttribute('name');
      if (!name) continue;
      var t = (el.getAttribute('type') || el.tagName).toLowerCase();
      if (t === 'file' || t === 'submit' || t === 'button' || t === 'image' || t === 'reset') continue;
      if (t === 'checkbox' || t === 'radio') {
        if (!el.checked) continue;
        pairs.push([name, el.getAttribute('value') || 'on']);
        continue;
      }
      if (el.tagName === 'SELECT') {
        var opt = el.options[el.selectedIndex];
        if (!opt) {
          for (var k = 0; k < el.options.length; k++) {
            if (el.options[k].hasAttribute('selected')) { opt = el.options[k]; break; }
          }
          if (!opt) opt = el.options[0];
        }
        if (opt) pairs.push([name, opt.hasAttribute('value') ? opt.getAttribute('value') : opt.text]);
        continue;
      }
      pairs.push([name, el.value != null ? el.value : (el.getAttribute('value') || '')]);
    }
    return pairs;
  }

  function setPair(pairs, name, value) {
    for (var i = pairs.length - 1; i >= 0; i--) if (pairs[i][0] === name) pairs.splice(i, 1);
    if (value !== null) pairs.push([name, value]);
  }

  // 這套系統的 form action 帶了 %uXXXX 這種微軟舊式編碼，直接拿去送會 404，
  // 所以只要 action 指的是同一頁，就改用「目前這一頁的真實網址」。
  function resolveAction(D, baseUrl) {
    var f = D.forms[0];
    var a = f ? f.getAttribute('action') : null;
    if (!a) return baseUrl;
    var u, b;
    try { u = new URL(a, baseUrl); b = new URL(baseUrl); } catch (e) { return baseUrl; }
    if (u.pathname === b.pathname) return baseUrl;
    return u.href;
  }

  function formAction(D) { return resolveAction(D, D.URL || location.href); }

  // fileEntry: {name, file} 有值時一律用 multipart 送
  function post(url, pairs, multipart, fileEntry) {
    var opts = { method: 'POST', credentials: 'same-origin' };
    if (multipart || fileEntry) {
      var fd = new FormData();
      for (var i = 0; i < pairs.length; i++) fd.append(pairs[i][0], pairs[i][1]);
      if (fileEntry) fd.append(fileEntry.name, fileEntry.file, fileEntry.filename || fileEntry.file.name);
      opts.body = fd;
    } else {
      opts.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
      opts.body = pairs.map(function (p) {
        return encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1]);
      }).join('&');
    }
    return fetch(url, opts).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + '（送往 ' + url + '）');
      return r.text().then(function (t) { return { html: t, url: r.url || url }; });
    });
  }

  function parseDoc(html) { return new DOMParser().parseFromString(html, 'text/html'); }

  // 系統只收 jpg / gif / png / bmp（注意：不收 jpeg），所以送出時把副檔名正規化
  var ALLOWED_EXT = { jpg: 'jpg', jpeg: 'jpg', png: 'png', gif: 'gif', bmp: 'bmp' };
  function uploadFileName(file, asciiOnly) {
    var raw = (file && file.name) || 'photo.jpg';
    var m = raw.match(/\.([A-Za-z0-9]+)$/);
    var ext = m ? m[1].toLowerCase() : '';
    var good = ALLOWED_EXT[ext];
    if (!good && file && /^image\/(jpeg|jpg)$/.test(file.type || '')) good = 'jpg';
    if (!good && file && /^image\/png$/.test(file.type || '')) good = 'png';
    if (!good) return { err: '系統只接受 jpg／png／gif／bmp，這個檔案是 .' + (ext || '未知') };
    var base = raw.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '').trim();
    if (asciiOnly || !base) base = 'p' + Date.now() + Math.floor(Math.random() * 1000);
    return { name: base + '.' + good };
  }

  // 上傳被系統以「非規定的檔案」擋下時，改用純英數檔名再試一次
  function postWithPhoto(url, pairs, multipart, fileEntry) {
    return post(url, pairs, multipart, fileEntry).then(function (res) {
      if (!fileEntry) return res;
      if (res.html.indexOf('非規定') < 0 && res.html.indexOf('請勿上傳') < 0) return res;
      var alt = uploadFileName(fileEntry.file, true);
      if (alt.err) return res;
      return post(url, pairs, multipart, { name: fileEntry.name, file: fileEntry.file, filename: alt.name });
    });
  }

  function doPostback(D, baseUrl, target) {
    if (!D.forms[0]) throw new Error('找不到表單');
    var url = resolveAction(D, baseUrl);
    var pairs = serializeForm(D.forms[0]);
    setPair(pairs, '__EVENTTARGET', target || '');
    setPair(pairs, '__EVENTARGUMENT', '');
    var multipart = (D.forms[0].getAttribute('enctype') || '').indexOf('multipart') >= 0;
    return post(url, pairs, multipart).then(function (res) {
      return { doc: parseDoc(res.html), url: res.url };
    });
  }

  // ---------- 組出存檔要送的內容 ----------
  function buildSavePairs(editDoc, opts, item) {
    var pairs = serializeForm(editDoc.forms[0]);
    var applied = [];
    var fileEntry = null;

    if (opts.saleDateMode !== 'keep') {
      var f = findFieldByLabel(editDoc, /^販售日期[：:]?$/, 'input[type=text],input:not([type])');
      if (!f || !f.getAttribute('name')) return { error: '找不到販售日期欄位' };
      var v = opts.saleDateMode === 'clear' ? '' : opts.saleDate;
      setPair(pairs, f.getAttribute('name'), v);
      applied.push('開始販售=' + (v || '不限制'));
    }

    if (opts.stopDateMode !== 'keep') {
      var g = findFieldByLabel(editDoc, /^停售日期[：:]?$/, 'input[type=text],input:not([type])');
      if (!g || !g.getAttribute('name')) return { error: '找不到停售日期欄位' };
      var v2 = opts.stopDateMode === 'clear' ? '' : opts.stopDate;
      setPair(pairs, g.getAttribute('name'), v2);
      applied.push('停止販售=' + (v2 || '不限制'));
    }

    if (opts.onShelf !== 'keep') {
      var c = findFieldByLabel(editDoc, /^上架[：:]?$/, 'input[type=checkbox]');
      if (!c || !c.getAttribute('name')) return { error: '找不到上架欄位' };
      var nm = c.getAttribute('name');
      if (opts.onShelf === 'on') setPair(pairs, nm, c.getAttribute('value') || 'on');
      else setPair(pairs, nm, null);
      applied.push('上架=' + (opts.onShelf === 'on' ? '是' : '否'));
    }

    // 個別上下架（比對建議用）
    if (item && (item.shelf === 'on' || item.shelf === 'off')) {
      var c2 = findFieldByLabel(editDoc, /^上架[：:]?$/, 'input[type=checkbox]');
      if (!c2 || !c2.getAttribute('name')) return { error: '找不到上架欄位' };
      if (item.shelf === 'on') setPair(pairs, c2.getAttribute('name'), c2.getAttribute('value') || 'on');
      else setPair(pairs, c2.getAttribute('name'), null);
      applied.push('上架=' + (item.shelf === 'on' ? '是' : '否'));
    }

    // 單價（比對建議用）
    if (item && item.price != null && String(item.price).trim() !== '' &&
        String(item.price).trim() !== String(item.origPrice == null ? '' : item.origPrice).trim()) {
      var pf = findFieldByLabel(editDoc, /^單\s*價[：:]?$/, 'input[type=text],input[type=number],input:not([type])');
      if (!pf || !pf.getAttribute('name')) return { error: '找不到單價欄位' };
      setPair(pairs, pf.getAttribute('name'), String(item.price).trim());
      applied.push('單價=' + String(item.price).trim());
    }

    // 限量數量：逐項設定優先，否則用共同設定
    var wantQty = null;
    if (item && item.qty != null && String(item.qty).trim() !== '' && String(item.qty) !== String(item.origQty)) {
      wantQty = String(item.qty).trim();
    } else if (opts.qtyMode === 'set') {
      wantQty = String(opts.qty).trim();
    }
    if (wantQty !== null) {
      var q = findFieldByLabel(editDoc, /^限量數量[：:]?$/, 'input[type=text],input[type=number],input:not([type])');
      if (!q || !q.getAttribute('name')) return { error: '找不到限量數量欄位' };
      setPair(pairs, q.getAttribute('name'), wantQty);
      applied.push('限量數量=' + wantQty);
    }

    // 照片
    if (item && item.file) {
      var fu = findFieldByLabel(editDoc, /^圖片[：:]?$/, 'input[type=file]');
      if (!fu) fu = editDoc.querySelector('input[type=file]');
      if (!fu || !fu.getAttribute('name')) return { error: '找不到圖片上傳欄位' };
      var un = uploadFileName(item.file);
      if (un.err) return { error: un.err };
      fileEntry = { name: fu.getAttribute('name'), file: item.file, filename: un.name };
      applied.push('照片=' + item.file.name);
    }

    var saveTarget = null, saveSubmit = null;
    var cands = editDoc.querySelectorAll('input[type=submit],input[type=button],button,a');
    for (var i = 0; i < cands.length; i++) {
      var el = cands[i];
      var label = (el.getAttribute('value') || '') + ' ' + txt(el);
      if (label.indexOf('存檔') < 0) continue;
      var t = postbackTarget(el);
      if (t) { saveTarget = t; break; }
      if (el.getAttribute('name')) { saveSubmit = el; break; }
    }
    if (!saveTarget && !saveSubmit) return { error: '找不到存檔按鈕' };

    setPair(pairs, '__EVENTTARGET', saveTarget || '');
    setPair(pairs, '__EVENTARGUMENT', '');
    if (saveSubmit) setPair(pairs, saveSubmit.getAttribute('name'), saveSubmit.getAttribute('value') || '存檔');

    if (!applied.length) return { error: '這一筆沒有任何要修改的內容' };
    return { pairs: pairs, applied: applied.join('、'), fileEntry: fileEntry };
  }

  // ---------- 新增商品 ----------
  function alertTextFrom(html) {
    var m = String(html).match(/alert\(\s*['"]([^'"]{1,120})['"]/);
    return m ? m[1] : '';
  }

  function addPageUrlFrom(listUrl) {
    try { return new URL('product_add.aspx?title=' + encodeURIComponent('新增商品'), listUrl).href; }
    catch (e) { return null; }
  }

  function selByNameSuffix(D, suffix) {
    var els = D.querySelectorAll('select');
    for (var i = 0; i < els.length; i++) {
      var n = els[i].getAttribute('name') || '';
      if (n.indexOf(suffix) === n.length - suffix.length && n.length >= suffix.length) return els[i];
    }
    return null;
  }

  function optionValueByText(sel, text) {
    if (!sel) return null;
    var want = normName(text);
    for (var i = 0; i < sel.options.length; i++) {
      if (normName(sel.options[i].text) === want) return sel.options[i].getAttribute('value');
    }
    for (var j = 0; j < sel.options.length; j++) {
      var t = normName(sel.options[j].text);
      if (t && want && (t.indexOf(want) >= 0 || want.indexOf(t) >= 0)) return sel.options[j].getAttribute('value');
    }
    return null;
  }

  function createProduct(it, listUrl) {
    var addUrl = addPageUrlFrom(listUrl);
    if (!addUrl) return Promise.reject(new Error('算不出新增商品頁的網址'));

    return fetch(addUrl, { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('開不了新增商品頁 HTTP ' + r.status); return r.text(); })
      .then(function (html) {
        var D = parseDoc(html);
        if (!D.forms[0]) throw new Error('新增商品頁沒有表單');

        var shopSel = selByNameSuffix(D, 'web_factory_dd');
        if (!shopSel) throw new Error('找不到商店選單');
        var shopVal = optionValueByText(shopSel, it.shop);
        if (!shopVal) throw new Error('商店「' + it.shop + '」在新增頁找不到');

        // 先把商店選好並送出一次，讓「商品類別」刷新成這家商店的類別
        var pairs = serializeForm(D.forms[0]);
        setPair(pairs, shopSel.getAttribute('name'), shopVal);
        setPair(pairs, '__EVENTTARGET', shopSel.getAttribute('name'));
        setPair(pairs, '__EVENTARGUMENT', '');
        return post(addUrl, pairs, true).then(function (res) {
          return { doc: parseDoc(res.html), url: res.url, shopVal: shopVal };
        });
      })
      .then(function (st) {
        var D = st.doc;
        if (!D.forms[0]) throw new Error('切換商店後頁面異常');

        var shopSel = selByNameSuffix(D, 'web_factory_dd');
        var catSel = selByNameSuffix(D, 'DropDownList1');
        if (!catSel) throw new Error('找不到商品類別選單');
        var catVal = optionValueByText(catSel, it.cat);
        if (!catVal) {
          var avail = [];
          for (var i = 0; i < catSel.options.length; i++) avail.push(catSel.options[i].text);
          throw new Error('「' + it.shop + '」沒有「' + it.cat + '」這個類別（可選：' + avail.join('、') + '）');
        }

        var pairs = serializeForm(D.forms[0]);
        var applied = [];

        setPair(pairs, shopSel.getAttribute('name'), st.shopVal);
        setPair(pairs, catSel.getAttribute('name'), catVal);

        var nameF = findFieldByLabel(D, /^商品名稱[：:]?$/, 'input[type=text],input:not([type])');
        if (!nameF) throw new Error('找不到商品名稱欄位');
        setPair(pairs, nameF.getAttribute('name'), it.name);
        applied.push(it.name);

        if (it.price !== '' && it.price != null) {
          var pf = findFieldByLabel(D, /^單\s*價[：:]?$/, 'input[type=text],input:not([type])');
          if (pf) { setPair(pairs, pf.getAttribute('name'), String(it.price).trim()); applied.push('單價' + it.price); }
        }
        if (it.qty !== '' && it.qty != null) {
          var qf = findFieldByLabel(D, /^限量數[：:]?$/, 'input[type=text],input:not([type])');
          if (!qf) qf = findFieldByLabel(D, /^限量數量[：:]?$/, 'input[type=text],input:not([type])');
          if (qf) { setPair(pairs, qf.getAttribute('name'), String(it.qty).trim()); applied.push('限量' + it.qty); }
        }

        // 上架
        var shelfCb = findFieldByLabel(D, /^上架[：:]?$/, 'input[type=checkbox]');
        if (shelfCb) {
          if (it.shelf === 'on') setPair(pairs, shelfCb.getAttribute('name'), shelfCb.getAttribute('value') || 'on');
          else setPair(pairs, shelfCb.getAttribute('name'), null);
          applied.push('上架' + (it.shelf === 'on' ? '是' : '否'));
        }

        // 上架星期：先把全部取消，再勾選指定的
        var weekBoxes = D.querySelectorAll('input[type=checkbox][name*="chk_week_cb"]');
        if (weekBoxes.length) {
          for (var w = 0; w < weekBoxes.length; w++) setPair(pairs, weekBoxes[w].getAttribute('name'), null);
          for (var w2 = 0; w2 < weekBoxes.length; w2++) {
            var wv = weekBoxes[w2].getAttribute('value');
            if (it.week && it.week.indexOf(wv) >= 0) setPair(pairs, weekBoxes[w2].getAttribute('name'), wv);
          }
        }

        // 日期（沿用共同設定）
        if (it.saleDate) {
          var sdf = findFieldByLabel(D, /^販售日期[：:]?$/, 'input[type=text],input:not([type])');
          if (sdf) setPair(pairs, sdf.getAttribute('name'), it.saleDate);
        }
        if (it.stopDate) {
          var edf = findFieldByLabel(D, /^停售日期[：:]?$/, 'input[type=text],input:not([type])');
          if (edf) setPair(pairs, edf.getAttribute('name'), it.stopDate);
        }

        // 照片
        var fileEntry = null;
        if (it.file) {
          var fu = findFieldByLabel(D, /^圖片[：:]?$/, 'input[type=file]') || D.querySelector('input[type=file]');
          if (fu && fu.getAttribute('name')) {
            var un2 = uploadFileName(it.file);
            if (un2.err) throw new Error(un2.err);
            fileEntry = { name: fu.getAttribute('name'), file: it.file, filename: un2.name };
            applied.push('照片');
          }
        }

        // 新增按鈕
        var addBtn = null;
        var btns = D.querySelectorAll('input[type=submit],input[type=button],button');
        for (var b = 0; b < btns.length; b++) {
          var lab = (btns[b].getAttribute('value') || '') + ' ' + txt(btns[b]);
          if (lab.replace(/[\s　]/g, '').indexOf('新增') >= 0 && btns[b].getAttribute('name')) { addBtn = btns[b]; break; }
        }
        if (!addBtn) throw new Error('找不到「新增」按鈕');
        setPair(pairs, '__EVENTTARGET', '');
        setPair(pairs, '__EVENTARGUMENT', '');
        setPair(pairs, addBtn.getAttribute('name'), addBtn.getAttribute('value') || '新　增');

        return postWithPhoto(resolveAction(D, st.url), pairs, true, fileEntry).then(function (res2) {
          var msg = alertTextFrom(res2.html);
          var after = parseDoc(res2.html);
          var ok = /成功/.test(res2.html) || isListDoc(after);
          if (!ok) throw new Error(msg || '新增後回應看不出成功');
          return applied.join('、') + (msg ? '（' + msg + '）' : '');
        });
      });
  }

  // ---------- 背景批次執行 ----------
  function runBackground(queue, opts, liveListDoc) {
    mode = 'running'; stopFlag = false;
    var listDoc = liveListDoc;
    var listUrl = liveListDoc.URL || location.href;
    var done = 0, failed = 0;

    function finish() {
      mode = afterRunMode; afterRunMode = 'settings';
      status = '';
      addLog('■ 結束：成功 ' + done + ' 筆，失敗 ' + failed + ' 筆');
      if (afterRunHook) { try { afterRunHook(done, failed); } catch (e) { } afterRunHook = null; }
      addLog('※ 畫面上的清單還是舊的，按系統的「搜尋」重新查詢就會看到新資料');
      render();
    }

    function next(i) {
      if (stopFlag) { addLog('■ 使用者手動停止'); return finish(); }
      if (i >= queue.length) return finish();

      var item = queue[i];
      status = '處理中 ' + (i + 1) + ' / ' + queue.length + '：' + item.name;
      render();

      if (item.create) {
        return createProduct(item, listUrl)
          .then(function (detail) { addLog('🆕 ' + item.shop + ' / ' + item.name + ' → 已新增：' + detail); done++; })
          .catch(function (e) { addLog('✖ 新增 ' + item.name + ' 失敗：' + (e && e.message ? e.message : e)); failed++; })
          .then(function () { return next(i + 1); });
      }

      var row = findRowIn(listDoc, item);
      if (!row || !row.target) {
        addLog('✖ ' + item.shop + ' / ' + item.name + ' → 清單上找不到，略過');
        failed++;
        return next(i + 1);
      }

      return doPostback(listDoc, listUrl, row.target)
        .then(function (res) {
          var editDoc = res.doc, editUrl = res.url;
          if (!isEditDoc(editDoc)) throw new Error('沒有進到商品異動頁');
          var built = buildSavePairs(editDoc, opts, item);
          if (built.error) throw new Error(built.error);
          var url = resolveAction(editDoc, editUrl);
          var multipart = (editDoc.forms[0].getAttribute('enctype') || '').indexOf('multipart') >= 0;
          return postWithPhoto(url, built.pairs, multipart, built.fileEntry).then(function (res2) {
            var after = parseDoc(res2.html);
            var ok = res2.html.indexOf('更新成功') >= 0 || isListDoc(after);
            if (!ok) throw new Error(alertTextFrom(res2.html) || '存檔後回應看不出成功');
            addLog('✔ ' + item.shop + ' / ' + item.name + ' → ' + built.applied);
            done++;
            if (isListDoc(after)) { listDoc = after; listUrl = res2.url; }
          });
        })
        .catch(function (e) {
          addLog('✖ ' + item.shop + ' / ' + item.name + ' → ' + (e && e.message ? e.message : e));
          failed++;
        })
        .then(function () { return next(i + 1); });
    }

    return next(0);
  }

  // ---------- 診斷：列出整頁欄位 ----------
  function labelFor(D, el) {
    var nodes = D.querySelectorAll('td,th,span,label,div,b,strong,p,font');
    var best = '';
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.children.length || inPanel(n)) continue;
      if (!(n.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      var t = txt(n);
      if (t && t.length <= 12) best = t;
    }
    return best;
  }

  function fullDiag() {
    var lines = [];
    var ds = allDocs();
    lines.push('外掛版本: 6.1');
    lines.push('最外層網址: ' + location.href);
    lines.push('文件數: ' + ds.length);
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      var fm = d.forms && d.forms.length ? d.forms[0] : null;
      lines.push('[' + i + '] ' + (d.URL || '?') + ' | forms=' + (d.forms ? d.forms.length : 0) +
        ' | 清單=' + isListDoc(d) + ' | 有日期欄=' + isEditDoc(d));
    }

    // 挑出最像「內容頁」的那個 document（有表單且欄位最多）
    var target = null, bestN = 0;
    for (var j = 0; j < ds.length; j++) {
      var dd = ds[j];
      if (!dd.forms || !dd.forms.length) continue;
      if (/TopMenu|admin_left|index\.htm/i.test(dd.URL || '')) continue;
      var n = dd.querySelectorAll('input,select,textarea').length;
      if (n > bestN) { bestN = n; target = dd; }
    }
    if (!target) { lines.push('(找不到內容頁表單)'); return lines.join('\n'); }

    lines.push('');
    lines.push('=== 內容頁 ===');
    lines.push('URL: ' + target.URL);
    lines.push('charset: ' + target.characterSet);
    lines.push('enctype: ' + (target.forms[0].getAttribute('enctype') || '(無)'));
    lines.push('action: ' + JSON.stringify(target.forms[0].getAttribute('action')));

    lines.push('');
    lines.push('=== 欄位 ===');
    var els = target.querySelectorAll('input,select,textarea');
    for (var k = 0; k < els.length; k++) {
      var el = els[k];
      if (inPanel(el)) continue;
      var nm = el.getAttribute('name') || '(無name)';
      if (/^__(VIEWSTATE|EVENTVALIDATION|VIEWSTATEGENERATOR)/.test(nm)) { lines.push('· ' + nm + ' (系統欄位，略)'); continue; }
      var ty = (el.getAttribute('type') || el.tagName).toLowerCase();
      var val = '';
      if (el.tagName === 'SELECT') {
        var opts = [];
        for (var o = 0; o < Math.min(el.options.length, 6); o++) opts.push(el.options[o].value + '=' + el.options[o].text);
        val = '選項[' + opts.join(' | ') + (el.options.length > 6 ? ' …共' + el.options.length + '項' : '') + ']';
      } else if (ty === 'checkbox' || ty === 'radio') {
        val = (el.checked ? '已勾' : '未勾') + ' value=' + (el.getAttribute('value') || '');
      } else {
        val = String(el.value == null ? '' : el.value).slice(0, 30);
      }
      lines.push('· [' + labelFor(target, el) + '] ' + nm + ' | ' + ty + ' | ' + val);
    }

    lines.push('');
    lines.push('=== 按鈕 ===');
    var bs = target.querySelectorAll('input[type=submit],input[type=button],input[type=image],button,a');
    for (var b = 0; b < bs.length; b++) {
      var bt = bs[b];
      if (inPanel(bt)) continue;
      var lab = ((bt.getAttribute('value') || '') + ' ' + txt(bt)).trim();
      if (!lab) continue;
      if (lab.length > 10) continue;
      lines.push('· ' + lab + ' | name=' + (bt.getAttribute('name') || '-') +
        ' | postback=' + (postbackTarget(bt) || '-'));
    }
    return lines.join('\n');
  }

  // ---------- 廠商清單解析 ----------
  function normName(s2) {
    return String(s2 == null ? '' : s2)
      .replace(/[\s　]/g, '')
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); })
      .replace(/（/g, '(').replace(/）/g, ')')
      .toLowerCase();
  }
  function digitsOnly(v) { return String(v == null ? '' : v).replace(/[^\d]/g, ''); }

  var NOISE_RULES = [
    [/合計|總計|小計/, '合計列'],
    [/商品名稱|品\s*名/, '表頭'],
    [/取餐|日期區間|統計表|訂購|報表|列印|查詢|進價|售價/, '報表文字'],
    [/頁次|共\s*\d+\s*頁|^第?\s*\d+\s*[\/-]\s*\d+\s*頁?$/, '頁碼'],
    [/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/, '日期'],
    [/^[\d\s.,:：\-~；;()（）$＄]+$/, '沒有文字']
  ];

  // 表格格式（系統匯出表）：商店 商品名稱 單價 限量數 商品類別 上架 上架星期 …
  // 用「連續兩個整數」當錨點找出單價與限量數，前面是商店＋名稱，後面是類別等
  function parseTableLine(line, hasShopCol) {
    var toks = line.split(/\s+/).filter(Boolean);
    var i = -1;
    for (var k = 1; k < toks.length - 1; k++) {
      if (/^\d{1,5}$/.test(toks[k]) && /^\d{1,5}$/.test(toks[k + 1])) { i = k; break; }
    }
    if (i < 1) return null;
    var head = toks.slice(0, i);
    var shop = '', name;
    if (hasShopCol && head.length > 1) { shop = head[0]; name = head.slice(1).join(''); }
    else { name = head.join(''); }
    if (!name) return null;
    var cat = toks[i + 2] && !/^[\d,]+$/.test(toks[i + 2]) && !/^[是否]$/.test(toks[i + 2]) ? toks[i + 2] : '';
    var shelf = '', week = '';
    for (var j = i + 2; j < Math.min(toks.length, i + 6); j++) {
      if (/^[是否]$/.test(toks[j])) shelf = toks[j];
      if (/^\d(?:\s*,\s*\d)*$/.test(toks[j]) && toks[j].indexOf(',') >= 0) week = toks[j].replace(/\s/g, '');
    }
    return {
      name: name, price: +toks[i], qty: +toks[i + 1],
      shop: shop, cat: cat, shelf: shelf, week: week
    };
  }

  function parseVendorText(text) {
    var out = [], skipped = [];
    var lines = String(text || '').split(/\r?\n/);

    // 先看看是不是「系統匯出表」那種多欄位格式
    var tableMode = false, hasShopCol = false;
    for (var h = 0; h < lines.length; h++) {
      var hl = lines[h].replace(/　/g, ' ');
      if (hl.indexOf('商品名稱') >= 0 && /單\s*價/.test(hl) && /限量數/.test(hl)) {
        tableMode = true;
        hasShopCol = hl.indexOf('商店') >= 0;
        break;
      }
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].replace(/　/g, ' ').replace(/\t/g, ' ').trim();
      if (!raw) continue;
      if (/^[-=*_—]{3,}$/.test(raw)) continue;

      var noise = null;
      for (var r = 0; r < NOISE_RULES.length; r++) {
        if (NOISE_RULES[r][0].test(raw)) { noise = NOISE_RULES[r][1]; break; }
      }
      if (noise) { skipped.push({ line: raw, why: noise }); continue; }
      if (!/\d/.test(raw)) { skipped.push({ line: raw, why: '沒有數字' }); continue; }

      if (tableMode) {
        var tr = parseTableLine(raw, hasShopCol);
        if (tr) { out.push(tr); continue; }
        skipped.push({ line: raw, why: '欄位對不上' });
        continue;
      }

      var line = raw.replace(/^\s*\d{1,3}\s*[.、)）]\s*/, '');
      line = line.replace(/^\s*(?:商品|品名|餐點|項目|名稱)\s*[:：]\s*/, '');
      line = line.replace(/^\s*\d{3}\s+(?=\D)/, '');   // 開頭的商店代號 001 之類

      var price = null, qty = null, m;
      if ((m = line.match(/(?:\$|NT\$?|單價|價格|金額)\s*(\d{1,5})/))) price = +m[1];
      if (price === null && (m = line.match(/(\d{1,5})\s*元/))) price = +m[1];
      if ((m = line.match(/(?:[xX×*]\s*|數量|限量|份數)\s*(\d{1,4})/))) qty = +m[1];
      if (qty === null && (m = line.match(/(\d{1,4})\s*(?:份|個|碗|杯|盒|客|條|包)(?![類])/))) qty = +m[1];

      if (price === null || qty === null) {
        var tokens = line.split(/[,，|｜、]+|\s+/).filter(Boolean);
        var trailing = [];
        for (var k = tokens.length - 1; k >= 0; k--) {
          if (/^\d{1,5}(?:\.\d{1,2})?$/.test(tokens[k])) trailing.unshift(Math.round(parseFloat(tokens[k])));
          else break;
        }
        if (price === null && trailing.length >= 1) price = trailing[0];
        if (qty === null && trailing.length >= 2) qty = trailing[1];
      }

      var name = line
        .replace(/(?:\$|NT\$?|單價|價格|金額)\s*\d{1,5}/g, '')
        .replace(/\d{1,5}\s*元/g, '')
        .replace(/(?:[xX×*]\s*|數量|限量|份數)\s*\d{1,4}/g, '')
        .replace(/\d{1,4}\s*(?:份|個|碗|杯|盒|客|條|包)(?![類])/g, '')
        .replace(/[,，|｜]+/g, ' ')
        .replace(/\s*\d{1,5}(?:\.\d{1,2})?\s*$/, '')
        .replace(/\s*\d{1,5}(?:\.\d{1,2})?\s*$/, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!name || /^[\d\s.\-]+$/.test(name)) { skipped.push({ line: raw, why: '抓不到商品名稱' }); continue; }
      if (name.length > 30) { skipped.push({ line: raw, why: '名稱太長，可能不是商品' }); continue; }

      out.push({ name: name, price: (price == null ? '' : price), qty: (qty == null ? '' : qty) });
    }
    return { items: out, skipped: skipped };
  }

  // ---------- PDF 文字擷取 ----------
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise(function (res, rej) {
      var sc = document.createElement('script');
      sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      sc.onload = function () {
        try {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        } catch (e) { }
        res(window.pdfjsLib);
      };
      sc.onerror = function () { rej(new Error('載入 PDF 解析元件失敗（網路可能擋住 cdnjs）。請改用複製文字貼上。')); };
      (document.head || document.documentElement).appendChild(sc);
    });
  }

  function pdfToText(file) {
    return loadPdfJs()
      .then(function () { return file.arrayBuffer(); })
      .then(function (buf) { return window.pdfjsLib.getDocument({ data: buf }).promise; })
      .then(function (pdf) {
        var chain = Promise.resolve(''), pages = [];
        for (var pnum = 1; pnum <= pdf.numPages; pnum++) pages.push(pnum);
        pages.forEach(function (pn) {
          chain = chain.then(function (acc) {
            return pdf.getPage(pn)
              .then(function (page) { return page.getTextContent(); })
              .then(function (tc) {
                var its = [];
                for (var i = 0; i < tc.items.length; i++) {
                  var it = tc.items[i];
                  if (it.str == null || it.str === '') continue;
                  its.push({ s: it.str, x: it.transform[4], y: it.transform[5] });
                }
                its.sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });
                var ls = [], cur = null;
                for (var j = 0; j < its.length; j++) {
                  if (!cur || Math.abs(cur.y - its[j].y) > 3) { cur = { y: its[j].y, parts: [] }; ls.push(cur); }
                  cur.parts.push(its[j].s);
                }
                return acc + ls.map(function (l) {
                  return l.parts.join(' ').replace(/\s+/g, ' ').trim();
                }).join('\n') + '\n';
              });
          });
        });
        return chain;
      });
  }

  // ---------- 比對 ----------
  function buildSuggestions(sysRows, vendorItems) {
    var sug = [], used = {};

    // 這份清單涵蓋了哪些商店（有寫商店才算）
    var coverShops = {};
    var anyShop = false;
    vendorItems.forEach(function (v) { if (v.shop) { coverShops[v.shop] = true; anyShop = true; } });

    vendorItems.forEach(function (v) {
      var vn = normName(v.name), hit = null;
      // 1) 同商店＋同名
      if (v.shop) {
        for (var a = 0; a < sysRows.length; a++) {
          if (sysRows[a].shop === v.shop && normName(sysRows[a].name) === vn) { hit = sysRows[a]; break; }
        }
      }
      // 2) 同名
      if (!hit) {
        for (var i = 0; i < sysRows.length; i++) {
          if (normName(sysRows[i].name) === vn) { hit = sysRows[i]; break; }
        }
      }
      // 3) 名稱互相包含、只有一個候選，而且長度要夠接近（否則「泰式無骨雞排飯」會被當成「無骨雞排」）
      var fuzzy = false;
      if (!hit) {
        var cands = sysRows.filter(function (r) {
          if (v.shop && r.shop !== v.shop) return false;
          var n = normName(r.name);
          return n && vn && (n.indexOf(vn) >= 0 || vn.indexOf(n) >= 0);
        });
        if (cands.length === 1) {
          var la = normName(cands[0].name).length, lb = vn.length;
          var ratio = Math.min(la, lb) / Math.max(la, lb);
          if (ratio >= 0.8) { hit = cands[0]; fuzzy = true; }
        }
      }
      if (!hit) { sug.push({ type: 'new', vendor: v, apply: false }); return; }
      used[hit.shop + '|' + hit.name] = true;

      var diffs = [];
      if (v.price !== '' && v.price != null && digitsOnly(v.price) !== digitsOnly(hit.price)) {
        diffs.push('價格 ' + hit.price + ' → ' + v.price);
      }
      if (v.qty !== '' && v.qty != null && digitsOnly(v.qty) !== digitsOnly(hit.qty)) {
        diffs.push('數量 ' + hit.qty + ' → ' + v.qty);
      }
      if (diffs.length) sug.push({ type: 'update', vendor: v, row: hit, diffs: diffs, apply: !fuzzy, fuzzy: fuzzy });
      else sug.push({ type: 'same', vendor: v, row: hit, apply: false, fuzzy: fuzzy });
    });

    sysRows.forEach(function (r) {
      if (used[r.shop + '|' + r.name]) return;
      if (String(r.shelf).indexOf('已上架') < 0) return;
      // 清單只涵蓋某些商店時，別把其他商店的商品也說成「該下架」
      if (anyShop && !coverShops[r.shop]) return;
      sug.push({ type: 'missing', row: r, apply: false });
    });
    return sug;
  }

  // ---------- 照片檢查 ----------
  function hasPhoto(editDoc) {
    var fu = findFieldByLabel(editDoc, /^圖片[：:]?$/, 'input[type=file]') || editDoc.querySelector('input[type=file]');
    if (!fu) return null;
    var scope = (fu.closest && fu.closest('tr')) || fu.parentElement || editDoc;
    var imgs = scope.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      var src = imgs[i].getAttribute('src') || '';
      if (src && !/spacer|blank|1x1|^data:image\/gif/i.test(src)) return true;
    }
    return false;
  }

  function scanPhotos(rows, listDoc) {
    mode = 'running'; stopFlag = false;
    var listUrl = listDoc.URL || location.href;
    var noPhoto = [], failed = 0;

    function next(i) {
      if (stopFlag || i >= rows.length) {
        photoResult = noPhoto;
        addLog('■ 照片檢查完成：' + rows.length + ' 項中有 ' + noPhoto.length + ' 項沒有照片' +
          (failed ? '（' + failed + ' 項檢查失敗）' : ''));
        mode = 'photos'; status = ''; render();
        return;
      }
      status = '檢查照片 ' + (i + 1) + ' / ' + rows.length + '：' + rows[i].name;
      render();
      return doPostback(listDoc, listUrl, rows[i].target)
        .then(function (res) {
          var h = hasPhoto(res.doc);
          if (h === false) noPhoto.push(rows[i]);
        })
        .catch(function (e) { failed++; addLog('✖ ' + rows[i].name + ' 檢查失敗：' + (e && e.message ? e.message : e)); })
        .then(function () { return next(i + 1); });
    }
    return next(0);
  }

  // ---------- 安全下架：待下架清單（記在瀏覽器裡，關掉也還在）----------
  var RETKEY = 'bulkRetireList_v1';
  function loadRetire() {
    try { return JSON.parse(localStorage.getItem(RETKEY)) || []; } catch (e) { return []; }
  }
  function saveRetire() {
    try {
      localStorage.setItem(RETKEY, JSON.stringify(retireList.map(function (r) {
        return { shop: r.shop, name: r.name };
      })));
    } catch (e) { }
  }

  // 從左側選單找出某個報表頁的網址
  function menuLinkUrl(label) {
    var ds = allDocs();
    for (var i = 0; i < ds.length; i++) {
      var as = ds[i].querySelectorAll('a');
      for (var j = 0; j < as.length; j++) {
        if (txt(as[j]).indexOf(label) < 0) continue;
        var str = (as[j].getAttribute('href') || '') + ' ' + (as[j].getAttribute('onclick') || '');
        var m = str.match(/([\w./-]+\.aspx[^'"\s)]*)/i);
        if (m) { try { return new URL(m[1], ds[i].URL).href; } catch (e) { } }
      }
    }
    return null;
  }

  // 解析「商店訂購商品統計表」的結果表格 → { 正規化商品名: 數量 }
  function parsePreorderTables(D) {
    var byShop = {}, byName = {}, shopKeys = {}, hasShopCol = false, found = false;
    var tables = D.querySelectorAll('table');
    for (var t = 0; t < tables.length; t++) {
      var tb = tables[t];
      if (txt(tb).indexOf('商品名稱') < 0) continue;
      var inner = tb.querySelectorAll('table'), nested = false;
      for (var q = 0; q < inner.length; q++) if (txt(inner[q]).indexOf('商品名稱') >= 0) nested = true;
      if (nested) continue;

      var trs = tb.querySelectorAll('tr'), ni = -1, qi = -1, si = -1;
      for (var r = 0; r < trs.length; r++) {
        var cells = trs[r].querySelectorAll('td,th');
        if (ni < 0 || qi < 0) {
          var gotName = -1, gotQty = -1, gotShop = -1;
          for (var c = 0; c < cells.length; c++) {
            var h = txt(cells[c]);
            if (h.indexOf('商品名稱') >= 0) gotName = c;
            if (gotQty < 0 && h.indexOf('數量') >= 0) gotQty = c;
            if (gotShop < 0 && h.indexOf('商店') >= 0) gotShop = c;
          }
          if (gotName >= 0 && gotQty >= 0) {
            ni = gotName; qi = gotQty; si = gotShop;
            if (si >= 0) hasShopCol = true;
            continue;
          }
          continue;
        }
        if (cells.length <= Math.max(ni, qi)) continue;
        var nm = txt(cells[ni]);
        if (!nm || nm.indexOf('合計') >= 0 || nm.indexOf('商品名稱') >= 0) continue;
        var qv = parseInt(digitsOnly(txt(cells[qi])), 10);
        if (isNaN(qv)) continue;
        var key = normName(nm);
        byName[key] = (byName[key] || 0) + qv;
        if (si >= 0 && cells.length > si) {
          var sh = normName(txt(cells[si]));
          if (sh) {
            shopKeys[sh] = true;
            var k2 = sh + '|' + key;
            byShop[k2] = (byShop[k2] || 0) + qv;
          }
        }
        found = true;
      }
    }
    return { byShop: byShop, byName: byName, shopKeys: shopKeys, hasShopCol: hasShopCol, found: found };
  }

  // 商店代號 ↔ 名稱：從「新增商品」頁的商店下拉選單讀，讀不到才用預設
  var shopMapCache = null;
  var SHOP_FALLBACK = { '001': '自助餐', '002': '丼飯', '003': '麵食區', '004': '早餐區' };
  function getShopMap(baseUrl) {
    if (shopMapCache) return Promise.resolve(shopMapCache);
    var url = addPageUrlFrom(baseUrl);
    if (!url) { shopMapCache = SHOP_FALLBACK; return Promise.resolve(shopMapCache); }
    return fetch(url, { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (html) {
        if (!html) throw new Error('no html');
        var D = parseDoc(html);
        var sel = selByNameSuffix(D, 'web_factory_dd');
        if (!sel || !sel.options.length) throw new Error('no select');
        var m = {};
        for (var i = 0; i < sel.options.length; i++) {
          var v = sel.options[i].getAttribute('value'), tx = txt(sel.options[i]);
          if (v && tx) m[v] = tx;
        }
        shopMapCache = m; return m;
      })
      .catch(function () { shopMapCache = SHOP_FALLBACK; return shopMapCache; });
  }

  // 找日期區間的兩個欄位：先看「值長得像日期」，再看欄位名稱，最後才靠標籤
  function findDateInputs(D) {
    var all = D.querySelectorAll('input[type=text],input[type=date],input:not([type])');
    var byVal = [];
    for (var i = 0; i < all.length; i++) {
      var v = String(all[i].getAttribute('value') || all[i].value || '').trim();
      if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}$/.test(v) && all[i].getAttribute('name')) byVal.push(all[i]);
    }
    if (byVal.length >= 2) return byVal.slice(0, 2);

    var byName = [];
    for (var j = 0; j < all.length; j++) {
      var n = (all[j].getAttribute('name') || '') + ' ' + (all[j].getAttribute('id') || '');
      if (/date|_dt|begin|start|end|sday|eday/i.test(n) && all[j].getAttribute('name')) byName.push(all[j]);
    }
    if (byName.length >= 2) return byName.slice(0, 2);

    var labs = leafMatching(D, /日期區間|取餐日期|日期/);
    for (var k = 0; k < labs.length; k++) {
      var got = [];
      for (var m = 0; m < all.length; m++) {
        if (!(labs[k].compareDocumentPosition(all[m]) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        if (all[m].getAttribute('name')) got.push(all[m]);
        if (got.length >= 2) break;
      }
      if (got.length >= 2) return got;
    }
    return null;
  }

  function inputsDump(D) {
    var out = [], all = D.querySelectorAll('input,select');
    for (var i = 0; i < all.length && out.length < 14; i++) {
      var n = all[i].getAttribute('name') || '(無name)';
      if (/^__/.test(n)) continue;
      out.push(n + '[' + (all[i].getAttribute('type') || all[i].tagName.toLowerCase()) + ']=' +
        String(all[i].getAttribute('value') || '').slice(0, 12));
    }
    return out.join(' ， ');
  }

  // 報表頁如果已經開在畫面上就直接用，否則從左側選單找網址抓一份
  function getReportDoc() {
    var ds = allDocs();
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      if (!d.forms || !d.forms.length) continue;
      var t = txt(d.body || d.documentElement || { textContent: '' });
      if (t.indexOf('訂購商品統計') >= 0 && findDateInputs(d)) {
        return Promise.resolve({ doc: d, url: d.URL || location.href, live: true });
      }
    }
    var url = menuLinkUrl('商店訂購商品統計表');
    if (!url) return Promise.reject(new Error('左側選單找不到「商店訂購商品統計表」，請先把「報表管理」展開，或直接切到那一頁再按查詢'));
    return fetch(url, { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('開不了報表頁 HTTP ' + r.status); return r.text(); })
      .then(function (html) { return { doc: parseDoc(html), url: url, live: false }; });
  }

  function fetchPreorders(d1, d2) {
    return getReportDoc().then(function (st) {
      var D = st.doc;
      if (!D.forms[0]) throw new Error('報表頁沒有表單（' + st.url + '）');

      var ins = findDateInputs(D);
      if (!ins) {
        throw new Error('報表頁找不到日期區間欄位。\n頁面：' + st.url + '\n欄位：' + inputsDump(D));
      }

      var pairs = serializeForm(D.forms[0]);
      setPair(pairs, ins[0].getAttribute('name'), d1);
      setPair(pairs, ins[1].getAttribute('name'), d2);

      // 一定要「分商店」，否則分不出同名商品是哪一家的
      var splitCb = findFieldByLabel(D, /^分商店$/, 'input[type=checkbox]');
      if (!splitCb) {
        var cbs = D.querySelectorAll('input[type=checkbox]');
        for (var ci = 0; ci < cbs.length; ci++) {
          var lab = (cbs[ci].getAttribute('name') || '') + ' ' + (cbs[ci].getAttribute('id') || '');
          if (/factory|shop|split/i.test(lab)) { splitCb = cbs[ci]; break; }
        }
        if (!splitCb && cbs.length === 1) splitCb = cbs[0];
      }
      if (splitCb && splitCb.getAttribute('name')) {
        setPair(pairs, splitCb.getAttribute('name'), splitCb.getAttribute('value') || 'on');
      }

      var btn = findButton(D, '查詢');
      if (!btn) throw new Error('報表頁找不到「查詢」按鈕（' + st.url + '）');
      var tgt = postbackTarget(btn);
      setPair(pairs, '__EVENTTARGET', tgt || '');
      setPair(pairs, '__EVENTARGUMENT', '');
      if (!tgt && btn.getAttribute('name')) {
        setPair(pairs, btn.getAttribute('name'), btn.getAttribute('value') || '查詢');
      }
      var mp = (D.forms[0].getAttribute('enctype') || '').indexOf('multipart') >= 0;
      return post(resolveAction(D, st.url), pairs, mp);
    }).then(function (res) {
      var after = parseDoc(res.html);
      var pr = parsePreorderTables(after);
      var ranOk = pr.found || res.html.indexOf('取餐日期區間') >= 0 ||
                  res.html.indexOf('訂購商品統計') >= 0;
      if (!ranOk) {
        throw new Error('查詢沒有回傳報表內容，無法判斷有沒有預購（為安全起見不當成 0）');
      }
      return pr;
    });
  }

  // ---------- 面板 ----------
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function toSlash(v) { return v ? v.replace(/-/g, '/') : ''; }

  function readOpts(P) {
    return {
      saleDateMode: P.getElementById('bdSaleMode').value,
      saleDate: toSlash(P.getElementById('bdSale').value),
      stopDateMode: P.getElementById('bdStopMode').value,
      stopDate: toSlash(P.getElementById('bdStop2').value),
      onShelf: P.getElementById('bdShelf').value,
      qtyMode: P.getElementById('bdQtyMode').value,
      qty: P.getElementById('bdQty').value
    };
  }

  function optsSummary(opts) {
    var s = '';
    if (opts.saleDateMode !== 'keep') s += '‧開始販售 → ' + (opts.saleDateMode === 'clear' ? '清空' : opts.saleDate) + '\n';
    if (opts.stopDateMode !== 'keep') s += '‧停止販售 → ' + (opts.stopDateMode === 'clear' ? '清空' : opts.stopDate) + '\n';
    if (opts.onShelf !== 'keep') s += '‧上架狀態 → ' + (opts.onShelf === 'on' ? '上架' : '下架') + '\n';
    if (opts.qtyMode === 'set') s += '‧限量數量 → ' + opts.qty + '\n';
    return s;
  }

  function compareBody() {
    if (cmpStage === 'input') {
      return '<div style="font-size:13px;color:#555;margin-bottom:6px">把廠商給的清單<b>貼進來</b>，或選一個 PDF 檔。</div>' +
        '<textarea id="bdVText" placeholder="一行一個商品，例如：&#10;主廚炒泡麵 70 20&#10;舒肥雞肉便當 $85 x30&#10;炸醬炒泡麵 70元 15份" ' +
          'style="width:100%;height:130px;font-size:12px;font-family:monospace">' + esc(vendorText) + '</textarea>' +
        '<div style="margin-top:6px;font-size:12px">PDF／文字檔：<input type="file" id="bdPdf" accept=".pdf,.txt,application/pdf,text/plain" style="font-size:11px"></div>' +
        '<div style="font-size:11px;color:#888;margin-top:4px">※ 圖片／截圖請先用 Mac 預覽程式或 iPhone 照片選取文字複製，再貼上來。</div>' +
        '<button id="bdParse" style="width:100%;margin-top:8px;padding:9px;background:#2c7be5;color:#fff;border:0;border-radius:5px;font-weight:bold;cursor:pointer">解析清單 →</button>' +
        '<button id="bdCmpBack" style="width:100%;margin-top:6px;padding:6px;font-size:12px;cursor:pointer">← 回設定</button>';
    }
    if (cmpStage === 'parsed') {
      var hasShop = vendorItems.some(function (v) { return v.shop || v.cat; });
      var rows = vendorItems.map(function (v, i) {
        return '<tr style="border-bottom:1px solid #eee">' +
          (hasShop ? '<td style="padding:3px 2px;font-size:11px;color:#666;white-space:nowrap">' +
            esc(v.shop || '-') + '<div>' + esc(v.cat || '-') + '</div></td>' : '') +
          '<td style="padding:3px 2px"><input class="bdVName" data-i="' + i + '" value="' + esc(v.name) + '" style="width:' + (hasShop ? '125' : '150') + 'px;font-size:12px"></td>' +
          '<td style="padding:3px 2px"><input class="bdVPrice" data-i="' + i + '" value="' + esc(v.price) + '" style="width:50px;font-size:12px"></td>' +
          '<td style="padding:3px 2px"><input class="bdVQty" data-i="' + i + '" value="' + esc(v.qty) + '" style="width:50px;font-size:12px"></td>' +
          '<td style="padding:3px 2px"><button class="bdVDel" data-i="' + i + '" style="font-size:11px;cursor:pointer">刪</button></td></tr>';
      }).join('');
      var skipHtml = '';
      if (vendorSkipped.length) {
        skipHtml = '<div style="margin-top:8px;font-size:12px">' +
          '<a href="#" id="bdToggleSkip" style="color:#666">已自動略過 ' + vendorSkipped.length + ' 行（表頭、合計、日期等）' +
          (showSkipped ? ' ▲收起' : ' ▼看一下') + '</a>' +
          (showSkipped ? '<div style="max-height:120px;overflow:auto;background:#faf7f0;border:1px solid #e6dcc8;padding:6px;margin-top:4px;font-size:11px">' +
            vendorSkipped.map(function (x) {
              return '<div><span style="color:#b07d2b">[' + esc(x.why) + ']</span> ' + esc(x.line) + '</div>';
            }).join('') + '</div>' : '') +
          '</div>';
      }
      var rawHtml = '<div style="margin-top:6px;font-size:12px">' +
        '<a href="#" id="bdToggleRaw" style="color:#666">' + (showRaw ? '▲ 收起原始文字' : '▼ 看原始文字') + '</a>' +
        (showRaw ? '<textarea readonly style="width:100%;height:110px;font-size:11px;font-family:monospace;margin-top:4px">' +
          esc(vendorText) + '</textarea>' : '') + '</div>';

      return '<div style="font-size:13px;color:#555;margin-bottom:6px">解析出 <b>' + vendorItems.length + '</b> 筆。' +
          '<span style="color:#c0392b">請先確認有沒有解析錯，可以直接改。</span></div>' +
        '<table style="width:100%;border-collapse:collapse">' +
          '<tr style="background:#eef2f7;font-size:12px">' +
          (hasShop ? '<th style="padding:3px">商店<div>類別</div></th>' : '') +
          '<th style="text-align:left;padding:3px">商品名稱</th>' +
          '<th style="padding:3px">價格</th><th style="padding:3px">數量</th><th></th></tr>' + rows + '</table>' +
        skipHtml + rawHtml +
        '<button id="bdCompare" style="width:100%;margin-top:8px;padding:9px;background:#2c7be5;color:#fff;border:0;border-radius:5px;font-weight:bold;cursor:pointer">與系統比對 →</button>' +
        '<button id="bdReparse" style="width:100%;margin-top:6px;padding:6px;font-size:12px;cursor:pointer">← 重新貼上</button>';
    }
    // result
    var nUpd = 0, nNew = 0, nMiss = 0, nSame = 0;
    suggestions.forEach(function (g) {
      if (g.type === 'update') nUpd++; else if (g.type === 'new') nNew++;
      else if (g.type === 'missing') nMiss++; else nSame++;
    });
    var html = '<div style="font-size:13px;margin-bottom:8px">' +
      '✏️ 要修改 <b>' + nUpd + '</b>　🆕 系統沒有 <b>' + nNew + '</b>　⬇️ 清單沒有 <b>' + nMiss + '</b>　✅ 相同 <b>' + nSame + '</b></div>';

    function block(title, type, color, extra) {
      var rs = suggestions.map(function (g, i) {
        if (g.type !== type) return '';
        var label, canApply = (type === 'update' || type === 'missing');
        if (type === 'update') {
          label = '<b>' + esc(g.row.name) + '</b>　' + esc(g.diffs.join('、'));
          if (g.fuzzy) label = '<span style="color:#c0392b">⚠ 名稱不完全相同</span> ' + label +
            '<div style="color:#888;font-size:11px;margin-left:18px">清單上寫的是「' + esc(g.vendor.name) +
            '」，請確認是不是同一個商品；不是的話取消勾選，它就會留在新增那一區</div>';
        }
        else if (type === 'new') label = '<b>' + esc(g.vendor.name) + '</b>　價格 ' + esc(g.vendor.price) + '／數量 ' + esc(g.vendor.qty);
        else if (type === 'missing') label = '<b>' + esc(g.row.name) + '</b>　目前已上架，清單上沒有 → 建議下架';
        else label = esc(g.row.name);
        return '<div style="padding:3px 0;border-bottom:1px solid #f0f0f0;font-size:12px">' +
          (canApply ? '<input type="checkbox" class="bdSug" data-i="' + i + '"' + (g.apply ? ' checked' : '') + '> ' : '　') +
          label + '</div>';
      }).join('');
      if (!rs) return '';
      return '<div style="margin-top:8px"><div style="font-weight:bold;font-size:13px;color:' + color + '">' + title + '</div>' +
        (extra || '') + rs + '</div>';
    }

    html += block('✏️ 建議修改（預設勾選）', 'update', '#2c7be5');
    html += newBlockHtml();
    html += block('⬇️ 清單上沒有、系統卻還上架中', 'missing', '#c0392b',
      '<div style="background:#fdf1f0;border:1px solid #f0c9c4;border-radius:5px;padding:6px;margin:6px 0;font-size:12px">' +
        '<b>勾選的要怎麼處理？</b><br>' +
        '<label style="display:block;margin-top:3px"><input type="radio" name="bdMissAct" value="safe"' +
          (missingAction === 'safe' ? ' checked' : '') + '> ' +
          '<b>走安全下架流程</b>（建議）：只把限量數設為 0，<u>不會馬上下架</u>，並加入待下架清單</label>' +
        '<label style="display:block"><input type="radio" name="bdMissAct" value="now"' +
          (missingAction === 'now' ? ' checked' : '') + '> ' +
          '直接下架（確定沒人預購才選）</label>' +
      '</div>');
    html += block('✅ 完全相同', 'same', '#7f8c8d');
    html += '<div style="margin-top:12px;background:#f2f6fc;border:1px solid #ccd8ea;border-radius:5px;padding:8px">' +
      '<b style="font-size:13px">販售期間（對下面勾選的所有項目生效，含新增的商品）</b>' +
      '<div style="margin-top:4px;font-size:12px">開始販售 ' +
        '<select id="bdCmpSaleMode" style="font-size:12px"><option value="keep">不變更</option><option value="set">設為</option><option value="clear">清空(不限制)</option></select> ' +
        '<input type="date" id="bdCmpSale" value="' + esc(cmpDates.saleDate || todayStr()) + '" style="font-size:12px"></div>' +
      '<div style="margin-top:4px;font-size:12px">停止販售 ' +
        '<select id="bdCmpStopMode" style="font-size:12px"><option value="keep">不變更</option><option value="set">設為</option><option value="clear">清空(不限制)</option></select> ' +
        '<input type="date" id="bdCmpStop" value="' + esc(cmpDates.stopDate || todayStr()) + '" style="font-size:12px"></div>' +
      '</div>' +
      '<button id="bdApply" style="width:100%;margin-top:10px;padding:9px;background:#2c7be5;color:#fff;border:0;border-radius:5px;font-weight:bold;cursor:pointer">套用勾選的修改</button>' +
      '<button id="bdReparse2" style="width:100%;margin-top:6px;padding:6px;font-size:12px;cursor:pointer">← 回上一步</button>';
    return html;
  }

  function diagHtml() {
    return '<hr style="margin:10px 0;border:0;border-top:1px solid #ddd">' +
      '<button id="bdDiag" style="width:100%;padding:5px;font-size:12px;cursor:pointer">診斷：列出這一頁的欄位（給 Claude 看）</button>' +
      '<textarea id="bdDiagOut" style="display:none;width:100%;height:200px;margin-top:6px;font-size:11px;font-family:monospace"></textarea>' +
      '<button id="bdDiagCopy" style="display:none;width:100%;margin-top:4px;padding:5px;font-size:12px;cursor:pointer">複製全部</button>';
  }

  function newBlockHtml() {
    var news = [];
    suggestions.forEach(function (g, i) { if (g.type === 'new') news.push({ g: g, i: i }); });
    if (!news.length) return '';

    function shopOpts(cur) {
      return '<option value="">請選</option>' + sysShops.map(function (x) {
        return '<option value="' + esc(x) + '"' + (x === cur ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('');
    }
    function catOpts(cur) {
      return '<option value="">請選</option>' + sysCats.map(function (x) {
        return '<option value="' + esc(x) + '"' + (x === cur ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('');
    }

    var weekDefs = [['1', '一'], ['2', '二'], ['3', '三'], ['4', '四'], ['5', '五'], ['6', '六'], ['0', '日']];
    var weekHtml = weekDefs.map(function (w) {
      return '<label style="margin-right:4px"><input type="checkbox" class="bdNewWk" value="' + w[0] + '"' +
        (newOpts.week.indexOf(w[0]) >= 0 ? ' checked' : '') + '>' + w[1] + '</label>';
    }).join('');

    var rows = news.map(function (o) {
      var g = o.g;
      return '<tr style="border-bottom:1px solid #f0f0f0">' +
        '<td style="padding:3px 2px;font-size:12px"><input type="checkbox" class="bdSug" data-i="' + o.i + '"' +
          (g.apply ? ' checked' : '') + '> ' + esc(g.vendor.name) +
          '<div style="color:#888;font-size:11px">價 ' + esc(g.vendor.price) + '／量 ' + esc(g.vendor.qty) + '</div>' +
          (g.file ? '<div style="color:#127a2e;font-size:11px">📷 ' + esc(g.file.name) + '</div>' : '') + '</td>' +
        '<td style="padding:3px 2px"><select class="bdNewShop" data-i="' + o.i + '" style="font-size:12px;width:95px">' + shopOpts(g.shop) + '</select></td>' +
        '<td style="padding:3px 2px"><select class="bdNewCat" data-i="' + o.i + '" style="font-size:12px;width:85px">' + catOpts(g.cat) + '</select></td>' +
        '<td style="padding:3px 2px"><input type="file" accept="image/*" class="bdNewFile" data-i="' + o.i + '" style="width:105px;font-size:10px"></td>' +
      '</tr>';
    }).join('');

    return '<div style="margin-top:10px"><div style="font-weight:bold;font-size:13px;color:#8e44ad">🆕 系統裡沒有這些商品（可直接新增）</div>' +
      '<div style="background:#f7f2fb;border:1px solid #ddd0ea;border-radius:5px;padding:6px;margin:6px 0;font-size:12px">' +
        '全部設為：商店 <select id="bdNewShopAll" style="font-size:12px">' + shopOpts('') + '</select> ' +
        '類別 <select id="bdNewCatAll" style="font-size:12px">' + catOpts('') + '</select> ' +
        '<button id="bdNewApplyAll" style="font-size:11px;cursor:pointer">套用到全部</button>' +
        '<div style="margin-top:4px">新增後：' +
          '<label><input type="checkbox" id="bdNewShelf"' + (newOpts.shelf === 'on' ? ' checked' : '') + '>上架</label>' +
          '　星期：' + weekHtml + '</div>' +
        '<div style="color:#888;font-size:11px;margin-top:2px">※ 類別要選該商店有的，選錯會在紀錄裡告訴你可選哪些</div>' +
      '</div>' +
      '<table style="width:100%;border-collapse:collapse">' +
        '<tr style="background:#eef2f7;font-size:11px"><th style="text-align:left;padding:3px">商品</th>' +
        '<th style="padding:3px">商店</th><th style="padding:3px">類別</th><th style="padding:3px">照片</th></tr>' +
        rows + '</table></div>';
  }

  function plusDays(n) {
    var d = new Date(); d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function retireBody() {
    var ready = retireList.filter(function (r) { return r.pre === 0; }).length;
    var rows = retireList.map(function (r, i) {
      var st;
      if (r.pre == null) st = '<span style="color:#888">未檢查</span>';
      else if (r.pre === 0) st = '<span style="color:#127a2e">✅ 無預購</span>';
      else st = '<span style="color:#c0392b">⚠ 還有 ' + r.pre + ' 份</span>';
      return '<tr style="border-bottom:1px solid #f0f0f0">' +
        '<td style="padding:3px 2px;font-size:12px">' + esc(r.name) +
          '<div style="color:#888;font-size:11px">' + esc(r.shop) + '</div></td>' +
        '<td style="padding:3px 2px;font-size:12px;white-space:nowrap">' + st + '</td>' +
        '<td style="padding:3px 2px"><button class="bdRetDel" data-i="' + i + '" style="font-size:11px;cursor:pointer">移除</button></td>' +
      '</tr>';
    }).join('');

    return '<div style="font-size:12px;color:#555;background:#f7f7f7;border-radius:5px;padding:6px;margin-bottom:8px">' +
        '① 限量數設 0（學生就不能再預購）→ ② 等未來幾天都沒有預購 → ③ 才下架<br>' +
        '<b>這份清單會記住</b>，今天標記、過幾天回來檢查都還在。</div>' +
      '<button id="bdRetAdd" style="width:100%;padding:8px;background:#5a6b82;color:#fff;border:0;border-radius:5px;cursor:pointer">把清單上勾選的商品加入待下架</button>' +
      '<div style="margin-top:10px;font-weight:bold;font-size:13px">待下架清單（' + retireList.length + '）</div>' +
      (retireList.length
        ? '<table style="width:100%;border-collapse:collapse">' +
            '<tr style="background:#eef2f7;font-size:11px"><th style="text-align:left;padding:3px">商品</th>' +
            '<th style="padding:3px">預購狀況</th><th></th></tr>' + rows + '</table>'
        : '<div style="font-size:12px;color:#888;padding:6px">還沒有加入任何商品。先在下面的商品清單勾選，再按上面的按鈕。</div>') +
      '<hr style="margin:10px 0;border:0;border-top:1px solid #ddd">' +
      '<div style="font-size:13px;font-weight:bold">① 停止新預購</div>' +
      '<button id="bdRetStep1" style="width:100%;margin-top:4px;padding:8px;background:#8e6a2e;color:#fff;border:0;border-radius:5px;cursor:pointer">把清單裡 ' + retireList.length + ' 項的限量數設為 0</button>' +
      '<div style="font-size:13px;font-weight:bold;margin-top:12px">② 檢查預購狀況</div>' +
      '<div style="font-size:12px;margin-top:4px">取餐日期 ' +
        '<input type="date" id="bdRetD1" value="' + esc(retDates.d1 || plusDays(0)) + '" style="font-size:12px"> ~ ' +
        '<input type="date" id="bdRetD2" value="' + esc(retDates.d2 || plusDays(7)) + '" style="font-size:12px"></div>' +
      '<button id="bdRetCheck" style="width:100%;margin-top:4px;padding:8px;background:#2e7d5b;color:#fff;border:0;border-radius:5px;cursor:pointer">查詢這段期間的預購</button>' +
      '<div style="font-size:13px;font-weight:bold;margin-top:12px">③ 下架</div>' +
      '<button id="bdRetStep3" style="width:100%;margin-top:4px;padding:8px;background:' +
        (ready ? '#c0392b' : '#bbb') + ';color:#fff;border:0;border-radius:5px;cursor:pointer">下架沒有預購的 ' + ready + ' 項</button>' +
      '<hr style="margin:10px 0;border:0;border-top:1px solid #ddd">' +
      '<button id="bdRetClear" style="width:49%;padding:6px;font-size:12px;cursor:pointer">清空清單</button> ' +
      '<button id="bdRetBack" style="width:49%;padding:6px;font-size:12px;cursor:pointer">← 回設定</button>';
  }

  function photosBody() {
    if (!photoResult.length) {
      return '<div style="font-size:13px;color:#127a2e">✅ 檢查過的商品都有照片。</div>' +
        '<button id="bdPhotoBack" style="width:100%;margin-top:8px;padding:6px;font-size:12px;cursor:pointer">← 回設定</button>';
    }
    return '<div style="font-size:13px;margin-bottom:6px">以下 <b>' + photoResult.length + '</b> 項<b>沒有照片</b>：</div>' +
      '<div style="max-height:220px;overflow:auto;border:1px solid #ddd;padding:6px;font-size:12px">' +
      photoResult.map(function (r) { return '<div>・' + esc(r.name) + '<span style="color:#888"> ' + esc(r.shop) + '</span></div>'; }).join('') +
      '</div>' +
      '<button id="bdPhotoToItems" style="width:100%;margin-top:8px;padding:9px;background:#2c7be5;color:#fff;border:0;border-radius:5px;font-weight:bold;cursor:pointer">把這 ' + photoResult.length + ' 項帶去上傳照片 →</button>' +
      '<button id="bdPhotoBack" style="width:100%;margin-top:6px;padding:6px;font-size:12px;cursor:pointer">← 回設定</button>';
  }

  function signature() {
    var w = workDoc();
    return [w.type || 'none', mode, status, getLog().length].join('|');
  }

  var lastSig = '__init__';

  function render() {
    var P = panelDoc();
    var ds = allDocs();
    for (var q = 0; q < ds.length; q++) {
      var o = ds[q].getElementById('bulkDatePanel');
      if (o) o.remove();
    }

    var w = workDoc();
    var log = getLog();

    var box = P.createElement('div');
    box.id = 'bulkDatePanel';
    box.style.cssText = 'position:fixed;top:10px;right:10px;z-index:2147483647;width:' +
      (mode === 'items' || mode === 'compare' || mode === 'photos' ? '470px' : '335px') + ';' +
      'background:#fff;border:2px solid #3b5ea8;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.25);' +
      'font:14px/1.6 "Microsoft JhengHei",sans-serif;color:#222;max-height:90vh;overflow:auto';

    var body;
    if (mode === 'running') {
      body = '<div style="padding:8px;background:#fff6e0;border:1px solid #f0c36d;border-radius:5px">' +
        '<b>執行中…</b><br><span style="font-size:12px">' + esc(status) + '</span></div>' +
        '<button id="bdStop" style="width:100%;margin-top:10px;padding:8px;background:#c0392b;color:#fff;border:0;border-radius:5px;cursor:pointer">停止</button>';
    } else if (mode === 'items') {
      var rowsHtml = items.map(function (it, i) {
        var warn = it.note ? '<div style="color:#c0392b;font-size:11px">' + esc(it.note) + '</div>' : '';
        var fileName = it.file ? '<div style="color:#127a2e;font-size:11px">📷 ' + esc(it.file.name) + '</div>' : '';
        return '<tr style="border-bottom:1px solid #eee">' +
          '<td style="padding:4px 2px;font-size:12px">' + esc(it.name) +
            '<div style="color:#888;font-size:11px">' + esc(it.shop) + '</div>' + fileName + warn + '</td>' +
          '<td style="padding:4px 2px"><input type="number" min="0" step="1" data-i="' + i + '" class="bdQtyRow" value="' +
            esc(it.qty) + '" style="width:60px"></td>' +
          '<td style="padding:4px 2px"><input type="file" accept="image/*" data-i="' + i + '" class="bdFileRow" style="width:120px;font-size:11px"></td>' +
        '</tr>';
      }).join('');

      body = '<div style="font-size:13px;color:#555;margin-bottom:8px">共 <b>' + items.length + '</b> 個商品。' +
          '數量已帶入目前的值，只改要動的就好；照片不選就不會動到原本的。</div>' +
        '<div style="background:#f2f6fc;border:1px solid #ccd8ea;border-radius:5px;padding:8px;margin-bottom:8px">' +
          '<b style="font-size:13px">照片一次選（用檔名配對）</b><br>' +
          '<input type="file" id="bdBulkFiles" multiple accept="image/*" style="font-size:12px;margin-top:4px">' +
          '<div style="font-size:11px;color:#666">檔名和商品名稱一樣就會自動對上，例如「主廚炒泡麵.jpg」</div>' +
        '</div>' +
        '<table style="width:100%;border-collapse:collapse">' +
          '<tr style="background:#eef2f7;font-size:12px"><th style="text-align:left;padding:4px">商品</th>' +
          '<th style="padding:4px;width:70px">限量</th><th style="padding:4px;width:130px">照片</th></tr>' +
          rowsHtml +
        '</table>' +
        '<button id="bdItemsGo" style="width:100%;margin-top:10px;padding:9px;background:#2c7be5;color:#fff;border:0;border-radius:5px;font-weight:bold;cursor:pointer">開始批次修改</button>' +
        '<button id="bdItemsBack" style="width:100%;margin-top:6px;padding:6px;font-size:12px;cursor:pointer">← 回上一步</button>';
    } else if (mode === 'compare') {
      body = compareBody();
    } else if (mode === 'photos') {
      body = photosBody();
    } else if (mode === 'retire') {
      body = retireBody();
    } else if (w.type === 'list') {
      body = '<div style="margin-bottom:10px;font-size:13px;color:#555">先在下面清單勾選要改的商品，再設定下面欄位。</div>' +
        '<div style="margin-bottom:8px"><b>開始販售</b><br>' +
          '<select id="bdSaleMode" style="width:110px"><option value="keep">不變更</option><option value="set">設為</option><option value="clear">清空(不限制)</option></select> ' +
          '<input type="date" id="bdSale" value="' + todayStr() + '"></div>' +
        '<div style="margin-bottom:8px"><b>停止販售</b><br>' +
          '<select id="bdStopMode" style="width:110px"><option value="keep">不變更</option><option value="set">設為</option><option value="clear">清空(不限制)</option></select> ' +
          '<input type="date" id="bdStop2" value="' + todayStr() + '"></div>' +
        '<div style="margin-bottom:8px"><b>上架狀態</b><br>' +
          '<select id="bdShelf" style="width:110px"><option value="keep">不變更</option><option value="on">設為上架</option><option value="off">設為下架</option></select></div>' +
        '<div style="margin-bottom:10px"><b>限量數量（全部同一個值）</b><br>' +
          '<select id="bdQtyMode" style="width:110px"><option value="keep">不變更</option><option value="set">設為</option></select> ' +
          '<input type="number" id="bdQty" value="15" min="0" step="1" style="width:80px"></div>' +
        '<button id="bdGo" style="width:100%;padding:9px;background:#2c7be5;color:#fff;border:0;border-radius:5px;font-weight:bold;cursor:pointer">開始批次修改</button>' +
        '<button id="bdItems" style="width:100%;margin-top:6px;padding:8px;background:#5a6b82;color:#fff;border:0;border-radius:5px;cursor:pointer">逐項設定數量／照片 →</button>' +
        '<hr style="margin:10px 0;border:0;border-top:1px solid #ddd">' +
        '<button id="bdCompareBtn" style="width:100%;padding:8px;background:#2e7d5b;color:#fff;border:0;border-radius:5px;cursor:pointer">比對廠商清單（PDF／文字）→</button>' +
        '<button id="bdPhotoScan" style="width:100%;margin-top:6px;padding:8px;background:#8e6a2e;color:#fff;border:0;border-radius:5px;cursor:pointer">檢查哪些商品沒照片</button>' +
        '<button id="bdRetire" style="width:100%;margin-top:6px;padding:8px;background:#9c4a3f;color:#fff;border:0;border-radius:5px;cursor:pointer">安全下架流程（先停賣再下架）→</button>' +
        diagHtml();
    } else if (w.type === 'edit') {
      body = '<div style="font-size:13px;color:#555">目前在商品的<b>編輯／新增</b>頁。<br>按系統的「返回」回到商品清單，就會出現批次功能。</div>' +
        diagHtml();
    } else {
      body = '<div style="font-size:13px;color:#555">✅ 外掛已載入。<br>請從左邊選單進入「<b>編輯商品</b>」。</div>' +
        diagHtml();
    }

    box.innerHTML =
      '<div style="background:#3b5ea8;color:#fff;padding:8px 12px;font-weight:bold;display:flex;justify-content:space-between;align-items:center">' +
        '<span>批次編輯商品</span><span id="bdMin" style="cursor:pointer;font-weight:normal">－</span></div>' +
      '<div id="bdBody" style="padding:12px">' + body +
      (log.length
        ? '<div style="margin-top:12px"><b style="font-size:13px">紀錄</b>' +
          '<div style="max-height:180px;overflow:auto;font-size:12px;background:#f7f7f7;border:1px solid #ddd;padding:6px;margin-top:4px">' +
          log.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') +
          '</div><button id="bdClear" style="margin-top:6px;font-size:12px">清除紀錄</button></div>'
        : '') +
      '</div>';

    P.body.appendChild(box);
    lastSig = signature();

    P.getElementById('bdMin').onclick = function () {
      var b = P.getElementById('bdBody');
      b.style.display = b.style.display === 'none' ? 'block' : 'none';
      this.textContent = b.style.display === 'none' ? '＋' : '－';
    };

    var clr = P.getElementById('bdClear');
    if (clr) clr.onclick = function () { clearLog(); render(); };

    var stop = P.getElementById('bdStop');
    if (stop) stop.onclick = function () { stopFlag = true; status = '停止中…'; render(); };

    // --- 逐項設定畫面 ---
    var qtyRows = box.querySelectorAll('.bdQtyRow');
    for (var a = 0; a < qtyRows.length; a++) {
      qtyRows[a].oninput = function () { items[+this.getAttribute('data-i')].qty = this.value; };
    }
    var fileRows = box.querySelectorAll('.bdFileRow');
    for (var b2 = 0; b2 < fileRows.length; b2++) {
      fileRows[b2].onchange = function () {
        var it = items[+this.getAttribute('data-i')];
        it.file = this.files && this.files[0] ? this.files[0] : null;
        it.note = '';
        if (it.file) {
          var chk = uploadFileName(it.file);
          if (chk.err) it.note = chk.err;
          else if (it.file.size > 4 * 1024 * 1024) it.note = '照片超過 4MB，可能會被系統擋下';
        }
        render();
      };
    }

    var bulk = P.getElementById('bdBulkFiles');
    if (bulk) bulk.onchange = function () {
      var fs = this.files || [];
      var matched = 0, unmatched = [];
      for (var i = 0; i < fs.length; i++) {
        var f = fs[i];
        var base = f.name.replace(/\.[^.]+$/, '').trim();
        var hit = null;
        for (var j = 0; j < items.length; j++) if (items[j].name === base) { hit = items[j]; break; }
        if (!hit) for (var k = 0; k < items.length; k++) {
          if (items[k].name.indexOf(base) >= 0 || base.indexOf(items[k].name) >= 0) { hit = items[k]; break; }
        }
        if (hit) {
          hit.file = f;
          var chk2 = uploadFileName(f);
          hit.note = chk2.err ? chk2.err : (f.size > 4 * 1024 * 1024 ? '照片超過 4MB，可能會被系統擋下' : '');
          matched++;
        } else unmatched.push(f.name);
      }
      render();
      var m = '配對成功 ' + matched + ' 張。';
      if (unmatched.length) m += '\n\n找不到對應商品的檔案：\n' + unmatched.join('\n');
      TOP_ALERT(m);
    };

    var back = P.getElementById('bdItemsBack');
    if (back) back.onclick = function () { mode = 'settings'; render(); };

    var itemsGo = P.getElementById('bdItemsGo');
    if (itemsGo) itemsGo.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      var changed = 0, photos = 0;
      for (var i = 0; i < items.length; i++) {
        if (String(items[i].qty).trim() !== String(items[i].origQty).trim()) changed++;
        if (items[i].file) photos++;
      }
      if (!changed && !photos && !optsSummary(pendingOpts)) {
        TOP_ALERT('沒有任何要修改的內容'); return;
      }
      var msg = '要處理 ' + items.length + ' 個商品：\n' +
        optsSummary(pendingOpts) +
        '‧限量數量有更動：' + changed + ' 筆\n' +
        '‧要換照片：' + photos + ' 張\n\n確定開始？';
      if (!TOP_CONFIRM(msg)) return;
      clearLog();
      runBackground(items, pendingOpts, ww.doc);
    };

    // --- 比對畫面 ---
    var vt = P.getElementById('bdVText');
    if (vt) vt.oninput = function () { vendorText = this.value; };

    var pdfIn = P.getElementById('bdPdf');
    if (pdfIn) pdfIn.onchange = function () {
      var f = this.files && this.files[0];
      if (!f) return;
      var ta = P.getElementById('bdVText');
      ta.value = '讀取中…';
      var job = /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? pdfToText(f) : f.text();
      job.then(function (t) {
        vendorText = t;
        var pr = parseVendorText(t);
        vendorItems = pr.items; vendorSkipped = pr.skipped;
        if (!vendorItems.length) {
          ta.value = t;
          TOP_ALERT('這個檔案解析不出商品（已略過 ' + vendorSkipped.length + ' 行）。\n可以看一下原始文字，或改用複製貼上。');
          return;
        }
        cmpStage = 'parsed'; showSkipped = false; showRaw = false; render();
      }).catch(function (e) { ta.value = ''; TOP_ALERT(e && e.message ? e.message : String(e)); });
    };

    var parseBtn = P.getElementById('bdParse');
    if (parseBtn) parseBtn.onclick = function () {
      vendorText = P.getElementById('bdVText').value;
      var pr = parseVendorText(vendorText);
      vendorItems = pr.items; vendorSkipped = pr.skipped;
      if (!vendorItems.length) {
        TOP_ALERT('解析不出任何商品。\n已略過 ' + vendorSkipped.length + ' 行。\n請確認是「一行一個商品」的格式。'); return;
      }
      cmpStage = 'parsed'; showSkipped = false; showRaw = false; render();
    };

    var cmpBack = P.getElementById('bdCmpBack');
    if (cmpBack) cmpBack.onclick = function () { mode = 'settings'; render(); };

    var vn = box.querySelectorAll('.bdVName');
    for (var x1 = 0; x1 < vn.length; x1++) vn[x1].oninput = function () { vendorItems[+this.getAttribute('data-i')].name = this.value; };
    var vp = box.querySelectorAll('.bdVPrice');
    for (var x2 = 0; x2 < vp.length; x2++) vp[x2].oninput = function () { vendorItems[+this.getAttribute('data-i')].price = this.value; };
    var vq = box.querySelectorAll('.bdVQty');
    for (var x3 = 0; x3 < vq.length; x3++) vq[x3].oninput = function () { vendorItems[+this.getAttribute('data-i')].qty = this.value; };
    var vd = box.querySelectorAll('.bdVDel');
    for (var x4 = 0; x4 < vd.length; x4++) vd[x4].onclick = function () {
      vendorItems.splice(+this.getAttribute('data-i'), 1); render();
    };

    var tgSkip = P.getElementById('bdToggleSkip');
    if (tgSkip) tgSkip.onclick = function (e) { e.preventDefault(); showSkipped = !showSkipped; render(); };
    var tgRaw = P.getElementById('bdToggleRaw');
    if (tgRaw) tgRaw.onclick = function (e) { e.preventDefault(); showRaw = !showRaw; render(); };

    var reparse = P.getElementById('bdReparse');
    if (reparse) reparse.onclick = function () { cmpStage = 'input'; render(); };
    var reparse2 = P.getElementById('bdReparse2');
    if (reparse2) reparse2.onclick = function () { cmpStage = 'parsed'; render(); };

    var cmpGo = P.getElementById('bdCompare');
    if (cmpGo) cmpGo.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      var sysRows = collectRows(ww.doc, false);
      sysShops = []; sysCats = [];
      sysRows.forEach(function (r) {
        if (r.shop && sysShops.indexOf(r.shop) < 0) sysShops.push(r.shop);
        if (r.cat && sysCats.indexOf(r.cat) < 0) sysCats.push(r.cat);
      });
      suggestions = buildSuggestions(sysRows, vendorItems);
      suggestions.forEach(function (g) {
        if (g.type !== 'new') return;
        g.shop = g.vendor.shop || (sysShops.length === 1 ? sysShops[0] : '');
        g.cat = g.vendor.cat || '';
        g.file = null;
      });
      cmpStage = 'result'; render();
    };

    var sugBoxes = box.querySelectorAll('.bdSug');
    for (var x5 = 0; x5 < sugBoxes.length; x5++) {
      sugBoxes[x5].onchange = function () { suggestions[+this.getAttribute('data-i')].apply = this.checked; };
    }

    var nsAll = P.getElementById('bdNewApplyAll');
    if (nsAll) nsAll.onclick = function () {
      var sv = P.getElementById('bdNewShopAll').value, cv = P.getElementById('bdNewCatAll').value;
      suggestions.forEach(function (g) {
        if (g.type !== 'new') return;
        if (sv) g.shop = sv;
        if (cv) g.cat = cv;
        g.apply = true;
      });
      render();
    };
    var nShelf = P.getElementById('bdNewShelf');
    if (nShelf) nShelf.onchange = function () { newOpts.shelf = this.checked ? 'on' : 'off'; };
    var nWk = box.querySelectorAll('.bdNewWk');
    for (var y1 = 0; y1 < nWk.length; y1++) nWk[y1].onchange = function () {
      var v = this.value, k = newOpts.week.indexOf(v);
      if (this.checked && k < 0) newOpts.week.push(v);
      if (!this.checked && k >= 0) newOpts.week.splice(k, 1);
    };
    var nShop = box.querySelectorAll('.bdNewShop');
    for (var y2 = 0; y2 < nShop.length; y2++) nShop[y2].onchange = function () {
      suggestions[+this.getAttribute('data-i')].shop = this.value;
    };
    var nCat = box.querySelectorAll('.bdNewCat');
    for (var y3 = 0; y3 < nCat.length; y3++) nCat[y3].onchange = function () {
      suggestions[+this.getAttribute('data-i')].cat = this.value;
    };
    var nFile = box.querySelectorAll('.bdNewFile');
    for (var y4 = 0; y4 < nFile.length; y4++) nFile[y4].onchange = function () {
      suggestions[+this.getAttribute('data-i')].file = this.files && this.files[0] ? this.files[0] : null;
      render();
    };

    var csm = P.getElementById('bdCmpSaleMode');
    if (csm) {
      csm.value = cmpDates.saleMode;
      csm.onchange = function () { cmpDates.saleMode = this.value; };
      P.getElementById('bdCmpSale').oninput = function () { cmpDates.saleDate = this.value; };
      var csm2 = P.getElementById('bdCmpStopMode');
      csm2.value = cmpDates.stopMode;
      csm2.onchange = function () { cmpDates.stopMode = this.value; };
      P.getElementById('bdCmpStop').oninput = function () { cmpDates.stopDate = this.value; };
    }

    var missRadios = box.querySelectorAll('input[name="bdMissAct"]');
    for (var y5 = 0; y5 < missRadios.length; y5++) missRadios[y5].onchange = function () {
      missingAction = this.value; render();
    };

    var applyBtn = P.getElementById('bdApply');
    if (applyBtn) applyBtn.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      var dOpts = {
        saleDateMode: cmpDates.saleMode,
        saleDate: toSlash(P.getElementById('bdCmpSale') ? P.getElementById('bdCmpSale').value : ''),
        stopDateMode: cmpDates.stopMode,
        stopDate: toSlash(P.getElementById('bdCmpStop') ? P.getElementById('bdCmpStop').value : ''),
        onShelf: 'keep', qtyMode: 'keep', qty: ''
      };
      var queue = [], addedToRetire = 0;
      suggestions.forEach(function (g) {
        if (!g.apply) return;
        if (g.type === 'update') {
          queue.push({
            shop: g.row.shop, name: g.row.name, target: g.row.target,
            qty: (g.vendor.qty !== '' ? g.vendor.qty : g.row.qty), origQty: g.row.qty,
            price: (g.vendor.price !== '' ? g.vendor.price : ''), origPrice: g.row.price
          });
        } else if (g.type === 'missing') {
          if (missingAction === 'now') {
            queue.push({
              shop: g.row.shop, name: g.row.name, target: g.row.target,
              qty: g.row.qty, origQty: g.row.qty, shelf: 'off'
            });
          } else {
            // 安全流程：加入待下架清單，並把限量數設為 0（已經是 0 的就只加清單）
            var dup = retireList.some(function (x) { return x.shop === g.row.shop && x.name === g.row.name; });
            if (!dup) { retireList.push({ shop: g.row.shop, name: g.row.name, pre: null }); }
            addedToRetire++;
            if (digitsOnly(g.row.qty) !== '0') {
              queue.push({
                shop: g.row.shop, name: g.row.name, target: g.row.target,
                qty: '0', origQty: g.row.qty
              });
            }
          }
        } else if (g.type === 'new') {
          queue.push({
            create: true, shop: g.shop, cat: g.cat, name: g.vendor.name,
            price: g.vendor.price, qty: g.vendor.qty, file: g.file,
            shelf: newOpts.shelf,
            week: (g.vendor.week ? g.vendor.week.split(',').map(function (x) { return x.trim(); }).filter(Boolean) : newOpts.week.slice()),
            saleDate: dOpts.saleDateMode === 'set' ? dOpts.saleDate : '',
            stopDate: dOpts.stopDateMode === 'set' ? dOpts.stopDate : ''
          });
        }
      });
      var bad = queue.filter(function (q) { return q.create && (!q.shop || !q.cat); });
      if (bad.length) {
        TOP_ALERT('有 ' + bad.length + ' 個要新增的商品還沒選商店或類別：\n' +
          bad.map(function (q) { return '・' + q.name; }).join('\n')); return;
      }
      if (addedToRetire) { saveRetire(); }
      if (!queue.length) {
        if (addedToRetire) {
          TOP_ALERT('已把 ' + addedToRetire + ' 項加入待下架清單（限量數本來就是 0，不需要再修改）。\n' +
            '接下來到「安全下架流程」按②查詢預購狀況。');
          mode = 'retire'; render(); return;
        }
        TOP_ALERT('沒有勾選任何要套用的項目'); return;
      }
      var nCreate = queue.filter(function (q) { return q.create; }).length;
      if (!TOP_CONFIRM('要處理 ' + queue.length + ' 筆：\n‧新增商品 ' + nCreate + ' 筆\n‧修改既有商品 ' +
        (queue.length - nCreate) + ' 筆\n' +
        (addedToRetire ? '‧加入待下架清單並把限量數設 0：' + addedToRetire + ' 項（不會馬上下架）\n' : '') +
        optsSummary(dOpts) + '\n確定開始？')) return;
      if (addedToRetire) afterRunMode = 'retire';
      clearLog();
      runBackground(queue, dOpts, ww.doc);
    };

    // --- 照片檢查畫面 ---
    var phBack = P.getElementById('bdPhotoBack');
    if (phBack) phBack.onclick = function () { mode = 'settings'; render(); };
    var phToItems = P.getElementById('bdPhotoToItems');
    if (phToItems) phToItems.onclick = function () {
      pendingOpts = { saleDateMode: 'keep', stopDateMode: 'keep', onShelf: 'keep', qtyMode: 'keep', qty: '' };
      items = photoResult.map(function (r) {
        return { shop: r.shop, name: r.name, target: r.target, qty: r.qty, origQty: r.qty, file: null, note: '' };
      });
      mode = 'items'; render();
    };

    // --- 安全下架畫面 ---
    var retAdd = P.getElementById('bdRetAdd');
    if (retAdd) retAdd.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      var rows = collectRows(ww.doc, true);
      if (!rows.length) { TOP_ALERT('請先在下面的商品清單勾選要淘汰的商品'); return; }
      var added = 0;
      rows.forEach(function (r) {
        var dup = retireList.some(function (x) { return x.shop === r.shop && x.name === r.name; });
        if (!dup) { retireList.push({ shop: r.shop, name: r.name, pre: null }); added++; }
      });
      saveRetire(); render();
      TOP_ALERT('加入 ' + added + ' 項（重複的已略過）');
    };

    var retDel = box.querySelectorAll('.bdRetDel');
    for (var z1 = 0; z1 < retDel.length; z1++) retDel[z1].onclick = function () {
      retireList.splice(+this.getAttribute('data-i'), 1); saveRetire(); render();
    };

    var retClear = P.getElementById('bdRetClear');
    if (retClear) retClear.onclick = function () {
      if (!TOP_CONFIRM('要清空整份待下架清單嗎？（不會改到系統資料）')) return;
      retireList = []; saveRetire(); render();
    };

    var retBack = P.getElementById('bdRetBack');
    if (retBack) retBack.onclick = function () { mode = 'settings'; render(); };

    var retS1 = P.getElementById('bdRetStep1');
    if (retS1) retS1.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      if (!retireList.length) { TOP_ALERT('清單是空的'); return; }
      var queue = [], skipped = [], missing = [];
      retireList.forEach(function (r) {
        var row = findRowIn(ww.doc, r);
        if (!row) { missing.push(r.name); return; }
        if (digitsOnly(row.qty) === '0') { skipped.push(r.name); return; }
        queue.push({ shop: r.shop, name: r.name, target: row.target, qty: '0', origQty: row.qty });
      });
      if (!queue.length) {
        TOP_ALERT('沒有需要處理的項目。\n' +
          (skipped.length ? '已經是 0：' + skipped.length + ' 項\n' : '') +
          (missing.length ? '清單上找不到：' + missing.join('、') : ''));
        return;
      }
      if (!TOP_CONFIRM('要把 ' + queue.length + ' 項的限量數設為 0（學生無法再預購，已預購的不受影響）。\n' +
        (skipped.length ? '已經是 0 而略過：' + skipped.length + ' 項\n' : '') +
        (missing.length ? '清單上找不到而略過：' + missing.join('、') + '\n' : '') + '\n確定開始？')) return;
      clearLog(); afterRunMode = 'retire';
      runBackground(queue, { saleDateMode: 'keep', stopDateMode: 'keep', onShelf: 'keep', qtyMode: 'keep', qty: '' }, ww.doc);
    };

    var retCheck = P.getElementById('bdRetCheck');
    if (retCheck) retCheck.onclick = function () {
      if (!retireList.length) { TOP_ALERT('清單是空的'); return; }
      retDates.d1 = P.getElementById('bdRetD1').value;
      retDates.d2 = P.getElementById('bdRetD2').value;
      var d1 = toSlash(retDates.d1), d2 = toSlash(retDates.d2);
      if (!d1 || !d2) { TOP_ALERT('請選好日期區間'); return; }

      var wl = workDoc();
      var baseUrl = (wl.doc && wl.doc.URL) || location.href;

      status = '查詢 ' + d1 + ' ~ ' + d2 + ' 的預購…';
      mode = 'running'; render();

      Promise.all([fetchPreorders(d1, d2), getShopMap(baseUrl)]).then(function (arr) {
        var pr = arr[0], shopMap = arr[1] || {};
        // 商店名稱 → 代號
        var nameToCode = {};
        Object.keys(shopMap).forEach(function (code) { nameToCode[normName(shopMap[code])] = code; });

        var scoped = 0, loose = 0;
        retireList.forEach(function (r) {
          var n = normName(r.name);
          var code = nameToCode[normName(r.shop)];
          var hit;
          if (pr.hasShopCol && code) {
            // 有商店欄位又知道代號 → 只認這家商店的數字，沒出現就是 0
            hit = pr.byShop[normName(code) + '|' + n];
            if (hit === undefined) hit = pr.byShop[normName(r.shop) + '|' + n];
            r.pre = (hit === undefined ? 0 : hit);
            scoped++;
          } else {
            // 分不出商店時，用全部商店的加總（寧可高估，也不要誤判成可下架）
            r.pre = pr.byName[n] || 0;
            loose++;
          }
        });

        addLog('■ 預購查詢完成（' + d1 + '~' + d2 + '）' +
          (pr.found ? '' : '：這段期間完全沒有訂單'));
        if (loose) addLog('※ 有 ' + loose + ' 項分不出商店，用的是全部商店的加總（數字可能偏高）');
        retireList.forEach(function (r) {
          addLog((r.pre ? '⚠ ' : '✅ ') + r.shop + ' / ' + r.name + '：' + r.pre + ' 份');
        });
      }).catch(function (e) {
        addLog('✖ 預購查詢失敗：' + (e && e.message ? e.message : e));
        TOP_ALERT('預購查詢失敗：' + (e && e.message ? e.message : e));
      }).then(function () { status = ''; mode = 'retire'; render(); });
    };

    var retS3 = P.getElementById('bdRetStep3');
    if (retS3) retS3.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      var targets = retireList.filter(function (r) { return r.pre === 0; });
      if (!targets.length) { TOP_ALERT('目前沒有「已確認無預購」的項目。\n請先按②查詢預購狀況。'); return; }
      var queue = [], missing = [];
      targets.forEach(function (r) {
        var row = findRowIn(ww.doc, r);
        if (!row) { missing.push(r.name); return; }
        queue.push({ shop: r.shop, name: r.name, target: row.target, shelf: 'off', qty: row.qty, origQty: row.qty });
      });
      if (!queue.length) { TOP_ALERT('清單上找不到這些商品：' + missing.join('、')); return; }
      if (!TOP_CONFIRM('要下架這 ' + queue.length + ' 項（已確認期間內沒有預購）：\n' +
        queue.map(function (q) { return '・' + q.name; }).join('\n') + '\n\n確定？')) return;
      clearLog(); afterRunMode = 'retire';
      var names = queue.map(function (q) { return q.shop + '|' + q.name; });
      afterRunHook = function (done) {
        if (!done) return;
        retireList = retireList.filter(function (r) { return names.indexOf(r.shop + '|' + r.name) < 0; });
        saveRetire();
        addLog('■ 已從待下架清單移除 ' + names.length + ' 項');
      };
      runBackground(queue, { saleDateMode: 'keep', stopDateMode: 'keep', onShelf: 'keep', qtyMode: 'keep', qty: '' }, ww.doc);
    };

    // --- 設定畫面 ---
    var retBtn = P.getElementById('bdRetire');
    if (retBtn) retBtn.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      retireList = loadRetire(); mode = 'retire'; render();
    };

    var cmpBtn = P.getElementById('bdCompareBtn');
    if (cmpBtn) cmpBtn.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      cmpStage = 'input'; mode = 'compare'; render();
    };

    var phScan = P.getElementById('bdPhotoScan');
    if (phScan) phScan.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      var rows = collectRows(ww.doc, true);
      var all = false;
      if (!rows.length) { rows = collectRows(ww.doc, false); all = true; }
      if (!rows.length) { TOP_ALERT('清單上沒有商品'); return; }
      if (!TOP_CONFIRM('要檢查 ' + rows.length + ' 個商品' + (all ? '（整頁，因為你沒有勾選）' : '（你勾選的）') +
        '有沒有照片。\n這只是讀取，不會改到任何資料。\n大約需要 ' + Math.ceil(rows.length * 0.4) + ' 秒，確定開始？')) return;
      clearLog();
      scanPhotos(rows, ww.doc);
    };

    var toItems = P.getElementById('bdItems');
    if (toItems) toItems.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }
      var rows = collectRows(ww.doc, true);
      if (!rows.length) { TOP_ALERT('請先在清單勾選要修改的商品'); return; }
      pendingOpts = readOpts(P);
      pendingOpts.qtyMode = 'keep';   // 逐項模式改用表格裡的值
      items = rows.map(function (r) {
        return { shop: r.shop, name: r.name, target: r.target, qty: r.qty, origQty: r.qty, file: null, note: '' };
      });
      mode = 'items';
      render();
    };

    var diag = P.getElementById('bdDiag');
    if (diag) diag.onclick = function () {
      var out = P.getElementById('bdDiagOut');
      out.style.display = 'block';
      out.value = fullDiag();
      out.select();
      var cp = P.getElementById('bdDiagCopy');
      if (cp) cp.style.display = 'block';
    };
    var diagCopy = P.getElementById('bdDiagCopy');
    if (diagCopy) diagCopy.onclick = function () {
      var out = P.getElementById('bdDiagOut');
      out.select();
      try {
        if (navigator.clipboard) navigator.clipboard.writeText(out.value);
        else document.execCommand('copy');
        this.textContent = '已複製 ✓';
      } catch (e) { this.textContent = '複製失敗，請手動全選'; }
    };

    var go = P.getElementById('bdGo');
    if (go) go.onclick = function () {
      var ww = workDoc();
      if (ww.type !== 'list') { TOP_ALERT('請先回到商品清單頁'); return; }

      var cs = String(ww.doc.characterSet || '').toUpperCase();
      if (cs && cs.indexOf('UTF-8') < 0) {
        TOP_ALERT('這個頁面的文字編碼是 ' + cs + '，背景送出可能造成中文亂碼，為安全起見停止。');
        return;
      }

      var opts = readOpts(P);
      if (opts.saleDateMode === 'keep' && opts.stopDateMode === 'keep' &&
          opts.onShelf === 'keep' && opts.qtyMode === 'keep') {
        TOP_ALERT('請至少選一項要修改的內容，或改用「逐項設定」'); return;
      }
      if (opts.qtyMode === 'set' && !/^\d+$/.test(String(opts.qty).trim())) {
        TOP_ALERT('限量數量請填 0 以上的整數'); return;
      }
      var rows = collectRows(ww.doc, true).map(function (r) {
        return { shop: r.shop, name: r.name, target: r.target };
      });
      if (!rows.length) { TOP_ALERT('請先在清單勾選要修改的商品'); return; }

      if (!TOP_CONFIRM('要修改 ' + rows.length + ' 個商品：\n' + optsSummary(opts) + '\n確定開始？')) return;
      clearLog();
      runBackground(rows, opts, ww.doc);
    };
  }

  setInterval(function () {
    try {
      var P = panelDoc();
      var alive = false, dd = allDocs();
      for (var i = 0; i < dd.length; i++) { if (dd[i].getElementById('bulkDatePanel')) { alive = true; break; } }
      if (mode === 'items' || mode === 'compare' || mode === 'photos' || mode === 'retire') { if (!alive) render(); return; }  // 這些畫面不自動重畫，以免蓋掉輸入
      if (signature() !== lastSig || !alive) render();
    } catch (e) { }
  }, 600);

  retireList = loadRetire();
  render();
})();

}).call(W, W); } },
{ id: "orderReportPanel", name: "訂餐報表產生器", icon: "🧾", hint: "先查出「班級訂餐商品統計表」或「訂餐查詢(明細)」", panel: "orderReportPanel", site: "eschool", auto: false, run: function () { (function (window) {
(function () {
  'use strict';

  var PANEL_ID = 'orderReportPanel';
  var OVERLAY_ID = 'orderReportOverlay';
  var LS_KEY = 'orderReport.shopNames';

  var DEFAULT_SHOPS = {
    '001': '自助餐',
    '002': '丼飯',
    '003': '麵食區',
    '004': '早餐區(中午取餐)'
  };

  /* ---------- 小工具 ---------- */

  function txt(el) {
    return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  }
  /* 只取文字、不觸發版面計算 —— 大表格用 innerText 會很慢，輪詢時尤其明顯 */
  function ctxt(el) {
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function el(tag, props, css) {
    var n = document.createElement(tag);
    if (props) for (var k in props) n[k] = props[k];
    if (css) n.setAttribute('style', css);
    return n;
  }

  /* ---------- 找到資料表（可能在 iframe 裡） ---------- */

  function allDocs() {
    var out = [];
    (function walk(w, depth) {
      if (depth > 6) return;
      var d;
      try { d = w.document; } catch (e) { return; }
      if (!d) return;
      out.push(d);
      var fs;
      try { fs = w.frames; } catch (e) { return; }
      for (var i = 0; i < fs.length; i++) {
        try { walk(fs[i], depth + 1); } catch (e) { /* 跨網域，略過 */ }
      }
    })(window.top || window, 0);
    return out;
  }

  function findStatTable() {
    var docs = allDocs(), best = null, bestRows = -1, i, j;
    for (i = 0; i < docs.length; i++) {
      var cells;
      try { cells = docs[i].querySelectorAll('td,th'); } catch (e) { continue; }
      for (j = 0; j < cells.length; j++) {
        var c = cells[j];
        if (c.closest && c.closest('#' + PANEL_ID)) continue;      // 排除自己的面板
        if (c.closest && c.closest('#' + OVERLAY_ID)) continue;    // 排除預覽視窗
        var t = ctxt(c);
        if (t !== '商店代號' && t !== '商店代碼' && t !== '商店編號') continue;
        var table = c.closest ? c.closest('table') : null;
        if (!table) continue;
        if ((table.textContent || '').indexOf('商品名稱') < 0) continue;
        if (table.rows.length > bestRows) { bestRows = table.rows.length; best = table; }
      }
    }
    return best;
  }

  /* ---------- 把表格展開成格子（處理 rowspan / colspan） ---------- */

  function tableToGrid(table) {
    var grid = [], rows = table.rows, r, i, j;
    for (r = 0; r < rows.length; r++) {
      if (!grid[r]) grid[r] = [];
      var cells = rows[r].cells, c = 0;
      for (i = 0; i < cells.length; i++) {
        while (grid[r][c] !== undefined) c++;
        var cell = cells[i];
        var rs = cell.rowSpan || 1, cs = cell.colSpan || 1;
        var v = ctxt(cell);
        for (var a = 0; a < rs; a++) {
          if (!grid[r + a]) grid[r + a] = [];
          for (var b = 0; b < cs; b++) grid[r + a][c + b] = v;
        }
        c += cs;
      }
    }
    for (r = 0; r < grid.length; r++) {
      for (j = 0; j < grid[r].length; j++) if (grid[r][j] === undefined) grid[r][j] = '';
    }
    return grid;
  }

  /* ---------- 解析成資料列 ---------- */

  function parseTable(table) {
    var grid = tableToGrid(table);
    var head = -1, col = {}, r, i;

    for (r = 0; r < grid.length && head < 0; r++) {
      var map = {};
      for (i = 0; i < grid[r].length; i++) {
        var t = grid[r][i];
        if (t === '班級') map.cls = i;
        else if (t === '數量') map.qty = i;
        else if (t === '商品名稱') map.name = i;
        else if (t === '商店代號' || t === '商店代碼' || t === '商店編號') map.code = i;
        else if (t === '售價') map.price = i;
      }
      if (map.cls !== undefined && map.name !== undefined && map.code !== undefined) {
        head = r; col = map;
      }
    }
    if (head < 0) return null;

    var recs = [];
    for (r = head + 1; r < grid.length; r++) {
      var row = grid[r];
      var cls = (row[col.cls] || '').replace(/[：:\s]/g, '');
      var name = (row[col.name] || '').trim();
      var code = (row[col.code] || '').trim();
      var qty = parseInt((row[col.qty] || '').replace(/[^\d-]/g, ''), 10);
      if (!name || !code) continue;             // 合計列 / 空白列
      if (cls.indexOf('合計') >= 0) continue;
      if (!cls) continue;
      if (!isFinite(qty) || qty <= 0) continue;
      var price = col.price === undefined ? 0
        : (parseInt((row[col.price] || '').replace(/[^\d-]/g, ''), 10) || 0);
      recs.push({ cls: cls, name: name, code: code, qty: qty, price: price });
    }
    return recs;
  }

  function findDate() {
    var docs = allDocs(), i;
    for (i = 0; i < docs.length; i++) {
      var b;
      try { b = docs[i].body; } catch (e) { continue; }
      if (!b) continue;
      var m = (b.innerText || '').match(/取餐日期[：:]\s*([\d]{4}[\/\-][\d]{1,2}[\/\-][\d]{1,2})/);
      if (m) return m[1].replace(/-/g, '/');
    }
    for (i = 0; i < docs.length; i++) {
      var ins;
      try { ins = docs[i].querySelectorAll('input'); } catch (e) { continue; }
      for (var j = 0; j < ins.length; j++) {
        var v = (ins[j].value || '').trim();
        if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}$/.test(v)) return v.replace(/-/g, '/');
      }
    }
    return '';
  }

  /* ---------- 商店名稱對照 ---------- */

  function loadShops() {
    var m = {}, k;
    for (k in DEFAULT_SHOPS) m[k] = DEFAULT_SHOPS[k];
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        for (k in o) if (o[k]) m[k] = o[k];
      }
    } catch (e) { /* 忽略 */ }
    return m;
  }
  function saveShops(m) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(m)); } catch (e) { /* 忽略 */ }
  }
  function shopLabel(code, shops) {
    var n = shops[code];
    return n ? n : '商店 ' + code;
  }

  /* ---------- 整理資料 ---------- */

  // 依「班級 → 商店 → 品項」彙整
  function groupByClass(recs) {
    var order = [], map = {};
    recs.forEach(function (r) {
      if (!map[r.cls]) { map[r.cls] = { cls: r.cls, codeOrder: [], byCode: {}, total: 0, amount: 0 }; order.push(r.cls); }
      var g = map[r.cls];
      if (!g.byCode[r.code]) { g.byCode[r.code] = { code: r.code, items: [], byName: {}, total: 0 }; g.codeOrder.push(r.code); }
      var s = g.byCode[r.code];
      if (s.byName[r.name] === undefined) { s.byName[r.name] = s.items.length; s.items.push({ name: r.name, qty: 0 }); }
      s.items[s.byName[r.name]].qty += r.qty;
      s.total += r.qty; g.total += r.qty; g.amount += r.qty * r.price;
    });
    order.sort(function (a, b) { return a.localeCompare(b, 'zh-Hant', { numeric: true }); });
    map._order = order;
    return map;
  }

  // 依「商店 → 班級 → 品項」彙整
  function groupByShop(recs) {
    var order = [], map = {};
    recs.forEach(function (r) {
      if (!map[r.code]) { map[r.code] = { code: r.code, clsOrder: [], byCls: {}, items: [], byName: {}, total: 0 }; order.push(r.code); }
      var g = map[r.code];
      if (!g.byCls[r.cls]) { g.byCls[r.cls] = { cls: r.cls, items: [], byName: {}, total: 0 }; g.clsOrder.push(r.cls); }
      var c = g.byCls[r.cls];
      if (c.byName[r.name] === undefined) { c.byName[r.name] = c.items.length; c.items.push({ name: r.name, qty: 0 }); }
      c.items[c.byName[r.name]].qty += r.qty;
      c.total += r.qty;
      if (g.byName[r.name] === undefined) { g.byName[r.name] = g.items.length; g.items.push({ name: r.name, qty: 0 }); }
      g.items[g.byName[r.name]].qty += r.qty;
      g.total += r.qty;
      g.clsOrder.sort(function (a, b) { return a.localeCompare(b, 'zh-Hant', { numeric: true }); });
    });
    order.sort(function (a, b) { return a.localeCompare(b, 'zh-Hant', { numeric: true }); });
    map._order = order;
    return map;
  }

  /* ---------- 報表樣式 ---------- */

  /* 列印字級：所有尺寸都用 em 表示，只要改 .page 的 font-size 就整份等比放大，
     版面（欄寬比例、合併儲存格、分頁規則）完全不變。 */
  var FONT_KEY = 'orderReport.fontPx';
  var FONT_OPTS = [
    { v: 16, t: '標準' },
    { v: 19, t: '大（預設）' },
    { v: 22, t: '特大' },
    { v: 25, t: '超大' }
  ];
  function loadFont() {
    var n = 0;
    try { n = parseInt(localStorage.getItem(FONT_KEY), 10); } catch (e) { }
    return (n >= 12 && n <= 40) ? n : 19;
  }
  function saveFont(n) {
    try { localStorage.setItem(FONT_KEY, String(n)); } catch (e) { }
  }

  function reportCss(fontPx) {
    return [
      '@page{size:A4 portrait;margin:12mm 10mm}',
      '*{box-sizing:border-box}',
      'body{margin:0;padding:0;background:#f0f2f5;',
      '  font-family:"Microsoft JhengHei","PingFang TC","Heiti TC",sans-serif;color:#111}',
      '.bar{position:sticky;top:0;background:#2c3e50;color:#fff;padding:10px 16px;display:flex;',
      '  gap:10px;align-items:center;font-size:14px;z-index:9}',
      '.bar button{font-size:14px;padding:7px 16px;border:0;border-radius:6px;background:#f39c12;',
      '  color:#fff;font-weight:bold;cursor:pointer}',
      '.bar .hint{opacity:.8}',
      '.page{background:#fff;width:210mm;min-height:290mm;margin:14px auto;padding:10mm;',
      '  box-shadow:0 2px 10px rgba(0,0,0,.15);font-size:' + fontPx + 'px;',
      '  --pad:.4em .55em;--lh:1.4}',
      '.ttl{font-size:1.5em;font-weight:bold;text-align:center;margin:0 0 .25em}',
      '.sub{font-size:.95em;text-align:center;color:#333;margin:0 0 .7em}',
      '.sub b{font-size:1.1em}',
      'table{width:100%;border-collapse:collapse;table-layout:fixed}',
      'th,td{border:1px solid #444;padding:var(--pad);line-height:var(--lh);font-size:1em;',
      '  vertical-align:middle;word-break:break-all}',
      'thead th{background:#dfe6ee;text-align:center;font-size:1em}',
      'td.c{text-align:center}',
      'td.shop,td.cls{text-align:center;font-weight:bold;background:#f5f8fb;font-size:1.08em}',
      'td.shop small,td.cls small{display:block;font-weight:normal;color:#555;font-size:.72em}',
      'td.qty{text-align:center;font-weight:bold;font-size:1.18em}',
      'td.chk{text-align:center;color:#aaa;font-size:1.25em}',
      'tfoot td{background:#f2f2f2;font-weight:bold;text-align:center;font-size:1.08em}',
      '.foot{margin-top:.7em;font-size:.82em;color:#555;display:flex;justify-content:space-between}',
      '@media print{',
      '  body{background:#fff}',
      '  .bar{display:none}',
      '  .page{width:auto;min-height:0;margin:0;padding:0;box-shadow:none;',
      '    page-break-after:always;break-after:page}',
      '  .page:last-child{page-break-after:auto;break-after:auto}',
      '  thead{display:table-header-group}',
      '  tr,td,th{page-break-inside:avoid;break-inside:avoid}',
      '}'
    ].join('\n');
  }

  /* 自動縮排：標了 data-fit 的頁面，先壓行距與內距，還是塞不下才縮字，
     每一頁各自判斷，內容少的頁面維持原本的大字。 */
  function fitScript(basePx) {
    return '<script>(function(){' +
      'var LV=[' +
      "['.4em .55em',1.4,1]," +
      "['.32em .5em',1.3,1]," +
      "['.24em .46em',1.2,1]," +
      "['.17em .42em',1.12,1]," +
      "['.13em .38em',1.06,1]," +
      "['.13em .38em',1.06,.95]," +
      "['.11em .34em',1.03,.9]," +
      "['.09em .3em',1.0,.85]," +
      "['.07em .28em',1.0,.8]," +
      "['.06em .26em',1.0,.75]," +
      "['.05em .24em',1.0,.7]," +
      "['.04em .22em',1.0,.65]" +
      '];' +
      'function run(){' +
      'var pr=document.createElement("div");' +
      'pr.style.cssText="position:absolute;visibility:hidden;height:100mm;width:1mm";' +
      'document.body.appendChild(pr);' +
      'var ppm=pr.offsetHeight/100;pr.parentNode.removeChild(pr);' +
      'if(!ppm)return;' +
      'var LIMIT=(297-24-4)*ppm;' +          /* A4 高 297mm，上下邊界各 12mm，再留 4mm 安全 */
      'var base=' + basePx + ';' +
      'var secs=document.querySelectorAll(\'section.page[data-fit]\');' +
      'for(var k=0;k<secs.length;k++){var sec=secs[k];' +
      'var inner=sec.querySelector(".fit");if(!inner)continue;' +
      'for(var i=0;i<LV.length;i++){' +
      'sec.style.setProperty("--pad",LV[i][0]);' +
      'sec.style.setProperty("--lh",LV[i][1]);' +
      'sec.style.fontSize=(base*LV[i][2])+"px";' +
      'if(inner.getBoundingClientRect().height<=LIMIT)break;' +
      '}}}' +
      'if(document.readyState==="complete")run();' +
      'else window.addEventListener("load",run);' +
      '})();<\/script>';
  }

  function wrapReport(title, bodyHtml, pageCount) {
    var fp = loadFont();
    return '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">' +
      '<title>' + esc(title) + '</title><style>' + reportCss(fp) + '</style></head><body>' +
      '<div class="bar"><button onclick="window.print()">🖨 列印 / 存成 PDF</button>' +
      '<span class="hint">共 ' + pageCount + ' 頁（每頁一張，直接按列印即可）</span></div>' +
      bodyHtml + fitScript(fp) + '</body></html>';
  }

  function pageFoot(note, sign) {
    return '<div class="foot"><span>' + esc(note) + '</span>' +
      '<span>' + esc(sign) + '：＿＿＿＿＿＿＿＿</span></div>';
  }

  /* ---------- 報表1：班級領餐單 ---------- */

  function buildReport1(recs, shops, date, onlyCls) {
    var g = groupByClass(recs), html = '', pages = 0;
    g._order.forEach(function (cls) {
      if (onlyCls && cls !== onlyCls) return;
      var c = g[cls];
      pages++;
      var rows = '';
      c.codeOrder.slice().sort().forEach(function (code) {
        var s = c.byCode[code];
        s.items.forEach(function (it, i) {
          rows += '<tr>';
          if (i === 0) {
            rows += '<td class="shop" rowspan="' + s.items.length + '">' +
              esc(shopLabel(code, shops)) +
              '<small>' + esc(code) + '　共 ' + s.total + ' 份</small></td>';
          }
          rows += '<td>' + esc(it.name) + '</td>' +
            '<td class="qty">' + it.qty + '</td>' +
            '<td class="chk">☐</td></tr>';
        });
      });
      html += '<section class="page" data-fit="1"><div class="fit">' +
        '<h1 class="ttl">' + esc(cls) + ' 班　訂餐領取單</h1>' +
        '<p class="sub">取餐日期：<b>' + esc(date) + '</b>　｜　全班合計 <b>' + c.total + '</b> 份</p>' +
        '<table><colgroup><col style="width:22%"><col><col style="width:14%"><col style="width:12%"></colgroup>' +
        '<thead><tr><th>商店</th><th>餐點品項</th><th>數量</th><th>清點</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td colspan="2">合計</td><td>' + c.total + '</td><td></td></tr></tfoot></table>' +
        pageFoot('※ 領餐時請逐項清點，數量不符請當場反映。', '領取人簽名') +
        '</div></section>';
    });
    if (!pages) return null;
    return wrapReport('班級領餐單 ' + date, html, pages);
  }

  /* ---------- 報表2：商家分班配送單 ---------- */

  function buildReport2(recs, shops, date, onlyCode) {
    var g = groupByShop(recs), html = '', pages = 0;
    g._order.forEach(function (code) {
      if (onlyCode && code !== onlyCode) return;
      var s = g[code];
      pages++;
      var rows = '';
      s.clsOrder.forEach(function (cls) {
        var c = s.byCls[cls];
        c.items.forEach(function (it, i) {
          rows += '<tr>';
          if (i === 0) {
            rows += '<td class="cls" rowspan="' + c.items.length + '">' + esc(cls) +
              '<small>共 ' + c.total + ' 份</small></td>';
          }
          rows += '<td>' + esc(it.name) + '</td>' +
            '<td class="qty">' + it.qty + '</td>' +
            '<td class="chk">☐</td></tr>';
        });
      });
      html += '<section class="page"><div class="fit">' +
        '<h1 class="ttl">' + esc(shopLabel(code, shops)) + '（' + esc(code) + '）　分班配送單</h1>' +
        '<p class="sub">取餐日期：<b>' + esc(date) + '</b>　｜　' + s.clsOrder.length +
        ' 個班級　｜　合計 <b>' + s.total + '</b> 份</p>' +
        '<table><colgroup><col style="width:16%"><col><col style="width:14%"><col style="width:12%"></colgroup>' +
        '<thead><tr><th>班級</th><th>餐點品項</th><th>數量</th><th>裝袋</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td colspan="2">合計</td><td>' + s.total + '</td><td></td></tr></tfoot></table>' +
        pageFoot('※ 依班級分裝，裝袋完成請打勾。', '裝袋人員') +
        '</div></section>';
    });
    if (!pages) return null;
    return wrapReport('商家分班配送單 ' + date, html, pages);
  }

  /* ---------- 報表3：商家製作總表 ---------- */

  function buildReport3(recs, shops, date, onlyCode) {
    var g = groupByShop(recs), html = '', pages = 0;
    g._order.forEach(function (code) {
      if (onlyCode && code !== onlyCode) return;
      var s = g[code];
      pages++;
      var items = s.items.slice().sort(function (a, b) {
        return b.qty - a.qty || a.name.localeCompare(b.name, 'zh-Hant');
      });
      var rows = items.map(function (it) {
        return '<tr><td>' + esc(it.name) + '</td>' +
          '<td class="qty">' + it.qty + '</td>' +
          '<td class="chk">☐</td></tr>';
      }).join('');
      html += '<section class="page" data-fit="1"><div class="fit">' +
        '<h1 class="ttl">' + esc(shopLabel(code, shops)) + '（' + esc(code) + '）　當日製作總表</h1>' +
        '<p class="sub">取餐日期：<b>' + esc(date) + '</b>　｜　' + items.length +
        ' 種品項　｜　合計 <b>' + s.total + '</b> 份</p>' +
        '<table><colgroup><col><col style="width:18%"><col style="width:14%"></colgroup>' +
        '<thead><tr><th>餐點品項</th><th>製作數量</th><th>完成</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td>合計</td><td>' + s.total + '</td><td></td></tr></tfoot></table>' +
        pageFoot('※ 先照本表做齊總量，再依「分班配送單」裝袋。', '製作人員') +
        '</div></section>';
    });
    if (!pages) return null;
    return wrapReport('商家製作總表 ' + date, html, pages);
  }

  /* ---------- 預覽視窗 ---------- */

  function showReport(html, title) {
    var old = document.getElementById(OVERLAY_ID);
    if (old) old.remove();

    var ov = el('div', { id: OVERLAY_ID }, 'position:fixed;inset:0;z-index:2147483646;' +
      'background:rgba(0,0,0,.55);display:flex;flex-direction:column');

    var bar = el('div', null, 'flex:0 0 auto;background:#2c3e50;color:#fff;padding:9px 14px;' +
      'display:flex;gap:10px;align-items:center;font:14px/1.4 "Microsoft JhengHei",sans-serif');
    bar.appendChild(el('span', { textContent: title }, 'font-weight:bold;flex:1'));

    var bPrint = el('button', { textContent: '🖨 列印 / 存成 PDF' },
      'font:bold 14px sans-serif;padding:7px 16px;border:0;border-radius:6px;background:#f39c12;color:#fff;cursor:pointer');
    var bTab = el('button', { textContent: '↗ 另開分頁' },
      'font:14px sans-serif;padding:7px 14px;border:0;border-radius:6px;background:#3498db;color:#fff;cursor:pointer');
    var bClose = el('button', { textContent: '✕ 關閉' },
      'font:14px sans-serif;padding:7px 14px;border:0;border-radius:6px;background:#7f8c8d;color:#fff;cursor:pointer');
    bar.appendChild(bPrint); bar.appendChild(bTab); bar.appendChild(bClose);

    var frame = el('iframe', null, 'flex:1 1 auto;width:100%;border:0;background:#f0f2f5');
    ov.appendChild(bar); ov.appendChild(frame);
    document.body.appendChild(ov);

    frame.srcdoc = html.replace('</head>', '<style>.bar{display:none}</style></head>');

    bPrint.onclick = function () {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); }
      catch (e) { alert('列印失敗，請改按「另開分頁」再列印。'); }
    };
    bTab.onclick = function () {
      var w = window.open('', '_blank');
      if (!w) { alert('瀏覽器擋掉新分頁，請允許彈出視窗，或直接用左邊的列印鍵。'); return; }
      w.document.open(); w.document.write(html); w.document.close();
    };
    bClose.onclick = function () { ov.remove(); };
  }

  /* ================= 報表④：班級訂購明細 ================= */
  /* 資料來源：報表管理 → 訂餐查詢(明細)（Report_Person_Order.aspx）
     做法：逐班在背景送出「分班級列印」的 postback，再用隱藏 iframe 載入
           Report_Viewer.aspx?report_name=PersonOrderClass（Crystal 報表）並解析。
           商品屬於哪家商店，另外用查詢清單逐商店掃一次得到對照表。 */

  var R4 = {
    doc: null, url: '', fields: null, names: {}, btnVal: {},
    classes: [], shops: [], date: '',
    cancel: false, running: false, rows: null, warnings: [],
    mode: ''
  };
  var r4Seq = 0;

  function findSearchDoc() {
    var ds = allDocs();
    for (var i = 0; i < ds.length; i++) {
      try {
        if (ds[i].querySelector('[name$="$web_factory_dd"]') &&
          ds[i].querySelector('[name$="$btnPrintClass"]')) return ds[i];
      } catch (e) { /* 跨網域 */ }
    }
    return null;
  }

  function r4FormState(doc) {
    var f = doc.querySelector('form'), out = {};
    if (!f) return out;
    var els = f.querySelectorAll('input,select,textarea'), i;
    for (i = 0; i < els.length; i++) {
      var e = els[i];
      if (!e.name) continue;
      var t = (e.type || '').toLowerCase();
      if (t === 'submit' || t === 'button' || t === 'image' || t === 'reset' || t === 'file') continue;
      if ((t === 'checkbox' || t === 'radio') && !e.checked) continue;
      out[e.name] = e.value == null ? '' : e.value;
    }
    return out;
  }

  function r4Init(doc) {
    R4.doc = doc;
    // 用 document.URL，不要用 form.action —— 這個系統的 action 帶舊式 %uXXXX 編碼，拿去 fetch 會 404
    R4.url = doc.URL || (doc.location && doc.location.href) || '';
    var names = {}, vals = {};
    ['web_factory_dd', 'category_dd', 'menu_dd', 'DropDownList1', 'DropDownList2',
      'DropDownList3', 'Coop_No_dd', 'OrderStatus_dd', 'TextBox1', 'TextBox3',
      'TextBox4', 'TextBox2', 'Button1', 'Button5', 'btnPrintClass'].forEach(function (s) {
        var e = doc.querySelector('[name$="$' + s + '"]');
        if (e) { names[s] = e.name; vals[s] = e.value; }
      });
    R4.names = names; R4.btnVal = vals;
    R4.fields = r4FormState(doc);

    var sel = doc.querySelector('[name$="$DropDownList2"]'), cs = [], i;
    if (sel) for (i = 0; i < sel.options.length; i++) {
      var o = sel.options[i], v = (o.value || '').trim(), t = (o.text || '').trim();
      if (!/^[1-9]\d{2}$/.test(v)) continue;                 // 排除「全部」(0) 與教職員(001)
      if (/教職員|教師|職員|老師|工友/.test(t)) continue;
      cs.push({ value: v, label: (t.split('_')[0] || v).trim() });
    }
    R4.classes = cs;

    var ss = doc.querySelector('[name$="$web_factory_dd"]'), sh = [];
    if (ss) for (i = 0; i < ss.options.length; i++) {
      var oo = ss.options[i], vv = (oo.value || '').trim(), tt = (oo.text || '').trim();
      if (!vv || vv === '0' || /^-+/.test(tt)) continue;
      sh.push({ value: vv, label: tt });
    }
    R4.shops = sh;

    // 順手把商店名稱對照更新進來（下拉選單就是最正確的來源）
    if (sh.length) {
      var m = loadShops();
      sh.forEach(function (s) { if (s.label) m[s.value] = s.label; });
      saveShops(m);
    }

    var d1 = doc.querySelector('[name$="$TextBox1"]');
    R4.date = d1 ? (d1.value || '').trim() : '';
  }

  function r4Post(over, btnName, btnVal) {
    var body = new URLSearchParams(), k;
    for (k in R4.fields) body.set(k, R4.fields[k]);
    body.set('__EVENTTARGET', '');
    body.set('__EVENTARGUMENT', '');
    if (over) for (k in over) { if (k) body.set(k, over[k]); }
    if (btnName) body.set(btnName, btnVal == null ? '' : btnVal);

    return fetch(R4.url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    }).then(function (r) {
      if (!r.ok) throw new Error('伺服器回應 ' + r.status);
      return r.text();
    }).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html');
      ['__VIEWSTATE', '__VIEWSTATEGENERATOR', '__EVENTVALIDATION', '__LASTFOCUS'].forEach(function (nm) {
        var e = d.querySelector('input[name="' + nm + '"]');
        if (e) R4.fields[nm] = e.value;
      });
      if (over) for (var kk in over) R4.fields[kk] = over[kk];   // 讓下一次 POST 沿用同樣條件
      return d;
    });
  }

  function r4Criteria(shopValue, classValue) {
    var o = {};
    if (R4.names.web_factory_dd) o[R4.names.web_factory_dd] = shopValue;
    if (R4.names.DropDownList2) o[R4.names.DropDownList2] = classValue;
    if (R4.names.category_dd) o[R4.names.category_dd] = '0';
    if (R4.names.menu_dd) o[R4.names.menu_dd] = '0';
    if (R4.names.TextBox4) o[R4.names.TextBox4] = '';
    return o;
  }

  /* --- 查詢清單（grid）--- 這是「品項與數量」的正確來源。
         實測：清單在「商店＝全部」時正常，只有 Crystal 報表會重複輸出，
         所以數量一律以清單為準，報表只拿來補座號。 --- */

  function r4ParseGrid(d) {
    var cells = d.querySelectorAll('td,th'), table = null, i;
    for (i = 0; i < cells.length; i++) {
      if (txt(cells[i]) !== '商品名稱') continue;
      var t = cells[i].closest('table');
      if (t && txt(t).indexOf('學號') >= 0) { table = t; break; }
    }
    var rows = [];
    if (table) {
      var g = tableToGrid(table), head = -1, col = {}, r, c;
      for (r = 0; r < g.length && head < 0; r++) {
        var m = {};
        for (c = 0; c < g[r].length; c++) {
          var h = g[r][c];
          if (h === '姓名') m.name = c;
          else if (h === '商品名稱') m.item = c;
          else if (h === '訂購數量' || h === '數量') m.qty = c;
          else if (h === '學號') m.sid = c;
        }
        if (m.name !== undefined && m.item !== undefined) { head = r; col = m; }
      }
      if (head >= 0) for (r = head + 1; r < g.length; r++) {
        var nm = (g[r][col.name] || '').trim(), it = (g[r][col.item] || '').trim();
        if (!nm || !it || nm === '姓名') continue;
        var q = col.qty === undefined ? 1
          : (parseInt((g[r][col.qty] || '').replace(/[^\d]/g, ''), 10) || 1);
        rows.push({
          name: nm, item: it, qty: q,
          sid: col.sid === undefined ? '' : (g[r][col.sid] || '').trim()
        });
      }
    }
    var body = d.body ? (d.body.innerText || '') : '';
    var mm = body.match(/共\s*(\d+)\s*頁/);
    return { rows: rows, pages: mm ? (parseInt(mm[1], 10) || 1) : 1 };
  }

  function r4Grid(shopValue, classValue, onProgress, label) {
    var acc = [], page = 1, total = 1;
    function step() {
      if (page > total || page > 30 || R4.cancel) return Promise.resolve(acc);
      var over = r4Criteria(shopValue, classValue);
      if (R4.names.TextBox2) over[R4.names.TextBox2] = String(page);
      var btn = page === 1 ? R4.names.Button1 : R4.names.Button5;
      var bv = page === 1 ? R4.btnVal.Button1 : R4.btnVal.Button5;
      if (label && onProgress) {
        onProgress(label + (total > 1 ? '（第 ' + page + '/' + total + ' 頁）' : ''));
      }
      return r4Post(over, btn, bv).then(function (d) {
        var g = r4ParseGrid(d);
        total = g.pages || 1;
        acc = acc.concat(g.rows);
        page++;
        return step();
      });
    }
    return step();
  }

  function r4ScanProducts(onProgress) {
    var map = {}, dup = {}, i = 0, shops = R4.shops.slice();
    function next() {
      if (i >= shops.length || R4.cancel) return Promise.resolve({ map: map, dup: dup });
      var s = shops[i++];
      return r4Grid(s.value, '0', onProgress, '讀取商品對照：' + s.label).then(function (rows) {
        rows.forEach(function (r) {
          if (map[r.item] && map[r.item] !== s.value) dup[r.item] = 1;
          else if (!map[r.item]) map[r.item] = s.value;
        });
        return next();
      });
    }
    return next();
  }

  /* --- Crystal 報表頁 --- */

  var r4Frame = null;
  function r4GetFrame() {
    if (r4Frame && r4Frame.parentNode) return r4Frame;
    r4Frame = el('iframe', null,
      'position:fixed;left:-20000px;top:0;width:1100px;height:1400px;border:0;visibility:hidden');
    document.body.appendChild(r4Frame);
    return r4Frame;
  }
  function r4DropFrame() {
    if (r4Frame && r4Frame.parentNode) r4Frame.parentNode.removeChild(r4Frame);
    r4Frame = null;
  }
  function r4InnerDoc(d) {
    var ifr = d.querySelectorAll('iframe'), i;
    for (i = 0; i < ifr.length; i++) {
      var cd;
      try { cd = ifr[i].contentDocument; } catch (e) { continue; }
      if (cd && cd.body && cd.body.querySelector('div[id^="Section"],div[id^="Text"]')) return cd;
    }
    return null;
  }
  function r4ViewerUrl() {
    var q = 'Report_Viewer.aspx?report_name=PersonOrderClass&_r=' + (++r4Seq);
    try { return new URL(q, R4.url).href; } catch (e) { return q; }
  }
  /* expectCls：等到報表標頭的「班級：XXX」確實是我們要的那一班才回傳，
     避免拿到上一次查詢殘留的報表（這套系統會發生）。 */
  function r4LoadViewer(expectCls) {
    return new Promise(function (res, rej) {
      var f = r4GetFrame(), t0 = Date.now();
      f.src = r4ViewerUrl();
      var iv = setInterval(function () {
        if (R4.cancel) { clearInterval(iv); rej(new Error('已取消')); return; }
        var d = null;
        try { d = f.contentDocument; } catch (e) { d = null; }
        if (d && d.getElementById('CrystalReportViewer1')) {
          var inner = r4InnerDoc(d);
          if (inner) {
            if (!expectCls) { clearInterval(iv); res({ outer: d, inner: inner, stale: false }); return; }
            var got = r4ParsePage(inner, '').lastCls;
            if (got === expectCls) { clearInterval(iv); res({ outer: d, inner: inner, stale: false }); return; }
            if (Date.now() - t0 > 6000) {
              clearInterval(iv);
              res({ outer: d, inner: inner, stale: true, got: got });
              return;
            }
          } else if (Date.now() - t0 > 9000) {
            clearInterval(iv); res({ outer: d, inner: null, stale: false }); return;
          }
        }
        if (Date.now() - t0 > 30000) { clearInterval(iv); rej(new Error('報表載入逾時')); }
      }, 200);
    });
  }

  var R4FIELD = {
    orderdate: 'date', id: 'item', quantity: 'qty',
    idname: 'name', seatno: 'seat', SerialNum: 'serial'
  };
  function r4ParsePage(doc, inheritCls) {
    var rows = {}, marks = [], pageInfo = null;
    var all = doc.querySelectorAll('div[id]'), i;
    for (i = 0; i < all.length; i++) {
      var e = all[i], id = e.id || '';
      var top = parseInt((e.style && e.style.top) || '', 10);
      var m = id.match(/^(orderdate|id|quantity|idname|seatno|SerialNum)\d*-\d+$/);
      if (m) {
        if (isNaN(top)) continue;
        if (!rows[top]) rows[top] = {};
        rows[top][R4FIELD[m[1]]] = txt(e);
        continue;
      }
      if (/^Text\d+$/.test(id)) {
        var mm = txt(e).match(/班級[：:]\s*(\S+)/);
        if (mm) marks.push({ top: isNaN(top) ? 0 : top, cls: mm[1] });
      }
      if (!pageInfo && /^第.*頁/.test(id)) {
        var pm = txt(e).match(/Page\s+(\d+)\s+of\s+(\d+)/i);
        if (pm) pageInfo = { page: +pm[1], total: +pm[2] };
      }
    }
    if (!pageInfo) {
      var bm = (doc.body.innerText || '').match(/Page\s+(\d+)\s+of\s+(\d+)/i);
      if (bm) pageInfo = { page: +bm[1], total: +bm[2] };
    }
    marks.sort(function (a, b) { return a.top - b.top; });
    var out = [], lastCls = inheritCls || '';
    Object.keys(rows).map(Number).sort(function (a, b) { return a - b; }).forEach(function (top) {
      var r = rows[top];
      if (!r.item || !r.name) return;
      var cls = inheritCls || '';
      for (var k = 0; k < marks.length; k++) if (marks[k].top <= top) cls = marks[k].cls;
      if (cls) lastCls = cls;
      out.push({
        cls: cls || lastCls, seat: (r.seat || '').trim(), name: r.name,
        item: r.item, qty: parseInt(r.qty, 10) || 1
      });
    });
    if (marks.length) lastCls = marks[marks.length - 1].cls;
    return {
      rows: out, lastCls: lastCls,
      page: pageInfo ? pageInfo.page : 1, total: pageInfo ? pageInfo.total : 1
    };
  }

  function r4NextPage(outer, curPage) {
    return new Promise(function (res) {
      var btn = outer.getElementById('CrystalReportViewer1_toptoolbar_nextPg');
      if (!btn) { res(false); return; }
      var target = btn.querySelector('div') || btn;
      var W = outer.defaultView;
      ['mouseover', 'mousedown', 'mouseup', 'click'].forEach(function (t) {
        try { target.dispatchEvent(new W.MouseEvent(t, { bubbles: true, cancelable: true, view: W })); }
        catch (e) { /* 忽略 */ }
      });
      var t0 = Date.now();
      var iv = setInterval(function () {
        if (R4.cancel) { clearInterval(iv); res(false); return; }
        var inner = r4InnerDoc(outer);
        if (inner) {
          var p = r4ParsePage(inner);
          if (p.page !== curPage) { clearInterval(iv); res(true); return; }
        }
        if (Date.now() - t0 > 15000) { clearInterval(iv); res(false); }
      }, 250);
    });
  }

  /* --- 從 Crystal 報表取「姓名 → 座號」對照 ---
         報表就算把資料重複輸出也沒關係，對照表不受影響。 --- */

  function r4Seats(shopValue, classValue, expectCls, retried) {
    return r4Post(r4Criteria(shopValue, classValue), R4.names.btnPrintClass, R4.btnVal.btnPrintClass)
      .then(function () { return r4LoadViewer(expectCls); })
      .then(function (v) {
        // 拿到的是上一次查詢殘留的報表 → 重送一次條件再讀
        if (v.stale && !retried && !R4.cancel) {
          return r4Seats(shopValue, classValue, expectCls, true);
        }
        if (v && v.__done) return v;
        var res = { byKey: {}, byName: {}, conflict: {}, incomplete: false, cls: '', stale: !!v.stale, __done: 1 };
        if (!v.inner) { res.incomplete = true; return res; }
        if (v.stale) { res.incomplete = true; return res; }
        function absorb(p) {
          if (p.lastCls && !res.cls) res.cls = p.lastCls;
          p.rows.forEach(function (x) {
            if (!x.seat || !x.name) return;
            res.byKey[x.name + '|' + x.item] = x.seat;
            if (res.byName[x.name] === undefined) res.byName[x.name] = x.seat;
            else if (res.byName[x.name] !== x.seat) res.conflict[x.name] = 1;
          });
        }
        var first = r4ParsePage(v.inner, '');
        absorb(first);
        var cur = first.page, total = first.total, last = first.lastCls;
        function step() {
          if (cur >= total || R4.cancel) return Promise.resolve(res);
          return r4NextPage(v.outer, cur).then(function (ok) {
            if (!ok) { res.incomplete = true; return res; }
            var inner2 = r4InnerDoc(v.outer);
            if (!inner2) { res.incomplete = true; return res; }
            var p2 = r4ParsePage(inner2, last);
            if (p2.page === cur) { res.incomplete = true; return res; }
            absorb(p2);
            last = p2.lastCls || last;
            cur = p2.page;
            return step();
          });
        }
        return step();
      });
  }

  /* --- 彙整 ---
     每一班：① 用清單拿到正確的品項與數量 ② 用報表補座號 ③ 用商品對照決定商店
     （商品名稱若跨商店重複，才額外用「該班 × 各商店」的清單精確判定） */

  function r4Collect(onProgress, onlyClass) {
    R4.cancel = false;
    R4.warnings = [];
    R4.mode = 'G';
    var classes = onlyClass
      ? R4.classes.filter(function (c) { return c.value === onlyClass; })
      : R4.classes;
    if (!classes.length) return Promise.resolve([]);

    var byCls = {}, prodMap = {}, dupSet = {};
    function note(m) { if (R4.warnings.indexOf(m) < 0) R4.warnings.push(m); }
    function flatten() {
      var out = [], k;
      for (k in byCls) out = out.concat(byCls[k]);
      return out;
    }

    return r4ScanProducts(onProgress).then(function (res) {
      prodMap = res.map; dupSet = res.dup;
      var i = 0;

      function nextClass() {
        if (i >= classes.length || R4.cancel) return Promise.resolve(flatten());
        var c = classes[i++], idx = i, n = classes.length;
        var tag = '(' + idx + '/' + n + ') ' + c.label + ' 班';
        onProgress('讀取訂單：' + tag, idx, n);

        var orders = null, seats = null, shopOf = {};

        return r4Grid('0', c.value, onProgress, '讀取訂單：' + tag).then(function (rows) {
          orders = rows;
          if (!orders.length) { byCls[c.label] = []; return null; }
          onProgress('讀取座號：' + tag, idx, n);
          return r4Seats('0', c.value, c.label).then(function (sm) {
            seats = sm;
            // 商品名稱跨商店重複時，用「該班 × 各商店」的清單精確判定商店（純清單，很快）
            var needExact = orders.some(function (o) { return dupSet[o.item]; });
            if (!needExact) return null;
            var j = 0;
            function shopStep() {
              if (j >= R4.shops.length || R4.cancel) return Promise.resolve(null);
              var sh = R4.shops[j++];
              onProgress('確認商店：' + tag + ' / ' + sh.label, idx, n);
              return r4Grid(sh.value, c.value, null, null).then(function (rr) {
                rr.forEach(function (x) { shopOf[x.name + '|' + x.item] = sh.value; });
                return shopStep();
              });
            }
            return shopStep();
          });
        }).then(function () {
          if (!orders || !orders.length) return null;
          function build() {
            return orders.map(function (o) {
              var k = o.name + '|' + o.item;
              return {
                cls: c.label,
                seat: (seats && (seats.byKey[k] || seats.byName[o.name])) || '',
                name: o.name, item: o.item, qty: o.qty,
                shop: shopOf[k] || prodMap[o.item] || ''
              };
            });
          }
          var rows = build();
          var missing = rows.filter(function (x) { return !x.seat; });
          if (!missing.length) { byCls[c.label] = rows; return null; }

          // 座號沒補齊（通常是報表分頁沒翻完）→ 改用逐商店的報表把座號補起來
          onProgress('補讀座號：' + tag, idx, n);
          var j2 = 0;
          function seatStep() {
            if (j2 >= R4.shops.length || R4.cancel) return Promise.resolve(null);
            var sh = R4.shops[j2++];
            return r4Seats(sh.value, c.value, c.label).then(function (sm2) {
              var k2;
              for (k2 in sm2.byKey) if (seats.byKey[k2] === undefined) seats.byKey[k2] = sm2.byKey[k2];
              for (k2 in sm2.byName) if (seats.byName[k2] === undefined) seats.byName[k2] = sm2.byName[k2];
              return seatStep();
            }).catch(function () { return seatStep(); });
          }
          return seatStep().then(function () {
            var rows2 = build();
            var still = rows2.filter(function (x) { return !x.seat; });
            if (still.length) {
              note(c.label + ' 班有 ' + still.length + ' 筆讀不到座號（' +
                still.slice(0, 3).map(function (x) { return x.name; }).join('、') + '…），座號欄會空白。');
            }
            byCls[c.label] = rows2;
            return null;
          });
        }).then(function () {
          if (seats && Object.keys(seats.conflict).length) {
            note(c.label + ' 班有同名同學（' + Object.keys(seats.conflict).slice(0, 3).join('、') +
              '），座號可能對錯，請人工確認。');
          }
          return nextClass();
        }).catch(function (e) {
          note(c.label + ' 班讀取失敗：' + ((e && e.message) || e));
          return nextClass();
        });
      }
      return nextClass();
    });
  }

  /* --- 報表④ 版面 --- */

  function buildReport4(rows, shops, date, onlyCls) {
    var order = [], map = {};
    rows.forEach(function (r) {
      if (!map[r.cls]) { map[r.cls] = { cls: r.cls, shopOrder: [], byShop: {}, total: 0 }; order.push(r.cls); }
      var g = map[r.cls], code = r.shop || '__';
      if (!g.byShop[code]) { g.byShop[code] = { code: code, items: [], total: 0 }; g.shopOrder.push(code); }
      g.byShop[code].items.push(r);
      g.byShop[code].total += r.qty;
      g.total += r.qty;
    });
    order.sort(function (a, b) { return a.localeCompare(b, 'zh-Hant', { numeric: true }); });

    var html = '', pages = 0;
    order.forEach(function (cls) {
      if (onlyCls && cls !== onlyCls) return;
      var g = map[cls];
      pages++;
      var body = '';
      g.shopOrder.slice().sort().forEach(function (code) {
        var s = g.byShop[code];
        s.items.sort(function (a, b) {
          var sa = parseInt(a.seat, 10), sb = parseInt(b.seat, 10);
          if (isNaN(sa)) sa = 9999;
          if (isNaN(sb)) sb = 9999;
          return sa - sb || a.name.localeCompare(b.name, 'zh-Hant');
        });
        s.items.forEach(function (it, i) {
          body += '<tr>';
          if (i === 0) {
            body += '<td class="shop" rowspan="' + s.items.length + '">' +
              esc(code === '__' ? '（未對到商店）' : shopLabel(code, shops)) +
              '<small>' + (code === '__' ? '' : esc(code) + '　') + '共 ' + s.total + ' 份</small></td>';
          }
          body += '<td class="c">' + esc(it.seat) + '</td>' +
            '<td class="c">' + esc(it.name) + '</td>' +
            '<td>' + esc(it.item) + '</td>' +
            '<td class="qty">' + it.qty + '</td>' +
            '<td class="chk">☐</td></tr>';
        });
      });
      html += '<section class="page" data-fit="1"><div class="fit">' +
        '<h1 class="ttl">' + esc(cls) + ' 班　訂購明細</h1>' +
        '<p class="sub">取餐日期：<b>' + esc(date) + '</b>　｜　全班合計 <b>' + g.total + '</b> 份</p>' +
        '<table><colgroup><col style="width:19%"><col style="width:8%"><col style="width:15%">' +
        '<col><col style="width:9%"><col style="width:9%"></colgroup>' +
        '<thead><tr><th>商店</th><th>座號</th><th>姓名</th><th>餐點品項</th><th>數量</th><th>領取</th></tr></thead>' +
        '<tbody>' + body + '</tbody>' +
        '<tfoot><tr><td colspan="4">合計</td><td>' + g.total + '</td><td></td></tr></tfoot></table>' +
        pageFoot('※ 依商店分段，段內按座號排序；領取後請在最右欄打勾。', '班級幹部簽名') +
        '</div></section>';
    });
    if (!pages) return null;
    return wrapReport('班級訂購明細 ' + date, html, pages);
  }

  /* ---------- 控制面板 ---------- */

  /* 在統計表頁把日期填進去並按下查詢（內層 iframe 會重載，但面板在最外層不會被殺掉） */
  function statQuery(doc, dateStr) {
    var ins = doc.querySelectorAll('input'), i, hit = 0;
    for (i = 0; i < ins.length; i++) {
      var v = (ins[i].value || '').trim();
      if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}$/.test(v) || ins[i].type === 'date') {
        ins[i].value = dateStr;
        try {
          ins[i].dispatchEvent(new Event('input', { bubbles: true }));
          ins[i].dispatchEvent(new Event('change', { bubbles: true }));
        } catch (e) { /* 忽略 */ }
        hit++;
      }
    }
    var btn = null, els = doc.querySelectorAll('input,button,a');
    for (i = 0; i < els.length; i++) {
      var t = (els[i].value || els[i].textContent || '').replace(/\s+/g, '');
      if (t.indexOf('價格統計查詢') >= 0) { btn = els[i]; break; }
      if (!btn && t.indexOf('數量查詢') >= 0) btn = els[i];
    }
    if (!btn) return false;
    btn.click();
    return hit > 0;
  }

  function injectPanelStyle() {
    if (document.getElementById('orderReportStyle')) return;
    var st = document.createElement('style');
    st.id = 'orderReportStyle';
    st.textContent =
      '@keyframes orpSlide{0%{left:-40%}100%{left:100%}}' +
      '#' + PANEL_ID + ' .orp-track{position:relative;height:8px;background:#e6ebef;' +
      'border-radius:4px;overflow:hidden}' +
      '#' + PANEL_ID + ' .orp-ind{position:absolute;top:0;left:-40%;width:40%;height:100%;' +
      'animation:orpSlide 1.05s linear infinite}';
    (document.head || document.documentElement).appendChild(st);
  }

  /* 進度條：pct 給數字就是實際進度，給 null 就是「不確定，正在跑」 */
  function setBar(fill, pct) {
    if (pct == null) {
      fill.className = 'orp-ind';
      fill.style.transition = 'none';
      fill.style.width = '40%';
    } else {
      fill.className = '';
      fill.style.transition = 'width .2s';
      fill.style.left = '0';
      fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    }
  }

  function toISODate(d) {
    var m = String(d || '').match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (!m) return '';
    return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  }
  function fromISODate(d) {
    var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? (m[1] + '/' + m[2] + '/' + m[3]) : '';
  }
  function supportsDateInput() {
    var i = document.createElement('input');
    try { i.type = 'date'; } catch (e) { return false; }
    return i.type === 'date';
  }

  function buildPanel(recs, date, hasSearch) {
    var old = document.getElementById(PANEL_ID);
    if (old) old.remove();
    injectPanelStyle();
    if (window.__orderReportPoll) { clearInterval(window.__orderReportPoll); }

    var shops = loadShops();
    var ST = { recs: recs, date: date, table: findStatTable(), sig: '' };

    var p = el('div', { id: PANEL_ID },
      'position:fixed;top:14px;right:14px;z-index:2147483645;width:340px;background:#fff;' +
      'border:1px solid #b9c4d0;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.25);' +
      'font:14px/1.6 "Microsoft JhengHei","PingFang TC",sans-serif;color:#222;overflow:hidden;' +
      'max-height:92vh;display:flex;flex-direction:column');

    var hd = el('div', null, 'background:#2c3e50;color:#fff;padding:9px 12px;display:flex;align-items:center;flex:0 0 auto');
    hd.appendChild(el('span', { textContent: '訂餐報表產生器' }, 'font-weight:bold;flex:1'));
    var x = el('span', { textContent: '✕' }, 'cursor:pointer;padding:0 4px');
    x.onclick = function () {
      R4.cancel = true; r4DropFrame();
      if (window.__orderReportPoll) clearInterval(window.__orderReportPoll);
      p.remove();
    };
    hd.appendChild(x);
    p.appendChild(hd);

    var body = el('div', null, 'padding:12px;overflow-y:auto;flex:1 1 auto');
    p.appendChild(body);

    /* --- 日期列：改日期不必離開面板 --- */
    var dRow = el('div', null, 'display:flex;gap:6px;align-items:center;margin-bottom:6px');
    dRow.appendChild(el('span', { textContent: '日期' }, 'color:#666;font-size:13px;white-space:nowrap'));
    var useDate = supportsDateInput();
    var dInp = el('input', null,
      'flex:1;min-width:0;padding:5px 6px;border:1px solid #ccc;border-radius:4px;font-size:13px');
    if (useDate) { dInp.type = 'date'; dInp.value = toISODate(date); }
    else { dInp.type = 'text'; dInp.value = date || ''; dInp.placeholder = '2026/09/01'; }
    function readDate() {
      return useDate ? fromISODate(dInp.value) : dInp.value.trim().replace(/-/g, '/');
    }
    function writeDate(d) {
      if (useDate) dInp.value = toISODate(d); else dInp.value = d || '';
    }
    var dBtn = el('button', { textContent: '重新查詢' },
      'padding:6px 12px;border:0;border-radius:5px;background:#2980b9;color:#fff;font-size:13px;cursor:pointer;white-space:nowrap');
    dRow.appendChild(dInp); dRow.appendChild(dBtn);
    body.appendChild(dRow);

    /* 讀取中的進度列（統計表重新查詢時用） */
    var busyRow = el('div', null, 'margin-bottom:8px;display:none');
    var busyTxt = el('div', { textContent: '' }, 'font-size:12px;color:#2980b9;margin-bottom:4px');
    var busyTrack = el('div', null, '');
    busyTrack.className = 'orp-track';
    var busyFill = el('div', null, 'height:100%;background:#2980b9;border-radius:4px');
    busyTrack.appendChild(busyFill);
    busyRow.appendChild(busyTxt); busyRow.appendChild(busyTrack);
    body.appendChild(busyRow);

    var busyTimer = null;
    function beginBusy(msg) {
      busyRow.style.display = '';
      busyTxt.textContent = msg;
      setBar(busyFill, null);
      if (busyTimer) clearTimeout(busyTimer);
      busyTimer = setTimeout(function () {
        endBusy();
        render('查詢等太久了，若畫面已有新資料請再按一次「重新查詢」');
      }, 25000);
    }
    function endBusy() {
      busyRow.style.display = 'none';
      if (busyTimer) { clearTimeout(busyTimer); busyTimer = null; }
    }

    var infoBox = el('div', null,
      'background:#eef3f8;border:1px solid #d6dee9;border-radius:6px;padding:8px 10px;margin-bottom:10px;font-size:13px');
    body.appendChild(infoBox);

    /* --- 列印字級 --- */
    var fw = el('div', null, 'display:flex;gap:6px;align-items:center;margin-bottom:4px;font-size:13px');
    fw.appendChild(el('span', { textContent: '列印字級' }, 'color:#666;white-space:nowrap'));
    var fsel = el('select', null, 'flex:1;padding:4px;border:1px solid #ccc;border-radius:4px;font-size:13px');
    var curFont = loadFont();
    FONT_OPTS.forEach(function (o) {
      var op = el('option', { value: String(o.v), textContent: o.t });
      if (o.v === curFont) op.selected = true;
      fsel.appendChild(op);
    });
    fsel.onchange = function () { saveFont(parseInt(fsel.value, 10) || 19); };
    fw.appendChild(fsel);
    body.appendChild(fw);
    body.appendChild(el('div', {
      textContent: '字放大後版面不變，但每頁能放的列數會變少，可能多印幾張。'
    }, 'font-size:11px;color:#999;margin-bottom:10px'));

    /* --- 商店名稱對照 --- */
    var shopBox = el('details', null, 'margin-bottom:12px;border:1px solid #e0e0e0;border-radius:6px;padding:6px 10px');
    body.appendChild(shopBox);
    function fillShopBox() {
      shopBox.innerHTML = '';
      shopBox.appendChild(el('summary', { textContent: '商店代號 → 名稱（點開可修改）' },
        'cursor:pointer;font-size:13px;color:#2c3e50'));
      var codes = {}, k;
      if (ST.recs) groupByShop(ST.recs)._order.forEach(function (c) { codes[c] = 1; });
      R4.shops.forEach(function (s) { codes[s.value] = 1; });
      var list = Object.keys(codes).sort(), inputs = {};
      if (!list.length) { shopBox.style.display = 'none'; return; }
      shopBox.style.display = '';
      list.forEach(function (code) {
        var row = el('div', null, 'display:flex;gap:8px;align-items:center;margin:6px 0');
        row.appendChild(el('span', { textContent: code }, 'width:38px;font-weight:bold;color:#555'));
        var inp = el('input', { type: 'text', value: shops[code] || '' },
          'flex:1;padding:4px 6px;border:1px solid #ccc;border-radius:4px;font-size:13px');
        inp.placeholder = '商店名稱';
        inputs[code] = inp;
        row.appendChild(inp);
        shopBox.appendChild(row);
      });
      var bSave = el('button', { textContent: '儲存名稱' },
        'margin:6px 0 2px;padding:5px 12px;border:0;border-radius:5px;background:#27ae60;color:#fff;cursor:pointer;font-size:13px');
      bSave.onclick = function () {
        var m = loadShops();
        for (var c in inputs) { var v = inputs[c].value.trim(); if (v) m[c] = v; }
        saveShops(m); shops = m;
        bSave.textContent = '已儲存 ✓';
        setTimeout(function () { bSave.textContent = '儲存名稱'; }, 1500);
      };
      shopBox.appendChild(bSave);
    }

    /* --- 共用小工具 --- */
    function fillSelect(sel, values, allText) {
      var keep = sel.value;
      sel.innerHTML = '';
      sel.appendChild(el('option', { value: '', textContent: allText }));
      values.forEach(function (v) {
        sel.appendChild(el('option', {
          value: v.value === undefined ? v : v.value,
          textContent: v.label === undefined ? v : v.label
        }));
      });
      sel.value = keep;
      if (sel.selectedIndex < 0) sel.selectedIndex = 0;
    }
    function makeSelect(label, values, allText) {
      var wrap = el('div', null, 'display:flex;gap:6px;align-items:center;margin:6px 0 10px;font-size:13px');
      wrap.appendChild(el('span', { textContent: label }, 'color:#666'));
      var s = el('select', null, 'flex:1;padding:4px;border:1px solid #ccc;border-radius:4px;font-size:13px');
      fillSelect(s, values, allText);
      wrap.appendChild(s);
      return { wrap: wrap, sel: s, all: allText };
    }
    function section(title, desc, selCtl, btnText, color, handler) {
      var box = el('div', null, 'border:1px solid #dde3ea;border-radius:8px;padding:10px;margin-bottom:10px');
      box.appendChild(el('div', { textContent: title }, 'font-weight:bold;color:#2c3e50'));
      box.appendChild(el('div', { textContent: desc }, 'font-size:12px;color:#777;margin-bottom:4px'));
      if (selCtl) box.appendChild(selCtl.wrap);
      var b = el('button', { textContent: btnText },
        'width:100%;padding:8px;border:0;border-radius:6px;background:' + color +
        ';color:#fff;font-weight:bold;cursor:pointer;font-size:14px');
      b.onclick = handler;
      box.appendChild(b);
      body.appendChild(box);
      return box;
    }

    /* --- ①②③ --- */
    var boxA = el('div', null, '');
    body.appendChild(boxA);
    var f1 = makeSelect('班級', [], '全部班級（每班一頁）');
    var f2 = makeSelect('商店', [], '全部商店（每店一頁）');
    var f3 = makeSelect('商店', [], '全部商店（每店一頁）');
    var needA = el('div', {
      innerHTML: '報表 ①②③ 要在「<b>班級訂餐商品統計表</b>」那一頁從「⚡ 強化包」開才會出現。'
    }, 'border:1px dashed #ccd;border-radius:8px;padding:10px;margin-bottom:10px;font-size:12px;color:#777');

    (function () {
      var save = body;
      body = boxA;
      section('① 班級領餐單', '給各班領餐同學：商店名稱＋合併儲存格，分班分頁',
        f1, '產生報表 ①', '#2980b9', function () {
          if (!ST.recs || !ST.recs.length) { alert('這一天沒有訂餐資料，沒有東西可以印。'); return; }
          var h = buildReport1(ST.recs, shops, ST.date, f1.sel.value);
          if (!h) { alert('沒有資料'); return; }
          showReport(h, '① 班級領餐單　' + ST.date);
        });
      section('② 商家分班配送單', '給商家裝袋：該店要出給每個班級的品項數量',
        f2, '產生報表 ②', '#8e44ad', function () {
          if (!ST.recs || !ST.recs.length) { alert('這一天沒有訂餐資料，沒有東西可以印。'); return; }
          var h = buildReport2(ST.recs, shops, ST.date, f2.sel.value);
          if (!h) { alert('沒有資料'); return; }
          showReport(h, '② 商家分班配送單　' + ST.date);
        });
      section('③ 商家製作總表', '給商家備餐：該店當日各品項要做的總數量',
        f3, '產生報表 ③', '#c0392b', function () {
          if (!ST.recs || !ST.recs.length) { alert('這一天沒有訂餐資料，沒有東西可以印。'); return; }
          var h = buildReport3(ST.recs, shops, ST.date, f3.sel.value);
          if (!h) { alert('沒有資料'); return; }
          showReport(h, '③ 商家製作總表　' + ST.date);
        });
      body = save;
    })();
    body.insertBefore(needA, boxA);

    /* --- ④ --- */
    var box4 = null, f4 = null, stat4 = null, bar4 = null, barIn = null,
      bTest = null, bRun = null, bStop = null, bMake = null;

    box4 = el('div', null, 'border:2px solid #16a085;border-radius:8px;padding:10px;margin-bottom:10px');
    box4.appendChild(el('div', { textContent: '④ 班級訂購明細' }, 'font-weight:bold;color:#16a085'));
    box4.appendChild(el('div', {
      textContent: '含座號姓名，依商店分段、段內按座號排序。需要逐班向系統查詢，會花幾分鐘。'
    }, 'font-size:12px;color:#777;margin-bottom:6px'));
    f4 = makeSelect('班級', [], '全部班級（每班一頁）');
    box4.appendChild(f4.wrap);
    stat4 = el('div', { textContent: '尚未讀取' },
      'font-size:12px;color:#555;background:#f4f7f9;border-radius:5px;padding:6px 8px;margin:6px 0');
    box4.appendChild(stat4);
    bar4 = el('div', null, 'margin-bottom:8px;display:none');
    bar4.className = 'orp-track';
    barIn = el('div', null, 'height:100%;width:0%;background:#16a085;border-radius:4px');
    bar4.appendChild(barIn); box4.appendChild(bar4);
    bTest = el('button', { textContent: '先試跑一班' },
      'width:100%;padding:7px;border:0;border-radius:6px;background:#7f8c8d;color:#fff;font-size:13px;cursor:pointer;margin-bottom:6px');
    bRun = el('button', { textContent: '開始讀取全部班級' },
      'width:100%;padding:8px;border:0;border-radius:6px;background:#16a085;color:#fff;font-weight:bold;font-size:14px;cursor:pointer');
    bStop = el('button', { textContent: '停止' },
      'width:100%;padding:7px;border:0;border-radius:6px;background:#c0392b;color:#fff;font-size:13px;cursor:pointer;margin-top:6px;display:none');
    bMake = el('button', { textContent: '產生報表 ④' },
      'width:100%;padding:8px;border:0;border-radius:6px;background:#16a085;color:#fff;font-weight:bold;font-size:14px;cursor:pointer;margin-top:6px;display:none');
    box4.appendChild(bTest); box4.appendChild(bRun); box4.appendChild(bStop); box4.appendChild(bMake);
    var need4 = el('div', {
      innerHTML: '報表 ④ 要在「<b>訂餐查詢(明細)</b>」那一頁從「⚡ 強化包」開才會出現。'
    }, 'border:1px dashed #ccd;border-radius:8px;padding:10px;margin-bottom:10px;font-size:12px;color:#777');
    body.appendChild(need4);
    body.appendChild(box4);

    function prog(msg, i, n) {
      stat4.textContent = msg;
      bar4.style.display = 'block';
      setBar(barIn, (i && n) ? Math.round(i / n * 100) : null);
    }
    function idle() {
      R4.running = false;
      r4DropFrame();
      bStop.style.display = 'none';
      bRun.disabled = false; bTest.disabled = false;
      bRun.style.opacity = bTest.style.opacity = '1';
      bar4.style.display = 'none';
      barIn.className = '';
    }
    function finish(rows) {
      idle();
      R4.rows = rows;
      var cls = {};
      rows.forEach(function (r) { cls[r.cls] = 1; });
      var n = rows.reduce(function (a, r) { return a + r.qty; }, 0);
      var modeTxt = { G: '清單為準，報表補座號' }[R4.mode] || '';
      if (!rows.length) {
        stat4.innerHTML = '<span style="color:#c0392b">這一天沒有任何訂餐，沒有東西可以印。</span>' +
          (R4.warnings.length ? '<br><span style="color:#c0392b">⚠ ' + esc(R4.warnings[0]) + '</span>' : '');
        bMake.style.display = 'none';
        return;
      }
      stat4.innerHTML = '讀到 <b>' + Object.keys(cls).length + '</b> 個班級、<b>' + n + '</b> 份餐點' +
        (modeTxt ? '<br><span style="color:#888">查詢方式：' + modeTxt + '</span>' : '') +
        (R4.warnings.length ? '<br><span style="color:#c0392b">⚠ ' + esc(R4.warnings[0]) +
          (R4.warnings.length > 1 ? '（另有 ' + (R4.warnings.length - 1) + ' 則提醒）' : '') + '</span>' : '');
      bMake.style.display = rows.length ? 'block' : 'none';
    }
    function start(onlyClass) {
      if (R4.running) return;
      if (!R4.doc || !R4.doc.body) { alert('查詢頁已經換掉了，請重新整理後再從「⚡ 強化包」開一次。'); return; }
      R4.running = true;
      bRun.disabled = true; bTest.disabled = true;
      bRun.style.opacity = bTest.style.opacity = '.5';
      bStop.style.display = 'block';
      bMake.style.display = 'none';
      prog('準備中…');
      r4Collect(prog, onlyClass).then(finish).catch(function (e) {
        idle();
        stat4.innerHTML = '<span style="color:#c0392b">讀取失敗：' + esc((e && e.message) || e) + '</span>';
      });
    }
    bTest.onclick = function () {
      var c = f4.sel.value || (R4.classes[0] && R4.classes[0].value);
      if (!c) { alert('沒有可用的班級'); return; }
      start(c);
    };
    bRun.onclick = function () { start(f4.sel.value || null); };
    bStop.onclick = function () { R4.cancel = true; stat4.textContent = '停止中…'; };
    bMake.onclick = function () {
      if (!R4.rows || !R4.rows.length) { alert('還沒有資料'); return; }
      var h = buildReport4(R4.rows, loadShops(), R4.date || ST.date, '');
      if (!h) { alert('沒有資料'); return; }
      showReport(h, '④ 班級訂購明細　' + (R4.date || ST.date));
      if (R4.warnings.length) {
        setTimeout(function () { alert('提醒：\n\n' + R4.warnings.join('\n')); }, 400);
      }
    };

    /* --- 依目前頁面顯示 / 隱藏區塊，並更新資訊 --- */
    function render(flash) {
      var hasA = !!ST.recs, hasB = !!(R4.doc && R4.classes.length);
      var emptyA = hasA && !ST.recs.length;
      boxA.style.display = hasA ? '' : 'none';
      needA.style.display = hasA ? 'none' : '';
      box4.style.display = hasB ? '' : 'none';
      need4.style.display = hasB ? 'none' : '';

      var lines = [];
      lines.push('取餐日期 <b>' + esc(ST.date || '（未偵測到）') + '</b>');
      if (hasA) {
        var bc = groupByClass(ST.recs), bs = groupByShop(ST.recs);
        var tq = ST.recs.reduce(function (a, r) { return a + r.qty; }, 0);
        lines.push(emptyA
          ? '<span style="color:#c0392b">統計表：這一天<b>沒有任何訂餐</b></span>'
          : '統計表：<b>' + bc._order.length + '</b> 班、<b>' + bs._order.length +
            '</b> 店、<b>' + tq + '</b> 份');
        fillSelect(f1.sel, bc._order, f1.all);
        fillSelect(f2.sel, bs._order, f2.all);
        fillSelect(f3.sel, bs._order, f3.all);
      }
      [].slice.call(boxA.querySelectorAll('button')).forEach(function (b) {
        b.disabled = !!emptyA;
        b.style.opacity = emptyA ? '.45' : '1';
        b.style.cursor = emptyA ? 'not-allowed' : 'pointer';
      });
      if (hasB) {
        lines.push('明細頁：可讀取 <b>' + R4.classes.length + '</b> 個班級');
        fillSelect(f4.sel, R4.classes, '全部 ' + R4.classes.length + ' 班（每班一頁）');
      }
      if (flash) lines.push('<span style="color:#27ae60">✓ ' + esc(flash) + '</span>');
      infoBox.innerHTML = lines.join('<br>');
      fillShopBox();
    }

    /* --- 重新查詢：把日期送進頁面，重新拿資料，面板不用關掉 --- */
    var lastApplied = '';
    function applyDate(d) {
      if (!/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(d)) {
        alert('日期格式請用 2026/09/01 這種寫法。');
        return;
      }
      var did = false;

      // 明細頁（報表④）：直接改查詢條件，不必動畫面
      if (R4.doc && R4.names.TextBox1) {
        [['TextBox1', d], ['TextBox3', d]].forEach(function (pair) {
          var nm = R4.names[pair[0]];
          if (!nm) return;
          R4.fields[nm] = pair[1];
          var e = R4.doc.querySelector('[name="' + nm + '"]');
          if (e) e.value = pair[1];
        });
        R4.date = d;
        R4.rows = null;
        bMake.style.display = 'none';
        stat4.textContent = '日期已改為 ' + d + '，請按下面的按鈕重新讀取。';
        did = true;
      }

      // 統計表頁（報表①②③）：幫忙按下「價格統計查詢」，之後由輪詢自動接手
      var t = (ST.table && ST.table.isConnected) ? ST.table : findStatTable();
      if (t) {
        ST.table = t;
        var ok = statQuery(t.ownerDocument, d);
        did = true;
        if (ok) {
          beginBusy('正在向系統查詢 ' + d + ' 的資料…');
        } else {
          alert('沒有在頁面上找到查詢按鈕，請手動按一次「價格統計查詢」，面板會自己更新。');
        }
      }

      ST.date = d;
      ST.want = d;
      lastApplied = d;
      if (!did) alert('這一頁沒有可以套用日期的地方。');
      render(did ? '已套用日期 ' + d : '');
    }

    dBtn.onclick = function () { applyDate(readDate()); };
    dInp.onchange = function () {
      var d = readDate();
      if (d && d !== lastApplied && d !== ST.date) applyDate(d);
    };
    dInp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); applyDate(readDate()); } };

    /* --- 輪詢：頁面自己重查或換頁後，面板自動跟上，不必再從「⚡ 強化包」開一次 --- */
    function tryRefreshStat() {
      var nt = findStatTable();
      if (!nt) return false;
      var sig = nt.rows.length + '|' + (findDate() || '');
      if (nt === ST.table && sig === ST.sig) return false;
      var nr = parseTable(nt);
      // 沒有任何訂餐的日子會回傳空陣列 —— 那也是有效結果，不能當成「還沒讀到」
      if (!nr) return false;
      ST.table = nt;
      ST.sig = sig;
      ST.recs = nr;
      ST.date = findDate() || ST.date;
      writeDate(ST.date);
      lastApplied = ST.date;
      return true;
    }

    var tick = 0;
    window.__orderReportPoll = setInterval(function () {
      if (!document.getElementById(PANEL_ID)) {
        clearInterval(window.__orderReportPoll);
        return;
      }
      tick++;
      var changed = '';
      var busy = busyRow.style.display !== 'none';

      // 統計表：舊表格被換掉、或正在等查詢結果時，就重讀
      if ((busy && tick % 2 === 0) || !ST.table || !ST.table.isConnected || tick % 6 === 0) {
        if (tryRefreshStat()) {
          changed = ST.recs.length ? '統計表資料已更新' : '這一天沒有訂餐資料';
          endBusy();
        } else if (busy && ST.want && findDate() === ST.want) {
          // 資料已經回來了（頁面上的取餐日期就是我們要的），只是這天完全沒有訂餐
          if (!ST.recs || ST.recs.length) ST.recs = [];
          changed = '這一天沒有訂餐資料';
          endBusy();
        }
      }

      // 明細頁：換頁後重新接上，不必再從「⚡ 強化包」開一次
      if (!R4.running && tick % 5 === 0) {
        var sd = findSearchDoc();
        if (sd && sd !== R4.doc) {
          r4Init(sd);
          R4.rows = null;
          bMake.style.display = 'none';
          if (R4.date) { ST.date = R4.date; writeDate(R4.date); lastApplied = R4.date; }
          changed = changed ? '資料已更新' : '明細頁已重新接上';
        }
      }

      if (changed) render(changed);
    }, 500);

    body.appendChild(el('div', {
      textContent: '※ 換日期直接用上面的欄位，面板會自己跟上，不用關掉重開。'
    }, 'font-size:12px;color:#999;margin-top:2px'));

    document.body.appendChild(p);
    render('');
  }

  /* ---------- 進入點 ---------- */

  var statTable = findStatTable();
  var recs = statTable ? parseTable(statTable) : null;

  var sdoc = findSearchDoc();
  if (sdoc) r4Init(sdoc);

  if (!recs && !sdoc) {
    alert('這一頁沒有可以用的資料。\n\n' +
      '報表 ①②③：請到「報表管理 → 班級訂餐商品統計表」，選日期後按「價格統計查詢」。\n' +
      '報表 ④　：請到「報表管理 → 訂餐查詢(明細)」，選好日期。\n\n' +
      '等畫面出來後再從「⚡ 強化包」開一次。');
    return;
  }
  buildPanel(recs, findDate() || R4.date, !!sdoc);
})();

}).call(W, W); } }
  ];
  var ALL_NAMES = MODULES.map(function (m) { return m.name; });
  var HIDE_KEY = 'esaplus-hidden';
  var AUTO_KEY = 'esaplus-auto-';   // 「每次自動開啟」的功能：這台電腦點過一次才會自動開
  MODULES = MODULES.filter(function (m) { return m.site === SITE; });
  if (!MODULES.length) return;

  // ---- 誰可以看到哪些功能：用 Chrome 登入的學校 Google 帳號，問校內的 Apps Script（名單在試算表） ----
  var ACL_KEY = 'esaplus-acl';
  var ACL_FRESH = 30 * 60 * 1000;   // 30 分鐘內查過就不再問
  var acl = null;                   // {email, owner, mods:[功能名稱], t}
  var aclFail = '';                 // 查不到的原因
  var aclBusy = false;
  try { acl = JSON.parse(localStorage.getItem(ACL_KEY) || 'null'); } catch (e) { acl = null; }
  function allowed(m) { return !!acl && (acl.owner || (acl.mods || []).indexOf(m.name) >= 0); }
  function checkAcl(force) {
    if (aclBusy) return;
    if (!force && acl && Date.now() - acl.t < ACL_FRESH) return;
    if (typeof GM_xmlhttpRequest !== 'function') { aclFail = '強化包版本太舊，請按「🔄 更新」'; return; }
    aclBusy = true;
    GM_xmlhttpRequest({
      method: 'GET', timeout: 20000,
      url: ACL_URL + '?mods=' + encodeURIComponent(JSON.stringify(ALL_NAMES)),
      onload: function (r) {
        aclBusy = false;
        var j = null;
        try { j = JSON.parse(r.responseText); } catch (e) {}
        if (j && j.ok) {
          acl = { email: j.email, owner: !!j.owner, mods: j.mods || [], t: Date.now() };
          aclFail = '';
          try { localStorage.setItem(ACL_KEY, JSON.stringify(acl)); } catch (e) {}
          autoStart();
        } else {
          aclFail = 'login';
        }
        refresh();
      },
      onerror: function () { aclBusy = false; aclFail = 'net'; refresh(); },
      ontimeout: function () { aclBusy = false; aclFail = 'net'; refresh(); }
    });
  }
  function autoOn(m) { try { return localStorage.getItem(AUTO_KEY + m.id) === '1'; } catch (e) { return false; } }
  function setAuto(m, on) { try { if (on) localStorage.setItem(AUTO_KEY + m.id, '1'); else localStorage.removeItem(AUTO_KEY + m.id); } catch (e) {} }
  function start(m) {
    if (!allowed(m)) return;
    if (m.auto) setAuto(m, true);
    try { m.run(); } catch (e) { alert(m.name + ' 發生錯誤：' + e.message); }
  }

  function loggedIn() { if (SITE !== 'esa') return true; try { return !!sessionStorage.getItem('KEY_AUTHENTICATION_CODE_ACCESSTOKEN'); } catch (e) { return false; } }
  function hidden() { try { return JSON.parse(localStorage.getItem(HIDE_KEY) || '[]'); } catch (e) { return []; } }
  function setHidden(a) { try { localStorage.setItem(HIDE_KEY, JSON.stringify(a)); } catch (e) {} }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  var css = el('style');
  css.textContent = [
    '#esaplus{position:fixed;right:14px;bottom:14px;z-index:2147482000;font:14px/1.4 "PingFang TC","Microsoft JhengHei",sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:6px}',
    '#esaplus .ep-menu{display:none;flex-direction:column;gap:6px;align-items:flex-end;max-height:80vh;overflow:auto;padding:2px}',
    '#esaplus.open .ep-menu{display:flex}',
    '#esaplus button{border:0;cursor:pointer;font:inherit;border-radius:20px;box-shadow:0 3px 10px rgba(0,0,0,.25)}',
    '#esaplus .ep-main{background:#3b4a7a;color:#fff;padding:8px 14px;opacity:.88}',
    '#esaplus .ep-main:hover,#esaplus.open .ep-main{opacity:1}',
    '#esaplus .ep-item{background:#fff;color:#1f2328;padding:6px 16px;border:1px solid #c9d1d9;white-space:nowrap;text-align:right;border-radius:14px}',
    '#esaplus .ep-item small{display:block;color:#6e7781;font-size:12px}',
    '#esaplus .ep-item:hover{background:#eef3ff}',
    '#esaplus .ep-foot{display:flex;gap:8px;align-items:center;font-size:12px;color:#57606a;background:rgba(255,255,255,.95);padding:3px 10px;border-radius:10px;box-shadow:0 1px 4px rgba(0,0,0,.15)}',
    '#esaplus .ep-foot a{color:#0969da;cursor:pointer;text-decoration:underline}',
    '#esaplus .ep-set{background:#fff;border:1px solid #c9d1d9;border-radius:10px;padding:10px 14px;box-shadow:0 3px 10px rgba(0,0,0,.2);color:#1f2328}',
    '#esaplus .ep-set label{display:block;margin:4px 0;cursor:pointer;white-space:nowrap}',
    '#esaplus .ep-set b{display:block;margin-bottom:4px}'
  ].join('\n');

  var box = el('div'); box.id = 'esaplus';
  var menu = el('div', 'ep-menu');
  var main = el('button', 'ep-main', '⚡ 強化包');
  main.title = '校務系統強化包';
  main.addEventListener('click', function () { box.classList.toggle('open'); if (box.classList.contains('open')) buildMenu(false); });
  box.appendChild(menu);
  box.appendChild(main);

  function buildMenu(settings) {
    menu.innerHTML = '';
    var hid = hidden();
    if (settings) {
      var set = el('div', 'ep-set');
      set.appendChild(el('b', '', '要顯示哪些功能？'));
      MODULES.filter(allowed).forEach(function (m) {
        var lb = el('label'), cb = el('input');
        cb.type = 'checkbox'; cb.checked = hid.indexOf(m.id) < 0;
        cb.addEventListener('change', function () {
          var h = hidden().filter(function (x) { return x !== m.id; });
          if (!cb.checked) { h.push(m.id); setAuto(m, false); }
          setHidden(h);
        });
        lb.appendChild(cb); lb.appendChild(document.createTextNode(' ' + m.icon + ' ' + m.name));
        set.appendChild(lb);
      });
      menu.appendChild(set);
      var foot = el('div', 'ep-foot'), back = el('a', '', '完成'), re = el('a', '', '重新確認帳號');
      back.addEventListener('click', function (e) { e.stopPropagation(); buildMenu(false); });
      re.addEventListener('click', function (e) { e.stopPropagation(); re.textContent = '確認中…'; checkAcl(true); setTimeout(function () { buildMenu(true); }, 2500); });
      foot.appendChild(el('span', '', acl ? acl.email : '還沒確認帳號'));
      foot.appendChild(re);
      foot.appendChild(back);
      menu.appendChild(foot);
      return;
    }
    if (!acl) { accountHelp(); return; }
    var shown = MODULES.filter(function (m) { return allowed(m) && hid.indexOf(m.id) < 0; });
    shown.forEach(function (m) {
      var b = el('button', 'ep-item', m.icon + ' ' + m.name);
      b.appendChild(el('small', '', m.hint));
      b.addEventListener('click', function () {
        box.classList.remove('open');
        start(m);
        refresh();
      });
      menu.appendChild(b);
    });
    if (!shown.length) menu.appendChild(el('div', 'ep-foot', '所有功能都被藏起來了'));
    var foot2 = el('div', 'ep-foot'), gear = el('a', '', '⚙ 選擇要顯示的功能');
    gear.addEventListener('click', function (e) { e.stopPropagation(); buildMenu(true); });
    var upd = el('a', '', '🔄 更新');
    upd.title = '打開 Tampermonkey 的更新畫面';
    upd.addEventListener('click', function (e) {
      e.stopPropagation();
      box.classList.remove('open');
      // Tampermonkey 會攔下這個網址，顯示它自己的更新畫面：有新版會出現「更新」，已是最新版會出現「重新安裝」
      window.open(UPDATE_URL, '_blank');
    });
    foot2.appendChild(el('span', '', 'v' + PACK_VER));
    foot2.appendChild(upd);
    foot2.appendChild(gear);
    menu.appendChild(foot2);
  }

  // 還沒確認出學校帳號時，選單裡只放說明
  function accountHelp() {
    var set = el('div', 'ep-set');
    set.style.maxWidth = '330px'; set.style.whiteSpace = 'normal';
    if (aclBusy || !aclFail) {
      set.appendChild(el('b', '', '正在確認您的學校帳號…'));
    } else {
      set.appendChild(el('b', '', '還沒辦法確認您的學校帳號'));
      set.appendChild(el('div', '', aclFail === 'net' ? '連不上 Google，請確認網路後再試一次。' :
        aclFail === 'login' ? '強化包要用 Chrome 裡登入的學校 Google 帳號（@mail2.chshs.ntpc.edu.tw）判斷您能用哪些功能。請先在這個 Chrome 登入學校帳號；如果同時登入了私人 Gmail，請改用只登入學校帳號的 Chrome 使用者。' : aclFail));
    }
    menu.appendChild(set);
    var foot = el('div', 'ep-foot'), re = el('a', '', '重新確認');
    re.addEventListener('click', function (e) { e.stopPropagation(); checkAcl(true); buildMenu(false); setTimeout(function () { if (box.classList.contains('open')) buildMenu(false); }, 3000); });
    foot.appendChild(re);
    menu.appendChild(foot);
  }

  // 點按鈕以外的地方就收起選單
  document.addEventListener('click', function (e) { if (!box.contains(e.target)) box.classList.remove('open'); }, true);

  function panelOpen() {
    return MODULES.some(function (m) {
      if (m.auto) return false;   // 常駐的面板不算，按鈕照常顯示
      var p = document.getElementById(m.panel);
      return p && p.isConnected && getComputedStyle(p).display !== 'none';
    });
  }
  // 登入後才顯示；任何功能面板開著時隱藏（避免擋到面板）
  function refresh() {
    if (!document.body) return;
    if (!css.isConnected) (document.head || document.documentElement).appendChild(css);
    if (!box.isConnected) document.body.appendChild(box);
    // 確認過帳號、但一個功能都沒開給這個人 → 連按鈕都不出現
    var none = acl && !MODULES.some(allowed);
    var show = loggedIn() && !panelOpen() && !none;
    box.style.display = show ? '' : 'none';
    if (!show) box.classList.remove('open');
  }
  refresh();
  setInterval(refresh, 1500);
  // 這台電腦開過的「常駐」功能，進來就自動開
  function autoStart() {
    MODULES.forEach(function (m) {
      if (m.auto && autoOn(m) && allowed(m) && hidden().indexOf(m.id) < 0 && !document.getElementById(m.panel)) start(m);
    });
  }
  autoStart();
  checkAcl(false);
  setInterval(function () { checkAcl(false); }, ACL_FRESH);
})();
