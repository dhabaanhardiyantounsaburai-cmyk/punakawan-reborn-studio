# ☕ Punakawan Reborn Studio

Web App Asisten Sutradara 2D Komedi Satir (**Kedai Kopi Kyai Semar**) — Mobile-First (bisa dikerjain dari HP maupun PC), 100% Free Stack.

## Fitur 6 Halaman
1. **Dashboard & Arsip**: Daftar episode lengkap dengan tanggal/jam dibuat, status `Draft` / `MP4 Siap Upload` / `Uploaded to YouTube`, dan meteran Auto-Delete MP4 (10/15 video) di Google Drive.
2. **Ide Viral Hari Ini & Writer's Room**: Ambil berita terbaru Google News Indonesia (Politik, Ekonomi, Keamanan, Internasional, Viral), anti-duplikat, lalu generate sekaligus **3 Versi Naskah** (*Trio Warkop*, *+Kyai Semar*, *+Figuran*) lengkap dengan Bumper Clickbait & Paket SEO YouTube.
3. **Dubbing Studio**: Upload 1 file audio penuh (auto-split berdasarkan jeda diam + waveform), rekam langsung dari mic HP/PC, upload per baris, atau preview TTS Indonesia gratis.
4. **Storyboard & Image per Scene**: Kartu per scene (termasuk Scene 0 Bumper), prompt gambar yang bisa diedit, generate/regenerate AI gratis, latar Kedai Kopi, dan upload gambar custom.
5. **Animasi 2D & Lip-Sync per Scene**: Preview 9:16 live dengan gerak bibir sinkron gelombang suara, mata kedip otomatis, kamera dinamis, subtitle gaya TikTok, dan render semua ke MP4 (H.264/AAC) via FFmpeg.
6. **Final Preview & Publish**: Play MP4 matang, simpan ke Google Drive (`Generate Vidio AI/PUNAKAWAN REBORN/videos` + auto-cleanup), upload langsung ke YouTube Shorts tanpa download ke HP, atau download MP4 untuk TikTok/IG Reels.

## Deploy Gratis ke Online (Render.com)
1. Buka [Render.com](https://render.com) dan login dengan GitHub.
2. Pilih **New + → Blueprint** dan pilih repository `punakawan-reborn-studio` ini (region Singapore, plan Free, FFmpeg otomatis terpasang via `Dockerfile`).
3. Setelah deploy selesai (~2 menit), buka URL `https://punakawan-reborn-studio.onrender.com` langsung dari browser HP atau PC!
