// =============================================================
// crm-pipeline.js — add-on for crm.html (load AFTER crm.js)
//  1. Lead Pipeline table inside the Dashboard tab
//     (tabs, filters, row actions, checkbox selection)
//  2. Bulk Delete / Bulk Email / Bulk WhatsApp (template picker flow)
//  3. Export to Excel (date / month filter)
//  4. Bulk Upload Leads (xlsx / xls / csv, progress, result, Word report)
// Uses existing globals from crm.js: api, qs, run, bad, showToast, openModal,
// closeModal, modalHeader, modalFooter, modalForm, fld, esc, $v, setText, setHtml,
// busy, tableHtml, paginationBarHtml, leadIndex, adaptLead, fmtDate, todayIso,
// LEAD_API, CRM_API, pmPageState, LOADERS, nextSeq, seq, refreshAll, panelError ...
// =============================================================

/* ---------- state + wiring into crm.js ---------- */
var plTab = 'all';              // all | next | lost
var plSel = {};                 // { leadId: true }
var plCache = { items: [], total: 0 };

pmPageState.pl = { page: 1, pageSize: 10 };
LOADERS.pl = function () { return loadPL(); };

// every time the Dashboard reloads (also after any save/refreshAll), reload the pipeline too
var _loadDBOrig = loadDB;
loadDB = async function () { await _loadDBOrig(); loadPL(); };

function selectedLeads() {
  return Object.keys(plSel).map(function (id) { return leadIndex[id]; }).filter(Boolean);
}

/* =============================================================
   1. LEAD PIPELINE TABLE
   ============================================================= */
function setPLTab(t) {
  plTab = t; plSel = {}; pmPageState.pl.page = 1;
  document.querySelectorAll('#plTabs [data-pl]').forEach(function (b) { b.classList.toggle('active', b.dataset.pl === t); });
  loadPL();
}
function clearFiltersPL() {
  $('pl-search').value = ''; $('pl-source').value = 'all'; $('pl-temp').value = 'all';
  plSel = {}; renderPMModule('pl');
}
function $(id) { return document.getElementById(id); }

function plStageParam() { return plTab === 'next' ? 'contacted' : plTab === 'lost' ? 'lost' : ''; }

async function loadPL() {
  if (!$('plPanel')) return;
  var my = nextSeq('pl'), st = pmPageState.pl;
  busy('plPanel', true);
  try {
    if (plTab === 'next') {
      // calendar wala hi endpoint: registered + contacted dono ke pending follow-ups
      var list = ((await api('GET', CRM_API + '/leads/pending-followups')) || []).map(adaptLead);
      if (my !== seq.pl) return;
      var q = $v('pl-search').trim().toLowerCase(), src = $v('pl-source');
      list = list.filter(function (l) {
        if (!l.nextFollowup) return false;
        if (src && src !== 'all' && l.source !== src) return false;
        if (q && [l.name, l.email, l.company, l.mobile, l.number].join(' ').toLowerCase().indexOf(q) === -1) return false;
        return true;
      }).sort(function (a, b) { return a.nextFollowup < b.nextFollowup ? -1 : a.nextFollowup > b.nextFollowup ? 1 : 0; });
      var pages = Math.max(1, Math.ceil(list.length / st.pageSize));
      if (st.page > pages) st.page = pages;
      plCache = { items: list.slice((st.page - 1) * st.pageSize, st.page * st.pageSize), total: list.length };
      renderPL();
      return;
    }
    var data = await api('GET', CRM_API + '/leads?' + qs({ stage: plStageParam(), source: $v('pl-source'), q: $v('pl-search').trim(), page: st.page - 1, size: st.pageSize }));
    if (my !== seq.pl) return;
    if (!data.items.length && data.totalItems > 0 && st.page > 1) { st.page = data.totalPages; return loadPL(); }
    plCache = { items: data.items.map(adaptLead), total: data.totalItems };
    renderPL();
  } catch (e) { if (my === seq.pl) panelError('plPanel', 'pl', e); }
  finally { if (my === seq.pl) busy('plPanel', false); }
}

function plVisible() {
  var t = $v('pl-temp');
  return plCache.items.filter(function (l) { return !t || t === 'all' || l.temp === t; });
}

function plActs(l) {
  var a = actBtn('viewLead(' + l.id + ')', 'eye', 'View');
  if (l.status === 'registered' || l.status === 'contacted') a += actBtn('editLead(' + l.id + ')', 'pen', 'Edit');
  if (l.status === 'registered') a += actBtn('openContacted(' + l.id + ')', 'phone', 'Mark as contacted') + actBtn('delLead(' + l.id + ')', 'trash', 'Delete', 'danger');
  if (l.status === 'contacted') a += actBtn('openFuDone(' + l.id + ')', 'circle-check', 'Mark done') + actBtn('openFuNext(' + l.id + ')', 'calendar-plus', 'Next follow-up') +
    actBtn('openConvert(' + l.id + ')', 'handshake', 'Convert to deal') + actBtn("openLost('lead'," + l.id + ')', 'ban', 'Mark lost', 'danger');
  a += actBtn("openJourney('" + esc(l.number) + "')", 'clock-rotate-left', 'History');
  return '<div class="flex gap-1">' + a + '</div>';
}

function renderPL() {
  var items = plVisible(), td = todayIso();
  var allOn = items.length > 0 && items.every(function (l) { return plSel[l.id]; });
  setText('plCount', plCache.total);
  var rows = items.length ? items.map(function (l) {
    var isToday = l.nextFollowup === td, od = isOverdue(l);
    return '<tr class="border-b border-gray-100 table-row-hover' + (plSel[l.id] ? '" style="background:#e6f4f1' : '') + '">' +
      '<td class="px-4 py-3"><input type="checkbox" style="accent-color:#0f766e" ' + (plSel[l.id] ? 'checked' : '') + ' onchange="togglePL(' + l.id + ')"></td>' +
      '<td class="px-4 py-3"><div class="font-semibold text-gray-800">' + esc(l.name) + '</div><div class="text-[11px] text-gray-400 font-mono">' + esc(l.number) + '</div></td>' +
      '<td class="px-4 py-3 text-gray-600">' + (esc(l.company) || '—') + '</td>' +
      '<td class="px-4 py-3 text-gray-600 text-[12px]">' + (esc(l.email) || '—') + '</td>' +
      '<td class="px-4 py-3 text-gray-600">' + esc(l.mobile) + '</td>' +
      '<td class="px-4 py-3">' + leadStatusBadge(l.status) + '</td>' +
      '<td class="px-4 py-3">' + (tempPill(l.temp) || '—') + '</td>' +
      '<td class="px-4 py-3">' + prioPill(l.priority) + '</td>' +
      '<td class="px-4 py-3 ' + (od ? 'text-red-600 font-semibold' : isToday ? 'text-primary font-bold' : 'text-gray-600') + '">' + fmtDate(l.nextFollowup) + (isToday ? ' <span class="db-badge now" style="width:8px;height:8px;display:inline-block"></span>' : '') + (od ? '<div class="text-[11px]">Overdue</div>' : '') + '</td>' +
      '<td class="px-4 py-3">' + plActs(l) + '</td></tr>';
  }).join('') : '<tr><td colspan="10" class="text-center py-10 text-gray-400 text-sm">' +
    (plTab === 'lost' ? 'No lost leads yet.' : plTab === 'next' ? 'No pending follow-ups.' : 'No leads found. Try adjusting your filters.') + '</td></tr>';

  var cols = ['<input type="checkbox" style="accent-color:#0f766e" ' + (allOn ? 'checked' : '') + ' onchange="togglePLAll(this.checked)">',
    'Name', 'Company', 'Email', 'Phone', 'Stage', 'Temp', 'Priority', 'Follow-up', 'Actions'];
  setHtml('plPanel', tableHtml(cols, rows) + paginationBarHtml('pl', plCache.total, pmPageState.pl));
  updatePLBar();
}

function togglePL(id) { if (plSel[id]) delete plSel[id]; else plSel[id] = true; renderPL(); }
function togglePLAll(on) { plVisible().forEach(function (l) { if (on) plSel[l.id] = true; else delete plSel[l.id]; }); renderPL(); }

function updatePLBar() {
  var n = Object.keys(plSel).length;
  setHtml('plBulk',
    '<button class="inline-filter-reset" onclick="openBulkUpload()"><i class="fa-solid fa-cloud-arrow-up text-[11px]"></i> Bulk Upload</button>' +
    '<button class="inline-filter-reset" onclick="openExport()"><i class="fa-solid fa-file-excel text-[11px]"></i> Export</button>' +
    (n ? '<button class="inline-filter-reset" style="color:#dc2626;border-color:#fecaca;background:#fef2f2" onclick="openPLDelete()"><i class="fa-solid fa-trash text-[11px]"></i> Delete (' + n + ')</button>' +
      '<button class="inline-flex items-center gap-1.5 bg-primary hover:bg-primary-dark text-white text-[11.5px] font-semibold px-3 h-8 rounded-lg transition" onclick="openBulkEmail()"><i class="fa-solid fa-envelope text-[11px]"></i> Email (' + n + ')</button>' +
      '<button class="inline-flex items-center gap-1.5 text-white text-[11.5px] font-semibold px-3 h-8 rounded-lg transition" style="background:#25D366" onclick="openBulkWA()"><i class="fa-brands fa-whatsapp"></i> WhatsApp (' + n + ')</button>' : ''));
}

/* ---------- bulk delete ---------- */
function openPLDelete() {
  var n = Object.keys(plSel).length; if (!n) return;
  openModal(modalHeader('Delete ' + n + ' lead' + (n > 1 ? 's' : ''), 'This cannot be undone') +
    '<div class="px-6 py-4 text-sm text-gray-600">Delete all selected leads? Their activity history will also be removed.</div>' +
    modalFooter('Delete', 'onclick="confirmPLDelete()"'), { width: 'max-w-md' });
}
function confirmPLDelete() {
  return run(async function () {
    var ids = Object.keys(plSel).map(Number);
    await api('DELETE', LEAD_API + '/delete-bulk', ids);
    plSel = {}; closeModal(); showToast(ids.length + ' lead(s) deleted', 'warning'); refreshAll();
  });
}

/* =============================================================
   2a. BULK EMAIL  (POST /lead/send-email-bulk)
   ============================================================= */
function openBulkEmail() {
  var n = selectedLeads().length; if (!n) return;
  var noMail = selectedLeads().filter(function (l) { return !l.email; }).length;
  modalForm('Send Email', n + ' lead' + (n > 1 ? 's' : '') + ' selected' + (noMail ? ' · ' + noMail + ' without email will be skipped' : ''),
    fld('Message template', '<select id="em_tpl" class="form-input" onchange="document.getElementById(\'em_meet\').classList.toggle(\'hidden\', this.value!==\'MEET_REMINDER\')">' +
      '<option value="FOLLOWUP">Follow-up</option><option value="MEET_REMINDER">Meeting Reminder</option><option value="NORMAL_REMINDER">Normal Reminder</option></select>') +
    '<div id="em_meet" class="hidden"><div class="grid grid-cols-2 gap-3">' +
    fld('Meeting date <span class="required">*</span>', '<input id="em_date" type="date" min="' + todayIso() + '" class="form-input">') +
    fld('Meeting time <span class="required">*</span>', '<input id="em_time" type="time" class="form-input">') + '</div>' +
    fld('Meeting link (optional)', '<input id="em_link" class="form-input" placeholder="https://meet.google.com/…">') + '</div>' +
    fld('Custom message (optional)', '<textarea id="em_msg" rows="3" class="form-input" placeholder="Leave empty to use the default text"></textarea>'),
    'Send Email', 'confirmBulkEmail()', 'max-w-md');
}
function confirmBulkEmail() {
  return run(async function () {
    var tpl = $v('em_tpl'), body = { leadPrimeIds: selectedLeads().map(function (l) { return l.id; }), templateType: tpl, customMessage: $v('em_msg').trim() || null };
    if (tpl === 'MEET_REMINDER') {
      if (!$v('em_date') || !$v('em_time')) return bad('Pick the meeting date and time');
      body.meetingDate = fmtDate($v('em_date')); body.meetingTime = $v('em_time'); body.meetingLink = $v('em_link').trim() || null;
    }
    var r = await api('POST', LEAD_API + '/send-email-bulk', body);
    closeModal();
    showToast(r.totalSuccess + ' email(s) sent' + (r.totalFailed ? ', ' + r.totalFailed + ' failed' : ''), r.totalFailed ? 'warning' : 'success');
  });
}

/* =============================================================
   2b. BULK WHATSAPP  (pick template first -> preview list -> send)
   ============================================================= */
var WA_TPL = {
  followup: { label: 'Follow-up', icon: 'comment-dots', build: function (l) { return 'Hi ' + (l.name.split(' ')[0] || 'there') + ', this is a quick follow-up regarding your requirement for *' + (l.service || 'our services') + '*. We\'d love to help you move forward — let us know a good time to connect.\n\nBest regards,\nTeam Kunash'; } },
  meeting_reminder: { label: 'Meeting Reminder', icon: 'calendar-check', build: function (l) { return 'Hi ' + (l.name.split(' ')[0] || 'there') + ', just a friendly reminder about our upcoming meeting regarding *' + (l.service || 'your requirement') + '*. Please let us know if the scheduled time still works for you.\n\nBest regards,\nTeam Kunash'; } },
  payment_reminder: { label: 'Payment Reminder', icon: 'bell', build: function (l) { return 'Hi ' + (l.name.split(' ')[0] || 'there') + ', this is a gentle reminder regarding the pending payment for *' + (l.service || 'your project') + '*. Kindly complete the remaining payment at your earliest convenience so we can continue without delays.\n\nBest regards,\nTeam Kunash'; } }
};
var waState = { tpl: null, sent: {}, date: '', time: '', link: '' };

function openBulkWA() { if (!selectedLeads().length) return; waState = { tpl: null, sent: {}, date: '', time: '', link: '' }; renderWA(); }
function waPick(k) { waState.tpl = k; renderWA(); }
function waBack() { waState = { tpl: null, sent: {}, date: '', time: '', link: '' }; renderWA(); }

function renderWA() {
  var ls = selectedLeads(), n = ls.length;
  if (!waState.tpl) {
    openModal(modalHeader('Select WhatsApp template', n + ' lead' + (n > 1 ? 's' : '') + ' selected') +
      '<div class="px-6 py-5"><p class="text-[13px] text-gray-600 mb-3">Choose a message template to send to all selected leads:</p><div class="grid grid-cols-3 gap-2">' +
      Object.keys(WA_TPL).map(function (k) {
        return '<button onclick="waPick(\'' + k + '\')" class="flex flex-col items-center gap-2 py-4 rounded-xl border border-[#d6eae6] bg-white text-[12px] font-semibold text-gray-600 hover:border-primary hover:text-primary hover:bg-[#f0fbf8] transition"><i class="fa-solid fa-' + WA_TPL[k].icon + ' text-[18px]"></i>' + WA_TPL[k].label + '</button>';
      }).join('') + '</div></div>' +
      '<div class="flex justify-end px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-2xl"><button onclick="closeModal()" class="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 border border-gray-200 hover:bg-white transition">Cancel</button></div>',
      { width: 'max-w-md' });
    return;
  }
  var meeting = waState.tpl === 'meeting_reminder';
  openModal(modalHeader('WhatsApp — ' + WA_TPL[waState.tpl].label, n + ' lead' + (n > 1 ? 's' : '') + ' selected') +
    '<div class="px-6 py-4 modal-scroll">' +
    '<p class="text-[12.5px] text-gray-500 mb-1">Opens WhatsApp with a pre-filled message for each contact. Press send inside WhatsApp for every chat.</p>' +
    '<button onclick="waBack()" class="text-[12px] font-semibold text-primary hover:underline mb-3">← Change template</button>' +
    (meeting ? '<div class="grid grid-cols-3 gap-3 p-3 rounded-lg mb-3" style="background:#f0fbf8;border:1px solid #d6eae6">' +
      fld('Meeting date *', '<input type="date" class="form-input" value="' + esc(waState.date) + '" min="' + todayIso() + '" oninput="waState.date=this.value">') +
      fld('Meeting time *', '<input type="time" class="form-input" value="' + esc(waState.time) + '" oninput="waState.time=this.value">') +
      fld('Meet link', '<input class="form-input" placeholder="optional" value="' + esc(waState.link) + '" oninput="waState.link=this.value.trim()">') + '</div>' : '') +
    '<div class="flex flex-col gap-2" style="max-height:300px;overflow-y:auto">' + ls.map(function (l) {
      var done = waState.sent[l.id];
      return '<div class="flex items-center justify-between px-3 py-2.5 rounded-lg" style="border:1px solid #d6eae6"><div><div class="text-[13px] font-semibold text-gray-800">' + esc(l.name) + '</div><div class="text-[12px] text-gray-500">' + (esc(l.mobile) || '—') + ' · ' + (esc(l.service) || '—') + '</div></div>' +
        '<button id="wa_btn_' + l.id + '" class="btn-icon-action" style="color:' + (done ? '#16a34a' : '#25D366') + '" title="Open in WhatsApp" onclick="sendWA(' + l.id + ')"><i class="fa-solid fa-' + (done ? 'circle-check' : 'paper-plane') + '"></i></button></div>';
    }).join('') + '</div></div>' +
    '<div class="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-2xl"><button onclick="closeModal()" class="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 border border-gray-200 hover:bg-white transition">Close</button>' +
    '<button id="wa_all" onclick="sendAllWA()" class="px-4 py-2 rounded-lg text-sm font-semibold text-white flex items-center gap-1.5 transition" style="background:#25D366"><i class="fa-brands fa-whatsapp"></i> Send All</button></div>',
    { width: 'max-w-xl' });
}
function waMsg(l) {
  var m = WA_TPL[waState.tpl].build(l);
  if (waState.tpl === 'meeting_reminder') {
    m += '\n\nScheduled for: ' + fmtDate(waState.date) + ' at ' + waState.time;
    if (waState.link) m += '\nJoin here: ' + waState.link;
  }
  return m;
}
function sendWA(id) {
  var l = leadIndex[id]; if (!l) return;
  if (waState.tpl === 'meeting_reminder' && (!waState.date || !waState.time)) return bad('Pick the meeting date and time first');
  var d = (l.mobile || '').replace(/\D/g, '');
  if (d.length < 10) return bad(l.name + ' has no valid phone number');
  window.open('https://wa.me/' + (d.length === 10 ? '91' + d : d) + '?text=' + encodeURIComponent(waMsg(l)), '_blank', 'noopener,noreferrer');
  waState.sent[id] = true;
  var b = $('wa_btn_' + id); if (b) { b.style.color = '#16a34a'; b.innerHTML = '<i class="fa-solid fa-circle-check"></i>'; }
}
async function sendAllWA() {
  if (waState.tpl === 'meeting_reminder' && (!waState.date || !waState.time)) return bad('Pick the meeting date and time first');
  var btn = $('wa_all'); if (btn) { btn.disabled = true; btn.style.opacity = '.6'; }
  var ls = selectedLeads();
  for (var i = 0; i < ls.length; i++) {
    if (waState.sent[ls[i].id]) continue;
    sendWA(ls[i].id);
    await new Promise(function (r) { setTimeout(r, 400); });   // stagger so the browser doesn't block the popups
  }
  if (btn) { btn.disabled = false; btn.style.opacity = ''; }
}

/* =============================================================
   3. EXPORT TO EXCEL (SheetJS loaded only on click)
   ============================================================= */
var xlsxP = null;
function loadXlsx() {
  if (window.XLSX) return Promise.resolve();
  if (!xlsxP) xlsxP = new Promise(function (ok, no) {
    var s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = ok; s.onerror = function () { s.remove(); xlsxP = null; no(new Error('Could not load the Excel library (check internet / ad-blocker).')); };
    document.head.appendChild(s);
  });
  return xlsxP;
}
function openExport() {
  var parts = [plTab === 'next' ? 'Contacted' : plTab === 'lost' ? 'Lost' : 'All leads'];
  if ($v('pl-temp') && $v('pl-temp') !== 'all') parts.push($v('pl-temp'));
  if ($v('pl-source') && $v('pl-source') !== 'all') parts.push($v('pl-source'));
  modalForm('Export Leads', 'Download Excel sheet',
    '<div class="grid grid-cols-2 gap-3">' +
    fld('From date (follow-up)', '<input id="ex_from" type="date" class="form-input" oninput="document.getElementById(\'ex_month\').value=\'\'">') +
    fld('To date (follow-up)', '<input id="ex_to" type="date" class="form-input" oninput="document.getElementById(\'ex_month\').value=\'\'">') + '</div>' +
    fld('Or pick a month', '<input id="ex_month" type="month" class="form-input" oninput="document.getElementById(\'ex_from\').value=\'\';document.getElementById(\'ex_to\').value=\'\'">') +
    '<div class="text-[12px] rounded-lg px-3 py-2" style="background:#f0fbf8;color:#0d6b60">Current filters applied: <b>' + esc(parts.join(' · ')) + '</b>. No date selected = export everything that matches.</div>',
    'Export', 'confirmExport()', 'max-w-md');
}
function confirmExport() {
  return run(async function () {
    var from = $v('ex_from'), to = $v('ex_to'), month = $v('ex_month'), temp = $v('pl-temp'), all = [], p = 0, d;
    do {
      d = await api('GET', CRM_API + '/leads?' + qs({ stage: plStageParam(), source: $v('pl-source'), q: $v('pl-search').trim(), page: p, size: 500 }));
      all = all.concat(d.items.map(adaptLead)); p++;
    } while (p < d.totalPages && p < 20);
    var rows = all.filter(function (l) {
      if (temp && temp !== 'all' && l.temp !== temp) return false;
      var f = l.rawFollow ? String(l.rawFollow).slice(0, 10) : '';
      if (month) return f.indexOf(month) === 0;
      if (from || to) { if (!f) return false; if (from && f < from) return false; if (to && f > to) return false; }
      return true;
    });
    if (!rows.length) return bad('No leads match these filters');
    await loadXlsx();
    var data = rows.map(function (l) {
      return { 'Lead No': l.number, 'Name': l.name, 'Company': l.company, 'Email': l.email, 'Phone': l.mobile, 'Source': l.source, 'Service': l.categories.join(', '),
        'Stage': l.status, 'Temperature': l.temp, 'Priority': l.priority, 'Follow-up Date': l.rawFollow ? fmtDate(l.rawFollow) : '', 'Follow-up Status': l.followupStatus === 'done' ? 'Done' : 'Pending', 'Assigned To': l.assignedTo || 'Unassigned' };
    });
    var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), 'Leads');
    XLSX.writeFile(wb, 'leads-export-' + todayIso() + '.xlsx');
    closeModal(); showToast(rows.length + ' lead(s) exported', 'success');
  });
}

/* =============================================================
   4. BULK UPLOAD LEADS  (POST /lead/bulk-upload, multipart "file")
   ============================================================= */
var BU_COLS = ['First Name', 'Last Name', 'Email', 'Mobile', 'Company', 'Designation', 'City', 'Source', 'Service'];
var buFile = null, buResult = null, buBusy = false;

function openBulkUpload() {
  buFile = null; buResult = null; buBusy = false;
  openModal(modalHeader('Bulk Upload Leads', 'Import many leads at once from Excel / CSV') +
    '<div class="px-6 py-4 modal-scroll" id="bu_body"></div><div id="bu_foot"></div>', { width: 'max-w-lg' });
  drawBU();
}
function drawBU() {
  var foot = function (inner) { return '<div class="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-2xl">' + inner + '</div>'; };
  var cancel = '<button onclick="closeModal()" class="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 border border-gray-200 hover:bg-white transition">Cancel</button>';
  if (!buResult) {
    setHtml('bu_body',
      '<p class="text-[13px] text-gray-600 mb-2">Upload an Excel sheet (.xlsx, .xls, .csv) with these columns — any order, any case:</p>' +
      '<div class="flex flex-wrap gap-1.5 mb-2">' + BU_COLS.map(function (c) { return '<span class="badge badge-gray" style="font-weight:600">' + c + '</span>'; }).join('') + '</div>' +
      '<p class="text-[12px] text-gray-500 mb-3">First Name and Email or Mobile are required per row. Rows missing these, or with a duplicate phone / email, are skipped automatically.</p>' +
      '<button onclick="downloadBuTemplate()" class="text-[12px] font-semibold text-primary hover:underline mb-3"><i class="fa-solid fa-download mr-1"></i>Download sample template</button>' +
      '<label for="bu_file" class="flex items-center justify-between gap-3 rounded-xl px-4 py-3.5 cursor-pointer transition hover:bg-[#f0fbf8]" style="border:1.5px dashed #0f766e">' +
      '<span class="text-[13px] font-semibold text-primary" id="bu_name"><i class="fa-solid fa-file-excel mr-1.5"></i>' + (buFile ? esc(buFile.name) : 'Choose Excel file') + '</span><span class="text-[11.5px] text-gray-400">.xlsx, .xls, .csv</span></label>' +
      '<input id="bu_file" type="file" accept=".xlsx,.xls,.csv" class="hidden" onchange="buPick(this)">' +
      '<div id="bu_err" class="text-[12px] text-red-600 mt-2"></div>' +
      '<div id="bu_prog" class="mt-3 hidden"><div style="height:6px;background:#e6f4f1;border-radius:4px;overflow:hidden"><div id="bu_bar" style="height:100%;width:0;background:#0f766e;transition:width .2s"></div></div><span id="bu_pct" class="text-[11px] text-gray-500">0% uploaded</span></div>');
    setHtml('bu_foot', foot(cancel + '<button id="bu_go" onclick="startBulkUpload()" class="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-primary hover:bg-primary-dark transition shadow-sm" ' + (buFile ? '' : 'disabled style="opacity:.5"') + '>Upload</button>'));
    return;
  }
  var r = buResult, errs = r.errors || [];
  setHtml('bu_body',
    '<div class="grid grid-cols-3 gap-2.5 mb-3">' +
    [['Total Rows', r.totalRows, '#163b3a'], ['Uploaded', r.totalUploaded, '#16a34a'], ['Skipped', r.totalSkipped, '#dc2626']].map(function (x) {
      return '<div class="text-center rounded-lg py-3" style="background:#f0fbf8"><div class="text-[20px] font-bold" style="color:' + x[2] + '">' + x[1] + '</div><div class="text-[11px] text-gray-500">' + x[0] + '</div></div>';
    }).join('') + '</div>' +
    (errs.length ? '<p class="text-[12px] text-gray-500 mb-2">Why some rows were skipped:</p><div style="max-height:200px;overflow-y:auto;border:1px solid #d6eae6;border-radius:8px">' +
      errs.map(function (e) { return '<div class="flex justify-between gap-3 px-3 py-2 text-[12px]" style="border-bottom:1px solid #e6f4f1"><span class="text-gray-500 font-semibold whitespace-nowrap">Row ' + esc(e.rowNumber) + '</span><span class="text-red-600 text-right">' + esc(e.reason) + '</span></div>'; }).join('') + '</div>'
      : '<p class="text-[13px] text-green-700">All rows were uploaded successfully.</p>'));
  setHtml('bu_foot', foot('<button onclick="exportBuReport()" class="px-4 py-2 rounded-lg text-sm font-semibold text-gray-600 border border-gray-200 hover:bg-white transition"><i class="fa-solid fa-download mr-1"></i>Export Report (Word)</button>' +
    '<button onclick="closeModal()" class="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-primary hover:bg-primary-dark transition shadow-sm">Done</button>'));
}
function buPick(inp) {
  var f = inp.files && inp.files[0]; if (!f) return;
  if (!/\.(xlsx|xls|csv)$/i.test(f.name)) { setText('bu_err', 'Only .xlsx, .xls or .csv files are allowed'); return; }
  buFile = f; setText('bu_err', '');
  var n = $('bu_name'); if (n) n.innerHTML = '<i class="fa-solid fa-file-excel mr-1.5"></i>' + esc(f.name);
  var g = $('bu_go'); if (g) { g.disabled = false; g.style.opacity = ''; }
}
function startBulkUpload() {
  if (!buFile || buBusy) return;
  buBusy = true; setText('bu_err', '');
  var g = $('bu_go'); if (g) { g.disabled = true; g.textContent = 'Uploading...'; g.style.opacity = '.6'; }
  var p = $('bu_prog'); if (p) p.classList.remove('hidden');
  var fd = new FormData(); fd.append('file', buFile);
  var xhr = new XMLHttpRequest(); xhr.open('POST', LEAD_API + '/bulk-upload', true); xhr.withCredentials = true;
  var tok = authToken(); if (tok) xhr.setRequestHeader('Authorization', 'Bearer ' + tok);
  xhr.upload.onprogress = function (e) {
    if (!e.lengthComputable) return;
    var pc = Math.round(e.loaded / e.total * 100), b = $('bu_bar'); if (b) b.style.width = pc + '%'; setText('bu_pct', pc + '% uploaded');
  };
  xhr.onload = function () {
    buBusy = false;
    if (xhr.status >= 200 && xhr.status < 300) {
      try { buResult = JSON.parse(xhr.responseText); } catch (e) { return buFail('Upload finished but the response could not be read.'); }
      drawBU();
      if (buResult.totalUploaded > 0) { showToast(buResult.totalUploaded + ' lead(s) uploaded successfully', 'success'); refreshAll(); }
    } else {
      var serverMsg = '';
      try { serverMsg = JSON.parse(xhr.responseText).message || ''; } catch (e) { /* not JSON */ }
      if (xhr.status === 401 || xhr.status === 403) buFail('You do not have permission for this action.');
      else buFail(serverMsg || 'Upload failed. Please check the file and try again.');
    }
  };
  xhr.onerror = function () { buBusy = false; buFail('Upload failed. Please check your connection and try again.'); };
  xhr.send(fd);
}
function buFail(msg) {
  setText('bu_err', msg);
  var g = $('bu_go'); if (g) { g.disabled = false; g.textContent = 'Upload'; g.style.opacity = ''; }
  var p = $('bu_prog'); if (p) p.classList.add('hidden');
}
function downloadFile(name, blob) {
  var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
}
function downloadBuTemplate() {
  var csv = BU_COLS.join(',') + '\nRajesh,Kulkarni,rajesh@example.com,9876543210,Acme Corp,Manager,Pune,Website,ETP\n';
  downloadFile('lead-upload-template.csv', new Blob(['\ufeff', csv], { type: 'text/csv' }));
}
function exportBuReport() {
  if (!buResult) return;
  var r = buResult, errs = r.errors || [], td = 'style="border:1px solid #ddd;padding:8px;"';
  var rows = errs.length ? errs.map(function (e) { return '<tr><td ' + td + '>' + esc(e.rowNumber) + '</td><td ' + td + '>' + esc(e.reason) + '</td></tr>'; }).join('')
    : '<tr><td colspan="2" ' + td + '>No skipped entries — all rows uploaded successfully.</td></tr>';
  var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>Bulk Upload Report</title></head>' +
    '<body style="font-family:Calibri,Arial,sans-serif;"><h2>Lead Bulk Upload Report</h2><p style="color:#6b7280;font-size:12px;">Generated on ' + new Date().toLocaleString('en-IN') + '</p>' +
    '<p><b>Total rows:</b> ' + r.totalRows + '<br><b style="color:#16a34a">Uploaded:</b> ' + r.totalUploaded + '<br><b style="color:#dc2626">Skipped:</b> ' + r.totalSkipped + '</p>' +
    '<h3>Skipped Entries — Reasons</h3><table style="border-collapse:collapse;width:100%;"><tr style="background:#f3f4f6;"><th ' + td + '>Row No.</th><th ' + td + '>Reason</th></tr>' + rows + '</table></body></html>';
  downloadFile('Lead_Bulk_Upload_Report_' + Date.now() + '.doc', new Blob(['\ufeff', html], { type: 'application/msword' }));
}