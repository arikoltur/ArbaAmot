/* ===================================================
   ארבע אמותיי — User Registry (localStorage)
   Shared between landing.js and app.js
   =================================================== */

const REGISTRY_KEY = "arba_registry";

function getRegistry() {
  try { return JSON.parse(localStorage.getItem(REGISTRY_KEY) || "[]"); }
  catch { return []; }
}

function saveRegistry(users) {
  localStorage.setItem(REGISTRY_KEY, JSON.stringify(users));
}

function findUserByEmail(email) {
  return getRegistry().find(u => u.email.toLowerCase() === email.toLowerCase());
}

function findUserByEmailOrPhone(identifier) {
  const norm = identifier.toLowerCase().replace(/[\s\-]/g, "");
  return getRegistry().find(u =>
    u.email.toLowerCase() === norm ||
    (u.phone && u.phone.replace(/[\s\-]/g, "") === norm)
  );
}

function verifyUser(identifier, password) {
  const user = findUserByEmailOrPhone(identifier);
  if (!user || !user.password) return null;
  return user.password === password ? user : null;
}

/* Create or update a user record */
function upsertUser(userData) {
  const users = getRegistry();
  const idx = users.findIndex(u => u.email.toLowerCase() === userData.email.toLowerCase());
  if (idx >= 0) {
    // Update existing — keep purchases history
    users[idx] = { ...users[idx], ...userData, updatedAt: new Date().toISOString() };
  } else {
    users.push({
      ...userData,
      id: "u_" + Date.now(),
      registeredAt: new Date().toISOString(),
      updatedAt:    new Date().toISOString(),
      purchases:    [],
      notifications: [],
    });
  }
  saveRegistry(users);
}

/* Append a purchase to a user's history */
function addUserPurchase(email, purchase) {
  const users = getRegistry();
  const user  = users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (!user) return;
  if (!user.purchases) user.purchases = [];
  user.purchases.push({ ...purchase, id: "p_" + Date.now(), purchasedAt: new Date().toISOString() });
  saveRegistry(users);
}

/* ── Field Photos ── */
const PHOTOS_KEY = "arba_field_photos";

function getFieldPhotos(fieldId) {
  try { return JSON.parse(localStorage.getItem(PHOTOS_KEY + "_" + fieldId) || "[]"); }
  catch { return []; }
}

function addFieldPhoto(fieldId, dataUrl, caption) {
  const photos = getFieldPhotos(fieldId);
  photos.push({ id: "ph_" + Date.now(), dataUrl, caption: caption || "", addedAt: new Date().toISOString() });
  localStorage.setItem(PHOTOS_KEY + "_" + fieldId, JSON.stringify(photos));
}

function deleteFieldPhoto(fieldId, photoId) {
  const photos = getFieldPhotos(fieldId).filter(p => p.id !== photoId);
  localStorage.setItem(PHOTOS_KEY + "_" + fieldId, JSON.stringify(photos));
}

/* Log that a notification was sent */
function logNotification(userIds, type, message) {
  const users = getRegistry();
  userIds.forEach(id => {
    const user = users.find(u => u.id === id);
    if (!user) return;
    if (!user.notifications) user.notifications = [];
    user.notifications.push({ type, message, sentAt: new Date().toISOString() });
  });
  saveRegistry(users);
}
