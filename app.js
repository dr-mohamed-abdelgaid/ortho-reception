(() => {
  "use strict";

  const STORAGE_KEY = "ortho_reception_patients_v1";
  const CUSTOM_KEY = "ortho_reception_custom_chips_v1";
  const MEDS_KEY = "ortho_reception_meds_v1";
  const THEME_KEY = "ortho_reception_theme_v1";
  const DELETED_KEY = "ortho_reception_deleted_v1";
  const UPLOADED_IMGS_KEY = "ortho_reception_uploaded_imgs_v1";
  const SETTINGS_TS_KEY = "ortho_reception_settings_ts_v1";
  const ACTIVE_TEAM_KEY = "ortho_reception_active_team_v1";
  const LAST_UID_KEY = "ortho_reception_last_uid_v1";
  const IMAGE_DB_NAME = "ortho_reception_images_v1";
  const IMAGE_STORE_NAME = "images";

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
    "Pelvis / Chest X-ray"
  ];

  const DEFAULT_LABS = [
    "Virology",
    "CBC",
    "KFT",
    "LFT",
    "PT",
    "PTT",
    "INR"
  ];

  const DEFAULT_MEDS = [
    "سيفازولين",
    "يونكتام",
    "امبيزيم",
    "كليكسان 40",
    "ديكلاك 75",
    "ماكسيليز",
    "كاتافلام"
  ];

  const ROUND_DAYS = [
    { key: "Wed", label: "الأربعاء" },
    { key: "Thu", label: "الخميس" },
    { key: "Fri", label: "الجمعة" },
    { key: "Sat", label: "السبت" },
    { key: "SunAM", label: "الأحد ص" }
  ];

  const POSTOP_CHECKS = [
    { key: "vitals", label: "Vitals مستقرة" },
    { key: "nv", label: "NV سليم" },
    { key: "wound", label: "الجرح نظيف" },
    { key: "xray", label: "Post-op X-ray" },
    { key: "pain", label: "تحكم بالألم" }
  ];

  const POSTOP_ROUND_DAYS = [
    { key: "D1", label: "اليوم 1" },
    { key: "D2", label: "اليوم 2" },
    { key: "D3", label: "اليوم 3" },
    { key: "D4", label: "اليوم 4" },
    { key: "PreDC", label: "قبل الخروج" }
  ];

  const ROUND_PRESETS = [
    "Stable",
    "Pain controlled",
    "Swelling improved",
    "NV intact",
    "Wound clean",
    "Needs blood",
    "NPO",
    "Ready for OR"
  ];

  const VIRUS_OPTIONS = ["HCV", "HBV", "HIV"];

  const MEDICAL_HISTORY_CHIPS = [
    "DM",
    "HTN",
    "IHD",
    "Asthma / COPD",
    "CKD",
    "CLD",
    "Anticoagulant"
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
  let pendingDeleted = loadJson(DELETED_KEY, {}); // { id: isoTimestamp }
  let uploadedImageIds = new Set(loadJson(UPLOADED_IMGS_KEY, []));
  let customChips = loadJson(CUSTOM_KEY, { imaging: [], consults: [] });
  let medsList = loadJson(MEDS_KEY, null);
  if (!Array.isArray(medsList)) {
    medsList = [...DEFAULT_MEDS];
  }
  let manageMedsDelete = false;
  let sbClient = null;
  let sbUser = null;
  let activeTeam = loadJson(ACTIVE_TEAM_KEY, null); // { id, name, code } | null
  let syncInProgress = false;
  let syncTimer = null;
  let lastSyncIso = "";
  let editingId = null;
  let activeFilter = "all";
  let builderState = { side: new Set(), type: new Set(), site: new Set(), desc: new Set() };
  let selectedImaging = new Set(["X-ray AP/Lat"]);
  let selectedConsults = new Set();
  let consultRepliesDraft = new Map(); // name -> reply string
  let openConsultReplyKey = null; // `${patientId}|${consultIdx}`
  let openRoundEditor = null; // { patientId, store: "roundChecks"|"postOpRoundNotes", dayKey }
  let selectedLabs = new Set();
  let selectedViruses = new Set();
  let selectedMeds = new Set();
  let selectedPlan = ""; // "" | "Emergency OR" | "Sunday List" | "Post-Op Ward"
  let selectedPaperworkType = ""; // "" | "قرار وزاري" | "تأمين صحي" | "نقدي / أخرى"
  let selectedPaperworkDone = false;
  let draftImages = []; // [{ id, dataUrl }]
  let removedImageIds = new Set();
  let lightboxState = { dataUrl: "", filename: "xray.jpg", text: "" };
  let recognition = null;
  let activeMicBtn = null;

  // DOM refs
  const el = (id) => document.getElementById(id);
  const shiftSubtitle = el("shiftSubtitle");
  const patientCountBadge = el("patientCountBadge");
  const themeToggle = el("themeToggle");
  const themeIconMoon = el("themeIconMoon");
  const themeIconSun = el("themeIconSun");
  const syncOpenBtn = el("syncOpenBtn");
  const syncDot = el("syncDot");
  const syncBtnLabel = el("syncBtnLabel");
  const syncModal = el("syncModal");
  const syncModalClose = el("syncModalClose");
  const syncLoggedOutView = el("syncLoggedOutView");
  const syncLoggedInView = el("syncLoggedInView");
  const authEmail = el("authEmail");
  const authPassword = el("authPassword");
  const authMessage = el("authMessage");
  const authSignInBtn = el("authSignInBtn");
  const authSignUpBtn = el("authSignUpBtn");
  const syncUserEmail = el("syncUserEmail");
  const syncStateText = el("syncStateText");
  const syncLastTime = el("syncLastTime");
  const syncNowBtn = el("syncNowBtn");
  const authSignOutBtn = el("authSignOutBtn");
  const teamInactiveView = el("teamInactiveView");
  const teamActiveView = el("teamActiveView");
  const teamCodeInput = el("teamCodeInput");
  const teamJoinBtn = el("teamJoinBtn");
  const teamCreateBtn = el("teamCreateBtn");
  const teamNameDisplay = el("teamNameDisplay");
  const teamCodeDisplay = el("teamCodeDisplay");
  const teamCopyCodeBtn = el("teamCopyCodeBtn");
  const teamLeaveBtn = el("teamLeaveBtn");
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
  const consultRepliesContainer = el("consultRepliesContainer");
  const legacyConsultReplyWrap = el("legacyConsultReplyWrap");
  const consultReply = el("consultReply");
  const labChips = el("labChips");
  const patientHgb = el("patientHgb");
  const patientInr = el("patientInr");
  const virusChips = el("virusChips");
  const medicalHistoryChips = el("medicalHistoryChips");
  const medicalHistory = el("medicalHistory");
  const surgicalHistory = el("surgicalHistory");
  const medChips = el("medChips");
  const toggleAddMedBtn = el("toggleAddMedBtn");
  const toggleDeleteMedsBtn = el("toggleDeleteMedsBtn");
  const medAdder = el("medAdder");
  const medCustomInput = el("medCustomInput");
  const medCustomAddBtn = el("medCustomAddBtn");
  const photoCameraInput = el("photoCameraInput");
  const photoGalleryInput = el("photoGalleryInput");
  const draftPhotosGrid = el("draftPhotosGrid");
  const draftPhotosCount = el("draftPhotosCount");
  const lightbox = el("lightbox");
  const lightboxBody = el("lightboxBody");
  const lightboxImg = el("lightboxImg");
  const lightboxTitle = el("lightboxTitle");
  const lightboxClose = el("lightboxClose");
  const lightboxShareBtn = el("lightboxShareBtn");
  const lightboxDownloadBtn = el("lightboxDownloadBtn");
  const zoomOutBtn = el("zoomOutBtn");
  const zoomInBtn = el("zoomInBtn");
  const zoomResetBtn = el("zoomResetBtn");
  const notePresets = el("notePresets");
  const specialNotes = el("specialNotes");
  const urgentToggle = el("urgentToggle");
  const savePatientBtn = el("savePatientBtn");
  const saveBtnLabel = el("saveBtnLabel");

  const searchInput = el("searchInput");
  const searchClearBtn = el("searchClearBtn");
  const patientList = el("patientList");
  const emptyState = el("emptyState");
  const printMeta = el("printMeta");
  const countAll = el("countAll");
  const countEmergency = el("countEmergency");
  const countPostOp = el("countPostOp");
  const countSunday = el("countSunday");
  const countPostponed = el("countPostponed");
  const countDischarged = el("countDischarged");
  const countUrgent = el("countUrgent");
  const countPaperwork = el("countPaperwork");
  const countVirus = el("countVirus");
  const countPending = el("countPending");
  const paperworkDoneBtn = el("paperworkDoneBtn");
  const toast = el("toast");

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function savePatients(opts = {}) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(patients));
    updateCounts();
    if (!opts.skipSync) scheduleSync();
  }

  function savePendingDeleted() {
    localStorage.setItem(DELETED_KEY, JSON.stringify(pendingDeleted));
  }

  function saveUploadedImageIds() {
    localStorage.setItem(UPLOADED_IMGS_KEY, JSON.stringify([...uploadedImageIds]));
  }

  function touchPatient(p) {
    p.updatedAt = new Date().toISOString();
    if (sbUser?.email) p.updatedBy = sbUser.email.split("@")[0];
  }

  function saveCustomChips(opts = {}) {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(customChips));
    if (!opts.skipSync) {
      localStorage.setItem(SETTINGS_TS_KEY, new Date().toISOString());
      scheduleSync();
    }
  }

  function saveMedsList(opts = {}) {
    localStorage.setItem(MEDS_KEY, JSON.stringify(medsList));
    if (!opts.skipSync) {
      localStorage.setItem(SETTINGS_TS_KEY, new Date().toISOString());
      scheduleSync();
    }
  }

  // IndexedDB helpers for X-ray photos (avoids 5MB localStorage limit)
  function openImageDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("no idb"));
      const req = indexedDB.open(IMAGE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IMAGE_STORE_NAME)) {
          db.createObjectStore(IMAGE_STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPutImage(id, dataUrl) {
    const db = await openImageDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
      tx.objectStore(IMAGE_STORE_NAME).put({ id, dataUrl });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function idbGetImage(id) {
    try {
      const db = await openImageDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IMAGE_STORE_NAME, "readonly");
        const req = tx.objectStore(IMAGE_STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result?.dataUrl || null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async function idbDeleteImage(id) {
    try {
      const db = await openImageDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
        tx.objectStore(IMAGE_STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {}
  }

  async function idbClearImages() {
    try {
      const db = await openImageDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IMAGE_STORE_NAME, "readwrite");
        tx.objectStore(IMAGE_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {}
  }

  function compressImage(file, maxDim = 1400, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function renderDraftPhotos() {
    draftPhotosGrid.innerHTML = "";
    draftPhotosCount.textContent = draftImages.length ? `(${draftImages.length})` : "";
    draftImages.forEach((imgObj, idx) => {
      const wrap = document.createElement("div");
      wrap.className = "photo-thumb";
      const img = document.createElement("img");
      img.src = imgObj.dataUrl;
      img.alt = `صورة أشعة ${idx + 1}`;
      img.addEventListener("click", () => {
        openLightbox(imgObj.dataUrl, `صورة أشعة #${idx + 1}`, `xray-${idx + 1}.jpg`, "");
      });
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "photo-remove";
      rm.textContent = "×";
      rm.setAttribute("aria-label", "حذف الصورة");
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        const [removed] = draftImages.splice(idx, 1);
        if (removed && removed.persisted) removedImageIds.add(removed.id);
        renderDraftPhotos();
      });
      wrap.appendChild(img);
      wrap.appendChild(rm);
      draftPhotosGrid.appendChild(wrap);
    });
  }

  async function handlePhotoFiles(fileList) {
    const files = [...(fileList || [])];
    if (!files.length) return;
    showToast("جاري تجهيز وحفظ الصورة...");
    for (const file of files) {
      try {
        const dataUrl = await compressImage(file);
        const id = "img_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        draftImages.push({ id, dataUrl, persisted: false });
      } catch {
        showToast("تعذّر قراءة إحدى الصور");
      }
    }
    renderDraftPhotos();
    showToast(`تمت إضافة ${files.length} صورة ✓`);
  }

  photoCameraInput.addEventListener("change", (e) => {
    handlePhotoFiles(e.target.files);
    e.target.value = "";
  });

  photoGalleryInput.addEventListener("change", (e) => {
    handlePhotoFiles(e.target.files);
    e.target.value = "";
  });

  // Lightbox with Zoom & Pan (buttons, wheel, double-tap, pinch, drag)
  let zoomScale = 1;
  let panX = 0;
  let panY = 0;
  let dragStart = null;
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let lastTapTs = 0;

  function applyLightboxTransform() {
    if (zoomScale <= 1) {
      zoomScale = 1;
      panX = 0;
      panY = 0;
    }
    lightboxImg.style.transform = `translate(${panX}px, ${panY}px) scale(${zoomScale})`;
    zoomResetBtn.textContent = `${Math.round(zoomScale * 100)}%`;
  }

  function setLightboxZoom(nextScale) {
    zoomScale = Math.min(4, Math.max(1, Number(nextScale.toFixed(2))));
    if (zoomScale === 1) {
      panX = 0;
      panY = 0;
    }
    applyLightboxTransform();
  }

  zoomInBtn.addEventListener("click", () => setLightboxZoom(zoomScale + 0.5));
  zoomOutBtn.addEventListener("click", () => setLightboxZoom(zoomScale - 0.5));
  zoomResetBtn.addEventListener("click", () => setLightboxZoom(1));

  lightboxBody.addEventListener("wheel", (e) => {
    if (lightbox.classList.contains("hidden")) return;
    e.preventDefault();
    setLightboxZoom(zoomScale + (e.deltaY < 0 ? 0.25 : -0.25));
  }, { passive: false });

  lightboxBody.addEventListener("dblclick", () => {
    setLightboxZoom(zoomScale > 1.2 ? 1 : 2.5);
  });

  lightboxBody.addEventListener("touchstart", (e) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDist = Math.hypot(dx, dy);
      pinchStartScale = zoomScale;
      dragStart = null;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapTs < 280) {
        setLightboxZoom(zoomScale > 1.2 ? 1 : 2.5);
        lastTapTs = 0;
        return;
      }
      lastTapTs = now;
      if (zoomScale > 1) {
        dragStart = { x: e.touches[0].clientX - panX, y: e.touches[0].clientY - panY };
      }
    }
  }, { passive: true });

  lightboxBody.addEventListener("touchmove", (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      setLightboxZoom(pinchStartScale * (dist / pinchStartDist));
    } else if (e.touches.length === 1 && dragStart && zoomScale > 1) {
      panX = e.touches[0].clientX - dragStart.x;
      panY = e.touches[0].clientY - dragStart.y;
      applyLightboxTransform();
    }
  }, { passive: true });

  lightboxBody.addEventListener("touchend", () => {
    dragStart = null;
    pinchStartDist = 0;
  });

  lightboxBody.addEventListener("mousedown", (e) => {
    if (zoomScale <= 1) return;
    dragStart = { x: e.clientX - panX, y: e.clientY - panY };
  });

  window.addEventListener("mousemove", (e) => {
    if (!dragStart || lightbox.classList.contains("hidden")) return;
    panX = e.clientX - dragStart.x;
    panY = e.clientY - dragStart.y;
    applyLightboxTransform();
  });

  window.addEventListener("mouseup", () => {
    dragStart = null;
  });

  function openLightbox(dataUrl, title, filename, shareText) {
    lightboxState = { dataUrl, filename: filename || "xray.jpg", text: shareText || "" };
    setLightboxZoom(1);
    lightboxImg.src = dataUrl;
    lightboxTitle.textContent = title || "صورة الأشعة";
    lightboxDownloadBtn.href = dataUrl;
    lightboxDownloadBtn.download = lightboxState.filename;
    lightbox.classList.remove("hidden");
  }

  function closeLightbox() {
    lightbox.classList.add("hidden");
    lightboxImg.src = "";
    setLightboxZoom(1);
  }

  lightboxClose.addEventListener("click", closeLightbox);
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  async function dataUrlToFile(dataUrl, filename) {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], filename, { type: blob.type || "image/jpeg" });
  }

  lightboxShareBtn.addEventListener("click", async () => {
    try {
      const file = await dataUrlToFile(lightboxState.dataUrl, lightboxState.filename);
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          text: lightboxState.text || undefined
        });
        return;
      }
    } catch (err) {
      if (err && err.name === "AbortError") return;
    }
    showToast("نزّل الصورة وأرسلها من واتساب مباشرة");
  });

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

  function formatDateEnglish(date = new Date()) {
    return date.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "2-digit",
      month: "short",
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

  function normalizeRoundEntry(val) {
    if (val === true) return { done: true, note: "", hgb: "", inr: "", by: "", at: "" };
    if (val && typeof val === "object") {
      return {
        done: !!val.done,
        note: String(val.note || ""),
        hgb: String(val.hgb || ""),
        inr: String(val.inr || ""),
        by: String(val.by || ""),
        at: String(val.at || "")
      };
    }
    return { done: false, note: "", hgb: "", inr: "", by: "", at: "" };
  }

  function renderConsultRepliesForm() {
    consultRepliesContainer.innerHTML = "";
    [...selectedConsults].forEach((name) => {
      const row = document.createElement("div");
      row.className = "consult-reply-row";
      const lbl = document.createElement("label");
      lbl.textContent = `رد عرض: ${name}`;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.placeholder = "مثال: pulse intact / fit for OR...";
      inp.value = consultRepliesDraft.get(name) || "";
      inp.addEventListener("input", () => {
        consultRepliesDraft.set(name, inp.value);
      });
      row.appendChild(lbl);
      row.appendChild(inp);
      consultRepliesContainer.appendChild(row);
    });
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
        if (kind === "consults") renderConsultRepliesForm();
      });
      container.appendChild(btn);
    });
  }

  function renderSimpleMultiChips(container, items, selectedSet) {
    container.innerHTML = "";
    items.forEach((label) => {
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

  function renderMedChips() {
    medChips.innerHTML = "";
    toggleDeleteMedsBtn.classList.toggle("active-danger", manageMedsDelete);
    toggleDeleteMedsBtn.textContent = manageMedsDelete ? "إنهاء الحذف" : "حذف دواء";
    medsList.forEach((label) => {
      const btn = document.createElement("button");
      btn.type = "button";
      if (manageMedsDelete) {
        btn.className = "chip manage-delete";
        btn.textContent = `× ${label}`;
        btn.addEventListener("click", () => {
          medsList = medsList.filter((m) => m !== label);
          selectedMeds.delete(label);
          saveMedsList();
          renderMedChips();
          showToast(`تم حذف "${label}"`);
        });
      } else {
        btn.className = "chip" + (selectedMeds.has(label) ? " selected" : "");
        btn.textContent = label;
        btn.addEventListener("click", () => {
          if (selectedMeds.has(label)) selectedMeds.delete(label);
          else selectedMeds.add(label);
          btn.classList.toggle("selected");
        });
      }
      medChips.appendChild(btn);
    });
  }

  toggleAddMedBtn.addEventListener("click", () => {
    manageMedsDelete = false;
    medAdder.classList.toggle("hidden");
    renderMedChips();
    if (!medAdder.classList.contains("hidden")) {
      medCustomInput.focus();
    }
  });

  toggleDeleteMedsBtn.addEventListener("click", () => {
    manageMedsDelete = !manageMedsDelete;
    medAdder.classList.add("hidden");
    renderMedChips();
  });

  function submitCustomMed() {
    const val = medCustomInput.value.trim();
    if (!val) return;
    if (!medsList.includes(val)) {
      medsList.push(val);
      saveMedsList();
    }
    selectedMeds.add(val);
    medCustomInput.value = "";
    medAdder.classList.add("hidden");
    renderMedChips();
    showToast(`تمت إضافة "${val}" ✓`);
  }

  medCustomAddBtn.addEventListener("click", submitCustomMed);
  medCustomInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitCustomMed();
    }
  });

  function renderVirusChips() {
    virusChips.innerHTML = "";
    VIRUS_OPTIONS.forEach((v) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip virus-chip" + (selectedViruses.has(v) ? " selected" : "");
      btn.textContent = v;
      btn.addEventListener("click", () => {
        if (selectedViruses.has(v)) selectedViruses.delete(v);
        else selectedViruses.add(v);
        btn.classList.toggle("selected");
      });
      virusChips.appendChild(btn);
    });
  }

  function renderMedicalHistoryChips() {
    medicalHistoryChips.innerHTML = "";
    MEDICAL_HISTORY_CHIPS.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip chip-preset";
      btn.textContent = "+ " + item;
      btn.addEventListener("click", () => {
        const cur = medicalHistory.value.trim();
        if (cur.includes(item)) return;
        medicalHistory.value = cur ? `${cur}, ${item}` : item;
      });
      medicalHistoryChips.appendChild(btn);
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

  // Case Plan Toggle Buttons
  function renderPlanButtons() {
    document.querySelectorAll("[data-plan]").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.plan === selectedPlan);
    });
  }

  document.querySelectorAll("[data-plan]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const plan = btn.dataset.plan;
      selectedPlan = selectedPlan === plan ? "" : plan;
      renderPlanButtons();
    });
  });

  // Pre-Op Paperwork Controls
  function paperworkLabelEn(type) {
    if (type === "قرار وزاري") return "Ministerial Decree";
    if (type === "تأمين صحي") return "Health Insurance";
    if (type === "نقدي / أخرى") return "Cash / Other";
    return type;
  }

  function renderPaperworkControls() {
    document.querySelectorAll("[data-pw]").forEach((btn) => {
      btn.classList.toggle("selected", btn.dataset.pw === selectedPaperworkType);
    });
    paperworkDoneBtn.classList.toggle("done", selectedPaperworkDone);
    paperworkDoneBtn.textContent = selectedPaperworkDone ? "✓ الورق جاهز" : "○ الورق ناقص";
  }

  document.querySelectorAll("[data-pw]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pw = btn.dataset.pw;
      selectedPaperworkType = selectedPaperworkType === pw ? "" : pw;
      if (!selectedPaperworkType) selectedPaperworkDone = false;
      renderPaperworkControls();
    });
  });

  paperworkDoneBtn.addEventListener("click", () => {
    selectedPaperworkDone = !selectedPaperworkDone;
    renderPaperworkControls();
  });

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
      if (kind === "consults") renderConsultRepliesForm();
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
    patientHgb.value = "";
    patientInr.value = "";
    medicalHistory.value = "";
    surgicalHistory.value = "";
    consultReply.value = "";
    legacyConsultReplyWrap.classList.add("hidden");
    fractureComment.value = "";
    specialNotes.value = "";
    urgentToggle.checked = false;
    builderState = { side: new Set(), type: new Set(), site: new Set(), desc: new Set() };
    selectedImaging = new Set(["X-ray AP/Lat"]);
    selectedConsults = new Set();
    consultRepliesDraft = new Map();
    selectedLabs = new Set();
    selectedViruses = new Set();
    selectedMeds = new Set();
    manageMedsDelete = false;
    selectedPlan = "";
    selectedPaperworkType = "";
    selectedPaperworkDone = false;
    draftImages = [];
    removedImageIds = new Set();
    renderPlanButtons();
    renderPaperworkControls();
    renderDraftPhotos();
    renderBuilderChips();
    renderSelectableChips(imagingChips, "imaging", selectedImaging);
    renderSelectableChips(consultChips, "consults", selectedConsults);
    renderConsultRepliesForm();
    renderSimpleMultiChips(labChips, DEFAULT_LABS, selectedLabs);
    renderVirusChips();
    renderMedChips();
  }

  cancelEditBtn.addEventListener("click", () => {
    resetForm();
    showToast("تم إلغاء التعديل");
  });

  // Save Patient
  async function handleSavePatient() {
    const name = patientName.value.trim();
    if (!name) {
      patientName.focus();
      showToast("من فضلك اكتب اسم المريض");
      return;
    }

    const age = patientAge.value.trim();
    const hgb = patientHgb.value.trim();
    const inr = patientInr.value.trim();
    const medHx = medicalHistory.value.trim();
    const surgHx = surgicalHistory.value.trim();
    const reply = consultReply.value.trim();
    const fracture = fractureComment.value.trim();
    const notes = specialNotes.value.trim();
    const urgent = urgentToggle.checked;

    // Persist new draft photos into IndexedDB
    const savedImageIds = [];
    for (const imgObj of draftImages) {
      if (!imgObj.persisted) {
        try {
          await idbPutImage(imgObj.id, imgObj.dataUrl);
        } catch {
          showToast("تعذّر حفظ إحدى الصور محلياً");
          continue;
        }
      }
      savedImageIds.push(imgObj.id);
    }

    for (const oldId of removedImageIds) {
      await idbDeleteImage(oldId);
    }

    if (editingId) {
      const existing = patients.find((p) => p.id === editingId);
      if (existing) {
        const oldImgDone = new Map((existing.imaging || []).map((i) => [i.name, i.done]));
        const oldConDone = new Map((existing.consults || []).map((c) => [c.name, c.done]));
        const oldLabDone = new Map((existing.labs || []).map((l) => [l.name, l.done]));
        existing.name = name;
        existing.age = age;
        existing.hgb = hgb;
        existing.inr = inr;
        existing.fracture = fracture;
        existing.imaging = [...selectedImaging].map((n) => ({ name: n, done: !!oldImgDone.get(n) }));
        existing.consults = [...selectedConsults].map((n) => ({
          name: n,
          done: !!oldConDone.get(n),
          reply: (consultRepliesDraft.get(n) || "").trim()
        }));
        existing.consultReply = reply;
        existing.labs = [...selectedLabs].map((n) => ({ name: n, done: !!oldLabDone.get(n) }));
        existing.viruses = [...selectedViruses];
        existing.medicalHistory = medHx;
        existing.surgicalHistory = surgHx;
        existing.meds = [...selectedMeds];
        delete existing.antibiotics;
        existing.notes = notes;
        existing.urgent = urgent;
        existing.plan = selectedPlan;
        existing.paperworkType = selectedPaperworkType;
        existing.paperworkDone = selectedPaperworkDone;
        existing.roundChecks = existing.roundChecks || {};
        existing.postOpChecks = existing.postOpChecks || {};
        existing.postOpRoundNotes = existing.postOpRoundNotes || {};
        existing.imageIds = savedImageIds;
        touchPatient(existing);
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
      hgb,
      inr,
      fracture,
      imaging: [...selectedImaging].map((n) => ({ name: n, done: false })),
      consults: [...selectedConsults].map((n) => ({
        name: n,
        done: false,
        reply: (consultRepliesDraft.get(n) || "").trim()
      })),
      consultReply: reply,
      labs: [...selectedLabs].map((n) => ({ name: n, done: false })),
      viruses: [...selectedViruses],
      medicalHistory: medHx,
      surgicalHistory: surgHx,
      meds: [...selectedMeds],
      roundChecks: {},
      postOpChecks: {},
      postOpRoundNotes: {},
      postOpImageIds: [],
      discharged: false,
      dischargeType: "",
      dischargedAt: null,
      imageIds: savedImageIds,
      notes,
      urgent,
      plan: selectedPlan,
      paperworkType: selectedPaperworkType,
      paperworkDone: selectedPaperworkDone,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      updatedBy: sbUser?.email ? sbUser.email.split("@")[0] : ""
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
    const labPending = (p.labs || []).some((l) => !l.done);
    return imgPending || conPending || labPending;
  }

  function updateCounts() {
    const total = patients.length;
    const emergencyCount = patients.filter((p) => p.plan === "Emergency OR" && !p.discharged).length;
    const postOpCount = patients.filter((p) => p.plan === "Post-Op Ward" && !p.discharged).length;
    const sundayCount = patients.filter((p) => p.plan === "Sunday List" && !p.discharged).length;
    const postponedCount = patients.filter((p) => p.plan === "Postponed" && !p.discharged).length;
    const dischargedCount = patients.filter((p) => !!p.discharged).length;
    const paperworkPendingCount = patients.filter((p) => !p.discharged && (p.paperworkType ? !p.paperworkDone : (p.plan === "Sunday List" || p.plan === "Emergency OR" || p.plan === "Postponed"))).length;
    const virusCount = patients.filter((p) => (p.viruses || []).length > 0).length;
    const urgentCount = patients.filter((p) => p.urgent && !p.discharged).length;
    const pendingCount = patients.filter((p) => !p.discharged && hasPendingItems(p)).length;
    patientCountBadge.textContent = total;
    countAll.textContent = total;
    countEmergency.textContent = emergencyCount;
    countPostOp.textContent = postOpCount;
    countSunday.textContent = sundayCount;
    countPostponed.textContent = postponedCount;
    countDischarged.textContent = dischargedCount;
    countPaperwork.textContent = paperworkPendingCount;
    countVirus.textContent = virusCount;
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

  function normalizeSearchText(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .trim();
  }

  function getDayKey(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return "unknown";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function formatDayGroupLabel(dayKey) {
    if (dayKey === "unknown") return "تاريخ غير معروف";
    const [y, m, d] = dayKey.split("-").map(Number);
    const target = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((today - target) / 86400000);
    const formatted = target.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (diffDays === 0) return `اليوم — ${formatted}`;
    if (diffDays === 1) return `أمس — ${formatted}`;
    return formatted;
  }

  function formatFollowUpDate(dischargedIso, days = 14) {
    const d = dischargedIso ? new Date(dischargedIso) : null;
    if (!d || isNaN(d.getTime())) return "";
    d.setDate(d.getDate() + days);
    return d.toLocaleDateString("ar-EG", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }

  searchInput.addEventListener("input", () => {
    searchClearBtn.classList.toggle("hidden", !searchInput.value.trim());
    renderList();
  });

  searchClearBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchClearBtn.classList.add("hidden");
    renderList();
    searchInput.focus();
  });

  function getFilteredPatients() {
    const q = normalizeSearchText(searchInput.value);
    return patients
      .filter((p) => {
        if (activeFilter === "emergency" && (p.plan !== "Emergency OR" || p.discharged)) return false;
        if (activeFilter === "postop" && (p.plan !== "Post-Op Ward" || p.discharged)) return false;
        if (activeFilter === "sunday" && (p.plan !== "Sunday List" || p.discharged)) return false;
        if (activeFilter === "postponed" && (p.plan !== "Postponed" || p.discharged)) return false;
        if (activeFilter === "discharged" && !p.discharged) return false;
        if (activeFilter === "paperwork" && (p.discharged || (p.paperworkType ? p.paperworkDone : !(p.plan === "Sunday List" || p.plan === "Emergency OR" || p.plan === "Postponed")))) return false;
        if (activeFilter === "virus" && !(p.viruses || []).length) return false;
        if (activeFilter === "urgent" && (!p.urgent || p.discharged)) return false;
        if (activeFilter === "pending" && (p.discharged || !hasPendingItems(p))) return false;
        if (!q) return true;
        const haystack = normalizeSearchText([
          p.name,
          p.age,
          p.hgb || "",
          p.inr || "",
          p.fracture,
          p.plan || "",
          p.paperworkType || "",
          p.medicalHistory || "",
          p.surgicalHistory || "",
          ...(p.viruses || []),
          p.consultReply || "",
          p.notes,
          ...(p.imaging || []).map((i) => i.name),
          ...(p.consults || []).map((c) => `${c.name} ${c.reply || ""}`),
          ...(p.labs || []).map((l) => l.name),
          ...(p.meds || p.antibiotics || []),
          formatDayGroupLabel(getDayKey(p.createdAt))
        ].join(" "));
        return haystack.includes(q);
      })
      .sort((a, b) => {
        const da = getDayKey(a.createdAt);
        const db = getDayKey(b.createdAt);
        if (da !== db) return db.localeCompare(da);
        const uDiff = Number(!!b.urgent && !b.discharged) - Number(!!a.urgent && !a.discharged);
        if (uDiff !== 0) return uDiff;
        return (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0);
      });
  }

  // Render List
  function renderList() {
    const filtered = getFilteredPatients();
    printMeta.textContent = `${formatDateHeader()} — عدد الحالات: ${filtered.length}`;
    patientList.innerHTML = "";
    emptyState.classList.toggle("hidden", filtered.length > 0);

    // Group patients by registration day (newest day first)
    const groups = new Map();
    filtered.forEach((p) => {
      const k = getDayKey(p.createdAt);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    });

    let globalIdx = 0;
    for (const [dayKey, dayPatients] of groups.entries()) {
      const dayHeader = document.createElement("div");
      dayHeader.className = "day-group-header";
      dayHeader.innerHTML = `<span>${escapeHtml(formatDayGroupLabel(dayKey))}</span><span class="day-group-count">${dayPatients.length} حالة</span>`;
      patientList.appendChild(dayHeader);

      dayPatients.forEach((p) => {
        const idx = globalIdx++;
      const card = document.createElement("article");
      const planClass = p.discharged
        ? ""
        : p.plan === "Emergency OR"
          ? " plan-emergency"
          : p.plan === "Sunday List"
            ? " plan-sunday"
            : p.plan === "Post-Op Ward"
              ? " plan-postop"
              : p.plan === "Postponed"
                ? " plan-postponed"
                : "";
      card.className = "p-card" + planClass + (p.urgent && !p.discharged ? " urgent" : "") + (p.discharged ? " is-discharged" : "");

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

      const consultsHtml = (p.consults || []).length || p.consultReply
        ? `<div class="p-section">
             ${(p.consults || []).length ? `<div class="p-section-label">العروض المطلوبة ورد كل عرض:</div>
             <div class="consult-card-list">
               ${p.consults.map((c, ci) => {
                 const edKey = `${p.id}|${ci}`;
                 const isEditingReply = openConsultReplyKey === edKey;
                 return `<div class="consult-card-item">
                   <div class="consult-card-top">
                     <button type="button" class="check-chip${c.done ? " done" : ""}" data-action="toggle-con" data-id="${p.id}" data-idx="${ci}">
                       ${c.done ? "✓" : "○"} ${escapeHtml(c.name)}
                     </button>
                     <button type="button" class="mini-btn" data-action="open-con-reply" data-id="${p.id}" data-idx="${ci}">
                       ${c.reply ? "تعديل الرد" : "+ رد"}
                     </button>
                   </div>
                   ${c.reply && !isEditingReply ? `<div class="consult-reply-text">${escapeHtml(c.reply)}</div>` : ""}
                   ${isEditingReply ? `<div class="inline-editor">
                     <div class="inline-editor-head">
                       <span>رد عرض: ${escapeHtml(c.name)}</span>
                     </div>
                     <input type="text" id="conReplyInput_${p.id}_${ci}" value="${escapeHtml(c.reply || "")}" placeholder="اكتب رد العرض..." />
                     <div class="inline-editor-actions">
                       <button type="button" class="mini-btn" data-action="close-con-reply">إلغاء</button>
                       <button type="button" class="btn-secondary" style="padding:6px 12px;" data-action="save-con-reply" data-id="${p.id}" data-idx="${ci}">حفظ الرد</button>
                     </div>
                   </div>` : ""}
                 </div>`;
               }).join("")}
             </div>` : ""}
             ${p.consultReply ? `<div class="p-notes" style="margin-top:6px;"><strong>رد عام سابق:</strong> ${escapeHtml(p.consultReply)}</div>` : ""}
           </div>`
        : "";

      const labsHtml = (p.labs || []).length
        ? `<div class="p-section">
             <div class="p-section-label">التحاليل (اضغط لتحديد التم):</div>
             <div class="check-chips" dir="ltr">
               ${p.labs.map((l, li) =>
                 `<button type="button" class="check-chip${l.done ? " done" : ""}" data-action="toggle-lab" data-id="${p.id}" data-idx="${li}">
                   ${l.done ? "✓" : "○"} ${escapeHtml(l.name)}
                 </button>`
               ).join("")}
             </div>
           </div>`
        : "";

      const medsArr = p.meds || p.antibiotics || [];
      const medsHtml = medsArr.length
        ? `<div class="p-section">
             <div class="p-section-label">الأدوية:</div>
             <div class="check-chips">
               ${medsArr.map((m) => `<span class="check-chip done">${escapeHtml(m)}</span>`).join("")}
             </div>
           </div>`
        : "";

      function buildRoundSectionHtml(storeName, daysList, titleLabel) {
        const storeObj = p[storeName] || {};
        const activeEdit = openRoundEditor && openRoundEditor.patientId === p.id && openRoundEditor.store === storeName
          ? openRoundEditor.dayKey
          : null;

        const buttonsHtml = daysList.map((d) => {
          const entry = normalizeRoundEntry(storeObj[d.key]);
          const hasNote = !!(entry.note.trim() || entry.hgb.trim() || entry.inr.trim());
          return `<button type="button" class="round-chip${entry.done ? " done" : ""}${hasNote ? " has-note" : ""}" data-action="open-round" data-id="${p.id}" data-store="${storeName}" data-day="${d.key}">
            <span>${entry.done ? "✓" : "○"}</span>
            <span>${d.label}</span>
          </button>`;
        }).join("");

        let editorHtml = "";
        if (activeEdit) {
          const dayObj = daysList.find((d) => d.key === activeEdit);
          const entry = normalizeRoundEntry(storeObj[activeEdit]);
          const inputId = `roundNote_${p.id}_${storeName}_${activeEdit}`;
          const hgbId = `roundHgb_${p.id}_${storeName}_${activeEdit}`;
          const inrId = `roundInr_${p.id}_${storeName}_${activeEdit}`;
          editorHtml = `<div class="inline-editor">
            <div class="inline-editor-head">
              <span>مرور ${dayObj ? dayObj.label : activeEdit}</span>
              <button type="button" class="check-chip${entry.done ? " done" : ""}" data-action="toggle-round-done" data-id="${p.id}" data-store="${storeName}" data-day="${activeEdit}">
                ${entry.done ? "✓ تم المرور" : "○ تحديد تم"}
              </button>
            </div>
            ${storeName === "roundChecks" ? `<div class="round-labs-row" dir="ltr">
              <div class="round-lab-field">
                <label for="${hgbId}">HGB (g/dL)</label>
                <input type="number" id="${hgbId}" inputmode="decimal" step="0.1" min="0" max="25" placeholder="10.5" value="${escapeHtml(entry.hgb)}" />
              </div>
              <div class="round-lab-field">
                <label for="${inrId}">INR</label>
                <input type="number" id="${inrId}" inputmode="decimal" step="0.01" min="0" max="20" placeholder="1.1" value="${escapeHtml(entry.inr)}" />
              </div>
            </div>` : ""}
            <div class="preset-row-compact" dir="ltr">
              ${ROUND_PRESETS.map((pr) =>
                `<button type="button" class="chip chip-preset" data-action="append-round-preset" data-target="${inputId}" data-preset="${escapeHtml(pr)}">+ ${escapeHtml(pr)}</button>`
              ).join("")}
            </div>
            <textarea id="${inputId}" rows="2" placeholder="اكتب تعليق المرور لهذا اليوم...">${escapeHtml(entry.note)}</textarea>
            <div class="inline-editor-actions">
              <button type="button" class="mini-btn" data-action="close-round">إغلاق</button>
              <button type="button" class="btn-secondary" style="padding:6px 12px;" data-action="save-round" data-id="${p.id}" data-store="${storeName}" data-day="${activeEdit}">حفظ التعليق</button>
            </div>
          </div>`;
        }

        const timelineItems = daysList
          .map((d) => ({ day: d, entry: normalizeRoundEntry(storeObj[d.key]) }))
          .filter(({ entry }) => entry.note.trim() || entry.hgb.trim() || entry.inr.trim());

        const timelineHtml = timelineItems.length
          ? `<div class="round-timeline">
               ${timelineItems.map(({ day, entry }) =>
                 `<div class="round-note-item">
                    <strong>${day.label} ${entry.done ? "✓" : "○"}:</strong>
                    ${entry.hgb ? `<span class="round-lab-tag" dir="ltr">HGB ${escapeHtml(entry.hgb)}</span>` : ""}
                    ${entry.inr ? `<span class="round-lab-tag" dir="ltr">INR ${escapeHtml(entry.inr)}</span>` : ""}
                    ${escapeHtml(entry.note)}
                    ${activeTeam && entry.by ? `<span class="round-note-meta">(${escapeHtml(entry.by)})</span>` : ""}
                  </div>`
               ).join("")}
             </div>`
          : "";

        return `<div class="p-section">
          <div class="p-section-label">${titleLabel} (اضغط على اليوم للتعليق وتأكيد المرور):</div>
          <div class="round-grid">${buttonsHtml}</div>
          ${editorHtml}
          ${timelineHtml}
        </div>`;
      }

      const roundHtml = p.plan === "Sunday List"
        ? buildRoundSectionHtml("roundChecks", ROUND_DAYS, "المتابعة اليومية (الأربعاء للأحد ص)")
        : "";

      const fractureHtml = p.fracture
        ? `<div class="p-fracture">${escapeHtml(p.fracture)}</div>`
        : "";

      const postOpPhotosHtml = (p.plan === "Post-Op Ward" || (p.postOpImageIds || []).length)
        ? `<div class="p-section">
             <div class="p-section-label">صور الأشعة بعد العملية (${(p.postOpImageIds || []).length}):</div>
             <div class="postop-photo-actions">
               <label class="photo-btn camera-btn">
                 <span>📷 تصوير بعد العملية</span>
                 <input type="file" accept="image/*" capture="environment" data-postop-photo="1" data-id="${p.id}" hidden />
               </label>
               <label class="photo-btn gallery-btn">
                 <span>🖼️ معرض بعد العملية</span>
                 <input type="file" accept="image/*" multiple data-postop-photo="1" data-id="${p.id}" hidden />
               </label>
             </div>
             <div class="photos-grid" data-postop-photos-for="${p.id}"></div>
           </div>`
        : "";

      const historyHtml = (p.medicalHistory || p.surgicalHistory)
        ? `<div class="history-box">
             ${p.medicalHistory ? `<div><strong>Medical Hx:</strong> ${escapeHtml(p.medicalHistory)}</div>` : ""}
             ${p.surgicalHistory ? `<div><strong>Surgical Hx:</strong> ${escapeHtml(p.surgicalHistory)}</div>` : ""}
           </div>`
        : "";

      const virusBannerHtml = (p.viruses || []).length
        ? `<div class="virus-alert-strip" dir="ltr">⚠ POSITIVE VIROLOGY: ${escapeHtml(p.viruses.join(" / "))}</div>`
        : "";

      const followUpHtml = p.discharged && p.dischargedAt
        ? `<div class="followup-banner">
             ${p.dischargeType === "DAMA" ? "خروج حسب الطلب (DAMA) — " : "تاريخ الخروج: "}
             ${escapeHtml(new Date(p.dischargedAt).toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" }))}
             ${formatFollowUpDate(p.dischargedAt, 14) ? ` | متابعة العيادة (بعد أسبوعين): ${escapeHtml(formatFollowUpDate(p.dischargedAt, 14))}` : ""}
           </div>`
        : "";

      const postOpChecks = p.postOpChecks || {};
      const postOpHtml = p.plan === "Post-Op Ward"
        ? `<div class="p-section">
             <div class="p-section-label">متابعة القسم بعد العملية (اضغط لتحديد الاستقرار):</div>
             <div class="check-chips">
               ${POSTOP_CHECKS.map((item) => {
                 const isDone = !!postOpChecks[item.key];
                 return `<button type="button" class="check-chip${isDone ? " done" : ""}" data-action="toggle-postop" data-id="${p.id}" data-key="${item.key}">
                   ${isDone ? "✓" : "○"} ${item.label}
                 </button>`;
               }).join("")}
             </div>
             ${buildRoundSectionHtml("postOpRoundNotes", POSTOP_ROUND_DAYS, "مرور ما بعد العملية اليومي")}
             <div class="postop-bar">
               ${!p.discharged
                 ? `<button type="button" class="status-action-btn discharge" data-action="discharge" data-id="${p.id}">✓ مستقر — تم الخروج</button>
                    <button type="button" class="status-action-btn dama" data-action="discharge-dama" data-id="${p.id}">خروج حسب الطلب</button>`
                 : `<button type="button" class="status-action-btn reopen" data-action="reopen" data-id="${p.id}">إلغاء الخروج (إرجاع للقسم)</button>`}
             </div>
           </div>`
        : (p.plan === "Emergency OR" && !p.discharged
            ? `<div class="postop-bar">
                 <button type="button" class="status-action-btn" data-action="move-postop" data-id="${p.id}">تمت العملية ← نقل لمتابعة القسم</button>
                 <button type="button" class="status-action-btn dama" data-action="discharge-dama" data-id="${p.id}">خروج حسب الطلب</button>
               </div>`
            : (p.plan === "Sunday List" && !p.discharged
                ? `<div class="postop-bar">
                     <button type="button" class="status-action-btn" data-action="move-postop" data-id="${p.id}">✓ دخل العملية ← متابعة قسم</button>
                     <button type="button" class="status-action-btn postpone" data-action="postpone-pw" data-id="${p.id}">! تأجيل (بسبب الورق)</button>
                     <button type="button" class="status-action-btn dama" data-action="discharge-dama" data-id="${p.id}">خروج حسب الطلب</button>
                   </div>`
                : (p.plan === "Postponed" && !p.discharged
                    ? `<div class="postop-bar">
                         <button type="button" class="status-action-btn sunday" data-action="move-sunday" data-id="${p.id}">إرجاع لليست الأحد</button>
                         <button type="button" class="status-action-btn" data-action="move-postop" data-id="${p.id}">✓ دخل العملية ← متابعة قسم</button>
                         <button type="button" class="status-action-btn dama" data-action="discharge-dama" data-id="${p.id}">خروج حسب الطلب</button>
                       </div>`
                    : (!p.discharged
                        ? `<div class="postop-bar">
                             <button type="button" class="status-action-btn dama" data-action="discharge-dama" data-id="${p.id}">خروج حسب الطلب</button>
                           </div>`
                        : `<div class="postop-bar">
                             <button type="button" class="status-action-btn reopen" data-action="reopen" data-id="${p.id}">إلغاء الخروج</button>
                           </div>`))));

      const notesHtml = p.notes
        ? `<div class="p-notes"><strong>ملاحظات:</strong> ${escapeHtml(p.notes)}</div>`
        : "";

      const photosHtml = (p.imageIds || []).length
        ? `<div class="p-section">
             <div class="p-section-label">صور الأشعة (${p.imageIds.length}):</div>
             <div class="photos-grid" data-photos-for="${p.id}"></div>
           </div>`
        : "";

      const updatedByHtml = activeTeam && p.updatedBy
        ? `<div class="updated-by">آخر تعديل: ${escapeHtml(p.updatedBy)}</div>`
        : "";

      card.innerHTML = `
        ${virusBannerHtml}
        <div class="p-head">
          <div class="p-title">
            <span class="p-num">#${idx + 1}</span>
            <span class="p-name">${escapeHtml(p.name)}</span>
            ${p.age ? `<span class="p-age">(${escapeHtml(p.age)} سنة)</span>` : ""}
            ${p.hgb ? `<span class="hgb-badge" dir="ltr">HGB ${escapeHtml(p.hgb)}</span>` : ""}
            ${p.inr ? `<span class="hgb-badge" dir="ltr">INR ${escapeHtml(p.inr)}</span>` : ""}
            ${p.urgent && !p.discharged ? `<span class="urgent-tag">عاجل</span>` : ""}
            ${p.plan === "Emergency OR" && !p.discharged ? `<span class="plan-tag emergency">عمليات طوارئ</span>` : ""}
            ${p.plan === "Sunday List" && !p.discharged ? `<span class="plan-tag sunday">ليست الأحد</span>` : ""}
            ${p.plan === "Post-Op Ward" && !p.discharged ? `<span class="plan-tag postop">متابعة قسم</span>` : ""}
            ${p.plan === "Postponed" && !p.discharged ? `<span class="plan-tag postponed">مؤجل — ورق</span>` : ""}
            ${p.discharged ? `<span class="plan-tag ${p.dischargeType === "DAMA" ? "dama" : "discharged"}">${p.dischargeType === "DAMA" ? "خروج حسب الطلب" : "تم الخروج"}</span>` : ""}
            ${!p.discharged && p.paperworkType ? `<button type="button" class="pw-badge${p.paperworkDone ? " ready" : ""}" data-action="toggle-pw" data-id="${p.id}">${p.paperworkDone ? "✓" : "!"} ${escapeHtml(p.paperworkType)} (${p.paperworkDone ? "جاهز" : "ناقص"})</button>` : ""}
            ${!p.discharged && !p.paperworkType && (p.plan === "Sunday List" || p.plan === "Emergency OR" || p.plan === "Postponed") ? `<button type="button" class="pw-badge" data-action="edit" data-id="${p.id}">+ ورق العملية</button>` : ""}
          </div>
          <span class="p-time">${formatTime(p.createdAt)}</span>
        </div>
        ${fractureHtml}
        ${historyHtml}
        ${imagingHtml}
        ${photosHtml}
        ${postOpPhotosHtml}
        ${labsHtml}
        ${medsHtml}
        ${consultsHtml}
        ${roundHtml}
        ${postOpHtml}
        ${followUpHtml}
        ${notesHtml}
        ${updatedByHtml}
        <div class="p-actions">
          <button type="button" class="text-btn wa-link" data-action="wa-one" data-id="${p.id}">واتساب</button>
          <button type="button" class="text-btn" data-action="copy-one" data-id="${p.id}">نسخ</button>
          <button type="button" class="text-btn" data-action="edit" data-id="${p.id}">تعديل</button>
          <button type="button" class="text-btn danger" data-action="delete" data-id="${p.id}">حذف</button>
        </div>
      `;
      patientList.appendChild(card);

      if ((p.imageIds || []).length) {
        const grid = card.querySelector(`[data-photos-for="${p.id}"]`);
        const shareText = formatPatientBlock(p, idx + 1);
        p.imageIds.forEach(async (imgId, pi) => {
          const dataUrl = await getImageWithRemoteFallback(imgId);
          if (!dataUrl || !grid.isConnected) return;
          const wrap = document.createElement("div");
          wrap.className = "photo-thumb";
          const img = document.createElement("img");
          img.src = dataUrl;
          img.alt = `أشعة ${p.name} ${pi + 1}`;
          wrap.appendChild(img);
          wrap.addEventListener("click", () => {
            openLightbox(dataUrl, `${p.name} — قبل العملية ${pi + 1}`, `xray-pre-${p.name}-${pi + 1}.jpg`, shareText);
          });
          grid.appendChild(wrap);
        });
      }

      if ((p.postOpImageIds || []).length) {
        const grid = card.querySelector(`[data-postop-photos-for="${p.id}"]`);
        const shareText = formatPatientBlock(p, idx + 1);
        if (grid) {
          p.postOpImageIds.forEach(async (imgId, pi) => {
            const dataUrl = await getImageWithRemoteFallback(imgId);
            if (!dataUrl || !grid.isConnected) return;
            const wrap = document.createElement("div");
            wrap.className = "photo-thumb";
            const img = document.createElement("img");
            img.src = dataUrl;
            img.alt = `أشعة بعد العملية ${p.name} ${pi + 1}`;
            wrap.appendChild(img);
            wrap.addEventListener("click", () => {
              openLightbox(dataUrl, `${p.name} — بعد العملية ${pi + 1}`, `xray-post-${p.name}-${pi + 1}.jpg`, shareText);
            });
            grid.appendChild(wrap);
          });
        }
      }
      });
    }
  }

  patientList.addEventListener("change", async (e) => {
    const inp = e.target.closest('input[data-postop-photo="1"]');
    if (!inp) return;
    const id = inp.dataset.id;
    const patient = patients.find((p) => p.id === id);
    const files = [...(inp.files || [])];
    if (!patient || !files.length) return;
    if (!Array.isArray(patient.postOpImageIds)) patient.postOpImageIds = [];
    showToast("جاري حفظ أشعة ما بعد العملية...");
    for (const file of files) {
      try {
        const dataUrl = await compressImage(file);
        const imgId = "post_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        await idbPutImage(imgId, dataUrl);
        patient.postOpImageIds.push(imgId);
      } catch {
        showToast("تعذّر حفظ إحدى الصور");
      }
    }
    touchPatient(patient);
    savePatients();
    renderList();
    showToast(`تمت إضافة ${files.length} صورة بعد العملية ✓`);
  });

  patientList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === "close-con-reply") {
      openConsultReplyKey = null;
      renderList();
      return;
    }
    if (action === "close-round") {
      openRoundEditor = null;
      renderList();
      return;
    }
    if (action === "append-round-preset") {
      const target = el(btn.dataset.target);
      const preset = btn.dataset.preset;
      if (target && preset) {
        const cur = target.value.trim();
        if (!cur.includes(preset)) {
          target.value = cur ? `${cur}, ${preset}` : preset;
        }
        target.focus();
      }
      return;
    }

    const id = btn.dataset.id;
    const patient = patients.find((p) => p.id === id);
    if (!patient) return;

    if (action === "toggle-img") {
      const idx = Number(btn.dataset.idx);
      patient.imaging[idx].done = !patient.imaging[idx].done;
      touchPatient(patient);
      savePatients();
      renderList();
    } else if (action === "toggle-con") {
      const idx = Number(btn.dataset.idx);
      patient.consults[idx].done = !patient.consults[idx].done;
      touchPatient(patient);
      savePatients();
      renderList();
    } else if (action === "open-con-reply") {
      const idx = Number(btn.dataset.idx);
      const edKey = `${id}|${idx}`;
      openConsultReplyKey = openConsultReplyKey === edKey ? null : edKey;
      renderList();
      const inp = el(`conReplyInput_${id}_${idx}`);
      if (inp) inp.focus();
    } else if (action === "save-con-reply") {
      const idx = Number(btn.dataset.idx);
      const inp = el(`conReplyInput_${id}_${idx}`);
      patient.consults[idx].reply = inp ? inp.value.trim() : "";
      openConsultReplyKey = null;
      touchPatient(patient);
      savePatients();
      renderList();
      showToast("تم حفظ رد العرض ✓");
    } else if (action === "toggle-lab") {
      const idx = Number(btn.dataset.idx);
      patient.labs[idx].done = !patient.labs[idx].done;
      touchPatient(patient);
      savePatients();
      renderList();
    } else if (action === "open-round") {
      const store = btn.dataset.store;
      const day = btn.dataset.day;
      if (openRoundEditor && openRoundEditor.patientId === id && openRoundEditor.store === store && openRoundEditor.dayKey === day) {
        openRoundEditor = null;
      } else {
        openRoundEditor = { patientId: id, store, dayKey: day };
      }
      renderList();
    } else if (action === "toggle-round-done") {
      const store = btn.dataset.store;
      const day = btn.dataset.day;
      if (!patient[store]) patient[store] = {};
      const entry = normalizeRoundEntry(patient[store][day]);
      entry.done = !entry.done;
      const ta = el(`roundNote_${id}_${store}_${day}`);
      const hgbEl = el(`roundHgb_${id}_${store}_${day}`);
      const inrEl = el(`roundInr_${id}_${store}_${day}`);
      if (ta) entry.note = ta.value.trim();
      if (hgbEl) {
        entry.hgb = hgbEl.value.trim();
        if (entry.hgb) patient.hgb = entry.hgb;
      }
      if (inrEl) {
        entry.inr = inrEl.value.trim();
        if (entry.inr) patient.inr = entry.inr;
      }
      entry.by = sbUser?.email ? sbUser.email.split("@")[0] : entry.by;
      entry.at = new Date().toISOString();
      patient[store][day] = entry;
      touchPatient(patient);
      savePatients();
      renderList();
    } else if (action === "save-round") {
      const store = btn.dataset.store;
      const day = btn.dataset.day;
      if (!patient[store]) patient[store] = {};
      const entry = normalizeRoundEntry(patient[store][day]);
      const ta = el(`roundNote_${id}_${store}_${day}`);
      const hgbEl = el(`roundHgb_${id}_${store}_${day}`);
      const inrEl = el(`roundInr_${id}_${store}_${day}`);
      entry.note = ta ? ta.value.trim() : entry.note;
      if (hgbEl) {
        entry.hgb = hgbEl.value.trim();
        if (entry.hgb) patient.hgb = entry.hgb;
      }
      if (inrEl) {
        entry.inr = inrEl.value.trim();
        if (entry.inr) patient.inr = entry.inr;
      }
      entry.done = true;
      entry.by = sbUser?.email ? sbUser.email.split("@")[0] : entry.by;
      entry.at = new Date().toISOString();
      patient[store][day] = entry;
      openRoundEditor = null;
      touchPatient(patient);
      savePatients();
      renderList();
      showToast("تم حفظ تعليق المرور ✓");
    } else if (action === "toggle-postop") {
      const key = btn.dataset.key;
      if (!patient.postOpChecks) patient.postOpChecks = {};
      patient.postOpChecks[key] = !patient.postOpChecks[key];
      touchPatient(patient);
      savePatients();
      renderList();
    } else if (action === "move-postop") {
      patient.plan = "Post-Op Ward";
      patient.postOpChecks = patient.postOpChecks || {};
      patient.discharged = false;
      touchPatient(patient);
      savePatients();
      renderList();
      showToast("تم نقل الحالة لمتابعة القسم بعد العملية ✓");
    } else if (action === "postpone-pw") {
      patient.plan = "Postponed";
      patient.paperworkDone = false;
      touchPatient(patient);
      savePatients();
      renderList();
      showToast("تم تأجيل الحالة بسبب الورق");
    } else if (action === "move-sunday") {
      patient.plan = "Sunday List";
      touchPatient(patient);
      savePatients();
      renderList();
      showToast("تم إرجاع الحالة لليست الأحد ✓");
    } else if (action === "discharge") {
      patient.discharged = true;
      patient.dischargeType = "stable";
      patient.dischargedAt = new Date().toISOString();
      touchPatient(patient);
      savePatients();
      renderList();
      showToast(`تم تسجيل خروج "${patient.name}" ✓`);
    } else if (action === "discharge-dama") {
      patient.discharged = true;
      patient.dischargeType = "DAMA";
      patient.dischargedAt = new Date().toISOString();
      touchPatient(patient);
      savePatients();
      renderList();
      showToast(`تم تسجيل خروج حسب الطلب (DAMA) لـ "${patient.name}"`);
    } else if (action === "toggle-pw") {
      patient.paperworkDone = !patient.paperworkDone;
      touchPatient(patient);
      savePatients();
      renderList();
      showToast(patient.paperworkDone ? "تم تأكيد جاهزية الورق ✓" : "تم تعديل الورق إلى ناقص");
    } else if (action === "reopen") {
      patient.discharged = false;
      patient.dischargedAt = null;
      touchPatient(patient);
      savePatients();
      renderList();
      showToast("تم إرجاع الحالة لمتابعة القسم");
    } else if (action === "wa-one") {
      sharePatientOnWhatsApp(patient, 1);
    } else if (action === "copy-one") {
      copyText(formatPatientBlock(patient, 1), "تم نسخ بيانات الحالة ✓");
    } else if (action === "edit") {
      startEdit(patient);
    } else if (action === "delete") {
      if (confirm(`هل أنت متأكد من حذف حالة "${patient.name}"؟`)) {
        (patient.imageIds || []).forEach((imgId) => idbDeleteImage(imgId));
        pendingDeleted[id] = new Date().toISOString();
        savePendingDeleted();
        patients = patients.filter((p) => p.id !== id);
        savePatients();
        renderList();
        showToast("تم الحذف");
      }
    }
  });

  async function startEdit(p) {
    editingId = p.id;
    editPatientName.textContent = p.name;
    editBanner.classList.remove("hidden");
    saveBtnLabel.textContent = "حفظ التعديلات";
    patientName.value = p.name || "";
    patientAge.value = p.age || "";
    patientHgb.value = p.hgb || "";
    patientInr.value = p.inr || "";
    medicalHistory.value = p.medicalHistory || "";
    surgicalHistory.value = p.surgicalHistory || "";
    consultReply.value = p.consultReply || "";
    legacyConsultReplyWrap.classList.toggle("hidden", !p.consultReply);
    fractureComment.value = p.fracture || "";
    specialNotes.value = p.notes || "";
    urgentToggle.checked = !!p.urgent;
    builderState = { side: new Set(), type: new Set(), site: new Set(), desc: new Set() };
    selectedImaging = new Set((p.imaging || []).map((i) => i.name));
    selectedConsults = new Set((p.consults || []).map((c) => c.name));
    consultRepliesDraft = new Map((p.consults || []).map((c) => [c.name, c.reply || ""]));
    selectedLabs = new Set((p.labs || []).map((l) => l.name));
    selectedViruses = new Set(p.viruses || []);
    selectedMeds = new Set(p.meds || p.antibiotics || []);
    manageMedsDelete = false;
    selectedPlan = p.plan || "";
    selectedPaperworkType = p.paperworkType || "";
    selectedPaperworkDone = !!p.paperworkDone;
    draftImages = [];
    removedImageIds = new Set();
    for (const imgId of p.imageIds || []) {
      const dataUrl = await idbGetImage(imgId);
      if (dataUrl) draftImages.push({ id: imgId, dataUrl, persisted: true });
    }
    renderPlanButtons();
    renderPaperworkControls();
    renderDraftPhotos();
    renderBuilderChips();
    renderSelectableChips(imagingChips, "imaging", selectedImaging);
    renderSelectableChips(consultChips, "consults", selectedConsults);
    renderConsultRepliesForm();
    renderSimpleMultiChips(labChips, DEFAULT_LABS, selectedLabs);
    renderVirusChips();
    renderMedChips();
    switchView("addView");
  }

  // Concise English report (Name, Age, Fracture, HGB if present, CT if ordered, Notes)
  function formatPatientBlock(p, num) {
    const lines = [];
    const ageText = p.age ? ` - ${p.age}y` : "";
    lines.push(`*${num}) ${p.name}*${ageText}`);
    if (p.fracture) lines.push(`Dx: ${p.fracture}`);
    if ((p.viruses || []).length) lines.push(`VIROLOGY: ${p.viruses.join("/")}+`);
    if (p.plan === "Postponed") lines.push(`Status: Postponed (Paperwork)`);
    if (p.discharged && p.dischargeType === "DAMA") lines.push(`Status: DAMA`);
    if (p.paperworkType) {
      lines.push(`Paperwork: ${paperworkLabelEn(p.paperworkType)} ${p.paperworkDone ? "✓" : "○"}`);
    }
    if (p.hgb) lines.push(`HGB: ${p.hgb}`);
    const ctItems = (p.imaging || []).filter((i) => /\bct\b/i.test(i.name));
    if (ctItems.length) {
      const ctList = ctItems.map((i) => `${i.name} ${i.done ? "✓" : "○"}`).join(", ");
      lines.push(`CT: ${ctList}`);
    }
    if ((p.consults || []).length) {
      lines.push(`Consults:`);
      p.consults.forEach((c) => {
        const mark = c.done ? "✓" : "○";
        const rep = c.reply ? `: ${c.reply}` : "";
        lines.push(`- ${c.name} ${mark}${rep}`);
      });
    }
    if (p.consultReply) lines.push(`Consult Reply: ${p.consultReply}`);
    if (p.notes) lines.push(`Notes: ${p.notes}`);
    return lines.join("\n");
  }

  function buildShiftReport(list) {
    const header = [
      `*ORTHO RECEPTION*`,
      `${formatDateEnglish()}`,
      `Total: *${list.length}*`,
      "------------------------"
    ].join("\n");
    const body = list.map((p, idx) => formatPatientBlock(p, idx + 1)).join("\n\n");
    return `${header}\n\n${body}`;
  }

  function openWhatsApp(text) {
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function buildDailyRoundSummary(list) {
    const active = list.filter((p) => !p.discharged);
    const header = [
      `*DAILY ROUND SUMMARY*`,
      `${formatDateEnglish()}`,
      `Active Cases: *${active.length}*`,
      "------------------------"
    ].join("\n");
    const blocks = active.map((p, idx) => {
      const lines = [];
      const ageText = p.age ? ` - ${p.age}y` : "";
      lines.push(`*${idx + 1}) ${p.name}*${ageText}`);
      if ((p.viruses || []).length) lines.push(`VIROLOGY: ${p.viruses.join("/")}+`);
      if (p.fracture) lines.push(`Dx: ${p.fracture}`);
      if (p.paperworkType) {
        lines.push(`Paperwork: ${paperworkLabelEn(p.paperworkType)} ${p.paperworkDone ? "✓" : "○"}`);
      } else if (p.plan === "Sunday List" || p.plan === "Emergency OR") {
        lines.push(`Paperwork: Not started ○`);
      }

      // Lab changes (HGB / INR trend from Sunday List daily rounds)
      const hgbTrend = [];
      const inrTrend = [];
      ROUND_DAYS.forEach((d) => {
        const e = normalizeRoundEntry(p.roundChecks?.[d.key]);
        if (e.hgb) hgbTrend.push(e.hgb);
        if (e.inr) inrTrend.push(e.inr);
      });
      if (hgbTrend.length > 1) lines.push(`HGB Trend: ${hgbTrend.join(" -> ")}`);
      else if (p.hgb) lines.push(`HGB: ${p.hgb}`);
      if (inrTrend.length > 1) lines.push(`INR Trend: ${inrTrend.join(" -> ")}`);
      else if (p.inr) lines.push(`INR: ${p.inr}`);

      // Pending Consults / Imaging / Labs
      const pendingImg = (p.imaging || []).filter((i) => !i.done).map((i) => i.name);
      const pendingCon = (p.consults || []).filter((c) => !c.done).map((c) => c.name);
      const pendingLab = (p.labs || []).filter((l) => !l.done).map((l) => l.name);
      if (pendingImg.length) lines.push(`Pending Imaging: ${pendingImg.join(", ")} ○`);
      if (pendingCon.length) lines.push(`Pending Consults: ${pendingCon.join(", ")} ○`);
      if (pendingLab.length) lines.push(`Pending Labs: ${pendingLab.join(", ")} ○`);

      if (p.notes) lines.push(`Notes: ${p.notes}`);
      return lines.join("\n");
    });
    return `${header}\n\n${blocks.join("\n\n")}`;
  }

  async function collectImageFilesForPatients(list) {
    const files = [];
    for (let pi = 0; pi < list.length; pi++) {
      const p = list[pi];
      const ids = [...(p.imageIds || []), ...(p.postOpImageIds || [])];
      for (let ii = 0; ii < ids.length; ii++) {
        const dataUrl = await getImageWithRemoteFallback(ids[ii]);
        if (!dataUrl) continue;
        const safeName = (p.name || `case-${pi + 1}`).replace(/[^\u0600-\u06FF\w-]+/g, "_");
        const file = await dataUrlToFile(dataUrl, `${safeName}-xray-${ii + 1}.jpg`);
        files.push(file);
      }
    }
    return files;
  }

  async function shareWithPhotosAndText(files, text) {
    // Copy text quietly as a safety net (some WhatsApp versions drop text when sharing multiple images)
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
    } catch {}

    if (files.length && navigator.canShare && navigator.canShare({ files })) {
      try {
        await navigator.share({ files, text });
        return true;
      } catch (err) {
        if (err && err.name === "AbortError") return true;
      }
    }
    openWhatsApp(text);
    if (files.length) {
      showToast("المتصفح لا يدعم إرفاق الصور تلقائياً — فُتح واتساب بالنص فقط");
    }
    return false;
  }

  async function sharePatientOnWhatsApp(p, num) {
    const text = formatPatientBlock(p, num);
    const ids = p.imageIds || [];
    if (!ids.length) {
      openWhatsApp(text);
      return;
    }
    showToast("جاري تجهيز الصور والتقرير للمشاركة...");
    const files = await collectImageFilesForPatients([p]);
    await shareWithPhotosAndText(files, text);
  }

  async function shareShiftOnWhatsApp(list) {
    const text = buildShiftReport(list);
    const totalImages = list.reduce((sum, p) => sum + ((p.imageIds || []).length), 0);
    if (!totalImages) {
      openWhatsApp(text);
      return;
    }
    showToast(`جاري تجهيز التقرير مع ${totalImages} صورة...`);
    const files = await collectImageFilesForPatients(list);
    await shareWithPhotosAndText(files, text);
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
    shareShiftOnWhatsApp(list);
  });

  el("copyRoundSummaryBtn").addEventListener("click", () => {
    const list = getFilteredPatients();
    if (!list.some((p) => !p.discharged)) {
      showToast("لا توجد حالات منوّمة للتجميعة");
      return;
    }
    copyText(buildDailyRoundSummary(list), "تم نسخ تجميعة المرور اليومي ✓");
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
    const headers = ["#", "الحالة", "الخطة", "ورق العملية", "الخروج", "متابعة العيادة (+14 يوم)", "الفيروسات", "الاسم", "السن", "الكسر", "Medical Hx", "Surgical Hx", "HGB", "INR", "التحاليل", "الأدوية", "الأشعات المطلوبة", "العروض المطلوبة", "رد العرض", "المتابعة اليومية / ما بعد العملية", "ملاحظات خاصة", "تاريخ التسجيل"];
    const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = patients.map((p, i) => [
      i + 1,
      p.urgent ? "عاجل" : "عادي",
      p.plan || "",
      p.paperworkType ? `${p.paperworkType} (${p.paperworkDone ? "جاهز" : "ناقص"})` : "",
      p.discharged ? (p.dischargeType === "DAMA" ? "خروج حسب الطلب (DAMA)" : "تم الخروج") : "منوم",
      p.discharged && p.dischargedAt ? formatFollowUpDate(p.dischargedAt, 14) : "",
      (p.viruses || []).join(" / "),
      p.name,
      p.age,
      p.fracture,
      p.medicalHistory || "",
      p.surgicalHistory || "",
      p.hgb || "",
      p.inr || "",
      (p.labs || []).map((x) => (x.done ? `${x.name} (تم)` : x.name)).join(" | "),
      (p.meds || p.antibiotics || []).join(" | "),
      (p.imaging || []).map((x) => (x.done ? `${x.name} (تم)` : x.name)).join(" | "),
      (p.consults || []).map((x) => (x.done ? `${x.name} (تم)` : x.name)).join(" | "),
      [
        ...(p.consults || []).filter((x) => x.reply).map((x) => `${x.name}: ${x.reply}`),
        ...(p.consultReply ? [p.consultReply] : [])
      ].join(" | "),
      p.plan === "Sunday List"
        ? ROUND_DAYS.map((d) => {
            const e = normalizeRoundEntry(p.roundChecks?.[d.key]);
            const labs = [e.hgb ? `HGB ${e.hgb}` : "", e.inr ? `INR ${e.inr}` : ""].filter(Boolean).join(", ");
            const details = [labs, e.note].filter(Boolean).join(" - ");
            return `${d.label}: ${e.done ? "✓" : "○"}${details ? ` (${details})` : ""}`;
          }).join(" | ")
        : (p.plan === "Post-Op Ward"
            ? [
                ...POSTOP_CHECKS.map((d) => `${d.label}: ${p.postOpChecks?.[d.key] ? "✓" : "○"}`),
                ...POSTOP_ROUND_DAYS.map((d) => {
                  const e = normalizeRoundEntry(p.postOpRoundNotes?.[d.key]);
                  return e.done || e.note ? `${d.label}: ${e.done ? "✓" : "○"}${e.note ? ` (${e.note})` : ""}` : "";
                }).filter(Boolean)
              ].join(" | ")
            : ""),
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
      const now = new Date().toISOString();
      patients.forEach((p) => { pendingDeleted[p.id] = now; });
      savePendingDeleted();
      patients = [];
      idbClearImages();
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

  // =========================================================
  // Supabase Cloud Sync (Offline-first, Auth + RLS + Storage)
  // =========================================================
  function setSyncUi(state, text) {
    syncDot.className = "sync-dot";
    if (state === "online") {
      syncDot.classList.add("online");
      syncBtnLabel.textContent = "متزامن";
      syncStateText.textContent = text || "متصل ومتزامن";
    } else if (state === "syncing") {
      syncDot.classList.add("syncing");
      syncBtnLabel.textContent = "مزامنة...";
      syncStateText.textContent = text || "جاري المزامنة...";
    } else if (state === "error") {
      syncDot.classList.add("error");
      syncBtnLabel.textContent = "مزامنة";
      syncStateText.textContent = text || "تعذرت المزامنة (البيانات محفوظة محلياً)";
    } else {
      syncBtnLabel.textContent = sbUser ? "أوفلاين" : "ربط";
      syncStateText.textContent = text || (sbUser ? "غير متصل بالإنترنت" : "غير مسجّل دخول");
    }
    syncLastTime.textContent = lastSyncIso ? formatTime(lastSyncIso) : "—";
  }

  function showAuthMsg(msg, isError = false) {
    authMessage.textContent = msg;
    authMessage.classList.toggle("error", isError);
    authMessage.classList.remove("hidden");
  }

  function saveActiveTeam(team) {
    activeTeam = team;
    if (team) localStorage.setItem(ACTIVE_TEAM_KEY, JSON.stringify(team));
    else localStorage.removeItem(ACTIVE_TEAM_KEY);
    updateTeamViews();
  }

  function updateTeamViews() {
    const inTeam = !!(activeTeam && activeTeam.id);
    teamInactiveView.classList.toggle("hidden", inTeam);
    teamActiveView.classList.toggle("hidden", !inTeam);
    if (inTeam) {
      teamNameDisplay.textContent = activeTeam.name || "فريق القسم";
      teamCodeDisplay.textContent = activeTeam.code || "";
    }
  }

  function generateTeamCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "OR";
    for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function getImageStoragePath(imgId) {
    if (activeTeam && activeTeam.id) return `team_${activeTeam.id}/${imgId}.jpg`;
    return `${sbUser.id}/${imgId}.jpg`;
  }

  function updateSyncModalViews() {
    const loggedIn = !!sbUser;
    syncLoggedOutView.classList.toggle("hidden", loggedIn);
    syncLoggedInView.classList.toggle("hidden", !loggedIn);
    if (loggedIn) {
      syncUserEmail.textContent = sbUser.email || "";
      updateTeamViews();
    }
  }

  teamCreateBtn.addEventListener("click", async () => {
    if (!sbClient || !sbUser) return showToast("سجّل الدخول أولاً");
    const name = prompt("اسم الفريق / القسم:", "Ortho Reception Team");
    if (name === null) return;
    const code = generateTeamCode();
    teamCreateBtn.disabled = true;
    try {
      const { data: team, error } = await sbClient.rpc("create_team", {
        p_name: name.trim() || "Ortho Team",
        p_code: code
      });
      if (error) throw error;
      saveActiveTeam(team);
      showToast(`تم إنشاء الفريق! الكود: ${team.code}`);
      syncWithSupabase(true);
    } catch (err) {
      showToast(`تعذّر إنشاء الفريق: ${err?.message || ""}`);
    } finally {
      teamCreateBtn.disabled = false;
    }
  });

  teamJoinBtn.addEventListener("click", async () => {
    if (!sbClient || !sbUser) return showToast("سجّل الدخول أولاً");
    const code = teamCodeInput.value.trim().toUpperCase();
    if (!code) return showToast("اكتب كود الفريق");
    teamJoinBtn.disabled = true;
    try {
      const { data, error } = await sbClient.rpc("join_team_by_code", { p_code: code });
      if (error) throw error;
      if (!data || !data.ok) {
        showToast(data?.error || "الكود غير صحيح");
        return;
      }
      saveActiveTeam({ id: data.id, name: data.name, code: data.code });
      teamCodeInput.value = "";
      showToast(`انضممت إلى "${data.name}" ✓`);
      syncWithSupabase(true);
    } catch (err) {
      showToast(`تعذّر الانضمام: ${err?.message || ""}`);
    } finally {
      teamJoinBtn.disabled = false;
    }
  });

  teamCopyCodeBtn.addEventListener("click", () => {
    if (activeTeam?.code) copyText(activeTeam.code, `تم نسخ الكود: ${activeTeam.code}`);
  });

  teamLeaveBtn.addEventListener("click", () => {
    if (confirm("هل تريد الرجوع للوضع الشخصي (فصل المزامنة عن الفريق على هذا الجهاز)؟")) {
      saveActiveTeam(null);
      showToast("تم الرجوع للوضع الشخصي");
      syncWithSupabase(true);
    }
  });

  syncOpenBtn.addEventListener("click", () => {
    authMessage.classList.add("hidden");
    updateSyncModalViews();
    syncModal.classList.remove("hidden");
  });

  syncModalClose.addEventListener("click", () => syncModal.classList.add("hidden"));
  syncModal.addEventListener("click", (e) => {
    if (e.target === syncModal) syncModal.classList.add("hidden");
  });

  function initSupabaseClient() {
    const cfg = window.ORTHO_SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.publishableKey) return null;
    if (!window.supabase || typeof window.supabase.createClient !== "function") return null;
    return window.supabase.createClient(cfg.url, cfg.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true }
    });
  }

  async function getImageWithRemoteFallback(imgId) {
    const local = await idbGetImage(imgId);
    if (local) return local;
    if (!sbClient || !sbUser || !navigator.onLine) return null;
    try {
      const bucket = window.ORTHO_SUPABASE_CONFIG?.bucket || "xray-images";
      const candidates = [getImageStoragePath(imgId)];
      if (activeTeam && activeTeam.id === "13cd3ea5-1e85-4a7c-869c-92554e336ab8") {
        candidates.push(`4f813214-efb5-40a8-990f-17bac453240c/${imgId}.jpg`);
      }
      let data = null;
      for (const path of candidates) {
        const res = await sbClient.storage.from(bucket).download(path);
        if (!res.error && res.data) {
          data = res.data;
          break;
        }
      }
      if (!data) return null;
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(data);
      });
      await idbPutImage(imgId, dataUrl);
      uploadedImageIds.add(imgId);
      saveUploadedImageIds();
      return dataUrl;
    } catch {
      return null;
    }
  }

  async function uploadPendingImages() {
    if (!sbClient || !sbUser || !navigator.onLine) return;
    const bucket = window.ORTHO_SUPABASE_CONFIG?.bucket || "xray-images";
    const allIds = new Set();
    patients.forEach((p) => {
      (p.imageIds || []).forEach((id) => allIds.add(id));
      (p.postOpImageIds || []).forEach((id) => allIds.add(id));
    });
    for (const imgId of allIds) {
      if (uploadedImageIds.has(imgId)) continue;
      const dataUrl = await idbGetImage(imgId);
      if (!dataUrl) continue;
      try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const path = getImageStoragePath(imgId);
        const { error } = await sbClient.storage.from(bucket).upload(path, blob, {
          contentType: "image/jpeg",
          upsert: true
        });
        if (!error) {
          uploadedImageIds.add(imgId);
          saveUploadedImageIds();
        }
      } catch {}
    }
  }

  function scheduleSync() {
    if (!sbClient || !sbUser || !navigator.onLine) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncWithSupabase(false), 1200);
  }

  async function syncWithSupabase(manual = false) {
    if (!sbClient || !sbUser) {
      if (manual) showToast("سجّل الدخول أولاً للمزامنة");
      return;
    }
    if (!navigator.onLine) {
      setSyncUi("offline", "أوفلاين — التعديلات محفوظة على الجهاز");
      if (manual) showToast("أوفلاين حالياً — ستتم المزامنة عند عودة النت");
      return;
    }
    if (syncInProgress) return;
    syncInProgress = true;
    setSyncUi("syncing");

    try {
      // 1. Pull remote patients (personal OR active team)
      let query = sbClient
        .from("patients")
        .select("id, data, deleted, updated_at, team_id");
      if (activeTeam && activeTeam.id) {
        query = query.eq("team_id", activeTeam.id);
      } else {
        query = query.is("team_id", null).eq("user_id", sbUser.id);
      }
      const { data: remoteRows, error: pullErr } = await query;
      if (pullErr) throw pullErr;

      const teamIdVal = activeTeam && activeTeam.id ? activeTeam.id : null;
      const localMap = new Map(patients.map((p) => [p.id, p]));
      const remoteMap = new Map((remoteRows || []).map((r) => [r.id, r]));
      const toUpsert = [];
      let changedLocal = false;

      // Apply remote -> local
      for (const [id, r] of remoteMap.entries()) {
        const remoteTs = Date.parse(r.updated_at || 0) || 0;
        const delTs = Date.parse(pendingDeleted[id] || 0) || 0;
        const local = localMap.get(id);
        const localTs = local ? (Date.parse(local.updatedAt || local.createdAt || 0) || 0) : 0;

        if (r.deleted) {
          if (local && remoteTs >= localTs) {
            localMap.delete(id);
            changedLocal = true;
          }
          if (delTs && remoteTs >= delTs) {
            delete pendingDeleted[id];
          }
        } else {
          if (delTs && delTs > remoteTs) {
            toUpsert.push({ id, user_id: sbUser.id, team_id: teamIdVal, data: {}, deleted: true, updated_at: pendingDeleted[id] });
          } else if (!local || remoteTs > localTs) {
            localMap.set(id, { ...r.data, id, updatedAt: r.updated_at });
            changedLocal = true;
          }
        }
      }

      // Push local -> remote where newer or missing
      for (const [id, p] of localMap.entries()) {
        if (!p.updatedAt) p.updatedAt = p.createdAt || new Date().toISOString();
        const localTs = Date.parse(p.updatedAt) || 0;
        const r = remoteMap.get(id);
        const remoteTs = r ? (Date.parse(r.updated_at || 0) || 0) : -1;
        if (!r || (!r.deleted && localTs > remoteTs) || (r.deleted && localTs > remoteTs)) {
          toUpsert.push({
            id,
            user_id: sbUser.id,
            team_id: teamIdVal,
            data: p,
            deleted: false,
            updated_at: p.updatedAt
          });
        }
      }

      // Push pending deletes not yet on remote
      for (const [id, ts] of Object.entries(pendingDeleted)) {
        if (!remoteMap.has(id)) {
          toUpsert.push({ id, user_id: sbUser.id, team_id: teamIdVal, data: {}, deleted: true, updated_at: ts });
        }
      }

      if (toUpsert.length) {
        const { error: upErr } = await sbClient
          .from("patients")
          .upsert(toUpsert, { onConflict: "id" });
        if (upErr) throw upErr;
        toUpsert.filter((x) => x.deleted).forEach((x) => delete pendingDeleted[x.id]);
      }

      savePendingDeleted();

      if (changedLocal) {
        patients = [...localMap.values()].sort(
          (a, b) => (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0)
        );
        savePatients({ skipSync: true });
        if (listView.classList.contains("active")) renderList();
      }

      // 2. Sync user_settings (custom chips & editable meds list)
      const { data: remoteSettings } = await sbClient
        .from("user_settings")
        .select("custom_chips, meds_list, updated_at")
        .maybeSingle();

      const localSettingsTs = Date.parse(localStorage.getItem(SETTINGS_TS_KEY) || 0) || 0;
      const remoteSettingsTs = remoteSettings ? (Date.parse(remoteSettings.updated_at || 0) || 0) : -1;

      if (remoteSettings && remoteSettingsTs > localSettingsTs) {
        if (remoteSettings.custom_chips) {
          customChips = remoteSettings.custom_chips;
          saveCustomChips({ skipSync: true });
          renderSelectableChips(imagingChips, "imaging", selectedImaging);
          renderSelectableChips(consultChips, "consults", selectedConsults);
        }
        if (Array.isArray(remoteSettings.meds_list)) {
          medsList = remoteSettings.meds_list;
          saveMedsList({ skipSync: true });
          renderMedChips();
        }
        localStorage.setItem(SETTINGS_TS_KEY, remoteSettings.updated_at);
      } else if (!remoteSettings || localSettingsTs > remoteSettingsTs) {
        const tsIso = localSettingsTs ? new Date(localSettingsTs).toISOString() : new Date().toISOString();
        await sbClient.from("user_settings").upsert({
          user_id: sbUser.id,
          custom_chips: customChips,
          meds_list: medsList,
          updated_at: tsIso
        }, { onConflict: "user_id" });
      }

      // 3. Upload any unsynced X-ray photos in background
      await uploadPendingImages();

      lastSyncIso = new Date().toISOString();
      setSyncUi("online", "متزامن بنجاح ✓");
      if (manual) showToast("تمت المزامنة مع Supabase بنجاح ✓");
    } catch (err) {
      setSyncUi("error", `خطأ في المزامنة: ${err?.message || "تحقق من الاتصال"}`);
      if (manual) showToast("تعذّرت المزامنة — تأكد من الإنترنت");
    } finally {
      syncInProgress = false;
    }
  }

  authSignInBtn.addEventListener("click", async () => {
    const email = authEmail.value.trim();
    const password = authPassword.value;
    if (!email || !password) return showAuthMsg("اكتب الإيميل وكلمة المرور", true);
    if (!sbClient) sbClient = initSupabaseClient();
    if (!sbClient) return showAuthMsg("تعذّر تحميل اتصال Supabase — تأكد من الإنترنت", true);

    authSignInBtn.disabled = true;
    const { data, error } = await sbClient.auth.signInWithPassword({ email, password });
    authSignInBtn.disabled = false;
    if (error) return showAuthMsg(error.message, true);
    sbUser = data.user;
    handleAccountSwitch(sbUser.id);
    authMessage.classList.add("hidden");
    updateSyncModalViews();
    showToast("تم تسجيل الدخول ✓");
    syncWithSupabase(true);
  });

  function handleAccountSwitch(newUid) {
    const prevUid = localStorage.getItem(LAST_UID_KEY);
    if (prevUid && prevUid !== newUid) {
      // Clear previous user's cached local state (safely stored in Supabase)
      saveActiveTeam(null);
      patients = [];
      pendingDeleted = {};
      savePendingDeleted();
      savePatients({ skipSync: true });
      renderList();
    }
    localStorage.setItem(LAST_UID_KEY, newUid);
  }

  authSignUpBtn.addEventListener("click", async () => {
    const email = authEmail.value.trim();
    const password = authPassword.value;
    if (!email || password.length < 6) return showAuthMsg("اكتب إيميل صحيح وكلمة مرور 6 أحرف على الأقل", true);
    if (!sbClient) sbClient = initSupabaseClient();
    if (!sbClient) return showAuthMsg("تعذّر تحميل اتصال Supabase — تأكد من الإنترنت", true);

    authSignUpBtn.disabled = true;
    const { data, error } = await sbClient.auth.signUp({ email, password });
    authSignUpBtn.disabled = false;
    if (error) return showAuthMsg(error.message, true);
    if (data.session) {
      sbUser = data.user;
      handleAccountSwitch(sbUser.id);
      authMessage.classList.add("hidden");
      updateSyncModalViews();
      showToast("تم إنشاء الحساب وتسجيل الدخول ✓");
      syncWithSupabase(true);
    } else {
      showAuthMsg("تم إنشاء الحساب! افتح إيميلك لتأكيد الحساب ثم اضغط تسجيل الدخول.");
    }
  });

  syncNowBtn.addEventListener("click", () => syncWithSupabase(true));

  authSignOutBtn.addEventListener("click", async () => {
    if (sbClient) await sbClient.auth.signOut();
    sbUser = null;
    lastSyncIso = "";
    updateSyncModalViews();
    setSyncUi("offline", "تم تسجيل الخروج");
    showToast("تم تسجيل الخروج (البيانات المحلية محفوظة)");
  });

  window.addEventListener("online", () => {
    if (sbUser) syncWithSupabase(false);
  });

  window.addEventListener("offline", () => {
    setSyncUi("offline");
  });

  async function bootstrapSync() {
    sbClient = initSupabaseClient();
    if (!sbClient) {
      setSyncUi("offline", "يعمل محلياً (أوفلاين)");
      return;
    }
    try {
      const { data } = await sbClient.auth.getSession();
      sbUser = data?.session?.user || null;
      if (sbUser) handleAccountSwitch(sbUser.id);
      updateSyncModalViews();
      if (sbUser) {
        if (navigator.onLine) syncWithSupabase(false);
        else setSyncUi("offline");
      } else {
        setSyncUi("offline", "غير مسجّل دخول");
      }
    } catch {
      setSyncUi("offline");
    }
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
  renderSimpleMultiChips(labChips, DEFAULT_LABS, selectedLabs);
  renderVirusChips();
  renderMedicalHistoryChips();
  renderMedChips();
  renderNotePresets();
  setupMicButtons();
  updateCounts();
  bootstrapSync();
})();
