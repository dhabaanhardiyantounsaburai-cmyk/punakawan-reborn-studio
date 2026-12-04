const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const { GoogleGenAI } = require("@google/genai");
const { CHARACTER_BIBLE } = require("./data/character_bible");

const execFileAsync = promisify(execFile);
const app = express();
const PORT = process.env.PORT || 3456;
const APP_VERSION = "v1.8";

const IS_VERCEL = Boolean(process.env.VERCEL);
const BUNDLED_DATA_FILE = path.join(__dirname, "data", "local_index.json");
const DATA_FILE = IS_VERCEL ? "/tmp/punakawan_index.json" : BUNDLED_DATA_FILE;
const UPLOADS_DIR = IS_VERCEL ? "/tmp/uploads" : path.join(__dirname, "public", "uploads");
const RENDERS_DIR = IS_VERCEL ? "/tmp/renders" : path.join(__dirname, "public", "renders");

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(RENDERS_DIR, { recursive: true });
if (IS_VERCEL && !fs.existsSync(DATA_FILE)) {
  fs.copyFileSync(BUNDLED_DATA_FILE, DATA_FILE);
}

app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(express.static(path.join(__dirname, "public")));
if (IS_VERCEL) {
  app.use("/uploads", express.static(UPLOADS_DIR));
  app.use("/renders", express.static(RENDERS_DIR));
}

const upload = multer({ dest: UPLOADS_DIR, limits: { fileSize: 100 * 1024 * 1024 } });

// --- Helper: Read/Write Local Index & Sync to Google Drive ---
function readIndex() {
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

async function saveIndex(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
  const indexFileId = data?.drive_folders?.index_file_id;
  if (indexFileId) {
    try {
      await execFileAsync("gdrive", ["mutate", "update", indexFileId, DATA_FILE], { timeout: 15000 });
      return { synced: true };
    } catch (err) {
      console.warn("Drive index sync skipped/failed:", err.message);
      return { synced: false, error: err.message };
    }
  }
  return { synced: false };
}

async function listDriveVideos(videosFolderId) {
  try {
    const { stdout } = await execFileAsync(
      "gdrive",
      ["readonly", "ls", videosFolderId, "--json"],
      { timeout: 15000 }
    );
    const items = JSON.parse(stdout || "[]");
    return Array.isArray(items)
      ? items.filter((f) => (f.name || "").toLowerCase().endsWith(".mp4"))
      : [];
  } catch (err) {
    console.warn("List Drive videos failed:", err.message);
    return [];
  }
}

// --- API: Health, Version & AI Key Status ---
app.get("/api/health", (req, res) => {
  const gemKey = (process.env.GEMINI_API_KEY || "").trim();
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  res.json({
    version: APP_VERSION,
    hasServerGemini: Boolean(gemKey),
    hasServerGroq: Boolean(groqKey),
  });
});

// --- API: Character Bible & Config ---
app.get("/api/bible", (req, res) => {
  res.json(CHARACTER_BIBLE);
});

// --- API: Dashboard / Episodes List + Drive Video Count ---
app.get("/api/episodes", async (req, res) => {
  const data = readIndex();
  let driveVideos = [];
  if (data?.drive_folders?.videos_id) {
    driveVideos = await listDriveVideos(data.drive_folders.videos_id);
  }
  res.json({
    project: data.project,
    settings: data.settings,
    drive_folders: data.drive_folders,
    driveVideoCount: driveVideos.length,
    episodes: data.episodes || [],
  });
});

app.post("/api/episodes", async (req, res) => {
  const episode = req.body;
  if (!episode || !episode.id) {
    return res.status(400).json({ error: "Episode payload with id is required" });
  }
  const data = readIndex();
  const idx = data.episodes.findIndex((e) => e.id === episode.id);
  if (idx >= 0) {
    data.episodes[idx] = { ...data.episodes[idx], ...episode };
  } else {
    const maxNum = data.episodes.reduce((m, e) => Math.max(m, e.episodeNumber || 0), 0);
    episode.episodeNumber = episode.episodeNumber || maxNum + 1;
    episode.createdAt = episode.createdAt || new Date().toISOString();
    data.episodes.unshift(episode);
  }
  const sync = await saveIndex(data);
  res.json({ ok: true, episode: idx >= 0 ? data.episodes[idx] : episode, driveSync: sync });
});

app.delete("/api/episodes/:id", async (req, res) => {
  const data = readIndex();
  data.episodes = data.episodes.filter((e) => e.id !== req.params.id);
  const sync = await saveIndex(data);
  res.json({ ok: true, driveSync: sync });
});

app.patch("/api/settings", async (req, res) => {
  const data = readIndex();
  data.settings = { ...data.settings, ...req.body };
  const sync = await saveIndex(data);
  res.json({ ok: true, settings: data.settings, driveSync: sync });
});

// --- API: Trending Viral Ideas Today (Google News Indonesia RSS + Anti-Duplicate) ---
const FALLBACK_IDEAS = [
  {
    title: "Harga Bahan Pokok & Beras Naik Jelang Libur Panjang",
    category: "Ekonomi",
    angle: "Petruk sok jadi analis inflasi, Gareng panik gaji honorer mepet, Bagong skakmat soal harga gorengan warkop.",
    source: "Tren Ekonomi Indonesia",
  },
  {
    title: "Aturan Baru Parkir & Pungli Viral di Media Sosial",
    category: "Viral",
    angle: "Petruk bikin konten sok berani lawan jukir liar, Gareng plin-plan, Bagong ojol yang tiap hari berhadapan langsung.",
    source: "Viral Indonesia",
  },
  {
    title: "Wacana Kebijakan Baru Pemerintah & Anggaran Daerah",
    category: "Politik",
    angle: "Petruk komentari kebijakan kayak pengamat TV, Gareng berharap nasib honorer membaik, Semar kasih petuah satir tajam.",
    source: "Isu Politik Nasional",
  },
  {
    title: "Dampak Kurs Dolar & Harga BBM Global ke Kantong Rakyat",
    category: "Internasional",
    angle: "Petruk bahas geopolitik dunia sok ahli, Gareng ikut bingung, Bagong langsung hitung ongkos bensin motor ojolnya.",
    source: "Ekonomi Global",
  },
  {
    title: "Marak Penipuan Digital & Keamanan Data Pribadi",
    category: "Keamanan",
    angle: "Gareng yang melek IT jelasin bahaya phishing tapi malah hampir ketipu link promo, Petruk sok pinter, Bagong ketawa santai.",
    source: "Keamanan Siber",
  },
  {
    title: "Tren AI Gantikan Pekerjaan Manusia di Indonesia",
    category: "Teknologi",
    angle: "Petruk bangga jadi kreator AI, Gareng takut honorer diganti robot, Bagong santai karena AI belum bisa narik ojol nerobos macet.",
    source: "Viral Teknologi",
  },
];

async function fetchGoogleNewsRSS(query, category) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=id&gl=ID&ceid=ID:id`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!resp.ok) throw new Error(`RSS HTTP ${resp.status}`);
  const xml = await resp.text();
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRegex.exec(xml)) !== null && items.length < 8) {
    const block = m[1];
    const titleMatch = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
    const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);
    if (titleMatch) {
      const cleanTitle = titleMatch[1]
        .replace(/\s*-\s*[^-]+$/, "")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
      items.push({
        title: cleanTitle,
        category,
        source: sourceMatch ? sourceMatch[1].trim() : "Google News ID",
        pubDate: pubDateMatch ? pubDateMatch[1].trim() : new Date().toUTCString(),
        angle: `Satir Kedai Kopi Kyai Semar: Petruk sok analisis "${cleanTitle}", Gareng plin-plan, Bagong tutup dengan realita hidup.`,
      });
    }
  }
  return items;
}

app.get("/api/trending-ideas", async (req, res) => {
  const data = readIndex();
  const existingTitles = (data.episodes || []).map((e) =>
    `${e.title || ""} ${e.topic || ""}`.toLowerCase()
  );

  const queries = [
    { q: "politik Indonesia hari ini", cat: "Politik" },
    { q: "ekonomi harga sembako BBM Indonesia", cat: "Ekonomi" },
    { q: "viral Indonesia hari ini", cat: "Viral" },
    { q: "keamanan kriminal siber Indonesia", cat: "Keamanan" },
    { q: "berita internasional dampak Indonesia", cat: "Internasional" },
  ];

  let liveIdeas = [];
  let sourceMode = "live_rss";
  try {
    const results = await Promise.allSettled(
      queries.map((item) => fetchGoogleNewsRSS(item.q, item.cat))
    );
    for (const r of results) {
      if (r.status === "fulfilled" && r.value.length > 0) {
        liveIdeas.push(...r.value);
      }
    }
  } catch (err) {
    console.warn("RSS fetch failed:", err.message);
  }

  if (liveIdeas.length === 0) {
    liveIdeas = [...FALLBACK_IDEAS];
    sourceMode = "curated_fallback";
  }

  // Shuffle so clicking "Refresh Berita Hari Ini" surfaces fresh topics every time
  for (let i = liveIdeas.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [liveIdeas[i], liveIdeas[j]] = [liveIdeas[j], liveIdeas[i]];
  }

  // Filter anti-duplicate against episodes_index.json
  const filtered = liveIdeas.map((idea) => {
    const words = idea.title.toLowerCase().split(/\s+/).filter((w) => w.length > 4);
    const isDuplicate = existingTitles.some((existing) => {
      const hits = words.filter((w) => existing.includes(w));
      return hits.length >= 3;
    });
    return { ...idea, isDuplicate };
  });

  res.json({
    sourceMode,
    fetchedAt: new Date().toISOString(),
    ideas: filtered.slice(0, 8),
  });
});

// --- API: Generate 3 Versions of Script + Bumper + YouTube SEO ---
function buildFallback3Versions(topic, category, nextEpNum) {
  const shortTopic = topic.length > 55 ? topic.slice(0, 52) + "..." : topic;
  const upperTopic = shortTopic.toUpperCase();

  const makeBumper = (hook) => ({
    sceneNumber: 0,
    type: "bumper",
    speaker: "Narrator",
    emotion: "excited",
    text: `EPISODE #${String(nextEpNum).padStart(2, "0")} — ${hook}`,
    background: "/assets/backgrounds/kedai_kopi_full_cast.jpg",
    imagePrompt: `2D cartoon bumper Kedai Kopi Kyai Semar dengan teks clickbait "${hook}", ekspresi Punakawan heboh`,
    camera: "zoom_in",
    duration: 2.0,
  });

  return {
    v1_trio: {
      label: "Versi 1 — Trio Warkop (Petruk, Gareng, Bagong)",
      title: `${shortTopic}! Petruk Sok Ahli, Malah Kena Skakmat Bagong!`,
      bumperHook: `HEBOH! ${upperTopic.slice(0, 32)}?!`,
      summary: `Petruk sok paling paham soal ${shortTopic}, Gareng plin-plan ikut kompor, Bagong tutup pakai realita hidup.`,
      seo: {
        title: `${shortTopic}! Petruk Sok Ahli Malah Diskakmat Bagong #Shorts`,
        description: `Obrolan komedi satir di Kedai Kopi Kyai Semar membahas "${topic}".\n\nPetruk seperti biasa sok paling tahu, Gareng plin-plan, dan Bagong kasih pukulan telak!\n\n#Shorts #PunakawanReborn #KomediSatir`,
        hashtags: ["#Shorts", "#PunakawanReborn", "#KomediSatir", "#KedaiKopiKyaiSemar", `#${(category || "Viral").replace(/\s+/g, "")}`],
      },
      scenes: [
        makeBumper(`HEBOH! ${upperTopic.slice(0, 32)}?!`),
        {
          sceneNumber: 1,
          type: "dialog",
          speaker: "Petruk",
          emotion: "smug",
          text: `Bro, lu pada udah baca berita soal ${shortTopic} belum? Ini nih yang dari kemaren udah gua prediksiin!`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Petruk hoodie hitam pegang HP pamer berita "${shortTopic}" di Kedai Kopi Kyai Semar, senyum sok tahu`,
          camera: "focus_speaker",
          duration: 4.5,
        },
        {
          sceneNumber: 2,
          type: "dialog",
          speaker: "Gareng",
          emotion: "worried",
          text: `Udah dong Truk, gua kan pantengin sosmed tiap menit. Tapi ati-ati loh, isu ginian biasanya rumit dan bikin rakyat kecil bingung.`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Gareng seragam honorer khaki pakai kupluk coklat ekspresi cemas di Kedai Kopi Kyai Semar`,
          camera: "focus_speaker",
          duration: 4.8,
        },
        {
          sceneNumber: 3,
          type: "dialog",
          speaker: "Petruk",
          emotion: "bragging",
          text: `Ah elah Reng, rumit buat orang biasa. Buat konten kreator kelas dunia kayak gua mah gampang, solusinya udah ada di kepala gua semua!`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Petruk angkat dagu sombong sambil menunjuk kepalanya sendiri di warkop`,
          camera: "zoom_in",
          duration: 5.0,
        },
        {
          sceneNumber: 4,
          type: "dialog",
          speaker: "Gareng",
          emotion: "excited",
          text: `Eh seriusan Truk? Wah kalo gitu gua dukung penuh analisa lu! Keren banget sih lu, kapan-kapan ajak gua bikin konten juga dong.`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Gareng mendadak semangat plin-plan mendukung Petruk di Kedai Kopi Kyai Semar`,
          camera: "focus_speaker",
          duration: 4.8,
        },
        {
          sceneNumber: 5,
          type: "dialog",
          speaker: "Petruk",
          emotion: "mocking",
          text: `Tuh liat Bagong, ngunyah gorengan mulu. Mana ngerti dia isu besar kayak ${shortTopic}. Taunya cuma narik ojol doang, hahaha!`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Petruk tertawa meremehkan sambil menunjuk Bagong di Kedai Kopi Kyai Semar`,
          camera: "wide_warkop",
          duration: 4.6,
        },
        {
          sceneNumber: 6,
          type: "dialog",
          speaker: "Bagong",
          emotion: "deadpan",
          text: `Iya gua emang gak ngerti analisa kelas dunia lu, Truk. Yang gua tau, solusi lu belum kelar tapi kopi sama gorengan di meja ini tetep gua yang bayarin. Utang lu kemaren aja belum lunas!`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Bagong jaket ojol hijau ekspresi datar menohok menatap Petruk di Kedai Kopi Kyai Semar, punchline komedi`,
          camera: "punchline_shake",
          duration: 6.5,
        },
      ],
    },
    v2_semar: {
      label: "Versi 2 — Isu Sensitif (+ Kyai Semar)",
      title: `${shortTopic}! Bagong Skakmat, Kyai Semar Kasih Petuah Menusuk!`,
      bumperHook: `KYAI SEMAR TURUN TANGAN SOAL INI!`,
      summary: `Obrolan panas soal ${shortTopic} ditengahi Kyai Semar dengan nasihat bijak penuh sindiran satir.`,
      seo: {
        title: `${shortTopic}! Nasihat Kyai Semar Bikin Merinding Satu Warkop #Shorts`,
        description: `Punakawan Reborn Episode #${nextEpNum} — Saat isu "${topic}" bikin Petruk dan Gareng ribut, Bagong kasih sindiran realita dan Kyai Semar menutup dengan petuah satir mendalam.\n\n#Shorts #PunakawanReborn #KyaiSemar`,
        hashtags: ["#Shorts", "#PunakawanReborn", "#KyaiSemar", "#SatirIndonesia", `#${(category || "Politik").replace(/\s+/g, "")}`],
      },
      scenes: [
        makeBumper("KYAI SEMAR TURUN TANGAN SOAL INI!"),
        {
          sceneNumber: 1,
          type: "dialog",
          speaker: "Petruk",
          emotion: "smug",
          text: `Reng, lu liat gak hebohnya ${shortTopic}? Menurut gua ini jelas ada drama besar di balik layar!`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Petruk hoodie hitam serius sok pengamat bahas "${shortTopic}" di Kedai Kopi Kyai Semar`,
          camera: "focus_speaker",
          duration: 4.2,
        },
        {
          sceneNumber: 2,
          type: "dialog",
          speaker: "Gareng",
          emotion: "worried",
          text: `Ah itu kan kata lu doang Truk, kita rakyat kecil mana tau apa yang beneran terjadi di atas sana.`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Gareng honorer pakai kupluk ekspresi ragu sambil pegang gelas kopi`,
          camera: "focus_speaker",
          duration: 4.0,
        },
        {
          sceneNumber: 3,
          type: "dialog",
          speaker: "Petruk",
          emotion: "bragging",
          text: `Justru itu Reng! Harusnya yang ngurusin tuh orang-orang profesional, biar rakyat kayak kita nasibnya berubah!`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Petruk berapi-api mengangkat jari telunjuk di Kedai Kopi Kyai Semar`,
          camera: "zoom_in",
          duration: 4.4,
        },
        {
          sceneNumber: 4,
          type: "dialog",
          speaker: "Gareng",
          emotion: "excited",
          text: `Iya juga ya Truk! Biar honorer kayak gua juga dapet kejelasan nasib, nggak cuma dikasih janji manis doang.`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Gareng mengangguk semangat berubah pikiran mendukung Petruk`,
          camera: "focus_speaker",
          duration: 4.3,
        },
        {
          sceneNumber: 5,
          type: "dialog",
          speaker: "Bagong",
          emotion: "deadpan",
          text: `Mau siapapun yang duduk di atas sana, Truk, yang penting orderan ojol gua lancar. Lagian ujung-ujungnya yang bayarin kopi lu pada di sini tetep gua.`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Bagong jaket ojol hijau santai menyindir sambil makan pisang goreng di warkop`,
          camera: "punchline_shake",
          duration: 5.5,
        },
        {
          sceneNumber: 6,
          type: "dialog",
          speaker: "Semar",
          emotion: "wise",
          text: `Udah, udah, nggak usah ribut. Siapapun yang berkuasa, tugas kita tetap kerja jujur dan saling jaga. Tapi ingat satu hal: di panggung besar negeri ini, yang abadi bukan janji—melainkan kepentingan.`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Kyai Semar peci hitam singlet putih sarung batik memegang gelas kopi, senyum bijak hangat namun tajam di Kedai Kopi Kyai Semar`,
          camera: "zoom_in",
          duration: 7.2,
        },
      ],
    },
    v3_figuran: {
      label: "Versi 3 — Special Guest (+ Figuran)",
      title: `Ada Cewek Cantik di Warkop! Petruk Malu Sendiri Bahas ${shortTopic.slice(0, 25)}`,
      bumperHook: `PETRUK CAPER KE CEWEK, MALAH ZONK!`,
      summary: `Petruk sok pamer wawasan soal ${shortTopic} di depan pelanggan cewek warkop, malah dibongkar Bagong.`,
      seo: {
        title: `Petruk Caper di Warkop Bahas ${shortTopic.slice(0, 30)}, Malah Kena Mental! #Shorts`,
        description: `Ada pelanggan baru di Kedai Kopi Kyai Semar! Petruk langsung mode sok pinter bahas "${topic}", tapi Bagong datang merusak suasana!\n\n#Shorts #PunakawanReborn #KomediWarkop`,
        hashtags: ["#Shorts", "#PunakawanReborn", "#KomediWarkop", "#Skakmat", "#Viral"],
      },
      scenes: [
        makeBumper("PETRUK CAPER KE CEWEK, MALAH ZONK!"),
        {
          sceneNumber: 1,
          type: "dialog",
          speaker: "Figuran",
          emotion: "cheerful",
          text: `Permisi mas, kopi susunya satu ya. Eh mas-mas lagi pada bahas berita ${shortTopic} ya?`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon wanita muda ramah pelanggan baru datang ke Kedai Kopi Kyai Semar sambil tersenyum`,
          camera: "focus_speaker",
          duration: 4.2,
        },
        {
          sceneNumber: 2,
          type: "dialog",
          speaker: "Petruk",
          emotion: "bragging",
          text: `Wah bener banget mba! Kebetulan saya pengamat sekaligus konten kreator. Kalau mba butuh penjelasan mendalam soal itu, saya udah khatam luar kepala!`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Petruk hoodie hitam langsung sok keren merapikan rambut caper di depan pelanggan wanita di warkop`,
          camera: "zoom_in",
          duration: 5.2,
        },
        {
          sceneNumber: 3,
          type: "dialog",
          speaker: "Gareng",
          emotion: "excited",
          text: `Iya mba, Petruk ini jenius banget! Baru semenit lalu saya ragu, eh sekarang saya langsung ngefans sama analisanya.`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Gareng honorer pakai kupluk ikut mengompori dengan ekspresi polos di warkop`,
          camera: "focus_speaker",
          duration: 4.5,
        },
        {
          sceneNumber: 4,
          type: "dialog",
          speaker: "Bagong",
          emotion: "deadpan",
          text: `Hati-hati mba, dia emang khatam ngomongin isu nasional. Cuma satu hal yang dia lupa melulu: bayar kopi sama gorengannya sendiri. Mba jangan mau ditraktir dia, ujungnya saya lagi yang nombokin.`,
          background: "/assets/backgrounds/kedai_kopi_semar.jpg",
          imagePrompt: `2D cartoon Bagong jaket ojol hijau muka datar membongkar aib Petruk di depan pelanggan wanita, Petruk melongo`,
          camera: "punchline_shake",
          duration: 6.5,
        },
      ],
    },
  };
}

app.post("/api/generate-scripts", async (req, res) => {
  const { topic, category, geminiApiKey, groqApiKey, primaryProvider } = req.body || {};
  if (!topic || !topic.trim()) {
    return res.status(400).json({ error: "Topik/ide cerita wajib diisi!" });
  }

  const data = readIndex();
  const nextEpNum = (data.episodes || []).reduce((m, e) => Math.max(m, e.episodeNumber || 0), 0) + 1;
  const pastTopics = (data.episodes || [])
    .slice(0, 30)
    .map((e) => `- EP#${e.episodeNumber}: ${e.title} (${e.topic})`)
    .join("\n");

  const finalGroqKey = (groqApiKey || process.env.GROQ_API_KEY || "").trim();
  const finalGeminiKey = (geminiApiKey || process.env.GEMINI_API_KEY || "").trim();

  if (!finalGroqKey && !finalGeminiKey) {
    const versions = buildFallback3Versions(topic.trim(), category || "Viral", nextEpNum);
    return res.json({
      mode: "builtin_template",
      providerUsed: "Template Bawaan",
      episodeNumber: nextEpNum,
      versions,
      note: "Belum ada API Key. Masukkan Groq dan/atau Gemini API Key gratis di ⚙️ Settings.",
    });
  }

  function buildComedyDraftPrompt(verKey) {
    const versionSpec = {
      v1_trio: {
        label: "Versi 1 — Trio Warkop (Petruk, Gareng, Bagong)",
        cast: "HANYA Petruk, Gareng, dan Bagong.",
        ending: "Ditutup oleh PUNCHLINE SKAKMAT dari Bagong di baris terakhir yang menyindir ironi topik ini dan langsung membungkam Petruk.",
      },
      v2_semar: {
        label: "Versi 2 — Isu Sensitif (+ Kyai Semar)",
        cast: "Petruk, Gareng, Bagong, lalu Kyai Semar HANYA di baris paling terakhir.",
        ending: "Setelah Bagong kasih sindiran realita rakyat kecil, Kyai Semar menutup di baris terakhir dengan 1 kalimat bijak-satir yang tenang tapi menohok.",
      },
      v3_figuran: {
        label: "Versi 3 — Special Guest (+ Figuran)",
        cast: "Petruk, Gareng, Bagong, dan 1 Figuran (misal cewek pelanggan warkop / ibu-ibu warga).",
        ending: "Petruk caper & sok pinter di depan Figuran, Gareng ikut kompor, lalu Bagong kasih punchline skakmat yang bikin Petruk malu di depan Figuran.",
      },
    }[verKey];

    return `Kamu adalah KOMIKA & PENULIS SKENARIO KOMEDI SATIR INDONESIA (gaya Stand Up Comedy Indonesia, Warkop DKI, dan obrolan warkop asli Jakarta/Jawa).

TOPIK BERITA: "${topic.trim()}" (Kategori: ${category || "Umum"})
FORMAT: ${versionSpec.label}
PEMERAN: ${versionSpec.cast}
PENUTUP: ${versionSpec.ending}

KARAKTER:
- Petruk: Konten kreator sok pintar, suka bikin teori ngawur dengan percaya diri tinggi, suka ngeremehin Bagong.
- Gareng: Pegawai honorer yang rajin baca berita tapi PLIN-PLAN parah (baris pertama ngingetin hati-hati, begitu Petruk kasih alasan konyol, Gareng langsung berubah pikiran mendukung 100%).
- Bagong: Driver Ojol kalem, bicara pendek-pendek tapi cerdas, pakai logika rakyat kecil sehari-hari untuk MEN-SKAKMAT omongan halu Petruk.
- Semar (khusus Versi 2): Pemilik warkop, bijak, kalimatnya singkat, dalam, dan satir.
- Figuran (khusus Versi 3): Pelanggan warkop yang ikut mancing obrolan.

STANDAR KUALITAS KOMEDI WAJIB (BACA BAIK-BAIK!):
1. CARI IRONI NYATANYA DULU! Komedi satir lucu karena kontras antara *omongan manis/teori sok pinter* vs *kenyataan pahit rakyat kecil*.
   Contoh gaya satir tajam: kalau bahas program makan gratis yang dikorupsi → sindir kontrasnya: *"katanya buat gizi anak sekolah, tapi yang makin gendut malah dompet panitianya"*.
2. BAHASA INDONESIA ASLI 100% NATURAL! Pakai gaya ngobrol warkop sehari-hari (gua/lu, Truk, Reng, Gong, "elah", "seriusan lu?", "lah kok malah...").
   DILARANG KERAS bahasa kaku terjemahan Inggris seperti "buat diri", "korupsi-plus", atau istilah ngarang yang tidak dipakai orang Indonesia!
3. WAJIB GANTIAN PEMBICARA tiap baris (jangan ada karakter yang ngomong 2 baris berturut-turut) dan setiap baris WAJIB langsung membalas kalimat sebelumnya!
4. PANJANG: Tulis tepat 8 sampai 10 baris dialog singkat (masing-masing 1–2 kalimat biar enak didubbing).
5. DILARANG mengulang joke "bayarin kopi/gorengan" atau "utang cepek". Punchline Bagong harus 100% relevan ke topik "${topic.trim()}".

Tulis langsung dalam format teks naskah murni seperti ini (tanpa penjelasan lain):
JUDUL_CLICKBAIT: ...
BUMPER_HOOK: ... (maksimal 6 kata HURUF KAPITAL)
RINGKASAN: ...
DIALOG:
Petruk (smug): ...
Gareng (worried): ...
Petruk (bragging): ...
Gareng (excited): ...
...`;
  }

  function parseDraftToVersionObj(verKey, rawDraft) {
    const labelMap = {
      v1_trio: "Versi 1 — Trio Warkop (Petruk, Gareng, Bagong)",
      v2_semar: "Versi 2 — Isu Sensitif (+ Kyai Semar)",
      v3_figuran: "Versi 3 — Special Guest (+ Figuran)",
    };
    // Strip any <think>...</think> blocks from reasoning models like Qwen3
    const cleaned = String(rawDraft || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

    const titleMatch = cleaned.match(/JUDUL_CLICKBAIT\s*:\s*(.+)/i);
    const hookMatch = cleaned.match(/BUMPER_HOOK\s*:\s*(.+)/i);
    const sumMatch = cleaned.match(/RINGKASAN\s*:\s*(.+)/i);

    const title = (titleMatch ? titleMatch[1] : `${topic.trim()} — Satir Punakawan`).replace(/^["']|["']$/g, "").trim();
    const bumperHook = (hookMatch ? hookMatch[1] : title.slice(0, 35)).replace(/^["']|["']$/g, "").toUpperCase().trim();
    const summary = (sumMatch ? sumMatch[1] : `Obrolan satir Kedai Kopi Kyai Semar soal ${topic.trim()}.`).trim();

    const scenes = [
      {
        sceneNumber: 0,
        type: "bumper",
        speaker: "Narrator",
        emotion: "excited",
        text: `EPISODE #${String(nextEpNum).padStart(2, "0")} — ${bumperHook}`,
        background: "/assets/backgrounds/kedai_kopi_full_cast.jpg",
        imagePrompt: `2D cartoon bumper Kedai Kopi Kyai Semar dengan judul clickbait "${bumperHook}"`,
        camera: "zoom_in",
        duration: 2.0,
      },
    ];

    const lines = cleaned.split(/\r?\n/);
    const validSpeakers = ["Petruk", "Gareng", "Bagong", "Semar", "Figuran"];
    const validEmotions = ["smug", "bragging", "mocking", "worried", "excited", "deadpan", "wise", "cheerful", "panicked"];

    let sceneNo = 1;
    for (const line of lines) {
      const m = line.match(/^\s*(?:\d+[\.\)]\s*)?\*{0,2}(Petruk|Gareng|Bagong|Semar|Figuran)\*{0,2}\s*(?:\(([^)]+)\))?\s*:\s*(.+)$/i);
      if (!m) continue;
      const rawSpeaker = m[1];
      const speaker = validSpeakers.find((s) => s.toLowerCase() === rawSpeaker.toLowerCase()) || "Petruk";
      let emotion = (m[2] || "").toLowerCase().trim();
      if (!validEmotions.includes(emotion)) {
        emotion =
          speaker === "Bagong"
            ? "deadpan"
            : speaker === "Semar"
            ? "wise"
            : speaker === "Gareng"
            ? "worried"
            : "smug";
      }
      const text = m[3].replace(/^["']|["']$/g, "").trim();
      if (!text) continue;

      const isPunchline = speaker === "Bagong" && sceneNo >= 6;
      const camera =
        isPunchline
          ? "punchline_shake"
          : speaker === "Semar"
          ? "zoom_in"
          : sceneNo % 4 === 0
          ? "wide_warkop"
          : "focus_speaker";

      scenes.push({
        sceneNumber: sceneNo,
        type: "dialog",
        speaker,
        emotion,
        text,
        background: "/assets/backgrounds/kedai_kopi_semar.jpg",
        imagePrompt: `2D cartoon ${speaker} (${emotion}) di Kedai Kopi Kyai Semar membahas "${topic.trim()}"`,
        camera,
        duration: Number(Math.max(2.6, Math.min(7.5, text.split(/\s+/).length * 0.34 + 1.0)).toFixed(1)),
      });
      sceneNo++;
    }

    if (scenes.length < 4) {
      throw new Error("Format dialog AI terlalu pendek/tidak terbaca");
    }

    return {
      label: labelMap[verKey],
      title,
      bumperHook,
      summary,
      seo: {
        title: `${title.slice(0, 88)} #Shorts`,
        description: `${summary}\n\nObrolan komedi satir di Kedai Kopi Kyai Semar! Tonton sampai punchline Bagong di akhir!\n\n#Shorts #PunakawanReborn #KomediSatir #KedaiKopiKyaiSemar`,
        hashtags: ["#Shorts", "#PunakawanReborn", "#KomediSatir", "#KedaiKopiKyaiSemar", `#${(category || "Viral").replace(/\s+/g, "")}`],
      },
      scenes,
    };
  }

  async function discoverGroqModels(key) {
    let candidateModels = [
      "moonshotai/kimi-k2-instruct",
      "meta-llama/llama-4-maverick-17b-128e-instruct",
      "qwen/qwen3-32b",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "llama-3.3-70b-versatile",
      "openai/gpt-oss-120b",
    ];
    try {
      const mResp = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(8000),
      });
      if (mResp.ok) {
        const mJson = await mResp.json();
        const available = (mJson.data || [])
          .map((m) => m.id)
          .filter(
            (id) =>
              id &&
              !/whisper|tts|guard|embed|moderation|orpheus|playai|allam|safeguard|prompt|compound/i.test(id)
          );
        if (available.length > 0) {
          // Prioritize models with the strongest natural Indonesian comedy fluency (demote gpt-oss!)
          const preferredOrder = [
            /kimi-k2/i,
            /llama-4-maverick/i,
            /qwen.*32b/i,
            /llama-4-scout/i,
            /llama-3\.3-70b/i,
            /deepseek/i,
            /70b/i,
            /gpt-oss-120b/i,
            /llama-3\.1-8b/i,
          ];
          const ranked = [];
          for (const rx of preferredOrder) {
            for (const id of available) {
              if (rx.test(id) && !ranked.includes(id)) ranked.push(id);
            }
          }
          for (const id of available) {
            if (!ranked.includes(id)) ranked.push(id);
          }
          candidateModels = ranked.slice(0, 5);
        }
      }
    } catch (e) {
      console.warn("Groq model list fetch skipped:", e.message);
    }
    return candidateModels;
  }

  async function callGroqSingle(key, modelId, verKey) {
    const gResp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: modelId,
        temperature: 0.72,
        messages: [
          {
            role: "system",
            content:
              "Kamu komika & penulis komedi satir Indonesia asli. Tulis dialog warkop yang benar-benar natural, lucu, nyambung antar baris, dan bebas bahasa terjemahan kaku.",
          },
          { role: "user", content: buildComedyDraftPrompt(verKey) },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });
    const gJson = await gResp.json();
    if (!gResp.ok) throw new Error(gJson?.error?.message || `Groq HTTP ${gResp.status}`);
    const content = gJson?.choices?.[0]?.message?.content || "";
    return parseDraftToVersionObj(verKey, content);
  }

  async function callGroq(key) {
    const candidateModels = await discoverGroqModels(key);
    let lastGroqErr = null;
    for (const modelId of candidateModels) {
      try {
        const [v1, v2, v3] = await Promise.all([
          callGroqSingle(key, modelId, "v1_trio"),
          callGroqSingle(key, modelId, "v2_semar"),
          callGroqSingle(key, modelId, "v3_figuran"),
        ]);
        return {
          providerUsed: `⚡ Groq (${modelId})`,
          versions: { v1_trio: v1, v2_semar: v2, v3_figuran: v3 },
        };
      } catch (err) {
        lastGroqErr = `${modelId}: ${err.message}`;
        console.warn("Groq model attempt failed:", lastGroqErr);
      }
    }
    throw new Error(lastGroqErr || "Groq gagal merespons");
  }

  async function callGeminiSingle(ep, genConfig, verKey) {
    const resp = await fetch(ep.url, {
      method: "POST",
      headers: ep.headers,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: buildComedyDraftPrompt(verKey) }] }],
        generationConfig: genConfig,
      }),
      signal: AbortSignal.timeout(45000),
    });
    const json = await resp.json();
    if (!resp.ok) throw new Error(json?.error?.message || `HTTP ${resp.status}`);
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return parseDraftToVersionObj(verKey, rawText);
  }

  async function callGemini(key) {
    const modelsToTry = ["gemini-2.5-flash", "gemini-2.0-flash"];
    const endpointsToTry = [
      (m) => ({
        label: `✨ Gemini AI Studio (${m})`,
        url: `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`,
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      }),
      (m) => ({
        label: `✨ Gemini Vertex (${m})`,
        url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${m}:generateContent?key=${encodeURIComponent(key)}`,
        headers: { "Content-Type": "application/json" },
      }),
    ];

    let lastErr = null;
    for (const modelName of modelsToTry) {
      const genConfig = { temperature: 0.72 };
      if (modelName.includes("2.5")) genConfig.thinkingConfig = { thinkingBudget: 0 };
      for (const buildEp of endpointsToTry) {
        const ep = buildEp(modelName);
        try {
          const [v1, v2, v3] = await Promise.all([
            callGeminiSingle(ep, genConfig, "v1_trio"),
            callGeminiSingle(ep, genConfig, "v2_semar"),
            callGeminiSingle(ep, genConfig, "v3_figuran"),
          ]);
          return {
            providerUsed: ep.label,
            versions: { v1_trio: v1, v2_semar: v2, v3_figuran: v3 },
          };
        } catch (mErr) {
          lastErr = `${ep.label}: ${mErr.message}`;
        }
      }
    }
    throw new Error(lastErr || "Gemini gagal merespons");
  }

  // Build ordered provider attempt queue (Primary → Backup Failover)
  const queue = [];
  if (primaryProvider === "gemini") {
    if (finalGeminiKey) queue.push({ name: "Gemini", fn: () => callGemini(finalGeminiKey) });
    if (finalGroqKey) queue.push({ name: "Groq", fn: () => callGroq(finalGroqKey) });
  } else {
    if (finalGroqKey) queue.push({ name: "Groq", fn: () => callGroq(finalGroqKey) });
    if (finalGeminiKey) queue.push({ name: "Gemini", fn: () => callGemini(finalGeminiKey) });
  }

  const errors = [];
  for (let i = 0; i < queue.length; i++) {
    try {
      const result = await queue[i].fn();
      return res.json({
        mode: "gemini_ai",
        providerUsed: result.providerUsed,
        usedBackup: i > 0,
        failedPrimary: i > 0 ? errors[0] : null,
        episodeNumber: nextEpNum,
        versions: result.versions,
      });
    } catch (err) {
      errors.push(`${queue[i].name}: ${err.message}`);
      console.warn(`Provider ${queue[i].name} failed, trying backup...`, err.message);
    }
  }

  const versions = buildFallback3Versions(topic.trim(), category || "Viral", nextEpNum);
  return res.json({
    mode: "builtin_fallback_after_error",
    providerUsed: "Template Bawaan",
    episodeNumber: nextEpNum,
    versions,
    warning: `⚠️ Semua AI gagal (${errors.join(" | ").slice(0, 240)}). Sementara memakai template bawaan 6 baris.`,
  });
});

// --- API: Scene Image Generation (Free Pollinations.ai or Studio Asset) & Upload ---
app.post("/api/generate-scene-image", async (req, res) => {
  const { prompt, mode } = req.body || {};
  if (mode === "studio_warkop") {
    return res.json({
      imageUrl: "/assets/backgrounds/kedai_kopi_semar.jpg",
      mode: "studio_warkop",
    });
  }
  const fullPrompt = `2D clean Indonesian cartoon illustration, thick dark outlines, warm golden hour lighting, Kedai Kopi Kyai Semar comic style: ${prompt || "Indonesian coffee stall comedy scene"}`;
  const seed = Math.floor(Math.random() * 999999);
  const pollinationsUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=720&height=1280&seed=${seed}&nologo=true`;
  res.json({
    imageUrl: pollinationsUrl,
    mode: "pollinations_free",
    seed,
  });
});

app.post("/api/upload-scene-image", upload.single("image"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const ext = path.extname(req.file.originalname) || ".png";
  const newName = `scene_${Date.now()}${ext}`;
  const dest = path.join(UPLOADS_DIR, newName);
  fs.renameSync(req.file.path, dest);
  res.json({ imageUrl: `/uploads/${newName}` });
});

// --- API: Convert WebM Render from Browser Canvas to Standard MP4 (H.264/AAC) via FFmpeg ---
app.post("/api/convert-to-mp4", upload.single("video"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Video blob required" });
  const epId = (req.body.episodeId || `ep_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "");
  const outFilename = `${epId}_${Date.now()}.mp4`;
  const outPath = path.join(RENDERS_DIR, outFilename);

  try {
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        req.file.path,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        outPath,
      ],
      { timeout: 120000 }
    );
    fs.unlink(req.file.path, () => {});
    res.json({
      ok: true,
      mp4Url: `/renders/${outFilename}`,
      filename: outFilename,
      sizeBytes: fs.statSync(outPath).size,
    });
  } catch (err) {
    console.error("FFmpeg convert error:", err.message);
    // Fallback: serve original webm if ffmpeg failed
    const webmName = `${epId}_${Date.now()}.webm`;
    const webmPath = path.join(RENDERS_DIR, webmName);
    fs.renameSync(req.file.path, webmPath);
    res.json({
      ok: true,
      mp4Url: `/renders/${webmName}`,
      filename: webmName,
      warning: "FFmpeg conversion fallback to WebM: " + err.message,
    });
  }
});

// --- API: Upload MP4 to Google Drive + Auto-Cleanup Rolling Window (10-15 Videos) ---
app.post("/api/drive/upload-video", async (req, res) => {
  const { episodeId, filename } = req.body || {};
  if (!filename) return res.status(400).json({ error: "filename is required" });

  const localPath = path.join(RENDERS_DIR, path.basename(filename));
  if (!fs.existsSync(localPath)) {
    return res.status(404).json({ error: "Rendered video file not found on server" });
  }

  const data = readIndex();
  const videosFolderId = data?.drive_folders?.videos_id;
  const maxVideos = data?.settings?.max_videos_in_drive || 10;
  const autoCleanup = data?.settings?.auto_cleanup_enabled !== false;

  try {
    const { stdout } = await execFileAsync(
      "gdrive",
      ["mutate", "upload", localPath, "--parent", videosFolderId],
      { timeout: 60000 }
    );
    const idMatch = stdout.match(/ID:\s*([a-zA-Z0-9_-]+)/);
    const driveVideoId = idMatch ? idMatch[1] : null;

    // Auto-cleanup oldest MP4s if exceeding maxVideos (keep episodes_index.json intact!)
    let deletedOldFiles = [];
    if (autoCleanup && videosFolderId) {
      const existingVideos = await listDriveVideos(videosFolderId);
      if (existingVideos.length > maxVideos) {
        const sorted = existingVideos.sort(
          (a, b) => new Date(a.createdTime || 0) - new Date(b.createdTime || 0)
        );
        const toDelete = sorted.slice(0, existingVideos.length - maxVideos);
        for (const oldVid of toDelete) {
          try {
            await execFileAsync("gdrive", ["mutate", "trash", oldVid.id], { timeout: 15000 });
            deletedOldFiles.push(oldVid.name);
          } catch (e) {
            console.warn("Failed to auto-trash old video:", oldVid.name, e.message);
          }
        }
      }
    }

    // Update episode record
    const ep = data.episodes.find((e) => e.id === episodeId);
    if (ep) {
      ep.driveVideoId = driveVideoId;
      ep.status = "rendered";
      ep.savedToDriveAt = new Date().toISOString();
    }
    await saveIndex(data);

    res.json({
      ok: true,
      driveVideoId,
      driveFolderUrl: `https://drive.google.com/drive/folders/${videosFolderId}`,
      autoCleanupDeleted: deletedOldFiles,
      maxVideosLimit: maxVideos,
    });
  } catch (err) {
    console.error("Drive video upload error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// --- API: Direct Upload to YouTube Shorts (Zero Download to Phone!) ---
app.post("/api/youtube/upload", async (req, res) => {
  const { episodeId, filename, seo, privacyStatus, youtubeAccessToken } = req.body || {};
  const data = readIndex();
  const ep = data.episodes.find((e) => e.id === episodeId);

  // If user provides a real YouTube OAuth Access Token, perform real resumable upload via YouTube Data API v3
  if (youtubeAccessToken && filename) {
    const localPath = path.join(RENDERS_DIR, path.basename(filename));
    if (!fs.existsSync(localPath)) {
      return res.status(404).json({ error: "Video file not found for YouTube upload" });
    }
    try {
      const fileBuffer = fs.readFileSync(localPath);
      const metadata = {
        snippet: {
          title: (seo?.title || ep?.title || "Punakawan Reborn #Shorts").slice(0, 100),
          description: seo?.description || ep?.summary || "Punakawan Reborn Komedi Satir #Shorts",
          tags: (seo?.hashtags || ["#Shorts", "#PunakawanReborn"]).map((t) => t.replace(/^#/, "")),
          categoryId: "23", // Comedy
        },
        status: {
          privacyStatus: privacyStatus || "unlisted",
          selfDeclaredMadeForKids: false,
        },
      };

      const initResp = await fetch(
        "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${youtubeAccessToken}`,
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Length": String(fileBuffer.length),
            "X-Upload-Content-Type": "video/mp4",
          },
          body: JSON.stringify(metadata),
        }
      );

      if (!initResp.ok) {
        const errText = await initResp.text();
        return res.status(initResp.status).json({ error: `YouTube API Error: ${errText}` });
      }

      const uploadUrl = initResp.headers.get("location");
      const putResp = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "video/mp4",
          "Content-Length": String(fileBuffer.length),
        },
        body: fileBuffer,
      });

      if (!putResp.ok) {
        const errText = await putResp.text();
        return res.status(putResp.status).json({ error: `YouTube Upload PUT Error: ${errText}` });
      }

      const ytData = await putResp.json();
      const youtubeUrl = `https://youtube.com/shorts/${ytData.id}`;

      if (ep) {
        ep.youtubeStatus = "uploaded";
        ep.youtubeUrl = youtubeUrl;
        ep.youtubeUploadedAt = new Date().toISOString();
        ep.status = "published";
        await saveIndex(data);
      }

      return res.json({
        ok: true,
        mode: "youtube_live",
        youtubeVideoId: ytData.id,
        youtubeUrl,
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // Test/Mark-as-Published flow if YouTube OAuth token isn't connected yet
  const simulatedId = `demo_${Date.now().toString(36)}`;
  const simulatedUrl = `https://youtube.com/shorts/${simulatedId}`;
  if (ep) {
    ep.youtubeStatus = "uploaded";
    ep.youtubeUrl = simulatedUrl;
    ep.youtubeUploadedAt = new Date().toISOString();
    ep.status = "published";
    await saveIndex(data);
  }
  return res.json({
    ok: true,
    mode: "simulated_until_oauth",
    youtubeUrl: simulatedUrl,
    message:
      "Status di Dashboard & Google Drive sudah ditandai Uploaded to YouTube! Masukkan YouTube OAuth Token di Settings untuk upload langsung ke channel YouTube asli.",
  });
});

if (require.main === module) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🎬 Punakawan Reborn Studio running at http://localhost:${PORT}`);
  });
}

module.exports = app;
