let pendingRole = null;
let pendingPartnerType = null;
let resolvedLocation = null;
let currentModalMode = "register"; // "register" | "login"

const ROLE_CONFIG = {
  farmer: {
    icon: "🚜", title: "כניסה כחקלאי",
    desc: "נרשם בעל שדה — תוכל לסמן שדות ולנהל חלקות",
    btnClass: "farmer", farmerFields: true,
  },
  buyer: {
    icon: "🌱", title: "כניסה כקונה",
    desc: "רכוש חלקה וקיים מצוות פאה בארץ ישראל",
    btnClass: "buyer", farmerFields: false,
  },
};

function openLogin(role, partnerType) {
  pendingRole = role;
  pendingPartnerType = partnerType || null;
  resolvedLocation = null;
  const baseCfg = ROLE_CONFIG[role];
  const cfg = { ...baseCfg };

  // כותרת מותאמת לסוג שותף
  if (role === "buyer" && partnerType === "renew") {
    cfg.title = typeof t === "function" ? t("join_renew_h3")  : "שותף מתחדש";
    cfg.desc  = typeof t === "function" ? t("join_renew_li1") : "מנוי שנתי — מחודש אוטומטית";
    cfg.btnClass = "renew";
  } else if (role === "buyer") {
    cfg.title = typeof t === "function" ? t("join_regular_h3") : "שותף רגיל";
    cfg.desc  = "רכוש חלקה וקיים מצוות פאה בארץ ישראל";
  }
  const isFarmer = role === "farmer";

  // מיקום קונה
  const locBar = document.getElementById("lf-buyer-location");
  if (locBar) locBar.style.display = isFarmer ? "none" : "block";
  if (!isFarmer) {
    window._buyerGeoLocation = null;
  }

  document.getElementById("login-header").innerHTML = `
    <div class="lh-icon">${cfg.icon}</div>
    <h2>${cfg.title}</h2>
    <p>${cfg.desc}</p>
  `;

  // Show/hide role-specific fields
  document.getElementById("lf-farm-group").style.display         = isFarmer ? "block" : "none";
  document.getElementById("lf-field-address-group").style.display = isFarmer ? "block" : "none";
  document.getElementById("lf-gps-group").style.display           = isFarmer ? "block" : "none";
  document.getElementById("lf-rabbi-group").style.display         = isFarmer ? "block" : "none";
  document.getElementById("lf-address-group").style.display       = isFarmer ? "none"  : "block";
  document.getElementById("lf-address").required                  = !isFarmer;
  document.getElementById("lf-farm").required                     = isFarmer;
  document.getElementById("lf-rabbi-name").required               = isFarmer;
  document.getElementById("lf-rabbi-kashrut").required            = isFarmer;

  document.getElementById("login-submit-btn").className = "login-submit " + cfg.btnClass;
  clearStatus();
  hideLoginError();
  switchModalMode("register");
  document.getElementById("login-modal").style.display = "flex";
  setTimeout(() => document.getElementById("lf-name").focus(), 50);
}

/* ── Mode toggle: כניסה / הרשמה ── */
function switchModalMode(mode) {
  currentModalMode = mode;
  const isLogin = mode === "login";

  document.getElementById("tab-login")   .classList.toggle("active",  isLogin);
  document.getElementById("tab-register").classList.toggle("active", !isLogin);

  // שדות משותפים לכל ההרשמות — מסתירים בכניסה, מחזירים בהרשמה
  ["lf-name", "lf-email", "lf-phone"].forEach(id => {
    const input = document.getElementById(id);
    if (input) input.closest(".lf-group").style.display = isLogin ? "none" : "block";
  });

  // שדות תפקיד-ספציפיים — בכניסה מסתירים, בהרשמה מחזירים כפי שהוגדרו ע"י openLogin
  const roleFields = ["lf-farm-group", "lf-field-address-group", "lf-gps-group",
                      "lf-rabbi-group", "lf-address-group", "lf-buyer-location"];
  if (isLogin) {
    roleFields.forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.dataset.roleDisplay = el.style.display; el.style.display = "none"; }
    });
  } else {
    roleFields.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.dataset.roleDisplay !== undefined) {
        el.style.display = el.dataset.roleDisplay;
      }
    });
  }

  // שדה מזהה (אימייל/פלאפון) — מוצג רק ב-login
  const identGroup = document.getElementById("lf-identifier-group");
  if (identGroup) identGroup.style.display = isLogin ? "block" : "none";

  // עדכון טקסט כפתור
  document.getElementById("login-submit-label").textContent =
    isLogin ? "כניסה למפה" : "הרשמה וכניסה למפה";

  // required fields
  const nameEl  = document.getElementById("lf-name");
  const emailEl = document.getElementById("lf-email");
  const identEl = document.getElementById("lf-identifier");
  if (nameEl)  nameEl.required  = !isLogin;
  if (emailEl) emailEl.required = !isLogin;
  if (identEl) identEl.required =  isLogin;

  hideLoginError();
  clearStatus();
}

function closeLogin() {
  document.getElementById("login-modal").style.display = "none";
  pendingRole = null;
  pendingPartnerType = null;
  resolvedLocation = null;
  currentModalMode = "register";
}

function hideLoginError() {
  const el = document.getElementById("login-error");
  if (el) el.style.display = "none";
}

function showLoginError(msg) {
  const el  = document.getElementById("login-error");
  const txt = document.getElementById("login-error-text");
  if (!el) return;
  if (txt) txt.textContent = msg;
  el.style.display = "flex";
}

function togglePwVisibility() {
  const input = document.getElementById("lf-password");
  const icon  = document.getElementById("pw-eye-icon");
  if (!input) return;
  const isHidden = input.type === "password";
  input.type = isHidden ? "text" : "password";
  if (icon) { icon.className = isHidden ? "fa-solid fa-eye-slash" : "fa-solid fa-eye"; }
}

function clearStatus() {
  setStatus("address-status", "", "");
  setStatus("gps-status", "", "");
}

function setStatus(id, msg, type) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  el.className = "address-status " + type;
}

/* ── Geocode field address (farmer) ── */
document.getElementById("btn-geocode").addEventListener("click", geocodeAddress);
document.getElementById("lf-field-address").addEventListener("keydown", e => {
  if (e.key === "Enter") { e.preventDefault(); geocodeAddress(); }
});

async function geocodeAddress() {
  const q = document.getElementById("lf-field-address").value.trim();
  if (!q) return;
  setStatus("address-status", "מחפש...", "loading");
  resolvedLocation = null;
  try {
    const res  = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&countrycodes=il&limit=1`);
    const data = await res.json();
    if (data.length) {
      const { lat, lon, display_name } = data[0];
      resolvedLocation = { lat: parseFloat(lat), lng: parseFloat(lon), label: display_name.split(",").slice(0,2).join(", ") };
      setStatus("address-status", `✓ נמצא: ${resolvedLocation.label}`, "ok");
    } else {
      setStatus("address-status", "לא נמצאה כתובת — בדוק את הניסוח", "err");
    }
  } catch {
    setStatus("address-status", "שגיאת חיבור — נסה שוב", "err");
  }
}

/* ── GPS ── */
document.getElementById("lf-gps").addEventListener("change", function () {
  if (!this.checked) { setStatus("gps-status", "", ""); resolvedLocation = null; return; }
  setStatus("gps-status", "מאתר מיקום...", "loading");
  if (!navigator.geolocation) {
    setStatus("gps-status", "הדפדפן אינו תומך ב-GPS", "err");
    this.checked = false; return;
  }
  navigator.geolocation.getCurrentPosition(
    pos => {
      resolvedLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude, label: "מיקום נוכחי" };
      setStatus("gps-status", `✓ מיקום התקבל (${resolvedLocation.lat.toFixed(4)}, ${resolvedLocation.lng.toFixed(4)})`, "ok");
      document.getElementById("lf-field-address").value = "";
      setStatus("address-status", "", "");
    },
    () => {
      setStatus("gps-status", "לא ניתן לקבל מיקום — אפשר הרשאות GPS", "err");
      this.checked = false;
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
});

/* ── Submit ── */
function submitLogin(e) {
  e.preventDefault();
  hideLoginError();

  const password = document.getElementById("lf-password").value;

  /* ── כניסה למשתמש קיים ── */
  if (currentModalMode === "login") {
    const identifier = document.getElementById("lf-identifier").value.trim();
    if (!identifier || !password) {
      showLoginError("יש למלא אימייל/פלאפון וסיסמה");
      return;
    }
    const user = verifyUser(identifier, password);
    if (!user) {
      showLoginError("אימייל/פלאפון או סיסמה שגויים");
      return;
    }
    sessionStorage.setItem("arba_user", JSON.stringify(user));
    window.location.href = "map.html";
    return;
  }

  /* ── הרשמה חדשה ── */
  const name         = document.getElementById("lf-name").value.trim();
  const email        = document.getElementById("lf-email").value.trim();
  const phone        = document.getElementById("lf-phone").value.trim();
  const address      = document.getElementById("lf-address").value.trim();
  const farm         = document.getElementById("lf-farm").value.trim();
  const rabbiName    = document.getElementById("lf-rabbi-name").value.trim();
  const rabbiPhone   = document.getElementById("lf-rabbi-phone").value.trim();
  const rabbiKashrut = document.getElementById("lf-rabbi-kashrut").value.trim();

  // בדוק שלא קיים משתמש עם אותו אימייל
  if (email && findUserByEmail(email)) {
    showLoginError("אימייל זה כבר רשום — עבור ל\"כניסה\" להתחברות");
    return;
  }

  const user = { name, email, phone, role: pendingRole, partnerType: pendingPartnerType, password };
  if (address) user.address = address;
  if (farm)    user.farm    = farm;
  if (resolvedLocation) user.location = resolvedLocation;
  if (window._buyerGeoLocation) user.geoLocation = window._buyerGeoLocation;
  if (rabbiName)    user.rabbiName    = rabbiName;
  if (rabbiPhone)   user.rabbiPhone   = rabbiPhone;
  if (rabbiKashrut) user.rabbiKashrut = rabbiKashrut;

  upsertUser(user);
  sessionStorage.setItem("arba_user", JSON.stringify(user));
  window.location.href = "map.html";
}


/* ── Hero buttons ── */
document.getElementById("btn-farmer").addEventListener("click", () => openLogin("farmer"));
document.getElementById("btn-buyer").addEventListener("click",  () => openLogin("buyer"));

/* ── Backdrop close ── */
document.getElementById("login-modal").addEventListener("click", e => {
  if (e.target.id === "login-modal") closeLogin();
});

/* ── FAQ accordion ── */
function toggleFaq(btn) {
  const item = btn.closest(".faq-item");
  const isOpen = item.classList.contains("open");
  document.querySelectorAll(".faq-item.open").forEach(el => el.classList.remove("open"));
  if (!isOpen) item.classList.add("open");
}

function toggleSources(btn) {
  const body  = document.getElementById("sources-body");
  const arrow = btn.querySelector(".fa-chevron-down");
  const isOpen = body.style.display !== "none";
  body.style.display = isOpen ? "none" : "block";
  if (arrow) arrow.style.transform = isOpen ? "" : "rotate(180deg)";
}

/* ── Language switcher init ── */
document.addEventListener("DOMContentLoaded", () => {
  if (typeof injectLangSwitcher === "function") {
    injectLangSwitcher("lang-switcher-nav");
  }
});

/* ── Smooth scroll ── */
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener("click", e => {
    e.preventDefault();
    const t = document.querySelector(a.getAttribute("href"));
    if (t) t.scrollIntoView({ behavior: "smooth" });
  });
});
