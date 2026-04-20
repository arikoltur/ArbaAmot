/* ===================================================
   ארבע אמותיי — Admin Panel Logic
   =================================================== */

const ADMIN_PASSWORD = "arba2024";

let currentFilter = "all";
let selectedUsers = new Set();

/* ── Auth ── */
function checkPassword() {
  const pw = document.getElementById("admin-password").value;
  if (pw === ADMIN_PASSWORD) {
    sessionStorage.setItem("arba_admin", "1");
    document.getElementById("admin-gate").style.display  = "none";
    document.getElementById("admin-panel").style.display = "block";
    renderStats();
    renderTable();
  } else {
    document.getElementById("gate-err").style.display = "block";
  }
}

function adminLogout() {
  sessionStorage.removeItem("arba_admin");
  location.reload();
}

/* ── Boot ── */
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("admin-password").addEventListener("keydown", e => {
    if (e.key === "Enter") checkPassword();
  });

  if (sessionStorage.getItem("arba_admin") === "1") {
    document.getElementById("admin-gate").style.display  = "none";
    document.getElementById("admin-panel").style.display = "block";
    renderStats();
    renderTable();
  }
});

/* ── Stats ── */
function renderStats() {
  const users = getRegistry();
  const buyers   = users.filter(u => u.role === "buyer");
  const farmers  = users.filter(u => u.role === "farmer");
  const totalPurchases = users.reduce((s, u) => s + (u.purchases?.length || 0), 0);
  const totalRevenue   = users.reduce((s, u) =>
    s + (u.purchases || []).reduce((ps, p) => ps + (p.totalPrice || 0), 0), 0);

  const stats = [
    { icon: "fa-users",       val: users.length,     label: "סה״כ משתמשים",   color: "#3b82f6" },
    { icon: "fa-seedling",    val: buyers.length,    label: "קונים",           color: "#2d7a45" },
    { icon: "fa-tractor",     val: farmers.length,   label: "חקלאים",          color: "#c9a227" },
    { icon: "fa-cart-shopping", val: totalPurchases,   label: "רכישות",          color: "#7c3aed" },
    { icon: "fa-shekel-sign", val: `₪${totalRevenue.toLocaleString()}`, label: "הכנסות", color: "#e05b2b" },
  ];

  document.getElementById("stats-row").innerHTML = stats.map(s => `
    <div class="stat-card">
      <div class="sc-icon" style="background:${s.color}20;color:${s.color}">
        <i class="fa-solid ${s.icon}"></i>
      </div>
      <div class="sc-body">
        <div class="sc-val">${s.val}</div>
        <div class="sc-label">${s.label}</div>
      </div>
    </div>`).join("");
}

/* ── Table ── */
function filterRole(role) {
  currentFilter = role;
  selectedUsers.clear();
  document.querySelectorAll(".filter-btn").forEach(b =>
    b.classList.toggle("active", b.dataset.role === role));
  renderTable();
}

function renderTable() {
  const q = (document.getElementById("adm-search")?.value || "").trim().toLowerCase();
  let users = getRegistry();

  if (currentFilter !== "all") users = users.filter(u => u.role === currentFilter);
  if (q) users = users.filter(u =>
    (u.name  || "").toLowerCase().includes(q) ||
    (u.email || "").toLowerCase().includes(q) ||
    (u.phone || "").toLowerCase().includes(q));

  const tbody = document.getElementById("adm-tbody");
  const empty = document.getElementById("adm-empty");

  if (!users.length) {
    tbody.innerHTML = "";
    empty.style.display = "flex";
    updateNotifyBtn();
    return;
  }
  empty.style.display = "none";

  tbody.innerHTML = users.map(u => {
    const roleLabel = u.role === "farmer" ? "חקלאי" : "קונה";
    const roleIcon  = u.role === "farmer" ? "fa-tractor" : "fa-seedling";
    const roleColor = u.role === "farmer" ? "#c9a227" : "#2d7a45";
    const addressVal = u.role === "farmer" ? (u.farm || "—") : (u.address || "—");
    const date = u.registeredAt ? new Date(u.registeredAt).toLocaleDateString("he-IL") : "—";
    const isChecked = selectedUsers.has(u.id) ? "checked" : "";

    return `<tr>
      <td><input type="checkbox" class="row-chk" data-id="${u.id}" ${isChecked}
            onchange="toggleRowCheck(this)" /></td>
      <td><strong>${u.name || "—"}</strong></td>
      <td><a href="mailto:${u.email}" class="adm-link">${u.email || "—"}</a></td>
      <td>${u.phone || "—"}</td>
      <td><span class="role-badge" style="background:${roleColor}20;color:${roleColor}">
        <i class="fa-solid ${roleIcon}"></i> ${roleLabel}</span></td>
      <td class="addr-cell">${addressVal}</td>
      <td>${u.purchases?.length || 0}</td>
      <td>${date}</td>
      <td>
        <button class="adm-icon-btn" title="פרטים" onclick="openUserModal('${u.id}')">
          <i class="fa-solid fa-eye"></i>
        </button>
        <button class="adm-icon-btn notify" title="שלח הודעה" onclick="notifySingle('${u.id}')">
          <i class="fa-solid fa-bell"></i>
        </button>
      </td>
    </tr>`;
  }).join("");

  updateNotifyBtn();
}

/* ── Row selection ── */
function toggleRowCheck(el) {
  if (el.checked) selectedUsers.add(el.dataset.id);
  else selectedUsers.delete(el.dataset.id);
  updateNotifyBtn();
}

function toggleSelectAll(master) {
  document.querySelectorAll(".row-chk").forEach(chk => {
    chk.checked = master.checked;
    if (master.checked) selectedUsers.add(chk.dataset.id);
    else selectedUsers.delete(chk.dataset.id);
  });
  updateNotifyBtn();
}

function updateNotifyBtn() {
  const btn = document.getElementById("btn-notify-selected");
  if (!btn) return;
  btn.disabled = selectedUsers.size === 0;
  btn.innerHTML = selectedUsers.size
    ? `<i class="fa-solid fa-bell"></i> שלח הודעה לנבחרים (${selectedUsers.size})`
    : `<i class="fa-solid fa-bell"></i> שלח הודעה לנבחרים`;
}

/* ── Notify modal ── */
const NOTIFY_TEMPLATES = {
  pea: {
    subject: "✅ מצוות הפאה בוצעה בשדה שלך",
    body: `שלום {name},\n\nשמחים לבשר שמצוות הפאה בוצעה השנה בשדה שלך.\nהרב המפקח קיים את המצווה כדין בשמך.\n\nתזכה לאריכות ימים ושנים!\n— צוות ארבע אמותיי`,
  },
  terumot: {
    subject: "🌾 תרומות ומעשרות הופרשו",
    body: `שלום {name},\n\nתרומות ומעשרות הופרשו מהיבול השנה בשדה שלך כדין.\nהאחוזים המתאימים ניתנו לכהן ולוי.\n\nיישר כח!\n— צוות ארבע אמותיי`,
  },
  biur: {
    subject: "🔥 תזכורת: ביעור וידוי פירות",
    body: `שלום {name},\n\nזוהי תזכורת לביצוע ביעור וידוי הפירות של שנה זו.\nיש לבצע עד סוף השנה החקלאית.\n\nלפרטים נוספים — צרו איתנו קשר.\n— צוות ארבע אמותיי`,
  },
  shmita: {
    subject: "🌿 שנת שמיטה מתקרבת",
    body: `שלום {name},\n\nשנת השמיטה הבאה מתקרבת. מצוות שמיטה תצטרף אוטומטית לרכישה שלך.\nהחלקה שלך תזכה גם במצוות שמיטה ללא תוספת תשלום.\n\nשנה שמינית טובה!\n— צוות ארבע אמותיי`,
  },
  custom: {
    subject: "",
    body: "",
  },
};

function onNotifyTypeChange() {
  const type = document.getElementById("notify-type").value;
  const tpl  = NOTIFY_TEMPLATES[type];
  document.getElementById("notify-subject").value = tpl.subject;
  document.getElementById("notify-body").value    = tpl.body;
}

function openNotifyModal(preselectedIds) {
  if (preselectedIds) {
    selectedUsers = new Set(preselectedIds);
  }
  const users = getRegistry().filter(u => selectedUsers.has(u.id));
  if (!users.length) return;

  document.getElementById("notify-recipients").innerHTML =
    users.map(u => `<span class="recip-chip">
      <i class="fa-solid fa-${u.role === 'farmer' ? 'tractor' : 'seedling'}"></i>
      ${u.name}</span>`).join("");

  onNotifyTypeChange();
  document.getElementById("notify-output").style.display = "none";
  document.getElementById("notify-modal").style.display  = "flex";
}

function closeNotifyModal() {
  document.getElementById("notify-modal").style.display = "none";
}

function notifySingle(userId) {
  selectedUsers = new Set([userId]);
  openNotifyModal();
}

function sendNotifications() {
  const subject = document.getElementById("notify-subject").value.trim();
  const body    = document.getElementById("notify-body").value.trim();
  const type    = document.getElementById("notify-type").value;
  const doEmail = document.getElementById("ch-email").checked;
  const doSms   = document.getElementById("ch-sms").checked;

  if (!subject || !body) { alert("יש למלא נושא ותוכן"); return; }

  const users = getRegistry().filter(u => selectedUsers.has(u.id));

  // Log notifications
  logNotification([...selectedUsers], type, subject);

  // Build email links
  const emailOut = document.getElementById("notify-email-out");
  const smsOut   = document.getElementById("notify-sms-out");
  emailOut.innerHTML = "";
  smsOut.innerHTML   = "";

  if (doEmail) {
    const emails = users.map(u => u.email).filter(Boolean);
    if (emails.length) {
      const bcc      = emails.join(",");
      const mailHref = `mailto:?bcc=${encodeURIComponent(bcc)}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      emailOut.innerHTML = `
        <div class="notify-out-block">
          <div class="notify-out-label"><i class="fa-solid fa-envelope"></i> מייל</div>
          <div class="notify-out-emails">${emails.map(e => `<span>${e}</span>`).join("")}</div>
          <a href="${mailHref}" class="adm-btn-primary small" target="_blank">
            <i class="fa-solid fa-envelope"></i> פתח בתוכנת המייל
          </a>
        </div>`;
    }
  }

  if (doSms) {
    const phones = users.map(u => u.phone).filter(Boolean);
    if (phones.length) {
      const smsText = `${subject}\n\n${body}`;
      smsOut.innerHTML = `
        <div class="notify-out-block">
          <div class="notify-out-label"><i class="fa-solid fa-mobile-screen"></i> SMS</div>
          <div class="notify-out-emails">${phones.map(p => `<span>${p}</span>`).join("")}</div>
          <textarea class="sms-preview" rows="4" readonly>${smsText}</textarea>
          <button class="adm-btn-primary small" onclick="copySms()">
            <i class="fa-solid fa-copy"></i> העתק טקסט
          </button>
        </div>`;
    }
  }

  document.getElementById("notify-output").style.display = "block";
  renderStats();
}

function copySms() {
  const text = document.querySelector(".sms-preview")?.value;
  if (text) navigator.clipboard.writeText(text).then(() => alert("הועתק ✓"));
}

/* ── User detail modal ── */
function openUserModal(userId) {
  const user = getRegistry().find(u => u.id === userId);
  if (!user) return;

  document.getElementById("um-name").textContent = user.name || "—";
  document.getElementById("um-meta").innerHTML = `
    <div class="um-row"><i class="fa-solid fa-envelope"></i> ${user.email || "—"}</div>
    <div class="um-row"><i class="fa-solid fa-mobile-screen"></i> ${user.phone || "—"}</div>
    <div class="um-row"><i class="fa-solid fa-location-dot"></i> ${user.address || user.farm || "—"}</div>
    <div class="um-row"><i class="fa-solid fa-${user.role === 'farmer' ? 'tractor' : 'seedling'}"></i>
      ${user.role === "farmer" ? "חקלאי" : "קונה"}</div>
    <div class="um-row"><i class="fa-solid fa-calendar"></i>
      ${user.registeredAt ? new Date(user.registeredAt).toLocaleString("he-IL") : "—"}</div>`;

  const purchases = user.purchases || [];
  document.getElementById("um-purchases").innerHTML = purchases.length
    ? purchases.map((p, i) => `
        <div class="um-purchase">
          <strong>רכישה ${i + 1}</strong> — ${p.fieldName || "—"}
          <span class="um-price">₪${p.totalPrice || 0}</span>
          <span class="um-date">${p.purchasedAt ? new Date(p.purchasedAt).toLocaleDateString("he-IL") : ""}</span>
          <div class="um-cells">${p.cellCount || 0} חלקות · ${p.areaSqm || 0} מ"ר</div>
          ${p.dedication ? `<div class="um-dedic">הקדשה: ${p.dedication}</div>` : ""}
        </div>`).join("")
    : `<p class="um-empty">אין רכישות עדיין</p>`;

  const notes = user.notifications || [];
  document.getElementById("um-notifications").innerHTML = notes.length
    ? notes.map(n => `
        <div class="um-note">
          <span class="um-note-type">${n.type || "—"}</span>
          <span>${n.message || "—"}</span>
          <span class="um-date">${n.sentAt ? new Date(n.sentAt).toLocaleDateString("he-IL") : ""}</span>
        </div>`).join("")
    : `<p class="um-empty">לא נשלחו הודעות עדיין</p>`;

  document.getElementById("user-modal").style.display = "flex";
}

function closeUserModal() {
  document.getElementById("user-modal").style.display = "none";
}

/* ── Excel Export ── */
function exportToExcel() {
  const users    = getRegistry();
  const farmers  = users.filter(u => u.role === "farmer");
  const buyers   = users.filter(u => u.role === "buyer");
  const allPurchases = [];
  users.forEach(u => (u.purchases || []).forEach(p => allPurchases.push({ user: u, purchase: p })));

  const totalRevenue   = allPurchases.reduce((s, { purchase: p }) => s + (p.totalPrice || 0), 0);
  const farmerPayments = farmers.reduce((s, u) => {
    const cells = (u.purchases || []).reduce((c, p) => c + (p.cellCount || 0), 0);
    return s + cells * 50;
  }, 0);

  const wb = XLSX.utils.book_new();

  /* Sheet 1 — Summary */
  const summaryRows = [
    ["ארבע אמותיי — דוח מנהל", "", new Date().toLocaleDateString("he-IL")],
    [],
    ["סה״כ משתמשים",   users.length],
    ["חקלאים",          farmers.length],
    ["קונים",           buyers.length],
    ["סה״כ רכישות",     allPurchases.length],
    ["הכנסות כולל",    `₪${totalRevenue.toLocaleString()}`],
    ["לתשלום לחקלאים", `₪${farmerPayments.toLocaleString()}`],
    ["לקרן עניים (10%)", `₪${Math.round(totalRevenue * 0.1).toLocaleString()}`],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, "סיכום");

  /* Sheet 2 — Farmers (payroll) */
  const farmerHeader = ["שם", "שם חווה", "מייל", "טלפון", "רב מפקח", "כשרות הרב", "טלפון רב",
    "תאריך הצטרפות", "חלקות שנמכרו", "סכום לתשלום (₪50/חלקה)"];
  const farmerRows = farmers.map(u => {
    const cells = (u.purchases || []).reduce((c, p) => c + (p.cellCount || 0), 0);
    return [
      u.name || "",
      u.farm || "",
      u.email || "",
      u.phone || "",
      u.rabbiName || "",
      u.rabbiKashrut || "",
      u.rabbiPhone || "",
      u.registeredAt ? new Date(u.registeredAt).toLocaleDateString("he-IL") : "",
      cells,
      cells * 50,
    ];
  });
  const wsFarmers = XLSX.utils.aoa_to_sheet([farmerHeader, ...farmerRows]);
  XLSX.utils.book_append_sheet(wb, wsFarmers, "חקלאים — חשב שכר");

  /* Sheet 3 — Buyers */
  const buyerHeader = ["שם", "מייל", "טלפון", "כתובת", "סוג שותף", "מדינה",
    "תאריך הצטרפות", "מספר רכישות", "סה״כ ששולם (₪)"];
  const buyerRows = buyers.map(u => {
    const total = (u.purchases || []).reduce((s, p) => s + (p.totalPrice || 0), 0);
    const country = u.geoLocation?.country || u.geoLocation?.countryCode || "";
    return [
      u.name || "",
      u.email || "",
      u.phone || "",
      u.address || "",
      u.partnerType === "renew" ? "שותף מתחדש" : "שותף רגיל",
      country,
      u.registeredAt ? new Date(u.registeredAt).toLocaleDateString("he-IL") : "",
      (u.purchases || []).length,
      total,
    ];
  });
  const wsBuyers = XLSX.utils.aoa_to_sheet([buyerHeader, ...buyerRows]);
  XLSX.utils.book_append_sheet(wb, wsBuyers, "קונים");

  /* Sheet 4 — All purchases */
  const purchaseHeader = ["שם קונה", "מייל", "שם שדה", "חלקות", "שטח (מ״ר)", "מחיר (₪)", "הקדשה", "תאריך"];
  const purchaseRows = allPurchases.map(({ user: u, purchase: p }) => [
    u.name || "",
    u.email || "",
    p.fieldName || "",
    p.cellCount || 0,
    p.areaSqm || 0,
    p.totalPrice || 0,
    p.dedication || "",
    p.purchasedAt ? new Date(p.purchasedAt).toLocaleDateString("he-IL") : "",
  ]);
  const wsPurchases = XLSX.utils.aoa_to_sheet([purchaseHeader, ...purchaseRows]);
  XLSX.utils.book_append_sheet(wb, wsPurchases, "כל הרכישות");

  const date = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `arba-amotai-${date}.xlsx`);
}
