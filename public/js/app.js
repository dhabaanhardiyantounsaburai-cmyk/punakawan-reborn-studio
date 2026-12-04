// ============================================================
// PUNAKAWAN REBORN STUDIO — Core State, Page 1 & Page 2
// ============================================================

window.StudioState = {
  currentPage: 1,
  episodes: [],
  settings: {
    max_videos_in_drive: 10,
    groqApiKey: localStorage.getItem("pr_groq_key") || "",
    geminiApiKey: localStorage.getItem("pr_gemini_key") || "",
    primaryProvider: localStorage.getItem("pr_primary_ai") || "groq",
    youtubeToken: localStorage.getItem("pr_yt_token") || "",
  },
  bible: null,
  driveVideoCount: 0,

  // Active working episode
  activeEpisode: null,
  generatedVersions: null,
  selectedVersionKey: "v1_trio",

  // Runtime audio/video buffers per scene index
  // sceneAudio[sceneIdx] = { url, blob, duration, rmsEnvelope: Float32Array }
  sceneAudio: {},
  fullAudioBuffer: null,

  // Final rendered video info
  renderedMp4Url: null,
  renderedFilename: null,
};

const SPEAKER_COLORS = {
  Petruk: "#F5B841",
  Gareng: "#6EC6FF",
  Bagong: "#42D68A",
  Semar: "#FFF3DC",
  Figuran: "#FF8A7A",
  Narrator: "#E8A238",
};
window.SPEAKER_COLORS = SPEAKER_COLORS;

// --- Toast Utility ---
window.showToast = function (msg, durationMs = 3200) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add("hidden"), durationMs);
};

// --- Format Indonesian Date & Time ---
window.formatDateID = function (isoStr) {
  if (!isoStr) return "-";
  try {
    const d = new Date(isoStr);
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " WIB";
  } catch {
    return isoStr;
  }
};

// --- 6-Page Navigation ---
window.goToPage = function (pageNum) {
  const num = Number(pageNum);
  if (num >= 3 && !StudioState.activeEpisode) {
    showToast("Pilih atau buat episode dulu di Halaman 1 / 2 ya bro!");
    return;
  }
  StudioState.currentPage = num;

  document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
  const target = document.getElementById(`page-${num}`);
  if (target) target.classList.add("active");

  document.querySelectorAll(".step-pill").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.page) === num);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });

  // Trigger page-specific renderers
  if (num === 1) loadDashboard();
  if (num === 2) ensureTrendingLoaded();
  if (num === 3 && window.renderDubbingPage) window.renderDubbingPage();
  if (num === 4 && window.renderStoryboardPage) window.renderStoryboardPage();
  if (num === 5 && window.renderAnimatePage) window.renderAnimatePage();
  if (num === 6 && window.renderPublishPage) window.renderPublishPage();
};

// --- PAGE 1: DASHBOARD & ARSIP ---
async function loadDashboard() {
  try {
    const resp = await fetch("/api/episodes");
    const data = await resp.json();
    StudioState.episodes = data.episodes || [];
    StudioState.driveVideoCount = data.driveVideoCount || 0;
    if (data.settings?.max_videos_in_drive) {
      StudioState.settings.max_videos_in_drive = data.settings.max_videos_in_drive;
    }

    const total = StudioState.episodes.length;
    const ytCount = StudioState.episodes.filter((e) => e.youtubeStatus === "uploaded").length;
    const maxMp4 = StudioState.settings.max_videos_in_drive || 10;

    document.getElementById("stat-total-ep").textContent = total;
    document.getElementById("stat-yt-count").textContent = ytCount;
    document.getElementById("stat-drive-mp4").textContent = StudioState.driveVideoCount;
    document.getElementById("stat-max-mp4").textContent = maxMp4;
    const pct = Math.min(100, Math.round((StudioState.driveVideoCount / maxMp4) * 100));
    document.getElementById("drive-quota-bar").style.width = `${pct}%`;

    renderEpisodesList();
  } catch (err) {
    showToast("Gagal memuat arsip episode: " + err.message);
  }
}

function renderEpisodesList() {
  const container = document.getElementById("episodes-list");
  if (!StudioState.episodes.length) {
    container.innerHTML = `<div class="empty-inline">Belum ada episode tersimpan. Klik "+ Buat Episode Baru" untuk mulai!</div>`;
    return;
  }

  container.innerHTML = StudioState.episodes
    .map((ep) => {
      const epTag = `EP #${String(ep.episodeNumber || 1).padStart(2, "0")}`;
      const ytBadge =
        ep.youtubeStatus === "uploaded"
          ? `<span class="badge badge-yt">✅ Uploaded to YouTube</span>`
          : ep.status === "rendered"
          ? `<span class="badge badge-rendered">🎬 MP4 Siap Upload</span>`
          : `<span class="badge badge-draft">📝 Draft</span>`;

      const ytLinkHtml =
        ep.youtubeUrl
          ? `<a class="btn btn-ghost btn-sm" href="${ep.youtubeUrl}" target="_blank" rel="noopener">▶️ Lihat YouTube</a>`
          : "";

      return `
        <article class="ep-card">
          <div class="ep-card-top">
            <span class="ep-num">${epTag} · ${ep.category || "Satir"}</span>
            ${ytBadge}
          </div>
          <div class="ep-title">${escapeHtml(ep.title || "Tanpa Judul")}</div>
          <div class="ep-meta">🕒 Dibuat: ${formatDateID(ep.createdAt)}${
            ep.youtubeUploadedAt ? ` · ▶️ YT: ${formatDateID(ep.youtubeUploadedAt)}` : ""
          }</div>
          <div class="ep-summary">${escapeHtml(ep.summary || ep.topic || "")}</div>
          <div class="ep-actions">
            <button class="btn btn-primary btn-sm" onclick="openExistingEpisode('${ep.id}', 3)">🎙️ Lanjut Produksi</button>
            <button class="btn btn-secondary btn-sm" onclick="openExistingEpisode('${ep.id}', 5)">🎬 Preview 2D</button>
            ${ytLinkHtml}
          </div>
        </article>
      `;
    })
    .join("");
}

window.openExistingEpisode = function (epId, targetPage = 3) {
  const ep = StudioState.episodes.find((e) => e.id === epId);
  if (!ep) return;
  StudioState.activeEpisode = JSON.parse(JSON.stringify(ep));
  // Ensure scenes array exists
  if (!StudioState.activeEpisode.scenes && StudioState.activeEpisode.script) {
    StudioState.activeEpisode.scenes = StudioState.activeEpisode.script.map((s, idx) => ({
      sceneNumber: idx + 1,
      type: "dialog",
      speaker: s.speaker,
      emotion: s.emotion || "smug",
      text: s.text,
      background: "/assets/backgrounds/kedai_kopi_semar.jpg",
      imagePrompt: `2D cartoon ${s.speaker} di Kedai Kopi Kyai Semar`,
      camera: "focus_speaker",
      duration: 4.5,
    }));
  }
  StudioState.sceneAudio = {};
  goToPage(targetPage);
};

// --- PAGE 2: TRENDING IDEAS & 3-VERSION WRITER'S ROOM ---
let trendingLoaded = false;
async function ensureTrendingLoaded(force = false) {
  if (trendingLoaded && !force) return;
  const listEl = document.getElementById("trending-ideas-list");
  listEl.innerHTML = `<div class="empty-inline">🔎 Mengambil berita viral & isu terkini Indonesia hari ini...</div>`;
  try {
    const resp = await fetch("/api/trending-ideas");
    const data = await resp.json();
    trendingLoaded = true;
    const ideas = data.ideas || [];
    if (!ideas.length) {
      listEl.innerHTML = `<div class="empty-inline">Belum ada ide berita ditemukan. Ketik ide manual di bawah!</div>`;
      return;
    }
    listEl.innerHTML = ideas
      .map(
        (idea, idx) => `
        <div class="idea-card" onclick="selectTrendingIdea(${idx})">
          <div class="ep-card-top">
            <span class="idea-cat">${escapeHtml(idea.category)} · ${escapeHtml(idea.source || "News")}</span>
            ${idea.isDuplicate ? `<span class="badge badge-dup">⚠️ Pernah Dibuat</span>` : ""}
          </div>
          <div class="idea-title">${escapeHtml(idea.title)}</div>
          <div class="idea-angle">${escapeHtml(idea.angle || "")}</div>
        </div>
      `
      )
      .join("");
    window._latestTrendingIdeas = ideas;
  } catch (err) {
    listEl.innerHTML = `<div class="empty-inline">Gagal memuat berita otomatis (${err.message}). Silakan ketik ide manual di bawah.</div>`;
  }
}

window.selectTrendingIdea = function (idx) {
  const idea = (window._latestTrendingIdeas || [])[idx];
  if (!idea) return;
  document.getElementById("input-topic").value = idea.title;
  const catSel = document.getElementById("input-category");
  if ([...catSel.options].some((o) => o.value === idea.category)) {
    catSel.value = idea.category;
  }
  checkDuplicateWarning(idea.title);
  showToast(`Ide dipilih: "${idea.title.slice(0, 45)}..."`);
};

function checkDuplicateWarning(topicText) {
  const warnEl = document.getElementById("duplicate-warning");
  const words = topicText.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  const match = StudioState.episodes.find((ep) => {
    const hay = `${ep.title} ${ep.topic} ${ep.summary}`.toLowerCase();
    return words.filter((w) => hay.includes(w)).length >= 2;
  });
  if (match) {
    warnEl.innerHTML = `⚠️ <strong>Peringatan Anti-Duplikat:</strong> Topik ini mirip dengan <strong>EP #${match.episodeNumber}: "${escapeHtml(match.title)}"</strong>. AI akan otomatis diarahkan ke sudut pandang baru, atau ganti topik lain.`;
    warnEl.classList.remove("hidden");
  } else {
    warnEl.classList.add("hidden");
  }
}

async function generate3Versions() {
  const topic = document.getElementById("input-topic").value.trim();
  const category = document.getElementById("input-category").value;
  if (!topic) {
    showToast("Isi dulu topik/ide ceritanya atau klik salah satu ide viral di atas!");
    return;
  }

  const btn = document.getElementById("btn-generate-scripts");
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "⏳ Menulis 3 Versi Naskah Punakawan...";

  try {
    const resp = await fetch("/api/generate-scripts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic,
        category,
        groqApiKey: StudioState.settings.groqApiKey,
        geminiApiKey: StudioState.settings.geminiApiKey,
        primaryProvider: StudioState.settings.primaryProvider,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Gagal generate naskah");

    StudioState.generatedVersions = data.versions;
    StudioState.nextEpisodeNumber = data.episodeNumber;
    StudioState.currentTopic = topic;
    StudioState.currentCategory = category;
    StudioState.selectedVersionKey = "v1_trio";

    const noteEl = document.getElementById("script-gen-note");
    const pill = document.getElementById("ai-status-pill");
    if (data.mode === "gemini_ai") {
      noteEl.className = "alert-success";
      const failoverText = data.usedBackup
        ? ` (Auto-Failover aktif karena utama gagal)`
        : "";
      noteEl.textContent = `✅ Dihasilkan oleh: ${data.providerUsed}${failoverText} — 3 Versi Naskah Fresh & Non-Monoton!`;
      if (pill) {
        pill.className = "ai-status-pill ok";
        pill.textContent = `Aktif: ${data.providerUsed}`;
      }
    } else {
      noteEl.className = "alert-warn";
      noteEl.textContent = data.warning || data.note || "⚠️ Mode Template Bawaan (6 baris). Masukkan Groq / Gemini API Key di ⚙️ Settings.";
    }

    document.getElementById("scripts-result-panel").classList.remove("hidden");
    renderSelectedVersionEditor();
    document.getElementById("scripts-result-panel").scrollIntoView({ behavior: "smooth" });
    showToast("3 Versi Naskah + Bumper Clickbait + SEO YouTube siap!");
  } catch (err) {
    showToast("Error: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

function renderSelectedVersionEditor() {
  const key = StudioState.selectedVersionKey;
  const ver = StudioState.generatedVersions?.[key];
  if (!ver) return;

  document.querySelectorAll(".vtab").forEach((t) => {
    t.classList.toggle("active", t.dataset.version === key);
  });

  document.getElementById("edit-bumper-hook").value = ver.bumperHook || "";
  document.getElementById("edit-yt-title").value = ver.seo?.title || ver.title || "";
  document.getElementById("edit-yt-desc").value = ver.seo?.description || "";

  const dialogScenes = (ver.scenes || []).filter((s) => s.type !== "bumper");
  document.getElementById("dialog-count").textContent = dialogScenes.length;

  const listEl = document.getElementById("script-lines-editor");
  listEl.innerHTML = dialogScenes
    .map((sc, i) => {
      const speakers = ["Petruk", "Gareng", "Bagong", "Semar", "Figuran"];
      const emotions = ["smug", "bragging", "mocking", "worried", "excited", "deadpan", "wise", "cheerful", "panicked"];
      return `
        <div class="script-line-row" data-idx="${i}">
          <select class="line-speaker" onchange="updateScriptLine(${i}, 'speaker', this.value)">
            ${speakers.map((sp) => `<option value="${sp}" ${sc.speaker === sp ? "selected" : ""}>${sp}</option>`).join("")}
          </select>
          <select class="line-emotion" onchange="updateScriptLine(${i}, 'emotion', this.value)">
            ${emotions.map((em) => `<option value="${em}" ${sc.emotion === em ? "selected" : ""}>${em}</option>`).join("")}
          </select>
          <textarea rows="2" onchange="updateScriptLine(${i}, 'text', this.value)">${escapeHtml(sc.text)}</textarea>
          <button class="btn btn-danger btn-sm" onclick="removeScriptLine(${i})" title="Hapus baris">✕</button>
        </div>
      `;
    })
    .join("");
}

window.updateScriptLine = function (dialogIdx, field, val) {
  const ver = StudioState.generatedVersions?.[StudioState.selectedVersionKey];
  if (!ver) return;
  const dialogScenes = ver.scenes.filter((s) => s.type !== "bumper");
  if (dialogScenes[dialogIdx]) {
    dialogScenes[dialogIdx][field] = val;
  }
};

window.removeScriptLine = function (dialogIdx) {
  const ver = StudioState.generatedVersions?.[StudioState.selectedVersionKey];
  if (!ver) return;
  const bumper = ver.scenes.find((s) => s.type === "bumper");
  const dialogs = ver.scenes.filter((s) => s.type !== "bumper");
  dialogs.splice(dialogIdx, 1);
  ver.scenes = bumper ? [bumper, ...dialogs] : dialogs;
  ver.scenes.forEach((s, idx) => (s.sceneNumber = bumper ? idx : idx + 1));
  renderSelectedVersionEditor();
};

async function saveScriptAndProceed() {
  const key = StudioState.selectedVersionKey;
  const ver = StudioState.generatedVersions?.[key];
  if (!ver) return;

  const bumperHook = document.getElementById("edit-bumper-hook").value.trim() || ver.bumperHook;
  const ytTitle = document.getElementById("edit-yt-title").value.trim() || ver.title;
  const ytDesc = document.getElementById("edit-yt-desc").value.trim() || ver.seo?.description || "";
  const epNum = StudioState.nextEpisodeNumber || StudioState.episodes.length + 1;

  // Ensure Scene 0 bumper text stays synced with bumperHook
  const bumper = ver.scenes.find((s) => s.type === "bumper");
  if (bumper) {
    bumper.text = `EPISODE #${String(epNum).padStart(2, "0")} — ${bumperHook}`;
  }

  const newEpisode = {
    id: `ep-${String(epNum).padStart(3, "0")}-${Date.now().toString(36)}`,
    episodeNumber: epNum,
    title: ytTitle.replace(/\s*#Shorts\s*/i, "").trim(),
    bumperHook,
    topic: StudioState.currentTopic || ytTitle,
    category: StudioState.currentCategory || "Satir",
    version: key,
    createdAt: new Date().toISOString(),
    status: "draft",
    youtubeStatus: "not_uploaded",
    youtubeUrl: null,
    youtubeUploadedAt: null,
    driveVideoId: null,
    summary: ver.summary || "",
    seo: {
      title: ytTitle,
      description: ytDesc,
      hashtags: ver.seo?.hashtags || ["#Shorts", "#PunakawanReborn", "#KomediSatir"],
    },
    scenes: ver.scenes.map((s, idx) => ({
      ...s,
      sceneNumber: idx,
      background: s.background || (s.type === "bumper" ? "/assets/backgrounds/kedai_kopi_full_cast.jpg" : "/assets/backgrounds/kedai_kopi_semar.jpg"),
      camera: s.camera || (s.type === "bumper" ? "zoom_in" : "focus_speaker"),
      duration: s.duration || (s.type === "bumper" ? 2.0 : 4.5),
    })),
  };

  StudioState.activeEpisode = newEpisode;
  StudioState.sceneAudio = {};

  // Save draft to local + Google Drive episodes_index.json
  try {
    await fetch("/api/episodes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newEpisode),
    });
    showToast("Naskah tersimpan ke arsip Google Drive! Lanjut ke Dubbing...");
  } catch (err) {
    console.warn("Draft sync warning:", err);
  }
  goToPage(3);
}

// --- Character Bible & Settings Modals ---
async function openBibleModal() {
  const modal = document.getElementById("modal-bible");
  modal.classList.remove("hidden");
  if (!StudioState.bible) {
    const resp = await fetch("/api/bible");
    StudioState.bible = await resp.json();
  }
  const chars = StudioState.bible.characters || {};
  document.getElementById("bible-content").innerHTML = Object.entries(chars)
    .map(
      ([name, info]) => `
      <div class="bible-char-card">
        <img src="${info.avatar}" alt="${name}" />
        <div>
          <strong style="color:${info.subtitleColor}">${name}</strong>
          <div class="small muted" style="margin-bottom:4px">${escapeHtml(info.role)}</div>
          <div class="small">${escapeHtml(info.persona)}</div>
        </div>
      </div>
    `
    )
    .join("");
}

function openSettingsModal() {
  document.getElementById("set-groq-key").value = StudioState.settings.groqApiKey || "";
  document.getElementById("set-gemini-key").value = StudioState.settings.geminiApiKey || "";
  document.getElementById("set-primary-ai").value = StudioState.settings.primaryProvider || "groq";
  document.getElementById("set-max-videos").value = String(StudioState.settings.max_videos_in_drive || 10);
  document.getElementById("set-yt-token").value = StudioState.settings.youtubeToken || "";
  document.getElementById("modal-settings").classList.remove("hidden");
}

async function refreshAiStatusPill() {
  const pill = document.getElementById("ai-status-pill");
  const verEl = document.getElementById("app-version-badge");
  if (!pill) return;
  try {
    const resp = await fetch("/api/health");
    const h = await resp.json();
    if (verEl && h.version) verEl.textContent = h.version;

    const hasGroq = Boolean((StudioState.settings.groqApiKey || "").trim()) || h.hasServerGroq;
    const hasGemini = Boolean((StudioState.settings.geminiApiKey || "").trim()) || h.hasServerGemini;
    const prio = StudioState.settings.primaryProvider || "groq";

    if (hasGroq && hasGemini) {
      pill.className = "ai-status-pill ok";
      pill.textContent = prio === "groq" ? "⚡ Groq + ✨ Gemini (Siap)" : "✨ Gemini + ⚡ Groq (Siap)";
    } else if (hasGroq) {
      pill.className = "ai-status-pill ok";
      pill.textContent = "⚡ AI: Groq Siap";
    } else if (hasGemini) {
      pill.className = "ai-status-pill ok";
      pill.textContent = "✨ AI: Gemini Siap";
    } else {
      pill.className = "ai-status-pill warn";
      pill.textContent = "⚠️ AI: Belum Ada Key";
    }
  } catch {
    pill.className = "ai-status-pill warn";
    pill.textContent = "⚠️ AI: Offline";
  }
}

async function saveSettings() {
  const groqKey = document.getElementById("set-groq-key").value.trim();
  const geminiKey = document.getElementById("set-gemini-key").value.trim();
  const primaryProvider = document.getElementById("set-primary-ai").value;
  const maxVideos = Number(document.getElementById("set-max-videos").value);
  const ytToken = document.getElementById("set-yt-token").value.trim();

  StudioState.settings.groqApiKey = groqKey;
  StudioState.settings.geminiApiKey = geminiKey;
  StudioState.settings.primaryProvider = primaryProvider;
  StudioState.settings.max_videos_in_drive = maxVideos;
  StudioState.settings.youtubeToken = ytToken;

  localStorage.setItem("pr_groq_key", groqKey);
  localStorage.setItem("pr_gemini_key", geminiKey);
  localStorage.setItem("pr_primary_ai", primaryProvider);
  localStorage.setItem("pr_yt_token", ytToken);

  try {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ max_videos_in_drive: maxVideos }),
    });
    document.getElementById("modal-settings").classList.add("hidden");
    refreshAiStatusPill();
    showToast(`Pengaturan disimpan! Prioritas AI: ${primaryProvider === "groq" ? "⚡ Groq → Gemini" : "✨ Gemini → Groq"}.`);
    if (StudioState.currentPage === 1) loadDashboard();
  } catch (err) {
    showToast("Gagal menyimpan pengaturan: " + err.message);
  }
}

window.escapeHtml = function (str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
};

// --- Event Listeners ---
document.addEventListener("DOMContentLoaded", () => {
  // Stepper navigation
  document.querySelectorAll(".step-pill").forEach((btn) => {
    btn.addEventListener("click", () => goToPage(btn.dataset.page));
  });
  document.querySelectorAll("[data-goto]").forEach((btn) => {
    btn.addEventListener("click", () => goToPage(btn.dataset.goto));
  });

  document.getElementById("brand-home-btn").addEventListener("click", () => goToPage(1));
  document.getElementById("btn-new-episode").addEventListener("click", () => goToPage(2));
  document.getElementById("btn-refresh-episodes").addEventListener("click", () => {
    loadDashboard();
    showToast("Arsip Google Drive disinkronkan!");
  });

  // Page 2 events
  document.getElementById("btn-fetch-trending").addEventListener("click", () => ensureTrendingLoaded(true));
  document.getElementById("input-topic").addEventListener("input", (e) => checkDuplicateWarning(e.target.value));
  document.getElementById("btn-generate-scripts").addEventListener("click", generate3Versions);
  document.querySelectorAll(".vtab").forEach((tab) => {
    tab.addEventListener("click", () => {
      StudioState.selectedVersionKey = tab.dataset.version;
      renderSelectedVersionEditor();
    });
  });
  document.getElementById("btn-add-dialog-line").addEventListener("click", () => {
    const ver = StudioState.generatedVersions?.[StudioState.selectedVersionKey];
    if (!ver) return;
    ver.scenes.push({
      sceneNumber: ver.scenes.length,
      type: "dialog",
      speaker: "Bagong",
      emotion: "deadpan",
      text: "Tulis dialog tambahan di sini...",
      background: "/assets/backgrounds/kedai_kopi_semar.jpg",
      imagePrompt: "2D cartoon Bagong di Kedai Kopi Kyai Semar",
      camera: "focus_speaker",
      duration: 4.0,
    });
    renderSelectedVersionEditor();
  });
  document.getElementById("btn-save-script-next").addEventListener("click", saveScriptAndProceed);

  // Modals
  document.getElementById("btn-open-bible").addEventListener("click", openBibleModal);
  document.getElementById("btn-open-settings").addEventListener("click", openSettingsModal);
  document.getElementById("btn-save-settings").addEventListener("click", saveSettings);
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.closeModal).classList.add("hidden");
    });
  });

  // Initial load
  loadDashboard();
  refreshAiStatusPill();
});
