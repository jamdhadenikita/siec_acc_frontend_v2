// =============================================================
// crm-insights.js — Executive Report (Owner / Admin)
// Needs crm-core.js + echarts. Mounts into <div id="dashInsights">.
// Every number comes from /api/crm/v1/dashboard/insights/*. Staff (non Owner/Admin)
// get 403, so the section shows an "Owner or Admin only" message.
// Includes: period filter + "Export Excel" (full report, staff-wise, month-wise trend).
// =============================================================
(function (w) {
  'use strict';

  var period = 'THIS_FY', charts = {}, built = false, hidden = false;
  var PAL = ['#0f766e', '#14b8a6', '#f59e0b', '#0284c7', '#ef4444', '#8b5cf6', '#64748b'];
  var $ = function (id) { return document.getElementById(id); };

  var CSS = '.oi-card{background:#fff;border:1px solid #0f766e;border-radius:12px;padding:14px 16px;display:block;transition:transform .15s,box-shadow .15s}'
    + 'a.oi-card:hover{transform:translateY(-2px);box-shadow:0 4px 20px rgba(0,0,0,.06)}'
    + '.oi-ico{width:32px;height:32px;border-radius:9px;border:1px solid #0f766e;display:inline-flex;align-items:center;justify-content:center;background:#e6f4f1;color:#0f766e;font-size:13px}'
    + '.oi-body{padding:14px 16px}.oi-alert{display:flex;gap:10px;padding:10px 12px;border:1px solid #d6eae6;border-left-width:3px;border-radius:10px;margin-bottom:6px;background:#fafefd;color:inherit}'
    + '.oi-red{border-left-color:#ef4444}.oi-amber{border-left-color:#f59e0b}.oi-blue{border-left-color:#3b82f6}.oi-green{border-left-color:#22c55e}';

  function panel(title, inner, link) {
    return '<div class="panel-card"><div class="panel-card-head"><div class="panel-card-title">' + title + '</div>' + (link || '') + '</div>' + inner + '</div>';
  }
  function build() {
    var host = $('dashInsights'); if (!host || built) return;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    var ch = function (id, h) { return '<div class="oi-body"><div id="' + id + '" style="height:' + h + 'px"></div></div>'; };
    host.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-3 mb-3"><div><h3 class="font-bold text-[15px] text-gray-800">Business overview</h3><p class="text-[12px] text-gray-500" id="oiNote">Loading…</p></div>'
      + '<div class="flex gap-2 items-center flex-wrap"><select id="oiPeriod" class="inline-filter-select"><option value="THIS_MONTH">This Month</option><option value="THIS_FY" selected>This Fiscal Year</option><option value="PREV_FY">Previous Fiscal Year</option><option value="LAST_12M">Last 12 Months</option></select>'
      + '<button id="oiExport" type="button" class="inline-flex items-center gap-1.5 bg-primary hover:bg-primary-dark text-white text-[11px] font-semibold px-3 py-2 rounded-lg transition shadow-sm"><i class="fa-solid fa-file-excel"></i> Export Excel</button>'
      + '<a href="/crm/crm-reports.html" class="inline-flex items-center gap-1.5 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-[11px] font-semibold px-3 py-2 rounded-lg transition"><i class="fa-solid fa-file-lines"></i> Reports</a></div></div>'
      + '<div id="oiCards" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 mb-3"></div>'
      + '<div class="grid lg:grid-cols-3 gap-3 mb-3"><div class="lg:col-span-2">' + panel('Leads and deals trend', ch('oiTrend', 300), '<span class="text-[11px] text-gray-400" id="oiTrendSub"></span>') + '</div>' + panel('Sales funnel', ch('oiFunnel', 300)) + '</div>'
      + '<div class="grid lg:grid-cols-3 gap-3 mb-3">' + panel('Leads by source', ch('oiSource', 250)) + panel('Leads by service', ch('oiService', 250)) + panel('Why we lose', ch('oiLost', 250)) + '</div>'
      + '<div class="grid lg:grid-cols-3 gap-3 mb-4"><div class="lg:col-span-2">' + panel('Staff performance', '<div id="oiStaff"></div>', '<a href="/crm/crm-reports.html?type=staff" class="text-[11px] font-semibold text-primary hover:underline">Full report →</a>') + '</div>'
      + panel('Attention needed', '<div class="oi-body" id="oiAlerts"></div>') + '</div>';
    $('oiPeriod').addEventListener('change', function () { period = this.value; load(); });
    $('oiExport').addEventListener('click', exportExcel);
    w.addEventListener('resize', function () { Object.keys(charts).forEach(function (k) { charts[k].resize(); }); });
    built = true;
  }

  function box(id) { if (!charts[id]) { $(id).innerHTML = ''; charts[id] = echarts.init($(id)); } return charts[id]; }
  function msg(id, text, cls) { if (charts[id]) { charts[id].dispose(); delete charts[id]; } var e = $(id); if (e) e.innerHTML = '<div class="text-center text-sm ' + (cls || 'text-gray-400') + ' py-10">' + CRM.esc(text) + '</div>'; }
  function axisMoney(v) { var a = Math.abs(v), t = function (n) { return String(Math.round(n * 100) / 100); }; return a >= 1e7 ? '₹' + t(a / 1e7) + 'Cr' : a >= 1e5 ? '₹' + t(a / 1e5) + 'L' : a >= 1e3 ? '₹' + t(a / 1e3) + 'k' : '₹' + t(a); }
  function run(fn, id) {
    return fn().catch(function (e) {
      if (e.status === 403 || e.status === 401) {
        hidden = true; var h = $('dashInsights');
        if (h) h.innerHTML = '<div class="panel-card py-12 text-center text-sm text-gray-500">Only the Owner or Admin can view the Executive Report.</div>';
      }
      else msg(id, e.message, 'text-red-600');
    });
  }

  function card(c) {
    var t = c.trend, tr = '';
    if (t && (t.dir === 'UP' || t.dir === 'DOWN')) { var up = t.dir === 'UP'; tr = '<div class="text-[11px] font-semibold mt-1 ' + (up ? 'text-green-600' : 'text-red-600') + '"><i class="fa-solid fa-arrow-' + (up ? 'up' : 'down') + '"></i> ' + (up ? '+' : '') + CRM.num(t.pct).toFixed(1) + '% ' + CRM.esc(t.label || '') + '</div>'; }
    var h = '<div class="flex items-center justify-between mb-1"><span class="stat-label">' + CRM.esc(c.label) + '</span><span class="oi-ico"><i class="fa-solid fa-' + CRM.esc(c.icon || 'circle') + '"></i></span></div>'
      + '<div class="stat-value ' + (CRM.TONE[c.tone] || '') + '">' + CRM.esc(CRM.fmt(c.kind, c.value)) + '</div>' + (c.sub ? '<div class="text-[11px] text-gray-500 mt-1">' + CRM.esc(c.sub) + '</div>' : '') + tr;
    return c.href ? '<a href="' + CRM.esc(c.href) + '" class="oi-card">' + h + '</a>' : '<div class="oi-card">' + h + '</div>';
  }
  function loadSummary() { return CRM.api('/dashboard/insights/summary', { period: period }).then(function (s) { $('oiNote').textContent = s.periodLabel + (s.comparisonLabel ? ' · ' + s.comparisonLabel : ''); $('oiCards').innerHTML = s.cards.map(card).join(''); }); }

  function loadTrend() {
    return CRM.api('/dashboard/insights/trend', { period: period }).then(function (d) {
      $('oiTrendSub').textContent = d.rangeLabel || '';
      var money = d.series.some(function (s) { return s.kind === 'money'; });
      box('oiTrend').setOption({ color: PAL, tooltip: { trigger: 'axis' }, legend: { bottom: 0, data: d.series.map(function (s) { return s.name; }) }, grid: { left: 10, right: 10, top: 30, bottom: 40, containLabel: true },
        xAxis: { type: 'category', data: d.months },
        yAxis: [{ type: 'value', name: 'Count', minInterval: 1 }, { type: 'value', name: 'Won value', show: money, splitLine: { show: false }, axisLabel: { formatter: axisMoney } }],
        series: d.series.map(function (s) { return { name: s.name, type: s.type, yAxisIndex: s.kind === 'money' ? 1 : 0, data: s.data.map(Number), barMaxWidth: 22, smooth: true, tooltip: { valueFormatter: function (v) { return CRM.fmt(s.kind === 'money' ? 'money' : 'int', v); } } }; }) }, true);
    });
  }
  function loadFunnel() {
    return CRM.api('/dashboard/insights/funnel', { period: period }).then(function (d) {
      if (!d.steps.length || !CRM.num(d.steps[0].count)) return msg('oiFunnel', 'No leads in this period');
      box('oiFunnel').setOption({ color: PAL, tooltip: { formatter: function (p) { var s = d.steps[p.dataIndex]; return CRM.esc(s.label) + ': <b>' + s.count + '</b><br>' + CRM.fmt('percent', s.pctOfFirst) + ' of registered' + (s.dropOff != null ? '<br>Drop-off ' + CRM.fmt('percent', s.dropOff) : ''); } },
        series: [{ type: 'funnel', left: '6%', width: '88%', top: 10, bottom: 10, sort: 'none', gap: 3, label: { formatter: '{b}: {c}' }, data: d.steps.map(function (s) { return { name: s.label, value: CRM.num(s.count) }; }) }] }, true);
    });
  }
  function loadBreakdown(by, id) {
    return CRM.api('/dashboard/insights/breakdown', { by: by, period: period }).then(function (d) {
      var items = d.items.filter(function (i) { return CRM.num(i.leads) > 0; });
      if (!items.length) return msg(id, 'No leads in this period');
      box(id).setOption({ color: PAL, legend: { bottom: 0, type: 'scroll' },
        tooltip: { formatter: function (p) { var i = items[p.dataIndex]; return CRM.esc(i.label) + '<br>Leads: <b>' + i.leads + '</b> · Won: <b>' + i.won + '</b><br>Won value: ' + CRM.fmt('money', i.wonValue) + '<br>Conversion: ' + CRM.fmt('percent', i.conversionPct); } },
        series: [{ type: 'pie', radius: ['42%', '68%'], center: ['50%', '45%'], label: { formatter: '{d}%' }, data: items.map(function (i) { return { name: i.label, value: CRM.num(i.leads) }; }) }] }, true);
    });
  }
  function loadLost() {
    return CRM.api('/dashboard/insights/lost', { period: period }).then(function (d) {
      if (!d.items.length) return msg('oiLost', 'Nothing lost in this period');
      var items = d.items.slice().reverse();
      box('oiLost').setOption({ color: ['#ef4444'], grid: { left: 10, right: 30, top: 10, bottom: 10, containLabel: true },
        tooltip: { formatter: function (p) { var i = items[p.dataIndex]; return CRM.esc(i.label) + '<br>Lost: <b>' + i.count + '</b> (' + CRM.fmt('percent', i.percent) + ')' + (CRM.num(i.value) ? '<br>Value: ' + CRM.fmt('money', i.value) : ''); } },
        xAxis: { type: 'value', minInterval: 1 }, yAxis: { type: 'category', data: items.map(function (i) { return i.label; }) },
        series: [{ type: 'bar', barMaxWidth: 18, label: { show: true, position: 'right' }, data: items.map(function (i) { return CRM.num(i.count); }) }] }, true);
    });
  }
  function loadStaff() { return CRM.api('/dashboard/insights/staff', { period: period }).then(function (d) { $('oiStaff').innerHTML = CRM.tableHtml(d.columns, d.rows, d.totals); }); }
  function loadAlerts() {
    return CRM.api('/dashboard/insights/alerts', { limit: 8 }).then(function (list) {
      $('oiAlerts').innerHTML = !list.length ? '<div class="text-center text-sm text-gray-400 py-8">All clear. Nothing needs attention.</div>' : list.map(function (a) {
        var sev = ['red', 'amber', 'blue', 'green'].indexOf(a.severity) >= 0 ? a.severity : 'blue';
        var inner = '<div class="min-w-0"><div class="text-[12.5px] font-bold text-gray-800">' + CRM.esc(a.title) + '</div><div class="text-[11px] text-gray-500 mt-0.5">' + CRM.esc(a.description || '') + '</div>' + (a.when ? '<div class="text-[10px] text-gray-400 mt-1 font-semibold">' + CRM.esc(a.when) + '</div>' : '') + '</div>';
        return a.link ? '<a href="' + CRM.esc(a.link) + '" class="oi-alert oi-' + sev + '">' + inner + '</a>' : '<div class="oi-alert oi-' + sev + '">' + inner + '</div>';
      }).join('');
    });
  }

  function load() {
    if (!$('dashInsights') || hidden) return Promise.resolve();
    build();
    return Promise.all([run(loadSummary, 'oiCards'), run(loadTrend, 'oiTrend'), run(loadFunnel, 'oiFunnel'),
      run(function () { return loadBreakdown('source', 'oiSource'); }, 'oiSource'), run(function () { return loadBreakdown('service', 'oiService'); }, 'oiService'),
      run(loadLost, 'oiLost'), run(loadStaff, 'oiStaff'), run(loadAlerts, 'oiAlerts')]);
  }

  // =============================================================
  // EXPORT TO EXCEL — one workbook, one sheet per section.
  // Uses the period currently selected in the dropdown. ExcelJS loads only on click.
  // Sheets: Summary · Trend (month-wise) · Funnel · By Source · By Service · Lost Reasons · Staff Performance · Attention
  // =============================================================
  var XC = { ink: 'FF163B3A', muted: 'FF647B78', teal: 'FF0F766E', dark: 'FF0D6B60', soft: 'FFE6F4F1', line: 'FFD6EAE6', zebra: 'FFF0FBF8', hero: 'FF0B3B37', hsub: 'FFA7E0D6', white: 'FFFFFFFF' };
  var exporting = false, jsP = null;

  function loadScript(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { s.remove(); no(new Error('load failed')); }; document.head.appendChild(s); }); }
  function loadExcelJs() {
    if (w.ExcelJS) return Promise.resolve();
    if (!jsP) jsP = loadScript('https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js')
      .catch(function () { return loadScript('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'); })
      .catch(function () { jsP = null; throw new Error('Could not load the Excel library (check internet / ad-blocker).'); });
    return jsP;
  }
  function fetchAll() {
    var p = { period: period };
    return Promise.all([
      CRM.api('/dashboard/insights/summary', p),
      CRM.api('/dashboard/insights/trend', p),
      CRM.api('/dashboard/insights/funnel', p),
      CRM.api('/dashboard/insights/breakdown', { by: 'source', period: period }),
      CRM.api('/dashboard/insights/breakdown', { by: 'service', period: period }),
      CRM.api('/dashboard/insights/lost', p),
      CRM.api('/dashboard/insights/staff', p),
      CRM.api('/dashboard/insights/alerts', { limit: 100 })
    ]).then(function (r) { return { summary: r[0], trend: r[1], funnel: r[2], source: r[3], service: r[4], lost: r[5], staff: r[6], alerts: r[7] || [] }; });
  }

  function inrFmt(v) {
    var n = Math.abs(Number(v) || 0), p = n >= 1e7 ? '##\\,##\\,##\\,##0.00' : n >= 1e5 ? '##\\,##\\,##0.00' : '#,##0.00';
    return '"₹"' + p + ';[Red]-"₹"' + p;
  }
  function colL(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function fillOf(a) { return { type: 'pattern', pattern: 'solid', fgColor: { argb: a } }; }
  function thin(a) { return { style: 'thin', color: { argb: a } }; }
  function sty(cell, o) {
    o = o || {};
    cell.font = { name: 'Calibri', size: o.size || 10, bold: !!o.bold, italic: !!o.italic, color: { argb: o.color || XC.ink } };
    if (o.fill) cell.fill = fillOf(o.fill);
    cell.alignment = { vertical: 'middle', horizontal: o.align || 'left', wrapText: true };
    if (o.border !== false) { var b = thin(XC.line); cell.border = { top: b, left: b, bottom: b, right: b }; }
  }
  // value + number format + alignment for one cell, by column type
  function xv(type, v) {
    if (type === 'count') type = 'int';
    var textual = type === 'text' || type === 'status' || !type;
    if (v == null || v === '') return { v: '—', fmt: null, align: textual ? 'left' : 'center' };
    switch (type) {
      case 'money': return { v: Math.round(Number(v) * 100) / 100, fmt: inrFmt(v), align: 'right' };
      case 'int': return { v: Number(v), fmt: '#,##0', align: 'right' };
      case 'days': return { v: Number(v), fmt: '0" days"', align: 'center' };
      case 'percent': return { v: Number(v) / 100, fmt: '0.0%', align: 'right' };
      case 'date': var d = CRM.parseYmd(v); return d ? { v: new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), fmt: 'dd-mmm-yyyy', align: 'center' } : { v: String(v), fmt: null, align: 'center' };
      default: return { v: String(v), fmt: null, align: type === 'status' ? 'center' : 'left' };
    }
  }

  function newSheet(wb, name, title, sub, widths) {
    var n = Math.max(widths.length, 4);
    var ws = wb.addWorksheet(name.slice(0, 31), { views: [{ showGridLines: false }], properties: { tabColor: { argb: XC.teal } }, pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    widths.forEach(function (x, j) { ws.getColumn(j + 1).width = x; });
    ws.mergeCells(1, 1, 1, n); ws.getCell(1, 1).value = 'SIEC CRM — ' + title; sty(ws.getCell(1, 1), { size: 18, bold: true, color: XC.white, fill: XC.hero, border: false }); ws.getRow(1).height = 36;
    ws.mergeCells(2, 1, 2, n); ws.getCell(2, 1).value = sub; sty(ws.getCell(2, 1), { color: XC.hsub, fill: XC.hero, border: false }); ws.getRow(2).height = 24;
    return ws;
  }
  // cols: [{key,label,type}]  rows: [{key: value}]  o.sum = SUM() total for int/money columns, o.totals = ready totals {key: value}
  function addTable(ws, r, cols, rows, o) {
    o = o || {};
    var hr = r;
    cols.forEach(function (c, j) { var h = ws.getCell(r, j + 1); h.value = c.label; sty(h, { bold: true, color: XC.dark, fill: XC.soft, align: (c.type === 'text' || !c.type) ? 'left' : 'center' }); });
    ws.getRow(r).height = 28; r++;
    if (!rows.length) {
      ws.mergeCells(r, 1, r, Math.max(cols.length, 1)); ws.getCell(r, 1).value = 'No records for this selection.'; sty(ws.getCell(r, 1), { italic: true, color: XC.muted, align: 'center' });
      return r + 2;
    }
    var first = r;
    rows.forEach(function (row, i) {
      cols.forEach(function (c, j) {
        var x = xv(c.type, row[c.key]), cell = ws.getCell(r, j + 1);
        cell.value = x.v; sty(cell, { align: x.align, fill: i % 2 ? XC.zebra : null, bold: j === 0 }); if (x.fmt) cell.numFmt = x.fmt;
      });
      r++;
    });
    var last = r - 1;
    ws.autoFilter = { from: { row: hr, column: 1 }, to: { row: last, column: cols.length } };
    if (o.sum || o.totals) {
      cols.forEach(function (c, j) {
        var cell = ws.getCell(r, j + 1), t = o.totals ? o.totals[c.key] : null;
        sty(cell, { bold: true, color: XC.dark, fill: XC.soft, align: (c.type === 'text' || !c.type) ? 'left' : 'right', border: false });
        cell.border = { top: { style: 'medium', color: { argb: XC.teal } } };
        if (j === 0) { cell.value = 'TOTAL'; return; }
        if (o.sum && (c.type === 'int' || c.type === 'money')) {
          var tot = rows.reduce(function (a, x) { return a + CRM.num(x[c.key]); }, 0);
          cell.value = { formula: 'SUM(' + colL(j + 1) + first + ':' + colL(j + 1) + last + ')', result: tot };
          cell.numFmt = c.type === 'money' ? inrFmt(tot) : '#,##0';
        } else if (t != null) { var x = xv(c.type, t); cell.value = x.v; if (x.fmt) cell.numFmt = x.fmt; }
      });
      ws.getRow(r).height = 24; r++;
    }
    return r + 1;
  }

  function buildWorkbook(d) {
    var s = d.summary, label = s.periodLabel || 'Selected period';
    var gen = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    var sub = label + (s.comparisonLabel ? '  ·  ' + s.comparisonLabel : '') + '  ·  Generated ' + gen + '  ·  Amounts in Indian Rupees (₹)';
    var wb = new ExcelJS.Workbook(); wb.creator = 'SIEC CRM'; wb.created = new Date();
    var ws, r;

    // 1. Summary (KPIs)
    ws = newSheet(wb, 'Summary', 'Executive Summary', sub, [34, 20, 26, 46]);
    r = 4;
    ['KPI', 'Value', 'Change vs previous', 'Note'].forEach(function (h, j) { var c = ws.getCell(r, j + 1); c.value = h; sty(c, { bold: true, color: XC.dark, fill: XC.soft, align: j === 0 || j === 3 ? 'left' : 'center' }); });
    ws.getRow(r).height = 26; r++;
    (s.cards || []).forEach(function (c, i) {
      var x = xv(c.kind, c.value), t = c.trend, chg = '';
      if (t && (t.dir === 'UP' || t.dir === 'DOWN')) chg = (t.dir === 'UP' ? '▲ +' : '▼ ') + CRM.num(t.pct).toFixed(1) + '% ' + (t.label || '');
      var z = i % 2 ? XC.zebra : null;
      var a = ws.getCell(r, 1); a.value = c.label; sty(a, { bold: true, fill: z });
      var b = ws.getCell(r, 2); b.value = x.v; sty(b, { bold: true, align: 'right', fill: z }); if (x.fmt) b.numFmt = x.fmt;
      var e = ws.getCell(r, 3); e.value = chg || '—'; sty(e, { align: 'center', fill: z, color: t && t.dir === 'UP' ? 'FF166534' : t && t.dir === 'DOWN' ? 'FF991B1B' : XC.muted });
      var f = ws.getCell(r, 4); f.value = c.sub || ''; sty(f, { fill: z, color: XC.muted });
      r++;
    });

    // 2. Trend (month-wise)
    var tr = d.trend, tcols = [{ key: 'm', label: 'Month', type: 'text' }], trows = (tr.months || []).map(function (m) { return { m: m }; });
    (tr.series || []).forEach(function (se, j) {
      tcols.push({ key: 's' + j, label: se.name, type: se.kind === 'money' ? 'money' : 'int' });
      (se.data || []).forEach(function (v, i) { if (trows[i]) trows[i]['s' + j] = v; });
    });
    ws = newSheet(wb, 'Trend (Month-wise)', 'Month-wise Trend', (tr.rangeLabel || label) + '  ·  Generated ' + gen, [18].concat(tcols.slice(1).map(function () { return 20; })));
    addTable(ws, 4, tcols, trows, { sum: true });

    // 3. Funnel
    ws = newSheet(wb, 'Funnel', 'Sales Funnel', sub, [28, 14, 20, 16]);
    addTable(ws, 4, [{ key: 'label', label: 'Stage', type: 'text' }, { key: 'count', label: 'Leads', type: 'int' }, { key: 'pctOfFirst', label: '% of Registered', type: 'percent' }, { key: 'dropOff', label: 'Drop-off', type: 'percent' }], d.funnel.steps || []);

    // 4 + 5. Source / Service
    var bcols = [{ key: 'label', label: 'Name', type: 'text' }, { key: 'leads', label: 'Leads', type: 'int' }, { key: 'won', label: 'Won', type: 'int' }, { key: 'wonValue', label: 'Won Value', type: 'money' }, { key: 'conversionPct', label: 'Conversion %', type: 'percent' }];
    ws = newSheet(wb, 'By Source', 'Leads by Source', sub, [28, 12, 12, 20, 16]);
    addTable(ws, 4, bcols, d.source.items || [], { sum: true });
    ws = newSheet(wb, 'By Service', 'Leads by Service', sub, [28, 12, 12, 20, 16]);
    addTable(ws, 4, bcols, d.service.items || [], { sum: true });

    // 6. Lost reasons
    ws = newSheet(wb, 'Lost Reasons', 'Why We Lose', sub, [32, 12, 14, 20]);
    addTable(ws, 4, [{ key: 'label', label: 'Reason', type: 'text' }, { key: 'count', label: 'Lost', type: 'int' }, { key: 'percent', label: '% of Lost', type: 'percent' }, { key: 'value', label: 'Value', type: 'money' }], d.lost.items || [], { sum: true });

    // 7. Staff performance (columns come straight from the API, so every column on screen is in the sheet)
    var scols = (d.staff.columns || []).map(function (c) { return { key: c.key, label: c.label, type: c.type }; });
    ws = newSheet(wb, 'Staff Performance', 'Staff Performance', sub, scols.map(function (c, j) { return j === 0 ? 28 : c.type === 'money' ? 20 : c.type === 'text' ? 22 : 14; }));
    addTable(ws, 4, scols, d.staff.rows || [], { totals: d.staff.totals });

    // 8. Attention needed
    ws = newSheet(wb, 'Attention Needed', 'Attention Needed', 'Generated ' + gen, [12, 36, 60, 22]);
    addTable(ws, 4, [{ key: 'severity', label: 'Severity', type: 'text' }, { key: 'title', label: 'Alert', type: 'text' }, { key: 'description', label: 'Details', type: 'text' }, { key: 'when', label: 'When', type: 'text' }],
      d.alerts.map(function (a) { return { severity: String(a.severity || '').toUpperCase(), title: a.title, description: a.description, when: a.when }; }));

    return wb;
  }

  function exportExcel() {
    if (exporting) return;
    exporting = true;
    var btn = $('oiExport'), html = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.style.opacity = '.7'; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Preparing…'; }
    CRM.toast('Preparing Excel report…', 'info');
    Promise.all([loadExcelJs(), fetchAll()]).then(function (res) {
      var d = res[1];
      return buildWorkbook(d).xlsx.writeBuffer().then(function (buf) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        a.download = 'SIEC_Executive_Report_' + String(d.summary.periodLabel || period).replace(/[^A-Za-z0-9]+/g, '_') + '_' + CRM.ymd(new Date()) + '.xlsx';
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
        CRM.toast('Report downloaded', 'success');
      });
    }).catch(function (e) { CRM.toast('Export failed: ' + (e.message || 'unknown error'), 'error'); })
      .then(function () { exporting = false; if (btn) { btn.disabled = false; btn.style.opacity = ''; btn.innerHTML = html; } });
  }

  w.CRMInsights = { load: load };
})(window);