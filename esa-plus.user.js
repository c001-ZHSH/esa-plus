// ==UserScript==
// @name         校務系統強化包
// @namespace    esa-plus.c001-ZHSH
// @version      2026.12.8.912
// @description  新北市校務行政系統的加強功能：假單快速審核、場地批次預約、陳情案件批次匯出、選社結果匯出
// @match        https://esa.ntpc.edu.tw/*
// @noframes
// @grant        none
// @sandbox      JavaScript
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/c001-ZHSH/esa-plus/main/esa-plus.meta.js
// @downloadURL  https://raw.githubusercontent.com/c001-ZHSH/esa-plus/main/esa-plus.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window.self) return;
  if (window.__esaPlusLoaded) return;
  window.__esaPlusLoaded = true;
  var PACK_VER = '2026.12.8.912';
  var UPDATE_URL = 'https://raw.githubusercontent.com/c001-ZHSH/esa-plus/main/esa-plus.user.js';
  var MODULES = [
    { id: "lrv-root", name: "假單快速審核", icon: "📝", hint: "任何頁面都可以開", panel: "lrv-root", run: function () {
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

} },
{ id: "vbPanel", name: "場地批次預約", icon: "🏫", hint: "先進入【新】場地預約", panel: "vbPanel", run: function () {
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

} },
{ id: "pex-root", name: "陳情案件批次匯出", icon: "📮", hint: "先打開陳情案件管理", panel: "pex-root", run: function () {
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

} },
{ id: "__clubDumpPanel", name: "選社結果匯出", icon: "🎯", hint: "先進入線上選社 → 學生選社結果", panel: "__clubDumpPanel", run: function () {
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

} }
  ];
  var HIDE_KEY = 'esaplus-hidden';

  function loggedIn() { try { return !!sessionStorage.getItem('KEY_AUTHENTICATION_CODE_ACCESSTOKEN'); } catch (e) { return false; } }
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
      MODULES.forEach(function (m) {
        var lb = el('label'), cb = el('input');
        cb.type = 'checkbox'; cb.checked = hid.indexOf(m.id) < 0;
        cb.addEventListener('change', function () {
          var h = hidden().filter(function (x) { return x !== m.id; });
          if (!cb.checked) h.push(m.id);
          setHidden(h);
        });
        lb.appendChild(cb); lb.appendChild(document.createTextNode(' ' + m.icon + ' ' + m.name));
        set.appendChild(lb);
      });
      menu.appendChild(set);
      var foot = el('div', 'ep-foot'), back = el('a', '', '完成');
      back.addEventListener('click', function (e) { e.stopPropagation(); buildMenu(false); });
      foot.appendChild(back);
      menu.appendChild(foot);
      return;
    }
    var shown = MODULES.filter(function (m) { return hid.indexOf(m.id) < 0; });
    shown.forEach(function (m) {
      var b = el('button', 'ep-item', m.icon + ' ' + m.name);
      b.appendChild(el('small', '', m.hint));
      b.addEventListener('click', function () {
        box.classList.remove('open');
        try { m.run(); } catch (e) { alert(m.name + ' 發生錯誤：' + e.message); }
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

  // 點按鈕以外的地方就收起選單
  document.addEventListener('click', function (e) { if (!box.contains(e.target)) box.classList.remove('open'); }, true);

  function panelOpen() {
    return MODULES.some(function (m) {
      var p = document.getElementById(m.panel);
      return p && p.isConnected && getComputedStyle(p).display !== 'none';
    });
  }
  // 登入後才顯示；任何功能面板開著時隱藏（避免擋到面板）
  function refresh() {
    if (!document.body) return;
    if (!css.isConnected) (document.head || document.documentElement).appendChild(css);
    if (!box.isConnected) document.body.appendChild(box);
    var show = loggedIn() && !panelOpen();
    box.style.display = show ? '' : 'none';
    if (!show) box.classList.remove('open');
  }
  refresh();
  setInterval(refresh, 1500);
})();
