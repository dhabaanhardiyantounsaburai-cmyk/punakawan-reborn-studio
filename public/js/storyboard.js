// ============================================================
// HALAMAN 4: STORYBOARD & GENERATE IMAGE PER SCENE
// ============================================================

window.renderStoryboardPage = function () {
  const ep = StudioState.activeEpisode;
  if (!ep) return;

  const container = document.getElementById("storyboard-cards-list");
  container.innerHTML = (ep.scenes || [])
    .map((sc, idx) => {
      const audio = StudioState.sceneAudio[sc.sceneNumber];
      const color = SPEAKER_COLORS[sc.speaker] || "#E8A238";
      const bgUrl =
        sc.background ||
        (sc.type === "bumper"
          ? "/assets/backgrounds/kedai_kopi_full_cast.jpg"
          : "/assets/backgrounds/kedai_kopi_semar.jpg");

      return `
        <article class="story-card" id="story-card-${idx}">
          <div class="story-img-wrap">
            <img id="story-img-${idx}" src="${bgUrl}" alt="Scene ${sc.sceneNumber}" />
            <span class="story-scene-tag">
              ${sc.type === "bumper" ? "⚡ SCENE 0 · BUMPER" : `🎬 SCENE ${sc.sceneNumber} · ${escapeHtml(sc.speaker)}`}
            </span>
          </div>
          <div class="story-body">
            <div class="story-dialog" style="border-left-color:${color}">
              <strong>${escapeHtml(sc.speaker)}:</strong> ${escapeHtml(sc.text)}
            </div>
            ${
              audio
                ? `<audio controls src="${audio.url}" style="width:100%;height:34px"></audio>`
                : `<div class="muted small">⏱️ Durasi: ${(sc.duration || 4).toFixed(1)}s ${sc.type === "bumper" ? "(Bumper Pembuka)" : "(Belum ada dubbing — pakai timing teks)"}</div>`
            }
            <div class="field" style="margin-bottom:0">
              <label for="prompt-scene-${idx}">🎨 Prompt Generate Image</label>
              <textarea id="prompt-scene-${idx}" rows="2" onchange="updateScenePrompt(${idx}, this.value)">${escapeHtml(sc.imagePrompt || "")}</textarea>
            </div>
            <div class="story-btn-row">
              <button class="btn btn-primary btn-sm" onclick="generateSceneAIImage(${idx})">🎨 Generate / Regenerate AI</button>
              <button class="btn btn-secondary btn-sm" onclick="setSceneWarkopBg(${idx})">🏠 Latar Warkop</button>
              <label class="btn btn-ghost btn-sm">
                📁 Upload Image
                <input type="file" accept="image/*" hidden onchange="uploadCustomSceneImage(${idx}, this.files[0])" />
              </label>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
};

window.updateScenePrompt = function (idx, val) {
  if (StudioState.activeEpisode?.scenes?.[idx]) {
    StudioState.activeEpisode.scenes[idx].imagePrompt = val;
  }
};

window.setSceneWarkopBg = function (idx) {
  const sc = StudioState.activeEpisode?.scenes?.[idx];
  if (!sc) return;
  sc.background =
    sc.type === "bumper"
      ? "/assets/backgrounds/kedai_kopi_full_cast.jpg"
      : "/assets/backgrounds/kedai_kopi_semar.jpg";
  sc.use2DCharacters = sc.type !== "bumper";
  const img = document.getElementById(`story-img-${idx}`);
  if (img) img.src = sc.background;
  showToast(`Scene ${sc.sceneNumber} memakai latar Kedai Kopi Kyai Semar!`);
};

window.generateSceneAIImage = async function (idx) {
  const sc = StudioState.activeEpisode?.scenes?.[idx];
  if (!sc) return;
  const promptEl = document.getElementById(`prompt-scene-${idx}`);
  const promptText = promptEl ? promptEl.value.trim() : sc.imagePrompt;
  sc.imagePrompt = promptText;

  showToast(`🎨 Generating gambar AI gratis untuk Scene ${sc.sceneNumber}...`);
  try {
    const resp = await fetch("/api/generate-scene-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: promptText, mode: "pollinations_free" }),
    });
    const data = await resp.json();
    if (data.imageUrl) {
      sc.background = data.imageUrl;
      const img = document.getElementById(`story-img-${idx}`);
      if (img) img.src = data.imageUrl;
      showToast(`Gambar Scene ${sc.sceneNumber} diperbarui! (Tunggu 2-4 detik hingga tampil)`);
    }
  } catch (err) {
    showToast("Gagal generate gambar: " + err.message);
  }
};

window.uploadCustomSceneImage = async function (idx, file) {
  if (!file) return;
  const sc = StudioState.activeEpisode?.scenes?.[idx];
  if (!sc) return;

  const formData = new FormData();
  formData.append("image", file);
  try {
    const resp = await fetch("/api/upload-scene-image", { method: "POST", body: formData });
    const data = await resp.json();
    if (data.imageUrl) {
      sc.background = data.imageUrl;
      const img = document.getElementById(`story-img-${idx}`);
      if (img) img.src = data.imageUrl;
      showToast(`Gambar custom terpasang di Scene ${sc.sceneNumber}!`);
    }
  } catch (err) {
    showToast("Gagal upload gambar: " + err.message);
  }
};

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btn-apply-warkop-all").addEventListener("click", () => {
    const ep = StudioState.activeEpisode;
    if (!ep) return;
    ep.scenes.forEach((sc, idx) => {
      sc.background =
        sc.type === "bumper"
          ? "/assets/backgrounds/kedai_kopi_full_cast.jpg"
          : "/assets/backgrounds/kedai_kopi_semar.jpg";
    });
    renderStoryboardPage();
    showToast("Semua scene diset ke latar Kedai Kopi Kyai Semar!");
  });

  document.getElementById("btn-storyboard-next").addEventListener("click", () => goToPage(5));
});
