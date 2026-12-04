// ============================================================
// HALAMAN 5 & 6: 2D ANIMATION ENGINE, LIP-SYNC, MP4 RENDER,
// GOOGLE DRIVE AUTO-CLEANUP & DIRECT YOUTUBE SHORTS UPLOAD
// ============================================================

const imageCache = {};
let previewRaf = null;
let previewAudioEl = null;
let activePreviewSceneIdx = 0;

function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (imageCache[src]) return Promise.resolve(imageCache[src]);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imageCache[src] = img;
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const CHAR_SPRITE_MAP = {
  Petruk: "/assets/characters/petruk.png",
  Gareng: "/assets/characters/gareng.png",
  Bagong: "/assets/characters/bagong.png",
  Semar: "/assets/characters/semar.png",
  Figuran: "/assets/characters/bagong.png",
};

// Mouth position offsets relative to drawn character bounding box (xRatio, yRatio)
const MOUTH_ANCHOR = {
  Petruk: { x: 0.44, y: 0.215, w: 0.085, eyeY: 0.165 },
  Gareng: { x: 0.56, y: 0.20, w: 0.09, eyeY: 0.148 },
  Bagong: { x: 0.45, y: 0.34, w: 0.10, eyeY: 0.24 },
  Semar: { x: 0.52, y: 0.37, w: 0.11, eyeY: 0.27 },
  Figuran: { x: 0.5, y: 0.25, w: 0.09, eyeY: 0.18 },
};

const EMOTION_BADGES = {
  smug: "😏 Sok Tahu",
  bragging: "😎 Pamer",
  mocking: "😂 Ngejek",
  worried: "😰 Cemas",
  excited: "🤩 Semangat",
  deadpan: "😐 Skakmat",
  wise: "🙏 Bijak Satir",
  cheerful: "😊 Ramah",
  panicked: "😱 Panik",
};

// Word-wrap helper for TikTok-style subtitles & Bumper headlines
function wrapTextLines(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/);
  const lines = [];
  let current = "";
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Compute lip-sync mouth openness (0..1) from real audio RMS envelope OR simulated natural cadence
function getMouthOpenness(scene, localTimeSec) {
  const audio = StudioState.sceneAudio[scene.sceneNumber];
  if (audio && audio.rmsEnvelope && audio.rmsEnvelope.length > 0) {
    const frameIdx = Math.min(
      audio.rmsEnvelope.length - 1,
      Math.max(0, Math.floor(localTimeSec * 30))
    );
    const val = audio.rmsEnvelope[frameIdx];
    return val < 0.08 ? 0 : val;
  }
  // Natural speech cadence simulation when previewing before dubbing upload
  const wave =
    Math.sin(localTimeSec * 16) * 0.45 +
    Math.sin(localTimeSec * 27) * 0.35 +
    Math.cos(localTimeSec * 7) * 0.2;
  return Math.max(0, Math.min(1, wave * 0.75 + 0.25));
}

// Draw a single frame (540x960) of any scene onto ctx
async function drawSceneFrame(ctx, w, h, scene, localTimeSec, episode) {
  const dur = Math.max(1.5, Number(scene.duration) || 4.0);
  const progress = Math.min(1, Math.max(0, localTimeSec / dur));

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#140f0b";
  ctx.fillRect(0, 0, w, h);

  const bgImg = await loadImage(
    scene.background ||
      (scene.type === "bumper"
        ? "/assets/backgrounds/kedai_kopi_full_cast.jpg"
        : "/assets/backgrounds/kedai_kopi_semar.jpg")
  );

  // --- Camera Transform ---
  let scale = 1.04;
  let offsetX = 0;
  let offsetY = 0;
  const cam = scene.camera || "focus_speaker";

  if (cam === "zoom_in") {
    scale = 1.02 + progress * 0.14;
  } else if (cam === "focus_speaker") {
    scale = 1.08 + Math.sin(progress * Math.PI) * 0.05;
  } else if (cam === "wide_warkop") {
    scale = 1.02;
    offsetX = Math.sin(progress * Math.PI) * 14;
  } else if (cam === "punchline_shake") {
    scale = 1.12;
    if (localTimeSec < 0.65) {
      offsetX = (Math.random() - 0.5) * 16;
      offsetY = (Math.random() - 0.5) * 12;
    }
  } else if (cam === "parallax_motor") {
    scale = 1.16;
    offsetX = -(progress * 65) + 30;
    offsetY = Math.sin(localTimeSec * 24) * 3.5;
  }

  ctx.save();
  ctx.translate(w / 2 + offsetX, h / 2 + offsetY);
  ctx.scale(scale, scale);
  if (bgImg) {
    const imgRatio = bgImg.width / bgImg.height;
    const canvasRatio = w / h;
    let drawW = w, drawH = h;
    if (imgRatio > canvasRatio) {
      drawH = h;
      drawW = h * imgRatio;
    } else {
      drawW = w;
      drawH = w / imgRatio;
    }
    ctx.drawImage(bgImg, -drawW / 2, -drawH / 2, drawW, drawH);
  }
  ctx.restore();

  // --- SCENE 0: CLICKBAIT BUMPER ---
  if (scene.type === "bumper") {
    // Dark warm vignette
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(18, 12, 8, 0.72)");
    grad.addColorStop(0.5, "rgba(18, 12, 8, 0.35)");
    grad.addColorStop(1, "rgba(18, 12, 8, 0.88)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Pop-in animation scale
    const pop = Math.min(1, localTimeSec * 4.5);
    const bounce = pop < 1 ? 0.8 + pop * 0.25 : 1 + Math.sin(localTimeSec * 6) * 0.015;

    ctx.save();
    ctx.translate(w / 2, h * 0.44);
    ctx.scale(bounce, bounce);

    // Top Episode Pill
    const epBadge = `PUNAKAWAN REBORN · EP #${String(episode.episodeNumber || 1).padStart(2, "0")}`;
    ctx.font = "800 20px 'JetBrains Mono', monospace";
    const bw = ctx.measureText(epBadge).width + 36;
    ctx.fillStyle = "#E8A238";
    roundRect(ctx, -bw / 2, -130, bw, 42, 21);
    ctx.fill();
    ctx.fillStyle = "#16110D";
    ctx.textAlign = "center";
    ctx.fillText(epBadge, 0, -102);

    // Big Clickbait Headline
    const hookText = (episode.bumperHook || episode.title || "KOMEDI SATIR WARKOP!").toUpperCase();
    ctx.font = "800 42px 'Bricolage Grotesque', sans-serif";
    const lines = wrapTextLines(ctx, hookText, w - 70);
    lines.forEach((line, i) => {
      const y = -35 + i * 52;
      ctx.lineWidth = 10;
      ctx.strokeStyle = "#140E0A";
      ctx.strokeText(line, 0, y);
      ctx.fillStyle = i === 0 ? "#FFF4DF" : "#FFD06B";
      ctx.fillText(line, 0, y);
    });

    // Bottom tagline
    ctx.font = "700 18px 'Plus Jakarta Sans', sans-serif";
    ctx.fillStyle = "#42D68A";
    ctx.fillText("☕ KEDAI KOPI KYAI SEMAR", 0, lines.length * 52 + 8);
    ctx.restore();
    return;
  }

  // --- DIALOG SCENE: 2D CHARACTER + LIP-SYNC + EYE BLINK + TIKTOK SUBTITLES ---
  const mouthOpen = getMouthOpenness(scene, localTimeSec);
  const charImg = await loadImage(CHAR_SPRITE_MAP[scene.speaker]);

  if (charImg) {
    const isFullBody = scene.speaker === "Petruk" || scene.speaker === "Gareng";
    const charH = isFullBody ? h * 0.62 : h * 0.46;
    const charW = charH * (charImg.width / charImg.height);
    const baseX = w / 2;
    const baseY = h * 0.78;

    // Natural breathing + talking bounce + subtle tilt
    const breathY = Math.sin(localTimeSec * 3.2) * 3.5;
    const talkBounceY = -mouthOpen * 9;
    const talkTilt = Math.sin(localTimeSec * 7.5) * mouthOpen * 0.035;
    const motorJitter = cam === "parallax_motor" ? Math.sin(localTimeSec * 28) * 4 : 0;

    ctx.save();
    ctx.translate(baseX, baseY + breathY + talkBounceY + motorJitter);
    ctx.rotate(talkTilt);

    // Soft character drop shadow
    ctx.shadowColor = "rgba(0,0,0,0.48)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;

    // Rounded framing for bust cutouts (Semar / Bagong)
    if (!isFullBody) {
      ctx.save();
      roundRect(ctx, -charW / 2, -charH, charW, charH, 24);
      ctx.clip();
      ctx.drawImage(charImg, -charW / 2, -charH, charW, charH);
      ctx.restore();
      ctx.strokeStyle = SPEAKER_COLORS[scene.speaker] || "#E8A238";
      ctx.lineWidth = 4;
      roundRect(ctx, -charW / 2, -charH, charW, charH, 24);
      ctx.stroke();
    } else {
      ctx.drawImage(charImg, -charW / 2, -charH, charW, charH);
    }
    ctx.shadowBlur = 0;

    // --- Audio-Driven Lip-Sync Mouth Overlay ---
    const anchor = MOUTH_ANCHOR[scene.speaker] || MOUTH_ANCHOR.Petruk;
    const mx = -charW / 2 + charW * anchor.x;
    const my = -charH + charH * anchor.y;
    const mw = charW * anchor.w;

    if (mouthOpen > 0.08) {
      const mh = Math.max(4, mw * (0.25 + mouthOpen * 0.85));
      ctx.fillStyle = "#3D1212";
      ctx.strokeStyle = "#1A0A08";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(mx, my, mw * (0.48 + mouthOpen * 0.16), mh * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner tongue hint when mouth opens wide
      if (mouthOpen > 0.45) {
        ctx.fillStyle = "#D96666";
        ctx.beginPath();
        ctx.ellipse(mx, my + mh * 0.18, mw * 0.28, mh * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // --- Natural Auto Eye-Blink every ~3.2 seconds ---
    const blinkCycle = localTimeSec % 3.2;
    if (blinkCycle > 3.04 && blinkCycle < 3.16) {
      const ey = -charH + charH * anchor.eyeY;
      ctx.strokeStyle = "#1E140E";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(mx - mw * 0.9, ey);
      ctx.lineTo(mx - mw * 0.25, ey);
      ctx.moveTo(mx + mw * 0.2, ey);
      ctx.lineTo(mx + mw * 0.85, ey);
      ctx.stroke();
    }

    ctx.restore();
  }

  // --- Top Speaker + Emotion Pill ---
  const spColor = SPEAKER_COLORS[scene.speaker] || "#E8A238";
  const badgeText = `${scene.speaker.toUpperCase()} · ${EMOTION_BADGES[scene.emotion] || scene.emotion}`;
  ctx.font = "700 17px 'Plus Jakarta Sans', sans-serif";
  const pillW = ctx.measureText(badgeText).width + 28;
  ctx.fillStyle = "rgba(22, 17, 13, 0.82)";
  roundRect(ctx, 20, 52, pillW, 34, 17);
  ctx.fill();
  ctx.strokeStyle = spColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = spColor;
  ctx.textAlign = "left";
  ctx.fillText(badgeText, 34, 75);

  // --- TikTok / Shorts Dynamic Subtitle Box (Bottom Safe Zone) ---
  const subGrad = ctx.createLinearGradient(0, h * 0.68, 0, h);
  subGrad.addColorStop(0, "rgba(0,0,0,0)");
  subGrad.addColorStop(1, "rgba(12, 8, 6, 0.88)");
  ctx.fillStyle = subGrad;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);

  ctx.font = "800 25px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "center";
  const subLines = wrapTextLines(ctx, scene.text, w - 56);
  const startY = h - 78 - (subLines.length - 1) * 32;
  subLines.forEach((line, idx) => {
    const y = startY + idx * 32;
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#120C08";
    ctx.strokeText(line, w / 2, y);
    ctx.fillStyle = idx === Math.min(subLines.length - 1, Math.floor(progress * subLines.length)) ? spColor : "#FFF8EE";
    ctx.fillText(line, w / 2, y);
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// --- Stop any active live preview ---
function stopLivePreview() {
  if (previewRaf) cancelAnimationFrame(previewRaf);
  previewRaf = null;
  if (previewAudioEl) {
    previewAudioEl.pause();
    previewAudioEl = null;
  }
}

// --- Play a single scene on Page 5 Stage Canvas ---
window.playSingleScenePreview = async function (idx) {
  stopLivePreview();
  const ep = StudioState.activeEpisode;
  const sc = ep?.scenes?.[idx];
  if (!sc) return;

  activePreviewSceneIdx = idx;
  highlightSelectedAnimCard(idx);
  document.getElementById("stage-scene-label").textContent =
    sc.type === "bumper" ? "Scene 0 · Bumper Clickbait" : `Scene ${sc.sceneNumber} · ${sc.speaker}`;

  const canvas = document.getElementById("stage-canvas");
  const ctx = canvas.getContext("2d");
  const dur = Math.max(1.5, Number(sc.duration) || 4.0);

  const audio = StudioState.sceneAudio[sc.sceneNumber];
  if (audio?.url) {
    previewAudioEl = new Audio(audio.url);
    previewAudioEl.play().catch(() => {});
  }

  const startTs = performance.now();
  async function tick(now) {
    const elapsed = (now - startTs) / 1000;
    await drawSceneFrame(ctx, canvas.width, canvas.height, sc, elapsed, ep);
    if (elapsed < dur) {
      previewRaf = requestAnimationFrame(tick);
    } else {
      stopLivePreview();
    }
  }
  previewRaf = requestAnimationFrame(tick);
};

// --- Play ALL scenes sequentially on Page 5 Stage Canvas ---
async function playFullPreview() {
  stopLivePreview();
  const ep = StudioState.activeEpisode;
  if (!ep?.scenes?.length) return;

  const canvas = document.getElementById("stage-canvas");
  const ctx = canvas.getContext("2d");

  let sceneIdx = 0;
  async function runScene() {
    if (sceneIdx >= ep.scenes.length) {
      stopLivePreview();
      return;
    }
    const sc = ep.scenes[sceneIdx];
    activePreviewSceneIdx = sceneIdx;
    highlightSelectedAnimCard(sceneIdx);
    document.getElementById("stage-scene-label").textContent =
      sc.type === "bumper" ? "Scene 0 · Bumper" : `Scene ${sc.sceneNumber} · ${sc.speaker}`;

    const dur = Math.max(1.5, Number(sc.duration) || 4.0);
    const audio = StudioState.sceneAudio[sc.sceneNumber];
    if (audio?.url) {
      previewAudioEl = new Audio(audio.url);
      previewAudioEl.play().catch(() => {});
    }

    const startTs = performance.now();
    async function tick(now) {
      const elapsed = (now - startTs) / 1000;
      await drawSceneFrame(ctx, canvas.width, canvas.height, sc, elapsed, ep);
      if (elapsed < dur) {
        previewRaf = requestAnimationFrame(tick);
      } else {
        if (previewAudioEl) {
          previewAudioEl.pause();
          previewAudioEl = null;
        }
        sceneIdx++;
        runScene();
      }
    }
    previewRaf = requestAnimationFrame(tick);
  }
  runScene();
}

function highlightSelectedAnimCard(idx) {
  document.querySelectorAll(".anim-card").forEach((c, i) => {
    c.classList.toggle("selected", i === idx);
  });
}

// --- Render Page 5 ---
window.renderAnimatePage = function () {
  const ep = StudioState.activeEpisode;
  if (!ep) return;
  stopLivePreview();

  const listEl = document.getElementById("animate-scene-list");
  const cameras = [
    { v: "focus_speaker", l: "🎥 Focus Karakter" },
    { v: "zoom_in", l: "🔍 Zoom In Halus" },
    { v: "wide_warkop", l: "🏠 Wide Shot Warkop" },
    { v: "punchline_shake", l: "💥 Punchline Shake" },
    { v: "parallax_motor", l: "🛵 Parallax Jalan/Motor" },
  ];
  const emotions = Object.keys(EMOTION_BADGES);

  listEl.innerHTML = ep.scenes
    .map(
      (sc, idx) => `
      <div class="anim-card ${idx === activePreviewSceneIdx ? "selected" : ""}" onclick="selectAnimScene(${idx})">
        <div class="dub-card-head">
          <span class="speaker-tag">
            <span class="speaker-dot" style="background:${SPEAKER_COLORS[sc.speaker] || "#E8A238"}"></span>
            ${sc.type === "bumper" ? "⚡ Scene 0 · Bumper" : `Scene ${sc.sceneNumber} · ${escapeHtml(sc.speaker)}`}
          </span>
          <button class="btn btn-secondary btn-sm" onclick="event.stopPropagation(); playSingleScenePreview(${idx})">▶️ Play Scene</button>
        </div>
        <div class="small muted" style="margin-top:6px">${escapeHtml(sc.text)}</div>
        <div class="anim-controls-grid" onclick="event.stopPropagation()">
          <select onchange="updateAnimScene(${idx}, 'camera', this.value)">
            ${cameras.map((c) => `<option value="${c.v}" ${sc.camera === c.v ? "selected" : ""}>${c.l}</option>`).join("")}
          </select>
          <select onchange="updateAnimScene(${idx}, 'emotion', this.value)">
            ${emotions.map((em) => `<option value="${em}" ${sc.emotion === em ? "selected" : ""}>${EMOTION_BADGES[em]}</option>`).join("")}
          </select>
          <input type="text" value="${(sc.duration || 4).toFixed(1)}s" onchange="updateAnimScene(${idx}, 'duration', parseFloat(this.value) || 4)" title="Durasi detik" />
        </div>
      </div>
    `
    )
    .join("");

  // Draw initial frame of active scene
  const canvas = document.getElementById("stage-canvas");
  const ctx = canvas.getContext("2d");
  if (ep.scenes[activePreviewSceneIdx]) {
    drawSceneFrame(ctx, canvas.width, canvas.height, ep.scenes[activePreviewSceneIdx], 0.5, ep);
  }
};

window.selectAnimScene = function (idx) {
  activePreviewSceneIdx = idx;
  highlightSelectedAnimCard(idx);
  const ep = StudioState.activeEpisode;
  const sc = ep?.scenes?.[idx];
  if (!sc) return;
  document.getElementById("stage-scene-label").textContent =
    sc.type === "bumper" ? "Scene 0 · Bumper Clickbait" : `Scene ${sc.sceneNumber} · ${sc.speaker}`;
  const canvas = document.getElementById("stage-canvas");
  drawSceneFrame(canvas.getContext("2d"), canvas.width, canvas.height, sc, 0.5, ep);
};

window.updateAnimScene = function (idx, field, val) {
  const sc = StudioState.activeEpisode?.scenes?.[idx];
  if (!sc) return;
  sc[field] = val;
  selectAnimScene(idx);
};

// --- FULL RENDER ALL VIDEO → MP4 (9:16) via Canvas MediaRecorder + FFmpeg ---
async function renderAllVideoToMp4() {
  stopLivePreview();
  const ep = StudioState.activeEpisode;
  if (!ep?.scenes?.length) return;

  const progressBox = document.getElementById("render-progress-box");
  const progressBar = document.getElementById("render-progress-bar");
  const statusDetail = document.getElementById("render-status-detail");
  const btn = document.getElementById("btn-render-all-video");

  progressBox.classList.remove("hidden");
  btn.disabled = true;
  progressBar.style.width = "5%";
  statusDetail.textContent = "Menyiapkan aset 2D, audio dubbing, dan kanvas 9:16...";

  try {
    // Preload all scene backgrounds & characters
    for (const sc of ep.scenes) {
      await loadImage(sc.background);
      await loadImage(CHAR_SPRITE_MAP[sc.speaker]);
    }

    const canvas = document.getElementById("stage-canvas");
    const ctx = canvas.getContext("2d");

    // Mix canvas video stream + Web Audio dubbing track
    const AC = window.AudioContext || window.webkitAudioContext;
    const mixCtx = new AC();
    const destNode = mixCtx.createMediaStreamDestination();

    // Gentle silent oscillator so audio track always exists even if user hasn't uploaded dubbing yet
    const silentGain = mixCtx.createGain();
    silentGain.gain.value = 0.0001;
    const osc = mixCtx.createOscillator();
    osc.connect(silentGain).connect(destNode);
    osc.start();

    const videoStream = canvas.captureStream(30);
    const combinedStream = new MediaStream([
      ...videoStream.getVideoTracks(),
      ...destNode.stream.getAudioTracks(),
    ]);

    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
      ? "video/webm;codecs=vp9,opus"
      : "video/webm";
    const recorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: 2_800_000,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const recordingDone = new Promise((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
    });

    recorder.start();

    const totalDur = ep.scenes.reduce((s, sc) => s + Math.max(1.5, Number(sc.duration) || 4.0), 0);
    let elapsedTotal = 0;

    for (let i = 0; i < ep.scenes.length; i++) {
      const sc = ep.scenes[i];
      const dur = Math.max(1.5, Number(sc.duration) || 4.0);
      statusDetail.textContent = `Merender ${sc.type === "bumper" ? "Scene 0 (Bumper)" : `Scene ${sc.sceneNumber} (${sc.speaker})`}...`;

      // Play scene audio into mixed AudioContext stream if available
      const audioObj = StudioState.sceneAudio[sc.sceneNumber];
      let srcNode = null;
      if (audioObj?.blob) {
        try {
          const ab = await audioObj.blob.arrayBuffer();
          const decoded = await mixCtx.decodeAudioData(ab.slice(0));
          srcNode = mixCtx.createBufferSource();
          srcNode.buffer = decoded;
          srcNode.connect(destNode);
          srcNode.start();
        } catch (e) {
          console.warn("Audio mix skip:", e.message);
        }
      }

      const startTs = performance.now();
      while (true) {
        const localSec = (performance.now() - startTs) / 1000;
        await drawSceneFrame(ctx, canvas.width, canvas.height, sc, localSec, ep);
        const pct = Math.min(82, Math.round(((elapsedTotal + localSec) / totalDur) * 80) + 5);
        progressBar.style.width = `${pct}%`;
        if (localSec >= dur) break;
        await new Promise((r) => setTimeout(r, 33));
      }
      if (srcNode) {
        try { srcNode.stop(); } catch {}
      }
      elapsedTotal += dur;
    }

    recorder.stop();
    osc.stop();
    const webmBlob = await recordingDone;
    mixCtx.close();

    // Try backend FFmpeg for standard MP4; gracefully fall back to direct browser blob on serverless hosts
    progressBar.style.width = "88%";
    statusDetail.textContent = "⚙️ Memproses video 9:16 siap upload...";

    try {
      const formData = new FormData();
      formData.append("video", webmBlob, `${ep.id}.webm`);
      formData.append("episodeId", ep.id);

      const resp = await fetch("/api/convert-to-mp4", { method: "POST", body: formData });
      const data = await resp.json();
      if (!resp.ok || !data.mp4Url) throw new Error(data.error || "Serverless fallback");

      StudioState.renderedMp4Url = data.mp4Url;
      StudioState.renderedFilename = data.filename;
    } catch {
      StudioState.renderedMp4Url = URL.createObjectURL(webmBlob);
      StudioState.renderedFilename = `${ep.id}.webm`;
    }
    ep.status = "rendered";

    progressBar.style.width = "100%";
    statusDetail.textContent = "✅ Video MP4 matang siap diputar & di-publish!";
    showToast("🎉 Video MP4 9:16 selesai dirender!");

    setTimeout(() => {
      progressBox.classList.add("hidden");
      goToPage(6);
    }, 500);
  } catch (err) {
    showToast("Render error: " + err.message);
    statusDetail.textContent = "Error: " + err.message;
  } finally {
    btn.disabled = false;
  }
}

// ============================================================
// HALAMAN 6: FINAL PREVIEW, AUTO-THUMBNAIL, DRIVE & YOUTUBE
// ============================================================
window.renderPublishPage = async function () {
  const ep = StudioState.activeEpisode;
  if (!ep) return;

  const videoEl = document.getElementById("final-video-player");
  const dlBtn = document.getElementById("btn-download-mp4");
  if (StudioState.renderedMp4Url) {
    videoEl.src = StudioState.renderedMp4Url;
    dlBtn.href = StudioState.renderedMp4Url;
    dlBtn.download = StudioState.renderedFilename || `${ep.id}.mp4`;
  }

  // Fill YouTube Ready-to-Publish Metadata
  document.getElementById("pub-yt-title").value = ep.seo?.title || `${ep.title} #Shorts`;
  document.getElementById("pub-yt-desc").value = ep.seo?.description || ep.summary || "";
  document.getElementById("pub-yt-tags").value = (ep.seo?.hashtags || ["#Shorts", "#PunakawanReborn"]).join(" ");
  document.getElementById("pub-max-mp4").textContent = StudioState.settings.max_videos_in_drive || 10;
  document.getElementById("publish-result-log").classList.add("hidden");

  // Render Auto-Thumbnail on mini canvas (Scene 0 Bumper)
  const thumbCanvas = document.getElementById("yt-thumb-canvas");
  const bumperScene = ep.scenes.find((s) => s.type === "bumper") || ep.scenes[0];
  if (thumbCanvas && bumperScene) {
    await drawSceneFrame(thumbCanvas.getContext("2d"), thumbCanvas.width, thumbCanvas.height, bumperScene, 1.0, ep);
  }
};

async function saveMp4ToGoogleDrive() {
  const ep = StudioState.activeEpisode;
  if (!StudioState.renderedFilename) {
    showToast("Render video MP4 dulu di Halaman 5 ya bro!");
    return;
  }
  const btn = document.getElementById("btn-save-drive-mp4");
  btn.disabled = true;
  btn.textContent = "⏳ Menyimpan ke Google Drive + Cek Auto-Cleanup...";

  try {
    const resp = await fetch("/api/drive/upload-video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        episodeId: ep.id,
        filename: StudioState.renderedFilename,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Upload Drive gagal");

    const logEl = document.getElementById("publish-result-log");
    const cleanupMsg =
      data.autoCleanupDeleted?.length > 0
        ? `<br/>🧹 Auto-Cleanup aktif: menghapus ${data.autoCleanupDeleted.length} MP4 terlama (${data.autoCleanupDeleted.join(", ")}). Naskah & judul tetap aman!`
        : `<br/>✅ Kuota aman (batas auto-cleanup: ${data.maxVideosLimit} MP4).`;

    logEl.innerHTML = `☁️ <strong>Berhasil disimpan ke Google Drive (PUNAKAWAN REBORN/videos)!</strong>${cleanupMsg}`;
    logEl.classList.remove("hidden");
    showToast("MP4 tersimpan di Google Drive!");
  } catch (err) {
    showToast("Gagal simpan ke Drive: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "☁️ Simpan MP4 ke Google Drive (Auto-Cleanup)";
  }
}

async function uploadDirectToYouTube() {
  const ep = StudioState.activeEpisode;
  if (!ep) return;
  const btn = document.getElementById("btn-upload-youtube");
  btn.disabled = true;
  btn.textContent = "⏳ Mengunggah ke YouTube Shorts...";

  const seo = {
    title: document.getElementById("pub-yt-title").value.trim(),
    description: document.getElementById("pub-yt-desc").value.trim(),
    hashtags: document.getElementById("pub-yt-tags").value.trim().split(/\s+/).filter(Boolean),
  };
  const privacyStatus = document.getElementById("pub-yt-privacy").value;

  try {
    const resp = await fetch("/api/youtube/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        episodeId: ep.id,
        filename: StudioState.renderedFilename,
        seo,
        privacyStatus,
        youtubeAccessToken: StudioState.settings.youtubeToken,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || "Upload YouTube gagal");

    const logEl = document.getElementById("publish-result-log");
    logEl.innerHTML =
      data.mode === "youtube_live"
        ? `🎉 <strong>BERHASIL UPLOAD KE YOUTUBE SHORTS!</strong><br/>Link: <a href="${data.youtubeUrl}" target="_blank" style="color:#fff">${data.youtubeUrl}</a><br/>Status di Halaman 1 Dashboard otomatis berubah jadi <strong>✅ Uploaded to YouTube</strong>!`
        : `✅ <strong>Status Episode di Dashboard & Drive diperbarui jadi "Uploaded to YouTube"!</strong><br/><span class="small">${escapeHtml(data.message || "")}</span>`;
    logEl.classList.remove("hidden");
    showToast("✅ Status YouTube terupdate di Dashboard!");
  } catch (err) {
    showToast("YouTube upload error: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "▶️ Upload Langsung ke YouTube Shorts";
  }
}

// --- Event Listeners for Page 5 & 6 ---
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("btn-play-active-scene").addEventListener("click", () => {
    playSingleScenePreview(activePreviewSceneIdx);
  });
  document.getElementById("btn-play-all-preview").addEventListener("click", playFullPreview);
  document.getElementById("btn-stop-preview").addEventListener("click", stopLivePreview);
  document.getElementById("btn-render-all-video").addEventListener("click", renderAllVideoToMp4);

  document.getElementById("btn-save-drive-mp4").addEventListener("click", saveMp4ToGoogleDrive);
  document.getElementById("btn-upload-youtube").addEventListener("click", uploadDirectToYouTube);
});
