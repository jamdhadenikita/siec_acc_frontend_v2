// =============================================================
// crm-core.js — shared helpers for the CRM Dashboard + Reports
// Needs window.CRM_API_BASE (set in the page). No data lives here:
// every number, list and label comes from /api/crm/v1/*
// =============================================================
(function (w) {
  'use strict';
  var BASE = String(w.CRM_API_BASE || '').replace(/\/$/, '') + '/api/crm/v1';

  // same token rules as crm.js; the cookie is sent too (credentials: include)
  function token() {
    try {
      if (typeof w.CRM_GET_TOKEN === 'function') return w.CRM_GET_TOKEN() || '';
      return localStorage.getItem(w.CRM_TOKEN_KEY || 'token') || '';
    } catch (e) { return ''; }
  }
  function fail(msg, status) { var e = new Error(msg); e.status = status; return e; }

  async function api(path, params) {
    var q = Object.keys(params || {}).filter(function (k) { return params[k] !== '' && params[k] != null; })
      .map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
    var h = { Accept: 'application/json' }, t = token();
    if (t) h.Authorization = 'Bearer ' + t;
    var res;
    try { res = await fetch(BASE + path + (q ? '?' + q : ''), { headers: h, credentials: 'include' }); }
    catch (e) { throw fail('Cannot reach the server. Please check your connection.', 0); }
    if (res.status === 401) throw fail('Session expired. Please log in again.', 401);
    if (res.status === 403) throw fail('Only the Owner or Admin can view this page.', 403);
    var text = await res.text(), data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) throw fail((data && (data.message || data.error)) || ('Request failed (' + res.status + ')'), res.status);
    return data;
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function pad2(n) { return ('0' + n).slice(-2); }
  function ymd(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseYmd(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function fmtDate(v) {
    var d = parseYmd(v);
    return d ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  }
  // kind: money | int | percent (value already in %, e.g. 25.5) | days | date | text
  function fmt(kind, v) {
    if (v == null || v === '') return '—';
    switch (kind) {
      case 'money': return '₹' + num(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
      case 'int': case 'count': return num(v).toLocaleString('en-IN');
      case 'percent': return num(v).toFixed(1) + '%';
      case 'days': return num(v) + (num(v) === 1 ? ' day' : ' days');
      case 'date': return fmtDate(v);
      default: return String(v);
    }
  }

  function toast(msg, kind) {
    var wrap = document.getElementById('toastWrap'); if (!wrap) return;
    var bg = { success: 'bg-green-600', info: 'bg-primary', warning: 'bg-amber-600', error: 'bg-red-600' }[kind || 'success'];
    var el = document.createElement('div');
    el.className = 'toast ' + bg + ' text-white text-sm font-semibold px-4 py-3 rounded-lg shadow-lg max-w-xs';
    el.textContent = msg; wrap.appendChild(el);
    setTimeout(function () { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 300); }, kind === 'error' ? 4200 : 2600);
  }

  // ---------- generic table: columns [{key,label,type,align,tone,subKey}] ----------
  var TONE = { green: 'text-green-600', amber: 'text-amber-600', red: 'text-red-600', blue: 'text-blue-600', muted: 'text-gray-500', primary: 'text-primary' };
  var BADGE = { green: 'badge-green', amber: 'badge-amber', red: 'badge-red', blue: 'badge-blue', gray: 'badge-gray' };
  function al(c) { return c.align === 'right' || c.type === 'money' || c.type === 'int' || c.type === 'percent' ? 'text-right' : c.align === 'center' || c.type === 'date' || c.type === 'status' ? 'text-center' : 'text-left'; }
  function cell(c, r, i, tot) {
    var v = r[c.key];
    if (c.type === 'status') return '<td class="px-4 py-3 text-center"><span class="badge ' + (BADGE[r[c.key + 'Tone']] || 'badge-gray') + '">' + esc(v == null ? '—' : v) + '</span></td>';
    var sub = c.subKey && r[c.subKey] ? '<div class="text-[11px] text-gray-400 font-normal">' + esc(r[c.subKey]) + '</div>' : '';
    var mono = c.type === 'money' || c.type === 'int' ? ' font-mono' : '';
    var first = i === 0 && !tot ? ' font-semibold text-gray-800' : '';
    return '<td class="px-4 py-3 ' + al(c) + ' ' + (TONE[c.tone] || '') + mono + first + '"><div>' + esc(fmt(c.type, v)) + '</div>' + sub + '</td>';
  }
  function tableHtml(cols, rows, totals) {
    cols = cols || []; rows = rows || [];
    var th = cols.map(function (c) { return '<th class="' + al(c) + ' text-[11px] font-bold uppercase tracking-wide text-gray-500 px-4 py-3 whitespace-nowrap">' + esc(c.label) + '</th>'; }).join('');
    var body = rows.length
      ? rows.map(function (r) { return '<tr class="border-b border-gray-100 table-row-hover">' + cols.map(function (c, i) { return cell(c, r, i); }).join('') + '</tr>'; }).join('')
      : '<tr><td colspan="' + Math.max(cols.length, 1) + '" class="text-center py-10 text-gray-400 text-sm">No records for this selection</td></tr>';
    var foot = rows.length && totals
      ? '<tr class="font-bold" style="background:#e6f4f1">' + cols.map(function (c, i) { return i === 0 ? '<td class="px-4 py-3">TOTAL</td>' : (totals[c.key] == null ? '<td></td>' : cell(c, totals, i, true)); }).join('') + '</tr>' : '';
    return '<div class="overflow-x-auto"><table class="w-full text-[13px]"><thead><tr class="bg-gray-50 border-b border-gray-200">' + th + '</tr></thead><tbody>' + body + foot + '</tbody></table></div>';
  }

  w.CRM = { api: api, esc: esc, num: num, fmt: fmt, fmtDate: fmtDate, ymd: ymd, parseYmd: parseYmd, toast: toast, tableHtml: tableHtml, TONE: TONE };
})(window);