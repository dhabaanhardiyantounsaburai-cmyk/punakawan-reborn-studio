// ============================================================
// HALAMAN 3: DUBBING STUDIO — Full Audio Auto-Split, Mic Record & TTS
// ============================================================

let activeMediaRecorder = null;
let recordingChunks = [];
let recordingSceneIdx = null;
let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  return audioCtx;
}

// Compute 30fps RMS amplitude envelope for natural audio-driven lip-sync
function computeRmsEnvelope(audioBuffer, fps = 30) {
  const channel = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  const samplesPerFrame = Math.floor(sampleRate / fps);
  const totalFrames = Math.max(1, Math.ceil(channel.length / samplesPerFrame));
  const envelope = new Float32Array(totalFrames);
  let maxRms = 0.001;

  for (let f = 0; f < totalFrames; f++) {
    const start = f * samplesPerFrame;
    const end = Math.min(channel.length, start + samplesPerFrame);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      sumSq += channel[i] * channel[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    envelope[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  // Normalize 0..1
  for (let f = 0; f < totalFrames; f++) {
    envelope[f] = Math.min(1, envelope[f] / (maxRms * 0.85));
  }
  return envelope;
}

// Encode AudioBuffer slice to WAV Blob (100% browser-native, zero dependencies)
function audioBufferSliceToWavBlob(buffer, startSec, endSec) {
  const sampleRate = buffer.sampleRate;
  const startSample = Math.max(0, Math.floor(startSec * sampleRate));
  const endSample = Math.min(buffer.length, Math.floor(endSec * sampleRate));
  const numSamples = Math.max(1, endSample - startSample);
  const channelData = buffer.getChannelData(0);

  const wavBuffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(wavBuffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, channelData[startSample + i] || 0));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([wavBuffer], { type: "audio/wav" });
}

// Detect speech segments in 1 full audio file by silence gaps
function detectSpeechSegments(buffer, threshold = 0.03, minSilenceSec = 0.35, minSpeechSec = 0.35) {
  const data = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const winSize = Math.floor(sr * 0.02); // 20ms window
  const minSilenceWins = Math.floor(minSilenceSec / 0.02);

  const isLoud = [];
  for (let i = 0; i < data.length; i += winSize) {
    let sum = 0;
    const end = Math.min(data.length, i + winSize);
    for (let j = i; j < end; j++) sum += Math.abs(data[j]);
    const avg = sum / Math.max(1, end - i);
    isLoud.push(avg > threshold);
  }

  const segments = [];
  let inSpeech = false;
  let segStart = 0;
  let silentCount = 0;

  for (let w = 0; w < isLoud.length; w++) {
    if (isLoud[w]) {
      if (!inSpeech) {
        inSpeech = true;
        segStart = w * 0.02;
      }
      silentCount = 0;
    } else if (inSpeech) {
      silentCount++;
      if (silentCount >= minSilenceWins) {
        const segEnd = (w - silentCount + 4) * 0.02;
        if (segEnd - segStart >= minSpeechSec) {
          segments.push({ start: Math.max(0, segStart - 0.08), end: Math.min(buffer.duration, segEnd + 0.08) });
        }
        inSpeech = false;
        silentCount = 0;
      }
    }
  }
  if (inSpeech) {
    const segEnd = buffer.duration;
    if (segEnd - segStart >= minSpeechSec) {
      segments.push({ start: Math.max(0, segStart - 0.08), end: segEnd });
    }
  }
  return segments;
}

function drawFullWaveform(buffer, segments) {
  const wrap = document.getElementById("full-waveform-wrap");
  wrap.classList.remove("hidden");
  const canvas = document.getElementById("full-waveform-canvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = "#16110d";
  ctx.fillRect(0, 0, w, h);

  // Highlight detected segments
  segments.forEach((seg, idx) => {
    const x1 = (seg.start / buffer.duration) * w;
    const x2 = (seg.end / buffer.duration) * w;
    ctx.fillStyle = idx % 2 === 0 ? "rgba(232, 162, 56, 0.2)" : "rgba(46, 184, 114, 0.2)";
    ctx.fillRect(x1, 0, Math.max(2, x2 - x1), h);
    ctx.fillStyle = "#E8A238";
    ctx.font = "bold 11px JetBrains Mono, monospace";
    ctx.fillText(`#${idx + 1}`, x1 + 4, 14);
  });

  // Draw waveform bars
  const data = buffer.getChannelData(0);
  const step = Math.ceil(data.length / w);
  ctx.strokeStyle = "#F6EFE6";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let x = 0; x < w; x++) {
    let min = 1, max = -1;
    const base = x * step;
    for (let j = 0; j < step; j++) {
      const v = data[base + j] || 0;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    ctx.moveTo(x, ((1 + min) * h) / 2);
    ctx.lineTo(x, ((1 + max) * h) / 2);
  }
  ctx.stroke();
}

async function splitFullAudioToLines() {
  const buffer = StudioState.fullAudioBuffer;
  const ep = StudioState.activeEpisode;
  if (!buffer || !ep) return;

  const threshold = Number(document.getElementById("silence-threshold").value);
  const dialogScenes = ep.scenes.filter((s) => s.type !== "bumper");
  let segments = detectSpeechSegments(buffer, threshold);

  // Fallback: if silence detection finds fewer than 2 segments, divide proportionally by character length of each line
  let modeNote = "";
  if (segments.length === 0) {
    const totalChars = dialogScenes.reduce((sum, s) => sum + Math.max(10, (s.text || "").length), 0);
    let cursor = 0;
    segments = dialogScenes.map((s) => {
      const share = (Math.max(10, (s.text || "").length) / totalChars) * buffer.duration;
      const seg = { start: cursor, end: Math.min(buffer.duration, cursor + share) };
      cursor += share;
      return seg;
    });
    modeNote = "Jeda diam terlalu tipis — audio dibagi proporsional mengikuti panjang teks tiap baris.";
  } else {
    modeNote = `Terdeteksi ${segments.length} segmen suara untuk ${dialogScenes.length} baris dialog!`;
  }

  drawFullWaveform(buffer, segments);
  document.getElementById("split-status-text").textContent = modeNote;

  // Assign each segment to corresponding dialog scene
  const ctx = getAudioContext();
  for (let i = 0; i < dialogScenes.length; i++) {
    const sc = dialogScenes[i];
    const seg = segments[i];
    if (!seg) continue;
    const blob = audioBufferSliceToWavBlob(buffer, seg.start, seg.end);
    const url = URL.createObjectURL(blob);
    const arrBuf = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
    const envelope = computeRmsEnvelope(decoded, 30);

    sc.duration = Number(decoded.duration.toFixed(2));
    StudioState.sceneAudio[sc.sceneNumber] = {
      url,
      blob,
      duration: decoded.duration,
      rmsEnvelope: envelope,
    };
  }

  renderDubbingPage();
  showToast("Audio penuh berhasil dipecah ke tiap baris dialog!");
}

// --- Render Page 3 ---
window.renderDubbingPage = function () {
  const ep = StudioState.activeEpisode;
  if (!ep) return;

  const dialogScenes = ep.scenes.filter((s) => s.type !== "bumper");
  const totalDur = ep.scenes.reduce((sum, s) => sum + (Number(s.duration) || 3), 0);
  document.getElementById("total-dub-duration").textContent = `${totalDur.toFixed(1)}s`;

  const listEl = document.getElementById("dubbing-lines-list");
  listEl.innerHTML = dialogScenes
    .map((sc) => {
      const audio = StudioState.sceneAudio[sc.sceneNumber];
      const color = SPEAKER_COLORS[sc.speaker] || "#E8A238";
      const isRec = recordingSceneIdx === sc.sceneNumber;

      return `
        <div class="dub-card">
          <div class="dub-card-head">
            <span class="speaker-tag">
              <span class="speaker-dot" style="background:${color}"></span>
              Scene ${sc.sceneNumber} · ${escapeHtml(sc.speaker)} (${escapeHtml(sc.emotion)})
            </span>
            <span class="badge ${audio ? "badge-yt" : "badge-draft"}">
              ${audio ? `✅ Audio ${audio.duration.toFixed(1)}s · Lip-Sync Siap` : `⏱️ Est. ${(sc.duration || 4).toFixed(1)}s`}
            </span>
          </div>
          <div class="story-dialog" style="border-left-color:${color}">${escapeHtml(sc.text)}</div>
          <div class="dub-actions">
            <button class="btn ${isRec ? "btn-danger" : "btn-primary"} btn-sm" onclick="toggleMicRecord(${sc.sceneNumber})">
              ${isRec ? "⏹ Stop Rekam" : "🎙️ Rekam Mic"}
            </button>
            <label class="btn btn-secondary btn-sm">
              📁 Upload Audio
              <input type="file" accept="audio/*" hidden onchange="handleLineAudioUpload(${sc.sceneNumber}, this.files[0])" />
            </label>
            <button class="btn btn-ghost btn-sm" onclick="previewLineTTS(${sc.sceneNumber})">🤖 Preview TTS</button>
            ${audio ? `<audio controls src="${audio.url}"></audio>` : ""}
          </div>
        </div>
      `;
    })
    .join("");
};

window.handleLineAudioUpload = async function (sceneNumber, file) {
  if (!file) return;
  try {
    const ctx = getAudioContext();
    const arrBuf = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
    const envelope = computeRmsEnvelope(decoded, 30);
    const url = URL.createObjectURL(file);

    const sc = StudioState.activeEpisode.scenes.find((s) => s.sceneNumber === sceneNumber);
    if (sc) sc.duration = Number(decoded.duration.toFixed(2));

    StudioState.sceneAudio[sceneNumber] = {
      url,
      blob: file,
      duration: decoded.duration,
      rmsEnvelope: envelope,
    };
    renderDubbingPage();
    showToast(`Audio Scene ${sceneNumber} terpasang (${decoded.duration.toFixed(1)}s)!`);
  } catch (err) {
    showToast("Gagal membaca file audio: " + err.message);
  }
};

window.toggleMicRecord = async function (sceneNumber) {
  if (activeMediaRecorder && activeMediaRecorder.state === "recording") {
    activeMediaRecorder.stop();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordingChunks = [];
    recordingSceneIdx = sceneNumber;
    activeMediaRecorder = new MediaRecorder(stream);

    activeMediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) recordingChunks.push(e.data);
    };
    activeMediaRecorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(recordingChunks, { type: "audio/webm" });
      const idx = recordingSceneIdx;
      recordingSceneIdx = null;
      await handleLineAudioUpload(idx, blob);
    };

    activeMediaRecorder.start();
    renderDubbingPage();
    showToast(`🎙️ Sedang merekam suara untuk Scene ${sceneNumber}... Klik Stop jika selesai.`);
  } catch (err) {
    showToast("Izin mikrofon tidak tersedia di browser ini: " + err.message);
  }
};

window.previewLineTTS = function (sceneNumber) {
  const sc = StudioState.activeEpisode?.scenes.find((s) => s.sceneNumber === sceneNumber);
  if (!sc || !("speechSynthesis" in window)) {
    showToast("Browser tidak mendukung Web Speech TTS.");
    return;
  }
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(sc.text);
  utt.lang = "id-ID";
  // Distinct pitch per Punakawan character!
  const pitchMap = { Petruk: 1.15, Gareng: 1.25, Bagong: 0.85, Semar: 0.72, Figuran: 1.35 };
  utt.pitch = pitchMap[sc.speaker] || 1.0;
  utt.rate = 1.05;
  window.speechSynthesis.speak(utt);
};

// --- Event Listeners for Page 3 ---
document.addEventListener("DOMContentLoaded", () => {
  const fullInput = document.getElementById("input-full-audio");
  fullInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    showToast("⏳ Menganalisis gelombang suara & mendeteksi jeda...");
    try {
      const ctx = getAudioContext();
      const arrBuf = await file.arrayBuffer();
      StudioState.fullAudioBuffer = await ctx.decodeAudioData(arrBuf.slice(0));
      document.getElementById("btn-resplit-audio").classList.remove("hidden");
      await splitFullAudioToLines();
    } catch (err) {
      showToast("Gagal memproses audio penuh: " + err.message);
    }
  });

  const slider = document.getElementById("silence-threshold");
  slider.addEventListener("input", () => {
    document.getElementById("silence-val").textContent = slider.value;
  });

  document.getElementById("btn-resplit-audio").addEventListener("click", splitFullAudioToLines);

  document.getElementById("btn-tts-all-preview").addEventListener("click", () => {
    const ep = StudioState.activeEpisode;
    if (!ep || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const pitchMap = { Petruk: 1.15, Gareng: 1.25, Bagong: 0.85, Semar: 0.72, Figuran: 1.35 };
    ep.scenes
      .filter((s) => s.type !== "bumper")
      .forEach((sc) => {
        const utt = new SpeechSynthesisUtterance(sc.text);
        utt.lang = "id-ID";
        utt.pitch = pitchMap[sc.speaker] || 1.0;
        utt.rate = 1.06;
        window.speechSynthesis.speak(utt);
      });
    showToast("🤖 Memutar preview semua dialog (TTS Gratis)...");
  });

  document.getElementById("btn-dub-next").addEventListener("click", () => goToPage(4));
});
