# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**ארבע אמותיי (Arba Amotai)** — A halachic land-sharing platform enabling Jews worldwide to acquire Pe'ah plots (2.306×2.306m, 4 cubits per Chazon Ish) in Israeli agricultural fields. Buyers get a legally valid halachic acquisition (kinyan kesef + shtar + situmta). No build system — pure HTML/CSS/JS served as static files.

## Running the Project

Open `index.html` in a browser. **GPS location detection only works on HTTPS or localhost**, not `file://` protocol. For local dev, use a simple server:
```
python3 -m http.server 8080
# then open http://localhost:8080
```

## Architecture

### Pages
- `index.html` + `landing.js` + `landing.css` — Landing page with registration/login modal
- `map.html` + `app.js` + `style.css` — Leaflet.js map for field management and plot purchasing
- `admin.html` + `admin.js` + `admin.css` — Admin dashboard (password: `arba2024`, stored in `sessionStorage`)
- `contract-buyer.html`, `contract-farmer.html` — Static contract pages

### Shared Modules
- `registry.js` — **Must be loaded before `landing.js` and `app.js`**. Manages all localStorage data: user registry (`arba_registry` key), field photos, purchases, notifications. Key functions: `upsertUser`, `verifyUser`, `findUserByEmailOrPhone`, `addUserPurchase`.
- `i18n.js` — i18n for 5 languages (he, en, fr, ru, es). Call `t("key")` to translate. `injectLangSwitcher(elementId)` adds the language picker UI. RTL/LTR is set on `<html>` per language.

### Data Flow
- **Session**: `sessionStorage.arba_user` holds the current user JSON (set on login/register, read on `map.html` boot).
- **Registry**: `localStorage.arba_registry` is the user array. Passwords stored in plain text (demo only).
- **Fields**: `localStorage.arba_fields` — array of farmer-defined field polygons with grid cells.
- **Photos**: `localStorage.arba_field_photos_<fieldId>` — per-field photo arrays.

### Pricing
- `PRICE_ISRAEL = 300`, `PRICE_DIASPORA = 500` (₪)
- Always display `₪300` on field cards and UI. Determine actual price only at checkout via `currentUser.geoLocation.countryCode`.
- Location is resolved in `app.js`:`resolveUserLocation()` — tries GPS → Nominatim reverse-geocode → `ipapi.co/json/` → `api.country.is/<ip>`. Uses custom `fetchWithTimeout(url, ms)` (not `AbortSignal.timeout` which lacks Safari support).

### Modal Pattern (landing.js)
- `openLogin(role, partnerType)` sets up the modal for a specific role and calls `switchModalMode("register")`.
- `switchModalMode(mode)` shows/hides fields. Common fields (name/email/phone) are always hidden in login mode. Role-specific fields use `el.dataset.roleDisplay` to save/restore visibility — only restored after at least one login→register cycle; on first open, `openLogin`'s settings are authoritative.

### Key Constants / IDs to Know
- Login modal: `#login-modal`, tabs: `#tab-login` / `#tab-register`, error: `#login-error`, identifier field: `#lf-identifier-group`
- Farmer-only fields: `lf-farm-group`, `lf-field-address-group`, `lf-gps-group`, `lf-rabbi-group`
- Buyer-only fields: `lf-address-group`, `lf-buyer-location`
- Map purchases modal: `#modal-my-purchases`, list: `#mp-list`

## Known Limitations
- Passwords are stored in plain text in localStorage — not suitable for production.
- GPS and Nominatim fetches require network access; the app degrades gracefully to IP-based location.
- No backend — all data lives in the user's browser localStorage.
