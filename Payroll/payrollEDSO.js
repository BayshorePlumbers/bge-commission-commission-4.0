(function () {
  "use strict";

  // ---------- DOM helper ----------
  const $ = (id) => document.getElementById(id);

  // ---------- Gold Template print guard ----------
  let isPrintInProgress = false;

  // ---------- Bayshore Standard: persistent session state (required) ----------
  const EDSO_STATE_KEY = "payrollEDSO_state_v1";

  const EDSO_PRINT_PAYLOAD_KEY = "payrollEDSO_print_payload_v1";
  const EDSO_PRINT_RETURN_KEY = "payrollEDSO_print_return_v1";
  const EDSO_PRINT_PAGE_URL = "payrollEDSO-print.html";
  const EDSO_CALCULATOR_URL = "payrollEDSO.html";

  function setButtonBusy(button, busyText) {
    if (!button) return;
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.textContent.trim();
    }
    button.disabled = true;
    button.classList.add("is-busy");
    button.setAttribute("aria-disabled", "true");
    button.textContent = busyText;
  }

  function clearButtonBusy(button) {
    if (!button) return;
    button.disabled = false;
    button.classList.remove("is-busy");
    button.setAttribute("aria-disabled", "false");
    if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
    }
  }

  function saveStateToSession() {
    const ids = [
      "csulYes","csulNo","csulValue",
      "tn","ja","date","potentialStart",
      "tp","material","oe",
      "pd","day1","day2","day3","day4","day5","ah","toh",
      "totalHours","sw","wh","rd","bpp"
    ];

    const state = { t: Date.now(), values: {}, checks: {} };

    ids.forEach((id) => {
      const el = $(id);
      if (!el) return;
      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute("type") || "").toLowerCase();

      if (tag === "input" && type === "radio") {
        state.checks[id] = !!el.checked;
      } else {
        state.values[id] = el.value;
      }
    });

    try { sessionStorage.setItem(EDSO_STATE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  function restoreStateFromSession() {
    let raw = null;
    try { raw = sessionStorage.getItem(EDSO_STATE_KEY); } catch (_) {}
    if (!raw) return false;

    let state = null;
    try { state = JSON.parse(raw); } catch (_) {}
    if (!state || (!state.values && !state.checks)) return false;

    if (state.checks) {
      Object.keys(state.checks).forEach((id) => {
        const el = $(id);
        if (el) el.checked = !!state.checks[id];
      });
    }

    if (state.values) {
      Object.keys(state.values).forEach((id) => {
        const el = $(id);
        if (!el) return;
        el.value = state.values[id];
      });
    }

    return true;
  }

  function wireAutosave() {
    // Save on any meaningful change (inputs are many; keep it simple + robust)
    document.addEventListener("input", () => saveStateToSession(), true);
    document.addEventListener("change", () => saveStateToSession(), true);
    window.addEventListener("beforeunload", () => saveStateToSession());
  }

  // ---------- Helpers ----------
  function clampMin0(n) {
    return n < 0 ? 0 : n;
  }

  function toNumber(val) {
    if (val === null || val === undefined) return 0;
    const s = String(val).replace(/[^0-9.\-]/g, "");
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  function money(n) {
    const v = Number.isFinite(n) ? n : 0;
    return v.toLocaleString("en-US", { style: "currency", currency: "USD" });
  }

  function escapeHTML(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function setMoneyText(el, n) {
    if (!el) return;
    el.textContent = money(n);
  }

  // ---------- Bayshore Standard: inline hints ----------
  function ensureHintEl(forEl) {
    if (!forEl || !forEl.parentElement) return null;
    const parent = forEl.parentElement;
    let hint = parent.querySelector(`.field-hint[data-for="${forEl.id}"]`);
    if (!hint) {
      hint = document.createElement("div");
      hint.className = "field-hint";
      hint.dataset.for = forEl.id;
      parent.appendChild(hint);
    }
    return hint;
  }

  function showHint(forEl, msg) {
    const hint = ensureHintEl(forEl);
    if (!hint) return;
    hint.textContent = msg || "";
    hint.classList.toggle("is-visible", !!msg);
    if (msg) forEl.classList.add("has-error");
    else forEl.classList.remove("has-error");
  }

  // ---------- Bayshore Standard: select-all (iPad/Safari reliable) ----------
  function selectAllSafe(el) {
    if (!el || el.readOnly || el.disabled) return;
    const doSelect = () => {
      try { el.focus({ preventScroll: true }); } catch (_) {}
      const v = el.value || "";
      try {
        el.select();
        try { el.setSelectionRange(0, v.length); } catch (_) {}
      } catch (_) {
        try { el.setSelectionRange(0, v.length); } catch (_) {}
      }
    };
    requestAnimationFrame(() => setTimeout(doSelect, 0));
  }

  function wireSelectAll(el) {
    if (!el) return;
    const handler = () => selectAllSafe(el);
    el.addEventListener("pointerdown", handler, { passive: true });
    el.addEventListener("touchstart", handler, { passive: true });
    el.addEventListener("focus", handler);
    el.addEventListener("click", handler);
  }

  function wireSelectAllForAllEditableInputs() {
    const inputs = Array.from(document.querySelectorAll("input, textarea")).filter((el) => {
      if (el.tagName === "TEXTAREA") return !el.readOnly && !el.disabled;
      if (el.tagName !== "INPUT") return false;
      const type = (el.getAttribute("type") || "").toLowerCase();
      if (type === "hidden" || type === "radio" || type === "checkbox" || type === "button" || type === "submit") return false;
      return !el.readOnly && !el.disabled;
    });
    inputs.forEach(wireSelectAll);
  }

  // ---------- Bayshore Standard: Money (type normally, format on blur only) ----------
  function parseMoney(val) {
    const n = toNumber(val);
    return Number.isFinite(n) ? n : 0;
  }

  function formatMoneyToInput(el) {
    if (!el) return;
    const raw = String(el.value || "");
    const n = parseMoney(raw);

    if (n < 0) {
      showHint(el, "No negatives");
      el.value = money(0);
      return;
    }
    showHint(el, "");

    const finalN = raw.trim() === "" ? 0 : n;
    el.value = money(finalN);
  }

  function getMoneyDollars(el) {
    if (!el) return 0;
    const n = parseMoney(el.value);
    return n < 0 ? 0 : n;
  }

  function wireMoneyField(el, onChange) {
    if (!el) return;

    // On focus: show raw number (no $ / commas)
    el.addEventListener("focus", () => {
      const n = parseMoney(el.value);
      el.value = String(Number.isFinite(n) ? n : 0);
      showHint(el, "");
      selectAllSafe(el);
    });

    el.addEventListener("input", () => {
      const n = parseMoney(el.value);
      if (n < 0) showHint(el, "No negatives");
      else showHint(el, "");
      if (typeof onChange === "function") onChange();
    });

    el.addEventListener("blur", () => {
      formatMoneyToInput(el);
      if (typeof onChange === "function") onChange();
    });
  }

  // ---------- Bayshore Standard: Hours (snap 0.5, display “X hrs”) ----------
  function snapHalfHours(n) {
    // No snapping (Master Standard: don’t alter math unless explicitly requested)
    return Number.isFinite(n) ? n : 0;
  }

  function formatHoursDisplay(n) {
    const v = snapHalfHours(n);
    return `${v.toFixed(2)} hrs`;
  }

  function parseHours(val) {
    const s = String(val || "").replace(/hrs?/gi, "");
    return toNumber(s);
  }

  function formatHoursToInput(el, { min = 0, minHint = "" } = {}) {
    if (!el) return 0;
    const raw = String(el.value || "");
    const n0 = parseHours(raw);

    if (n0 < 0) {
      showHint(el, "No negatives");
      el.value = "0.00 hrs";
      return 0;
    }

    let n = raw.trim() === "" ? 0 : n0;
    n = snapHalfHours(n);

    if (n < min) {
      n = min;
      if (minHint) showHint(el, minHint);
    } else {
      showHint(el, "");
    }

    el.value = formatHoursDisplay(n);
    return n;
  }

  function getHours(el) {
    if (!el) return 0;
    const n = parseHours(el.value);
    return n < 0 ? 0 : (Number.isFinite(n) ? n : 0);
  }

  function wireHoursField(el, opts, onChange) {
    if (!el) return;

    // On focus: show raw number (no “hrs”)
    el.addEventListener("focus", () => {
      const n = parseHours(el.value);
      el.value = String(Number.isFinite(n) ? n : 0);
      showHint(el, "");
      selectAllSafe(el);
    });

    el.addEventListener("input", () => {
      const n = parseHours(el.value);
      if (n < 0) showHint(el, "No negatives");
      else showHint(el, "");
      if (typeof onChange === "function") onChange();
    });

    el.addEventListener("blur", () => {
      formatHoursToInput(el, opts);
      if (typeof onChange === "function") onChange();
    });
  }

  // ---------- Bayshore Standard: Date (text, today autofill, “Dec 31, 2025”) ----------
  const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  function formatDateLong(d) {
    if (!(d instanceof Date) || isNaN(d.getTime())) return "";
    return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  }

  function parseDateFlexibleEnUS(input) {
    const s0 = String(input || "").trim();
    if (!s0) return null;

    const s = s0.replace(/\s+/g, "");

    // 1) digits-only MMDDYYYY (required)
    if (/^\d{8}$/.test(s)) {
      const mm = parseInt(s.slice(0, 2), 10);
      const dd = parseInt(s.slice(2, 4), 10);
      const yy = parseInt(s.slice(4, 8), 10);
      const d = new Date(yy, mm - 1, dd);
      if (d.getFullYear() === yy && d.getMonth() === mm - 1 && d.getDate() === dd) return d;
      return null;
    }

    // 2) digits-only MMDDYY (optional)
    if (/^\d{6}$/.test(s)) {
      const mm = parseInt(s.slice(0, 2), 10);
      const dd = parseInt(s.slice(2, 4), 10);
      let yy = parseInt(s.slice(4, 6), 10);
      yy += (yy >= 70 ? 1900 : 2000);
      const d = new Date(yy, mm - 1, dd);
      if (d.getFullYear() === yy && d.getMonth() === mm - 1 && d.getDate() === dd) return d;
      return null;
    }

    // 3) YYYY-MM-DD
    const iso = s0.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) {
      const yy = parseInt(iso[1], 10);
      const mm = parseInt(iso[2], 10);
      const dd = parseInt(iso[3], 10);
      const d = new Date(yy, mm - 1, dd);
      if (d.getFullYear() === yy && d.getMonth() === mm - 1 && d.getDate() === dd) return d;
      return null;
    }

    // 4) MM/DD/YYYY or M/D/YYYY (also allow - or . separators)
    const m = s0.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m) {
      const mm = parseInt(m[1], 10);
      const dd = parseInt(m[2], 10);
      let yy = parseInt(m[3], 10);
      if (yy < 100) yy += 2000;
      const d = new Date(yy, mm - 1, dd);
      if (d.getFullYear() === yy && d.getMonth() === mm - 1 && d.getDate() === dd) return d;
    }

    // 5) last resort
    const native = new Date(s0);
    if (!isNaN(native.getTime())) return native;

    return null;
  }

  function wireDateField(el, { autofillToday = false } = {}) {
    if (!el) return;
    if (autofillToday && !String(el.value || "").trim()) {
      el.value = formatDateLong(new Date());
    }
    el.addEventListener("blur", () => {
      const raw = String(el.value || "");
      if (!raw.trim()) {
        showHint(el, "");
        return;
      }
      const d = parseDateFlexibleEnUS(raw);
      if (!d) {
        showHint(el, "Invalid date");
        return;
      }
      showHint(el, "");
      el.value = formatDateLong(d);
    });
  }

  // ---------- Bayshore Standard: Title Case on blur ----------
  function toTitleCase(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }

  function wireTitleCase(el) {
    if (!el) return;
    el.addEventListener("blur", () => {
      const v = String(el.value || "");
      if (!v.trim()) return;
      el.value = toTitleCase(v);
    });
  }

  // ---------- Bayshore Standard: Tooltips (tap friendly) ----------
  const TOOLTIP_TEXT = {
    pd: "Total duration of the project in hrs.",
    labor: "Man-hours (labor time)."
  };

  function wireTooltips() {
    const closeAll = () => {
      document.querySelectorAll(".tip-wrap.is-open").forEach((w) => {
        w.classList.remove("is-open");
        const b = w.querySelector(".tip-bubble");
        if (b) b.remove();
      });
    };

    document.addEventListener("pointerdown", (e) => {
      const btn = e.target.closest && e.target.closest(".tip-btn");
      if (!btn) {
        closeAll();
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const wrap = btn.closest(".tip-wrap");
      if (!wrap) return;

      const key = btn.getAttribute("data-tip");
      const text = TOOLTIP_TEXT[key] || "";
      if (!text) return;

      // toggle
      const alreadyOpen = wrap.classList.contains("is-open");
      closeAll();
      if (alreadyOpen) return;

      const bubble = document.createElement("div");
      bubble.className = "tip-bubble";
      bubble.textContent = text;
      wrap.appendChild(bubble);
      wrap.classList.add("is-open");
    }, true);

    window.addEventListener("scroll", closeAll, { passive: true });
    window.addEventListener("resize", closeAll, { passive: true });
  }

  // ---------- Allowed technicians (ONLY these two) ----------
  const ALLOWED_TECHS = ["Brian Solis"];

  function isAllowedTechName(name) {
    return ALLOWED_TECHS.includes((name || "").trim());
  }

  function requireValidTechOrAlert() {
    const v = (els.tn && els.tn.value ? els.tn.value.trim() : "");
    if (isAllowedTechName(v)) return true;

    alert('Sales Rep Name must be exactly "Brian Solis".');
    if (els.tn) {
      els.tn.value = "";
      els.tn.focus();
    }
    return false;
  }

  // Type-ahead: as user types a prefix, auto-complete to the first match
  function wireTechNameTypeahead() {
    if (!els.tn) return;

    els.tn.addEventListener("input", () => {
      const raw = els.tn.value || "";
      const typed = raw.trim();

      if (typed.length === 0) return;

      const lower = typed.toLowerCase();
      const match = ALLOWED_TECHS.find((n) => n.toLowerCase().startsWith(lower));
      if (!match) return;

      if (match === raw) return;

      const caret = els.tn.selectionStart;
      if (caret !== raw.length) return;

      els.tn.value = match;
      try {
        els.tn.setSelectionRange(typed.length, match.length);
      } catch (_) {}
    });

    els.tn.addEventListener("blur", () => {
      const v = (els.tn.value || "").trim();
      if (v.length === 0) return;
      if (!isAllowedTechName(v)) {
        els.tn.value = "";
      }
    });
  }

  // ---------- Elements ----------
  const els = {
    csulYes: $("csulYes"),
    csulNo: $("csulNo"),
    csulValue: $("csulValue"),

    tn: $("tn"),
    ja: $("ja"),
    date: $("date"),
    potentialStart: $("potentialStart"),

    tp: $("tp"),
    material: $("material"),
    oe: $("oe"),

    pd: $("pd"),
    day1: $("day1"),
    day2: $("day2"),
    day3: $("day3"),
    day4: $("day4"),
    day5: $("day5"),
    ah: $("ah"),
    toh: $("toh"),
    totalHours: $("totalHours"),

    sw: $("sw"),
    wh: $("wh"),
    rd: $("rd"),
    bpp: $("bpp"),

    totalCommission: $("totalCommission"),

        calculateBtn: $("calculateBtn"),
        printButton: $("printButton"),

    // Bayshore Standard print container (same-tab)
    printSheet: $("printSheet"),
  };

  // ---------- CSUL toggle ----------
  function isCSULSelected() {
    return !!(els.csulYes && els.csulYes.checked);
  }

  // HOURLY-style: JS only syncs hidden value (CSS handles visuals)
  function syncToggleStyles() {
    const yes = isCSULSelected();
    if (els.csulValue) els.csulValue.value = yes ? "yes" : "no";
  }

  function wireToggle() {
    if (els.csulYes) {
      els.csulYes.addEventListener("change", () => {
        syncToggleStyles();
        recalc();
      });
    }
    if (els.csulNo) {
      els.csulNo.addEventListener("change", () => {
        syncToggleStyles();
        recalc();
      });
    }
  }

  // ---------- Project Duration (HOURLY rule): min 1 hr ----------
  function normalizePD(raw) {
    let v = clampMin0(toNumber(raw));
    // No rounding/snapping (do not alter math unless explicitly requested)
    if (v < 1) v = 1;
    return v;
  }

  function wirePD() {
    if (!els.pd) return;
    wireHoursField(els.pd, { min: 1, minHint: "Min 1 hr" }, recalc);

    if (!String(els.pd.value || "").trim()) els.pd.value = "1";
    formatHoursToInput(els.pd, { min: 1, minHint: "" });
  }

  // ---------- Total Hours ----------
  function calcTotalHours() {
    const day1 = getHours(els.day1);
    const day2 = getHours(els.day2);
    const day3 = getHours(els.day3);
    const day4 = getHours(els.day4);
    const day5 = getHours(els.day5);
    const ah = getHours(els.ah);
    const toh = getHours(els.toh);

    // keep existing OT logic (1.5x)
    const total = clampMin0(day1 + day2 + day3 + day4 + day5 + ah + 1.5 * toh);

    const snapped = snapHalfHours(total);
    if (els.totalHours) els.totalHours.value = formatHoursDisplay(snapped);
    return snapped;
  }

  // ---------- BP% message ----------
  function bppMessage(pct) {
    if (pct < 10) return "👎: JOB BUST. PLEASE SEE GM";
    if (pct <= 19.99) return "😬: MARGINAL PROFIT";
    if (pct <= 29.99) return "👍: GOOD WORK";
    if (pct <= 39.99) return "😀: NICE WORK";
    if (pct <= 59.99) return "⭐: GREAT WORK";
    return "🌟: EXCELLENT WORK";
  }

  // ---------- Main calculation (EDSO LOGIC KEPT) ----------
  function recalc() {
    const tp = getMoneyDollars(els.tp);
    const material = getMoneyDollars(els.material);
    const oe = getMoneyDollars(els.oe);

    const pd = normalizePD(els.pd ? els.pd.value : 0);
    const totalHours = calcTotalHours();

    const overheads = pd * 290;

    // EDSO rule: 12% if CSUL YES, else 10%
    const commissionRate = isCSULSelected() ? 0.12 : 0.10;
    const salesCommission = tp * commissionRate;

    const grossAmount = tp - material * 1.2 - totalHours * 95 - oe;
    const finalProfit = grossAmount - overheads - salesCommission;
    const pct = tp !== 0 ? (finalProfit / tp) * 100 : 0;

    if (els.bpp) els.bpp.value = bppMessage(pct);

    const swPct = tp !== 0 ? ((material * 1.2) / tp) * 100 : 0;
    if (els.sw) els.sw.value = swPct.toFixed(2);
    if (els.wh) els.wh.value = swPct.toFixed(2);
    if (els.rd) els.rd.value = swPct.toFixed(2);

    setMoneyText(els.totalCommission, salesCommission);
    syncCalculatorPrintSheet();
  }

  // PRINTING (Bayshore Standard — dedicated same-tab print page + calculator-page Share → Print)
  function buildPrintSheetHTML() {
    // Keep business logic unchanged; recalc happens before this builder is called.

    const logoSrc = "BP.png";

    const salesRepName = escapeHTML((els.tn && els.tn.value) || "");
    const jobAddress = escapeHTML((els.ja && els.ja.value) || "");
    const date = escapeHTML((els.date && els.date.value) || "");
    const potentialStart = escapeHTML((els.potentialStart && els.potentialStart.value) || "");

    const projectHours = normalizePD(els.pd ? els.pd.value : 0);
    const materialExpenses = money(getMoneyDollars(els.material));
    const otherExpenses = money(getMoneyDollars(els.oe));
    const totalPrice = money(getMoneyDollars(els.tp));

    const day1 = getHours(els.day1).toFixed(2);
    const day2 = getHours(els.day2).toFixed(2);
    const day3 = getHours(els.day3).toFixed(2);
    const day4 = getHours(els.day4).toFixed(2);
    const day5 = getHours(els.day5).toFixed(2);
    const additionalHours = getHours(els.ah).toFixed(2);
    const overtimeHours = getHours(els.toh).toFixed(2);
    const totalHours = (els.totalHours && els.totalHours.value) || formatHoursDisplay(calcTotalHours());

    const sw = (els.sw && els.sw.value) || "0.00";
    const wh = (els.wh && els.wh.value) || "0.00";
    const rd = (els.rd && els.rd.value) || "0.00";
    const bpp = (els.bpp && els.bpp.value) || "";

    const csulText = isCSULSelected() ? "YES (12%)" : "NO (10%)";
    const salesCommission = money(getMoneyDollars(els.tp) * (isCSULSelected() ? 0.12 : 0.10));

    // No inline styles; rely on payrollprint.css classes
    return `
      <div id="printRoot" data-print-document="payrollEDSO">
        <div class="print-header">
          <img src="${logoSrc}" alt="BP logo" class="logo">
          <h2>SALES COMMISSION DOCUMENT</h2>
        </div>

        <div class="print-body">
          <div class="no-break details-section">
            <h3>DETAILS:</h3>
            <table class="input-data">
              <tr><th>Sales Rep Name:</th><td>${salesRepName}</td></tr>
              <tr><th>Job Address:</th><td>${jobAddress}</td></tr>
              <tr><th>Date:</th><td>${date}</td></tr>
              <tr><th>Potential Start Date:</th><td>${potentialStart}</td></tr>
              <tr><th>Estimated Project Duration:</th><td>${projectHours} hrs</td></tr>
              <tr><th>Estimated Material Expenses:</th><td>${materialExpenses}</td></tr>
              <tr><th>Estimated Other Expenses:</th><td>${otherExpenses}</td></tr>
              <tr><th>Estimated Total Price:</th><td>${totalPrice}</td></tr>
            </table>
          </div>

          <div class="no-break">
            <h3>ESTIMATED LABOR DETAILS:</h3>
            <table class="input-data">
              <tr><th>Day 1</th><th>Day 2</th><th>Day 3</th><th>Day 4</th></tr>
              <tr><td>${day1}</td><td>${day2}</td><td>${day3}</td><td>${day4}</td></tr>
            </table>

            <table class="input-data">
              <tr><th>Day 5</th><th>Additional Hours</th><th>Total Overtime Hours</th><th>Total Hours</th></tr>
              <tr><td>${day5}</td><td>${additionalHours}</td><td>${overtimeHours}</td><td>${totalHours}</td></tr>
            </table>
          </div>

          <div class="no-break">
            <h3>FOR OFFICE USE ONLY:</h3>
            <table class="input-data">
              <tr><th>SW21/RP21</th><th>WH32</th><th>RD15/UL15</th><th>BPP%</th></tr>
              <tr><td>${sw}</td><td>${wh}</td><td>${rd}</td><td>${bpp}</td></tr>
            </table>
          </div>

          <div class="no-break commission-details-section">
            <h3>COMMISSION DETAILS:</h3>
            <table class="input-data">
              <tr><th>S/W/G/CS Selection:</th><td>${csulText}</td></tr>
              <tr><th>Sales Commission:</th><td>${salesCommission}</td></tr>
            </table>
          </div>
        </div>
      </div>
    `;
  }

    function syncCalculatorPrintSheet() {
    if (!els.printSheet) return;
    els.printSheet.innerHTML = buildPrintSheetHTML();
    els.printSheet.setAttribute("aria-hidden", "false");
  }

  function launchDedicatedPrintPage() {
    if (isPrintInProgress) return;
    isPrintInProgress = true;

    recalc();
    saveStateToSession();
    syncCalculatorPrintSheet();

    try {
      sessionStorage.setItem(EDSO_PRINT_PAYLOAD_KEY, buildPrintSheetHTML());
      sessionStorage.setItem(EDSO_PRINT_RETURN_KEY, EDSO_CALCULATOR_URL);
    } catch (_) {
      isPrintInProgress = false;
      return;
    }

    setTimeout(() => {
      window.location.assign(EDSO_PRINT_PAGE_URL);
    }, 120);
  }

  // ---------- Wiring ----------
  function wireNumbersRecalc() {
    if (els.calculateBtn) {
      els.calculateBtn.addEventListener("click", () => {
        if (!requireValidTechOrAlert()) return;
        if (els.calculateBtn.disabled) return;

        setButtonBusy(els.calculateBtn, "Calculating...");
        recalc();

        setTimeout(() => {
          clearButtonBusy(els.calculateBtn);
        }, 400);
      });
    }

    if (els.printButton) {
      els.printButton.addEventListener("click", () => {
        if (!requireValidTechOrAlert()) return;
        if (els.printButton.disabled) return;

        const msg =
          "I hereby confirm that all contents of this report are true and correct. I take full responsibility of the contents of this documents.";

        const ok = window.confirm(msg);
        if (!ok) return;

        setButtonBusy(els.printButton, "Preparing Print Page...");
        launchDedicatedPrintPage();

        setTimeout(() => {
          clearButtonBusy(els.printButton);
          isPrintInProgress = false;
        }, 2500);
      });
    }
  }

  // ---------- Init ----------
  function initDefaults() {
    if (els.tn) {
      // Do not clobber restored state
      if (els.tn.value == null) els.tn.value = "";
      els.tn.readOnly = false;
    }

    // Bayshore Standard wiring (match HOURLY)
    wireSelectAllForAllEditableInputs();
    wireTooltips();
    wireTitleCase(els.tn);
    wireTitleCase(els.ja);
    wireDateField(els.date, { autofillToday: true });
    wireDateField(els.potentialStart, { autofillToday: false });

    // Money wiring + initialize display (match HOURLY)
    wireMoneyField(els.tp, recalc);
    wireMoneyField(els.material, recalc);
    wireMoneyField(els.oe, recalc);

    if (els.tp && !String(els.tp.value || "").trim()) formatMoneyToInput(els.tp);
    if (els.material && !String(els.material.value || "").trim()) formatMoneyToInput(els.material);
    if (els.oe && !String(els.oe.value || "").trim()) formatMoneyToInput(els.oe);

    // Hours wiring + initialize display (match HOURLY)
    if (els.pd && !String(els.pd.value || "").trim()) els.pd.value = "1";
    wirePD();

    ["day1", "day2", "day3", "day4", "day5", "ah", "toh"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      wireHoursField(el, { min: 0, minHint: "" }, recalc);
      if (!String(el.value || "").trim()) el.value = "0";
      formatHoursToInput(el, { min: 0, minHint: "" });
    });

    if (els.totalHours) els.totalHours.value = formatHoursDisplay(0);

    // Office-use defaults
    if (els.sw) els.sw.value = "0.00";
    if (els.wh) els.wh.value = "0.00";
    if (els.rd) els.rd.value = "0.00";
    if (els.bpp) els.bpp.value = "👎: JOB BUST. PLEASE SEE GM";

    syncToggleStyles();
    wireTechNameTypeahead();
  }

    document.addEventListener("DOMContentLoaded", () => {
    if (window.__payroll_edso_initialized) return;
    window.__payroll_edso_initialized = true;

    const restored = restoreStateFromSession();

    initDefaults();
    wireToggle();
    wireNumbersRecalc();
    wireAutosave();

    window.addEventListener("beforeprint", () => {
      recalc();
      syncCalculatorPrintSheet();
      document.body.classList.add("is-printing");
    });

    window.addEventListener("afterprint", () => {
      document.body.classList.remove("is-printing");
    });

    if (restored) {
      syncToggleStyles();

      formatMoneyToInput(els.tp);
      formatMoneyToInput(els.material);
      formatMoneyToInput(els.oe);

      formatHoursToInput(els.pd, { min: 1, minHint: "" });
      ["day1","day2","day3","day4","day5","ah","toh"].forEach((id) => {
        const el = $(id);
        if (el) formatHoursToInput(el, { min: 0, minHint: "" });
      });

      calcTotalHours();
    }

    recalc();
    saveStateToSession();
  });
  })();
