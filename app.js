(() => {
  "use strict";

  const STORAGE_KEY = "ortho_reception_patients_v1";
  const CUSTOM_KEY = "ortho_reception_custom_chips_v1";
  const THEME_KEY = "ortho_reception_theme_v1";

  const BUILDER_OPTIONS = {
    side: ["Rt", "Lt", "Bilat"],
    type: ["Closed", "Open G1", "Open G2", "Open G3", "Dislocation", "Pathologic"],
    site: [
      "Clavicle", "Prox Humerus", "Humerus Shaft", "Distal Humerus",
      "Elbow", "Forearm", "Distal Radius", "Hand",
      "Pelvis / Acetab", "NOF / Hip", "IT / Subtroch", "Femur Shaft",
      "Distal Femur", "Patella / Knee", "Tibial Plateau", "Tibia Shaft",
      "Ankle", "Calcaneus / Foot", "Spine"
    ],
    desc: ["Displaced", "Comminuted", "Intra-articular", "Segmental", "Polytrauma", "NV deficit"]
  };

  const DEFAULT_IMAGING = [
    "X-ray AP/Lat",
    "CT",
    "CT + 3D",
    "CT Angio",
    "Doppler",
    "MRI",
    "Pelvis / Chest X-ray",
    "CBC / Coag / Crossmatch"
  ];

  const DEFAULT_CONSULTS = [
    "أوعية دموية",
    "تجميل",
    "مخ وأعصاب",
    "جراحة عامة",
    "باطنة",
    "تخدير",
    "عناية (ICU)",
    "صدر",
    "قلب",
    "مسالك",
    "أطفال"
  ];

  const NOTE_PRESETS = [
    "NPO للعمليات",
    "تحضير دم",
    "Slab / Cast",
    "Skeletal traction",
    "مضاد حيوي + تيتانوس",
    "موافقة كتابية"
  ];

  let patients = loadJson(STORAGE_KEY, []);
  let customChips = loadJson(CUSTOM_KEY, { imaging: [], consults: [] });
  let editingId = null;
  let activeFilter = "all";
  let builderState = { side: new Set(), type: new Set(), site: new Set(), desc: new Set() };
  let selectedImaging = new Set(["X-ray AP/Lat"]);
  let selectedConsults = new Set();
  let recognition = null;
  let activeMicBtn = null;

  // DOM refs
  const el = (id) => document.getElementById(id);
  const shiftSubtitle = el("shiftSubtitle");
  const patientCountBadge = el("patientCountBadge");
  const themeToggle = el("themeToggle");
  const themeIconMoon = el("themeIconMoon");
  const themeIconSun = el("themeIconSun");
  const tabAdd = el("tabAdd");
  const tabList = el("tabList");
  const addView = el("addView");
  const listView = el("listView");
  const editBanner = el("editBanner");
  const editPatientName = el("editPatientName");
  const cancelEditBtn = el("cancelEditBtn");

  const patientName = el("patientName");
  const patientAge = el("patientAge");
  const fractureComment = el("fractureComment");
  const clearFractureChipsBtn = el("clearFractureChipsBtn");
  const imagingChips = el("imagingChips");
  const consultChips = el("consultChips");
  const notePresets = el("notePresets");
  const specialNotes = el("specialNotes");
  const urgentToggle = el("urgentToggle");
  const savePatientBtn = el("savePatientBtn");
  const saveBtnLabel = el("saveBtnLabel");

  const searchInput = el("searchInput");
  const patientList = el("patientList");
  const emptyState = el("emptyState");
  const printMeta = el("printMeta");
  const countAll = el("countAll");
  const countUrgent = el("countUrgent");
  const countPending = el("countPending");
  const toast = el("toast");

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function savePatients() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(patients));
    updateCounts();
  }

  function saveCustomChips() {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(customChips));
  }

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove("show"), 2200);
  }

  function formatDateHeader(date = new Date()) {
    return date.toLocaleDateString("ar-EG", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  function formatTime(iso) {
    try {
      return new Date(iso).toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return "";
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Theme
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    themeIconMoon.classList.toggle("hidden", isDark);
    themeIconSun.classList.toggle("hidden", !isDark);
    localStorage.setItem(THEME_KEY, theme);
  }

  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  // Tabs
  function switchView(viewId) {
    const isAdd = viewId === "addView";
    addView.classList.toggle("active", isAdd);
    listView.classList.toggle("active", !isAdd);
    tabAdd.classList.toggle("active", isAdd);
    tabList.classList.toggle("active", !isAdd);
    tabAdd.setAttribute("aria-selected", String(isAdd));
    tabList.setAttribute("aria-selected", String(!isAdd));
    if (!isAdd) renderList();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  tabAdd.addEventListener("click", () => switchView("addView"));
  tabList.addEventListener("click", () => switchView("listView"));

  // Builder Chips
  function renderBuilderChips() {
    document.querySelectorAll("[data-builder]").forEach((row) => {
      const group = row.dataset.builder;
      row.innerHTML = "";
      BUILDER_OPTIONS[group].forEach((label) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chip" + (builderState[group].has(label) ? " selected" : "");
        btn.textContent = label;
        btn.addEventListener("click", () => {
          if (group === "side" || group === "type") {
            if (builderState[group].has(label)) {
              builderState[group].delete(label);
            } else {
              builderState[group].clear();
              builderState[group].add(label);
            }
          } else {
            if (builderState[group].has(label)) builderState[group].delete(label);
            else builderState[group].add(label);
          }
          renderBuilderChips();
          syncFractureText();
        });
        row.appendChild(btn);
      });
    });
  }

  function syncFractureText() {
    const parts = [
      ...builderState.side,
      ...builderState.type,
      ...builderState.site,
      ...builderState.desc
    ];
    fractureComment.value = parts.join(" ");
  }

  clearFractureChipsBtn.addEventListener("click", () => {
    builderState = { side: new Set(), type: new Set(), site: new Set(), desc: new Set() };
    renderBuilderChips();
    fractureComment.value = "";
  });

  // Multi-select Chips (Imaging / Consults)
  function getAllChips(kind) {
    const base = kind === "imaging" ? DEFAULT_IMAGING : DEFAULT_CONSULTS;
    const extra = Array.isArray(customChips[kind]) ? customChips[kind] : [];
    return [...new Set([...base, ...extra])];
  }

  function renderSelectableChips(container, kind, selectedSet) {
    container.innerHTML = "";
    getAllChips(kind).forEach((label) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip" + (selectedSet.has(label) ? " selected" : "");
      btn.textContent = label;
      btn.addEventListener("click", () => {
        if (selectedSet.has(label)) selectedSet.delete(label);
        else selectedSet.add(label);
        btn.classList.toggle("selected");
      });
      container.appendChild(btn);
    });
  }

  function renderNotePresets() {
    notePresets.innerHTML = "";
    NOTE_PRESETS.forEach((preset) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip chip-preset";
      btn.textContent = "+ " + preset;
      btn.addEventListener("click", () => {
        const current = specialNotes.value.trim();
        if (current.includes(preset)) return;
        specialNotes.value = current ? `${current}، ${preset}` : preset;
      });
      notePresets.appendChild(btn);
    });
  }

  // Custom Chip Adders
  document.querySelectorAll(".add-custom-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.kind;
      const adder = el(kind + "Adder");
      adder.classList.toggle("hidden");
      if (!adder.classList.contains("hidden")) {
        el(kind + "CustomInput").focus();
      }
    });
  });

  function setupCustomAdder(kind, selectedSet, container) {
    const input = el(kind + "CustomInput");
    const addBtn = el(kind + "CustomAddBtn");
    const submit = () => {
      const val = input.value.trim();
      if (!val) return;
      if (!customChips[kind]) customChips[kind] = [];
      if (!getAllChips(kind).includes(val)) {
        customChips[kind].push(val);
        saveCustomChips();
      }
      selectedSet.add(val);
      renderSelectableChips(container, kind, selectedSet);
      input.value = "";
      el(kind + "Adder").classList.add("hidden");
      showToast("تمت الإضافة والاختيار");
    };
    addBtn.addEventListener("click", submit);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });
  }

  setupCustomAdder("imaging", selectedImaging, imagingChips);
  setupCustomAdder("consults", selectedConsults, consultChips);

  // Voice Dictation (Web Speech API)
  function setupMicButtons() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    document.querySelectorAll(".mic-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!SpeechRec) {
          showToast("الإملاء الصوتي غير مدعوم في هذا المتصفح — استخدم مايك الكيبورد");
          return;
        }
        const target = el(btn.dataset.target);
        if (recognition && activeMicBtn === btn) {
          recognition.stop();
          return;
        }
        if (recognition) recognition.stop();

        recognition = new SpeechRec();
        recognition.lang = "ar-EG";
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        activeMicBtn = btn;
        btn.classList.add("listening");
        showToast("تكلّم الآن...");

        recognition.onresult = (event) => {
          const transcript = event.results[0][0].transcript.trim();
          if (transcript) {
            const existing = target.value.trim();
            target.value = existing ? `${existing} ${transcript}` : transcript;
          }
        };
        recognition.onerror = () => {
          showToast("تعذّر التقاط الصوت، جرّب مايك الكيبورد");
        };
        recognition.onend = () => {
          btn.classList.remove("listening");
          activeMicBtn = null;
          recognition = null;
        };
        try {
          recognition.start();
        } catch {
          btn.classList.remove("listening");
        }
      });
    });
  }

  // Reset Form
  function resetForm() {
    editingId = null;
    editBanner.classList.add("hidden");
    saveBtnLabel.textContent = "حفظ المريض";
    patientName.value = "";
    patientAge.value = "";
    fractureComment.value = "";
    specialNotes.value = "";
    urgentToggle.checked = false;
    builderState = { side: new Set(), type: new Set(), site: new Set(), desc: new Set() };
    selectedImaging = new Set(["X-ray AP/Lat"]);
    selectedConsults = new Set();
    renderBuilderChips();
    renderSelectableChips(imagingChips, "imaging", selectedImaging);
    renderSelectableChips(consultChips, "consults", selectedConsults);
  }

  cancelEditBtn.addEventListener("click", () => {
    resetForm();
    showToast("تم إلغاء التعديل");
  });

  // Save Patient
  function handleSavePatient() {
    const name = patientName.value.trim();
    if (!name) {
      patientName.focus();
      showToast("من فضلك اكتب اسم المريض");
      return;
    }

    const age = patientAge.value.trim();
    const fracture = fractureComment.value.trim();
    const notes = specialNotes.value.trim();
    const urgent = urgentToggle.checked;

    if (editingId) {
      const existing = patients.find((p) => p.id === editingId);
      if (existing) {
        const oldImgDone = new Map((existing.imaging || []).map((i) => [i.name, i.done]));
        const oldConDone = new Map((existing.consults || []).map((c) => [c.name, c.done]));
        existing.name = name;
        existing.age = age;
        existing.fracture = fracture;
        existing.imaging = [...selectedImaging].map((n) => ({ name: n, done: !!oldImgDone.get(n) }));
        existing.consults = [...selectedConsults].map((n) => ({ name: n, done: !!oldConDone.get(n) }));
        existing.notes = notes;
        existing.urgent = urgent;
        savePatients();
        resetForm();
        showToast("تم تحديث بيانات المريض ✓");
        switchView("listView");
      }
      return;
    }

    const newPatient = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      age,
      fracture,
      imaging: [...selectedImaging].map((n) => ({ name: n, done: false })),
      consults: [...selectedConsults].map((n) => ({ name: n, done: false })),
      notes,
      urgent,
      createdAt: new Date().toISOString()
    };

    patients.unshift(newPatient);
    savePatients();
    resetForm();
    patientName.focus();
    showToast(`تم حفظ "${name}" ✓`);
  }

  savePatientBtn.addEventListener("click", handleSavePatient);
  el("patientForm").addEventListener("submit", (e) => {
    e.preventDefault();
    handleSavePatient();
  });

  // Counts & Filters
  function hasPendingItems(p) {
    const imgPending = (p.imaging || []).some((i) => !i.done);
    const conPending = (p.consults || []).some((c) => !c.done);
    return imgPending || conPending;
  }

  function updateCounts() {
    const total = patients.length;
    const urgentCount = patients.filter((p) => p.urgent).length;
    const pendingCount = patients.filter(hasPendingItems).length;
    patientCountBadge.textContent = total;
    countAll.textContent = total;
    countUrgent.textContent = urgentCount;
    countPending.textContent = pendingCount;
  }

  document.querySelectorAll(".pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      activeFilter = pill.dataset.filter;
      renderList();
    });
  });

  searchInput.addEventListener("input", renderList);

  function getFilteredPatients() {
    const q = searchInput.value.trim().toLowerCase();
    return patients
      .filter((p) => {
        if (activeFilter === "urgent" && !p.urgent) return false;
        if (activeFilter === "pending" && !hasPendingItems(p)) return false;
        if (!q) return true;
        const haystack = [
          p.name,
          p.age,
          p.fracture,
          p.notes,
          ...(p.imaging || []).map((i) => i.name),
          ...(p.consults || []).map((c) => c.name)
        ].join(" ").toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent));
  }

  // Render List
  function renderList() {
    const filtered = getFilteredPatients();
    printMeta.textContent = `${formatDateHeader()} — عدد الحالات: ${filtered.length}`;
    patientList.innerHTML = "";
    emptyState.classList.toggle("hidden", filtered.length > 0);

    filtered.forEach((p, idx) => {
      const card = document.createElement("article");
      card.className = "p-card" + (p.urgent ? " urgent" : "");

      const imagingHtml = (p.imaging || []).length
        ? `<div class="p-section">
             <div class="p-section-label">الأشعات المطلوبة (اضغط لتحديد التم):</div>
             <div class="check-chips" dir="auto">
               ${p.imaging.map((i, ii) =>
                 `<button type="button" class="check-chip${i.done ? " done" : ""}" data-action="toggle-img" data-id="${p.id}" data-idx="${ii}">
                   ${i.done ? "✓" : "○"} ${escapeHtml(i.name)}
                 </button>`
               ).join("")}
             </div>
           </div>`
        : "";

      const consultsHtml = (p.consults || []).length
        ? `<div class="p-section">
             <div class="p-section-label">العروض المطلوبة (اضغط لتحديد التم):</div>
             <div class="check-chips">
               ${p.consults.map((c, ci) =>
                 `<button type="button" class="check-chip${c.done ? " done" : ""}" data-action="toggle-con" data-id="${p.id}" data-idx="${ci}">
                   ${c.done ? "✓" : "○"} ${escapeHtml(c.name)}
                 </button>`
               ).join("")}
             </div>
           </div>`
        : "";

      const fractureHtml = p.fracture
        ? `<div class="p-fracture">${escapeHtml(p.fracture)}</div>`
        : "";

      const notesHtml = p.notes
        ? `<div class="p-notes"><strong>ملاحظات:</strong> ${escapeHtml(p.notes)}</div>`
        : "";

      card.innerHTML = `
        <div class="p-head">
          <div class="p-title">
            <span class="p-num">#${idx + 1}</span>
            <span class="p-name">${escapeHtml(p.name)}</span>
            ${p.age ? `<span class="p-age">(${escapeHtml(p.age)} سنة)</span>` : ""}
            ${p.urgent ? `<span class="urgent-tag">عاجل</span>` : ""}
          </div>
          <span class="p-time">${formatTime(p.createdAt)}</span>
        </div>
        ${fractureHtml}
        ${imagingHtml}
        ${consultsHtml}
        ${notesHtml}
        <div class="p-actions">
          <button type="button" class="text-btn wa-link" data-action="wa-one" data-id="${p.id}">واتساب</button>
          <button type="button" class="text-btn" data-action="copy-one" data-id="${p.id}">نسخ</button>
          <button type="button" class="text-btn" data-action="edit" data-id="${p.id}">تعديل</button>
          <button type="button" class="text-btn danger" data-action="delete" data-id="${p.id}">حذف</button>
        </div>
      `;
      patientList.appendChild(card);
    });
  }

  patientList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const patient = patients.find((p) => p.id === id);
    if (!patient) return;

    if (action === "toggle-img") {
      const idx = Number(btn.dataset.idx);
      patient.imaging[idx].done = !patient.imaging[idx].done;
      savePatients();
      renderList();
    } else if (action === "toggle-con") {
      const idx = Number(btn.dataset.idx);
      patient.consults[idx].done = !patient.consults[idx].done;
      savePatients();
      renderList();
    } else if (action === "wa-one") {
      openWhatsApp(formatPatientBlock(patient, 1));
    } else if (action === "copy-one") {
      copyText(formatPatientBlock(patient, 1), "تم نسخ بيانات الحالة ✓");
    } else if (action === "edit") {
      startEdit(patient);
    } else if (action === "delete") {
      if (confirm(`هل أنت متأكد من حذف حالة "${patient.name}"؟`)) {
        patients = patients.filter((p) => p.id !== id);
        savePatients();
        renderList();
        showToast("تم الحذف");
      }
    }
  });

  function startEdit(p) {
    editingId = p.id;
    editPatientName.textContent = p.name;
    editBanner.classList.remove("hidden");
    saveBtnLabel.textContent = "حفظ التعديلات";
    patientName.value = p.name || "";
    patientAge.value = p.age || "";
    fractureComment.value = p.fracture || "";
    specialNotes.value = p.notes || "";
    urgentToggle.checked = !!p.urgent;
    builderState = { side: new Set(), type: new Set(), site: new Set(), desc: new Set() };
    selectedImaging = new Set((p.imaging || []).map((i) => i.name));
    selectedConsults = new Set((p.consults || []).map((c) => c.name));
    renderBuilderChips();
    renderSelectableChips(imagingChips, "imaging", selectedImaging);
    renderSelectableChips(consultChips, "consults", selectedConsults);
    switchView("addView");
  }

  // Formatting & Export
  function formatPatientBlock(p, num) {
    const lines = [];
    const urgentPrefix = p.urgent ? "🚨 *[عاجل]* " : "";
    const ageText = p.age ? ` — ${p.age} سنة` : "";
    lines.push(`${urgentPrefix}*${num}) ${p.name}*${ageText}`);
    if (p.fracture) lines.push(`🦴 *الكسر:* ${p.fracture}`);
    if ((p.imaging || []).length) {
      const list = p.imaging.map((i) => (i.done ? `${i.name} ✅` : `${i.name} ⏳`)).join("، ");
      lines.push(`🩻 *الأشعات:* ${list}`);
    }
    if ((p.consults || []).length) {
      const list = p.consults.map((c) => (c.done ? `${c.name} ✅` : `${c.name} ⏳`)).join("، ");
      lines.push(`🩺 *العروض:* ${list}`);
    }
    if (p.notes) lines.push(`📝 *ملاحظات:* ${p.notes}`);
    return lines.join("\n");
  }

  function buildShiftReport(list) {
    const urgentCount = list.filter((p) => p.urgent).length;
    const pendingCount = list.filter(hasPendingItems).length;
    const header = [
      `📋 *تسليم استقبال العظام*`,
      `📅 ${formatDateHeader()}`,
      `👥 الإجمالي: *${list.length}* | 🚨 عاجل: *${urgentCount}* | ⏳ معلّق: *${pendingCount}*`,
      "────────────────"
    ].join("\n");
    const body = list.map((p, idx) => formatPatientBlock(p, idx + 1)).join("\n\n");
    return `${header}\n\n${body}`;
  }

  function openWhatsApp(text) {
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(successMsg);
    }
  }

  el("sendWhatsAppBtn").addEventListener("click", () => {
    const list = getFilteredPatients();
    if (!list.length) {
      showToast("لا توجد حالات للإرسال");
      return;
    }
    openWhatsApp(buildShiftReport(list));
  });

  el("copyWhatsAppBtn").addEventListener("click", () => {
    const list = getFilteredPatients();
    if (!list.length) {
      showToast("لا توجد حالات للنسخ");
      return;
    }
    copyText(buildShiftReport(list), "تم نسخ التقرير جاهز للواتساب ✓");
  });

  el("exportCsvBtn").addEventListener("click", () => {
    if (!patients.length) {
      showToast("لا توجد حالات للتصدير");
      return;
    }
    const headers = ["#", "الحالة", "الاسم", "السن", "الكسر", "الأشعات المطلوبة", "العروض المطلوبة", "ملاحظات خاصة", "وقت التسجيل"];
    const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = patients.map((p, i) => [
      i + 1,
      p.urgent ? "عاجل" : "عادي",
      p.name,
      p.age,
      p.fracture,
      (p.imaging || []).map((x) => (x.done ? `${x.name} (تم)` : x.name)).join(" | "),
      (p.consults || []).map((x) => (x.done ? `${x.name} (تم)` : x.name)).join(" | "),
      p.notes,
      formatTime(p.createdAt)
    ].map(csvEscape).join(","));

    const csv = "\uFEFF" + [headers.map(csvEscape).join(","), ...rows].join("\r\n");
    downloadFile(csv, `ortho-reception-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv;charset=utf-8;");
    showToast("تم تنزيل ملف Excel (CSV) ✓");
  });

  el("printBtn").addEventListener("click", () => {
    if (!patients.length) {
      showToast("لا توجد حالات للطباعة");
      return;
    }
    window.print();
  });

  el("exportJsonBtn").addEventListener("click", () => {
    const payload = JSON.stringify({ patients, customChips }, null, 2);
    downloadFile(payload, `ortho-reception-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json");
    showToast("تم حفظ النسخة الاحتياطية ✓");
  });

  el("importJsonInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.patients)) {
          patients = parsed.patients;
          if (parsed.customChips) {
            customChips = parsed.customChips;
            saveCustomChips();
          }
          savePatients();
          renderSelectableChips(imagingChips, "imaging", selectedImaging);
          renderSelectableChips(consultChips, "consults", selectedConsults);
          renderList();
          showToast(`تم استيراد ${patients.length} حالة ✓`);
        } else {
          showToast("صيغة الملف غير صحيحة");
        }
      } catch {
        showToast("تعذّر قراءة الملف");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });

  el("clearAllBtn").addEventListener("click", () => {
    if (!patients.length) return;
    if (confirm("هل تريد مسح جميع حالات اليوم وبدء شيفت جديد؟\n(يفضّل نسخ التقرير للواتساب أو حفظ نسخة احتياطية أولاً)")) {
      patients = [];
      savePatients();
      renderList();
      showToast("تم مسح القائمة — شيفت جديد موفق!");
    }
  });

  function downloadFile(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // Register Service Worker
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  // Init
  applyTheme(localStorage.getItem(THEME_KEY) || "light");
  shiftSubtitle.textContent = formatDateHeader();
  renderBuilderChips();
  renderSelectableChips(imagingChips, "imaging", selectedImaging);
  renderSelectableChips(consultChips, "consults", selectedConsults);
  renderNotePresets();
  setupMicButtons();
  updateCounts();
})();
