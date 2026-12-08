// =========================================================
// SETTINGS
// =========================================================
const ADMIN_ACCOUNT = { username: "admin", password: "barangay123", displayName: "Administrator" };
const SESSION_KEY = "barangayAdminSession";
const RECORDS_KEY = "surveyRecords";
const BACKUP_REMINDER_DAYS = 7;

// =========================================================
// LOGIN / LOGOUT
// =========================================================
function isLoggedIn() { return sessionStorage.getItem(SESSION_KEY) === "1"; }

function login(username, password) {
  if (username === ADMIN_ACCOUNT.username && password === ADMIN_ACCOUNT.password) {
    sessionStorage.setItem(SESSION_KEY, "1");
    return true;
  }
  return false;
}

function logout() {
  sessionStorage.removeItem(SESSION_KEY);
  window.location.href = "login.html";
}

function requireLogin() {
  if (!isLoggedIn()) { window.location.replace("login.html"); return; }
  document.addEventListener("DOMContentLoaded", buildLayout);
}

function redirectIfLoggedIn() { if (isLoggedIn()) window.location.replace("index.html"); }

// =========================================================
// STORAGE (every page reads and writes records only through these functions)
// To move to a real database later, only this section needs to change.
// =========================================================
function migrateRecord(r) {
  if (r.houseOwnership === "Mortaged") r.houseOwnership = "Mortgaged";
  if (r.drainage === "Blind") r.drainage = "Blind / Closed";
  r.purok = r.purok || "";
  r.address = r.address || "";
  r.pregnantMember = r.pregnantMember || "";
  r.waterSupplyOther = r.waterSupplyOther || "";
  r.members = Array.isArray(r.members) ? r.members.filter(m => m && typeof m === "object") : [];
  return r;
}

function getRecords() {
  try {
    const list = JSON.parse(localStorage.getItem(RECORDS_KEY)) || [];
    return Array.isArray(list) ? list.map(migrateRecord) : [];
  } catch (e) { return []; }
}

function saveRecords(records) {
  localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
}

// Ask the browser not to delete this site's data when it is low on space
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}

// =========================================================
// BACKUP HELPERS
// =========================================================
function lastBackupAt() { return localStorage.getItem("lastBackupAt"); }

function markBackupDone() {
  localStorage.setItem("lastBackupAt", new Date().toISOString());
  localStorage.removeItem("backupSnoozeUntil");
}

function backupIsDue() {
  if (getRecords().length === 0) return false;
  const snooze = localStorage.getItem("backupSnoozeUntil");
  if (snooze && new Date(snooze) > new Date()) return false;
  const last = lastBackupAt();
  if (!last) return true;
  return (Date.now() - new Date(last).getTime()) / 86400000 >= BACKUP_REMINDER_DAYS;
}

function downloadFile(filename, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function todayStamp() { return new Date().toISOString().slice(0, 10); }

function buildBackupJson() {
  return JSON.stringify({
    app: "barangay-household-health", version: 2,
    exportedAt: new Date().toISOString(), records: getRecords()
  }, null, 2);
}

function csvCell(v) {
  let s = Array.isArray(v) ? v.join("; ") : String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(headers, rows) {
  return "\ufeff" + [headers].concat(rows).map(r => r.map(csvCell).join(",")).join("\r\n");
}

function householdsCsv() {
  const headers = ["Survey ID", "Household #", "Purok / Zone", "Street / House No.", "Members", "Overall Status", "Score",
    "Hospitalized", "Hospitalized Reason", "Died", "Death Reason", "House Ownership", "Drainage", "Fence", "Dwelling Unit",
    "MERALCO", "Telephone", "Water Supply", "Water Supply (Other)", "Toilet Type", "Food Product", "Pregnant", "Pregnant Member", "Immunization",
    "LMP", "EDD", "Feeding Method", "Submitted", "Last Edited"];
  const rows = getRecords().map(r => {
    const ev = evaluateHousehold(r);
    return [r.surveyId, r.householdNumber, r.purok, r.address, r.members.length,
      ev.rated ? ev.status : "Not rated", ev.rated ? ev.score : "", r.hospitalized, r.hospitalizedReason, r.died, r.deathReason,
      r.houseOwnership, r.drainage, r.fence, r.dwellingUnit, r.meralco, r.telephone, r.waterSupply, r.waterSupplyOther || "", r.toiletType,
      r.foodProduct, r.pregnant, r.pregnantMember, r.immunization, r.lmp, r.edd, r.feedingMethod, r.submittedAt, r.updatedAt || ""];
  });
  return toCsv(headers, rows);
}

function residentsCsv() {
  const headers = ["Survey ID", "Household #", "Purok / Zone", "Relationship", "Full Name", "Date of Birth", "Age", "Occupation", "Monthly Income", "Pregnant"];
  const rows = allResidents(getRecords()).map(p =>
    [p.surveyId, p.householdNumber, p.purok, p.relationship, p.name, p.dob, p.age === null ? "" : p.age, p.occupation, p.income, p.pregnant ? "Yes" : ""]);
  return toCsv(headers, rows);
}

// =========================================================
// SIDE MENU + TOP BAR + BACKUP REMINDER
// =========================================================
function logoHtml() {
  return `<span class="brand-logo">
    <img src="images/logo.png" alt="Barangay seal" onerror="this.parentElement.classList.add('no-logo')">
    <svg class="logo-fallback" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#8C644B" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 12.5 9.5 18 20 6"/></svg>
  </span>`;
}

const ICONS = {
  dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  register:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><line x1="12" y1="13" x2="12" y2="18"/><line x1="9.5" y1="15.5" x2="14.5" y2="15.5"/></svg>',
  search:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><line x1="15.5" y1="15.5" x2="21" y2="21"/></svg>',
  residents: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M2 21v-1a5 5 0 015-5h4a5 5 0 015 5v1"/><path d="M17 14a4 4 0 014 4v3"/></svg>',
  concerns:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  backup:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M4 19h16"/></svg>',
  logout:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>'
};

function buildLayout() {
  const body = document.body;
  if (!body.classList.contains("admin")) return;

  const title = body.dataset.title || "Dashboard";
  const subtitle = body.dataset.subtitle || "Household Health Information System";
  const page = location.pathname.split("/").pop() || "index.html";
  const current = { "record.html": "search.html", "id.html": "survey.html" }[page] || page;

  const links = [
    { href: "index.html",     label: "Dashboard",          icon: ICONS.dashboard },
    { href: "survey.html",    label: "Register Household", icon: ICONS.register },
    { href: "search.html",    label: "Search Records",     icon: ICONS.search },
    { href: "residents.html", label: "Residents",          icon: ICONS.residents },
    { href: "concerns.html",  label: "Concerns",           icon: ICONS.concerns },
    { href: "backup.html",    label: "Backup &amp; Restore", icon: ICONS.backup }
  ];

  const sidebar = document.createElement("aside");
  sidebar.className = "sidebar";
  sidebar.innerHTML = `
    <div class="side-brand">${logoHtml()}
      <div class="brand-text"><strong>BARANGAY</strong><span>Health Information System</span></div>
    </div>
    <nav class="side-nav">
      ${links.map(l => `<a href="${l.href}" class="side-link ${current === l.href ? "active" : ""}">${l.icon}<span>${l.label}</span></a>`).join("")}
    </nav>
    <button type="button" class="side-link side-logout" id="logoutBtn">${ICONS.logout}<span>Logout</span></button>`;

  const main = document.createElement("div");
  main.className = "main";

  const top = document.createElement("header");
  top.className = "topbar";
  top.innerHTML = `<div><h1>${title}</h1><p>${subtitle}</p></div>
    <div class="top-user"><span class="avatar">${ADMIN_ACCOUNT.displayName.charAt(0)}</span><span>${ADMIN_ACCOUNT.displayName}</span></div>`;

  const content = document.createElement("div");
  content.className = "content";
  Array.from(body.childNodes).forEach(node => { if (node.nodeName !== "SCRIPT") content.appendChild(node); });

  main.appendChild(top);
  main.appendChild(content);
  body.prepend(sidebar);
  body.appendChild(main);

  // Backup reminder
  if (page !== "backup.html" && backupIsDue()) {
    const last = lastBackupAt();
    const banner = document.createElement("div");
    banner.className = "backup-banner no-print";
    banner.innerHTML = `<span>${last ? "Your last backup was on " + escapeHtml(new Date(last).toLocaleDateString()) + "." : "You have not backed up your records yet."} Download a backup so nothing is lost.</span>
      <span class="backup-actions"><a href="backup.html" class="btn-primary">Back up now</a><button type="button" class="btn-ghost" id="snoozeBackup">Remind me tomorrow</button></span>`;
    content.prepend(banner);
    document.getElementById("snoozeBackup").addEventListener("click", () => {
      localStorage.setItem("backupSnoozeUntil", new Date(Date.now() + 86400000).toISOString());
      banner.remove();
    });
  }

  document.getElementById("logoutBtn").addEventListener("click", () => {
    if (confirm("Log out of the administrator account?")) logout();
  });
}

// =========================================================
// HELPERS
// =========================================================
function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function mainName(r) { return r.members && r.members[0] && r.members[0].fullName ? r.members[0].fullName : "N/A"; }
function hasProperToilet(r) { return (r.toiletType || []).some(x => x === "Flush" || x.startsWith("Water-sealed")); }
function hasPipedWater(r) { return (r.waterSupply || []).some(x => x.startsWith("Pipe")); }
function purokOf(r) { return (r.purok || "").trim() || "Not specified"; }

function distinctPuroks(records) {
  const seen = new Map();
  records.forEach(r => { const p = purokOf(r); if (!seen.has(p.toLowerCase())) seen.set(p.toLowerCase(), p); });
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function ageFromDob(dobStr) {
  const dob = new Date(dobStr + "T00:00:00");
  if (isNaN(dob)) return null;
  const today = new Date();
  if (dob > today) return -1;
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
  return age;
}

function ageGroupOf(age) {
  if (age === null) return "unknown";
  if (age <= 17) return "children";
  if (age <= 59) return "adults";
  return "seniors";
}

// Every individual from every household
function allResidents(records) {
  const list = [];
  records.forEach(r => (r.members || []).forEach(m => {
    const age = parseInt(m.age, 10);
    list.push({
      name: m.fullName || "", relationship: m.relationship || "", dob: m.dob || "",
      age: isNaN(age) ? null : age, occupation: m.occupation || "", income: m.monthlyIncome || "",
      householdNumber: r.householdNumber || "", purok: r.purok || "", surveyId: r.surveyId,
      pregnant: r.pregnant === "Yes" && !!r.pregnantMember &&
        String(r.pregnantMember).trim().toLowerCase() === String(m.fullName || "").trim().toLowerCase()
    });
  }));
  return list;
}

// =========================================================
// STATUS RULES: Good / Moderate / Bad
// Unanswered questions and "Other / None" options are NOT scored.
// =========================================================
const STATUS_POINTS = { Good: 100, Moderate: 50, Bad: 0 };
const STATUS_RANK = { Good: 2, Moderate: 1, Bad: 0 };
const STATUS_CUTOFFS = { good: 75, moderate: 50 };
const STATUS_LABEL = { Good: "Good", Moderate: "Moderate", Bad: "Bad", Neutral: "Not scored" };

function statusFromScore(score) {
  if (score >= STATUS_CUTOFFS.good) return "Good";
  if (score >= STATUS_CUTOFFS.moderate) return "Moderate";
  return "Bad";
}

function statusBadge(status) {
  return `<span class="badge st-${String(status).toLowerCase()}">${escapeHtml(STATUS_LABEL[status] || status)}</span>`;
}

const QUESTIONS = [
  { id: "hospitalized", label: "Hospitalized in the past year", section: "Family Health History", options: { "Yes": "Bad", "No": "Good" } },
  { id: "died", label: "Family member died in the past year", section: "Family Health History", options: { "Yes": "Bad", "No": "Good" } },
  { id: "houseOwnership", label: "House ownership", section: "Housing and Sanitation", options: { "Owned": "Good", "Rented": "Moderate", "Mortgaged": "Moderate", "Mortaged": "Moderate" } },
  { id: "drainage", label: "Drainage", section: "Housing and Sanitation", options: { "Open": "Bad", "Blind / Closed": "Good", "Blind": "Good" } },
  { id: "fence", label: "Fence", section: "Housing and Sanitation", options: { "Adequate": "Good", "Inadequate": "Moderate", "None": "Bad" } },
  { id: "dwellingUnit", label: "Type of dwelling unit", section: "Housing and Sanitation", options: { "Concrete": "Good", "Semi-concrete": "Moderate", "Other": "Moderate" } },
  { id: "meralco", label: "Electrical supply from MERALCO", section: "Housing and Sanitation", options: { "Yes": "Good", "No": "Moderate" } },
  { id: "telephone", label: "House with telephone installation", section: "Housing and Sanitation", options: { "Yes": "Good", "No": "Moderate" } },
  { id: "waterSupply", label: "Water supply", section: "Water Supply", multi: true,
    options: { "Pipe Water System (NAWASA)": "Good", "Spring": "Moderate", "Dug Well": "Moderate", "Deep Well": "Moderate", "Other source": "Neutral" } },
  { id: "toiletType", label: "Type of toilet", section: "Type of Toilet", multi: true,
    options: { "Water-sealed Toilet (Di buhos)": "Good", "Flush": "Good", "Open Pit (Hukay)": "Bad", "No Toilet": "Bad" } },
  { id: "foodProduct", label: "Food product", section: "Food Product", multi: true,
    options: { "Backyard Home Garden": "Good", "Poultry": "Good", "Livestock": "Good", "Swine": "Good", "None of the above": "Neutral" } }
];

// Returns null when the question was not answered
function evaluateQuestion(q, rec) {
  const raw = rec[q.id];
  const picked = q.multi ? (Array.isArray(raw) ? raw : []) : (raw ? [raw] : []);
  const known = picked.filter(v => q.options[v]);
  if (known.length === 0) return null;

  const scored = known.filter(v => q.options[v] !== "Neutral");
  let status = "Neutral";
  if (scored.length) {
    status = "Bad";
    scored.forEach(v => { if (STATUS_RANK[q.options[v]] > STATUS_RANK[status]) status = q.options[v]; });
  }
  return { id: q.id, label: q.label, section: q.section, answer: known.join(", "), status };
}

function evaluateHousehold(rec) {
  const items = QUESTIONS.map(q => evaluateQuestion(q, rec)).filter(Boolean);
  const scored = items.filter(i => STATUS_POINTS[i.status] !== undefined);
  const score = scored.length ? Math.round(scored.reduce((s, i) => s + STATUS_POINTS[i.status], 0) / scored.length) : 0;
  return { items, score, rated: scored.length > 0, status: scored.length ? statusFromScore(score) : "Neutral" };
}

function scoreHousehold(rec) { return evaluateHousehold(rec).score; }

function getConcerns(rec) {
  return evaluateHousehold(rec).items
    .filter(i => i.status === "Bad" || i.status === "Moderate")
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]);
}

function questionBreakdown(records) {
  return QUESTIONS.map(q => {
    const row = { id: q.id, label: q.label, section: q.section, Good: 0, Moderate: 0, Bad: 0, unscored: 0 };
    records.forEach(r => {
      const e = evaluateQuestion(q, r);
      if (!e || e.status === "Neutral") row.unscored++; else row[e.status]++;
    });
    row.count = row.Bad + row.Moderate;
    row.pct = records.length ? Math.round((row.count / records.length) * 100) : 0;
    return row;
  });
}

function concernSummary(records) {
  return questionBreakdown(records).sort((a, b) => b.count - a.count || b.Bad - a.Bad);
}