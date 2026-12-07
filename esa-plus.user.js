// ==UserScript==
// @name         校務系統強化包
// @namespace    esa-plus.c001-ZHSH
// @version      2026.12.8.740
// @description  新北市校務行政系統的加強功能：假單快速審核
// @match        https://esa.ntpc.edu.tw/*
// @noframes
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/c001-ZHSH/esa-plus/main/esa-plus.meta.js
// @downloadURL  https://raw.githubusercontent.com/c001-ZHSH/esa-plus/main/esa-plus.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window.self) return;
  var PACK_VER = '2026.12.8.740';
  var MODULES = [
    { name: "假單快速審核", icon: "📝", run: function () {
(function () {
  var VER = '1.3';
  var ROOT_ID = 'lrv-root';

  if (location.hostname !== 'esa.ntpc.edu.tw') {
    alert('請先登入新北市校務行政系統（esa.ntpc.edu.tw），再點這個書籤。');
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
      if (r.status === 401 || r.status === 403) throw new Error('登入已逾時，請重新登入校務系統後再點書籤');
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
          '。<br>請按上方「存檔」後用「預覽程式」開啟，或改用 Safari 開校務系統再點書籤。</div>';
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

} }
  ];

  function loggedIn() { try { return !!sessionStorage.getItem('KEY_AUTHENTICATION_CODE_ACCESSTOKEN'); } catch (e) { return false; } }

  var css = document.createElement('style');
  css.textContent = [
    '#esaplus{position:fixed;right:14px;bottom:14px;z-index:2147482000;font:14px/1.4 "PingFang TC","Microsoft JhengHei",sans-serif;display:flex;flex-direction:column;align-items:flex-end;gap:6px}',
    '#esaplus .ep-menu{display:none;flex-direction:column;gap:6px;align-items:flex-end}',
    '#esaplus.open .ep-menu{display:flex}',
    '#esaplus button{border:0;cursor:pointer;font:inherit;border-radius:20px;box-shadow:0 3px 10px rgba(0,0,0,.25)}',
    '#esaplus .ep-main{background:#3b4a7a;color:#fff;padding:8px 14px;opacity:.88}',
    '#esaplus .ep-main:hover,#esaplus.open .ep-main{opacity:1}',
    '#esaplus .ep-item{background:#fff;color:#1f2328;padding:8px 16px;border:1px solid #c9d1d9;white-space:nowrap}',
    '#esaplus .ep-item:hover{background:#eef3ff}',
    '#esaplus .ep-ver{font-size:12px;color:#57606a;background:rgba(255,255,255,.9);padding:2px 8px;border-radius:10px}'
  ].join('\n');

  var box = document.createElement('div');
  box.id = 'esaplus';
  var menu = document.createElement('div');
  menu.className = 'ep-menu';
  MODULES.forEach(function (m) {
    var b = document.createElement('button');
    b.className = 'ep-item';
    b.textContent = m.icon + ' ' + m.name;
    b.addEventListener('click', function () {
      box.classList.remove('open');
      try { m.run(); } catch (e) { alert(m.name + ' 發生錯誤：' + e.message); }
    });
    menu.appendChild(b);
  });
  var ver = document.createElement('div');
  ver.className = 'ep-ver';
  ver.textContent = '校務系統強化包 v' + PACK_VER;
  menu.appendChild(ver);
  var main = document.createElement('button');
  main.className = 'ep-main';
  main.textContent = '⚡ 強化包';
  main.title = '校務系統強化包';
  main.addEventListener('click', function () { box.classList.toggle('open'); });
  box.appendChild(menu);
  box.appendChild(main);

  // 點按鈕以外的地方就收起選單
  document.addEventListener('click', function (e) { if (!box.contains(e.target)) box.classList.remove('open'); }, true);

  // 登入後才顯示；功能面板開著時隱藏（避免擋到面板）
  function refresh() {
    if (!document.body) return;
    if (!css.isConnected) (document.head || document.documentElement).appendChild(css);
    if (!box.isConnected) document.body.appendChild(box);
    var show = loggedIn() && !document.getElementById('lrv-root');
    box.style.display = show ? '' : 'none';
    if (!show) box.classList.remove('open');
  }
  refresh();
  setInterval(refresh, 1500);
})();
