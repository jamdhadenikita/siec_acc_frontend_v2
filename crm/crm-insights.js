// =============================================================
// crm-insights.js — business overview inside the CRM Dashboard tab
// Needs crm-core.js + echarts. Mounts into <div id="dashInsights">.
// Every number comes from /api/crm/v1/dashboard/insights/*. Staff (non Owner/Admin)
// get 403, so the whole section hides itself and the old dashboard stays.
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
      + '<div class="flex gap-2 items-center"><select id="oiPeriod" class="inline-filter-select"><option value="THIS_MONTH">This Month</option><option value="THIS_FY" selected>This Fiscal Year</option><option value="PREV_FY">Previous Fiscal Year</option><option value="LAST_12M">Last 12 Months</option></select>'
      + '<a href="/crm/crm-reports.html" class="inline-flex items-center gap-1.5 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-[11px] font-semibold px-3 py-2 rounded-lg transition"><i class="fa-solid fa-file-lines"></i> Reports</a></div></div>'
      + '<div id="oiCards" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 mb-3"></div>'
      + '<div class="grid lg:grid-cols-3 gap-3 mb-3"><div class="lg:col-span-2">' + panel('Leads and deals trend', ch('oiTrend', 300), '<span class="text-[11px] text-gray-400" id="oiTrendSub"></span>') + '</div>' + panel('Sales funnel', ch('oiFunnel', 300)) + '</div>'
      + '<div class="grid lg:grid-cols-3 gap-3 mb-3">' + panel('Leads by source', ch('oiSource', 250)) + panel('Leads by service', ch('oiService', 250)) + panel('Why we lose', ch('oiLost', 250)) + '</div>'
      + '<div class="grid lg:grid-cols-3 gap-3 mb-4"><div class="lg:col-span-2">' + panel('Staff performance', '<div id="oiStaff"></div>', '<a href="/crm/crm-reports.html?type=staff" class="text-[11px] font-semibold text-primary hover:underline">Full report →</a>') + '</div>'
      + panel('Attention needed', '<div class="oi-body" id="oiAlerts"></div>') + '</div>'
      + '<div class="flex items-center gap-2 mb-3 text-[12px] font-bold uppercase tracking-wide text-primary"><i class="fa-solid fa-calendar-days"></i> Follow-up calendar</div>';
    $('oiPeriod').addEventListener('change', function () { period = this.value; load(); });
    w.addEventListener('resize', function () { Object.keys(charts).forEach(function (k) { charts[k].resize(); }); });
    built = true;
  }

  function box(id) { if (!charts[id]) { $(id).innerHTML = ''; charts[id] = echarts.init($(id)); } return charts[id]; }
  function msg(id, text, cls) { if (charts[id]) { charts[id].dispose(); delete charts[id]; } var e = $(id); if (e) e.innerHTML = '<div class="text-center text-sm ' + (cls || 'text-gray-400') + ' py-10">' + CRM.esc(text) + '</div>'; }
  function axisMoney(v) { var a = Math.abs(v), t = function (n) { return String(Math.round(n * 100) / 100); }; return a >= 1e7 ? '₹' + t(a / 1e7) + 'Cr' : a >= 1e5 ? '₹' + t(a / 1e5) + 'L' : a >= 1e3 ? '₹' + t(a / 1e3) + 'k' : '₹' + t(a); }
  function run(fn, id) {
    return fn().catch(function (e) {
      if (e.status === 403 || e.status === 401) { hidden = true; var h = $('dashInsights'); if (h) h.style.display = 'none'; }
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
  w.CRMInsights = { load: load };
})(window);