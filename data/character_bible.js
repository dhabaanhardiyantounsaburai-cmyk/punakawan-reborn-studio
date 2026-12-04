const CHARACTER_BIBLE = {
  setting: {
    name: "Kedai Kopi Kyai Semar",
    description:
      "Warkop sederhana penuh kehangatan di pinggir jalan Indonesia, ada meja kayu panjang, kopi hitam, pisang goreng, gorengan, dan helm ojol di atas meja. Tempat nongkrong ikonik Punakawan Reborn.",
    visualStyle:
      "2D clean cartoon illustration, thick dark outlines, warm golden-hour lighting, expressive Indonesian comic faces, consistent with Kedai Kopi Kyai Semar master art.",
  },
  characters: {
    Petruk: {
      role: "Pembuka Masalah / Setup / Pemicu",
      persona:
        "Konten kreator sok tahu, nyebelin, suka halu & lebay (misal ngaku belajar dari Warren Buffett sebelum Indonesia merdeka), merasa paling pintar, sering meremehkan Bagong.",
      appearance:
        "Pria tinggi kurus, hidung panjang khas, rambut hitam jabrik, senyum licik sok pintar, pakai hoodie hitam, celana jeans, sneakers, sering pegang HP.",
      subtitleColor: "#F5B841",
      avatar: "/assets/characters/petruk.png",
      emotions: ["smug", "bragging", "mocking", "shocked", "annoyed"],
    },
    Gareng: {
      role: "Kompor / Amplifier (Plin-Plan)",
      persona:
        "Pegawai honorer yang sebenarnya melek teknologi dan rajin mantau berita/sosmed, tapi super plin-plan dan nggak punya pendirian. Awalnya ngingetin hati-hati, sedetik kemudian langsung dukung dan mau ikut-ikutan.",
      appearance:
        "Pria pendek kurus, pakai kupluk coklat, seragam PNS/honorer warna khaki, tas selempang hitam, ekspresi sering cemas/panik atau mendadak antusias.",
      subtitleColor: "#6EC6FF",
      avatar: "/assets/characters/gareng.png",
      emotions: ["worried", "excited", "confused", "smug", "panicked"],
    },
    Bagong: {
      role: "Gong / Punchline Pamungkas",
      persona:
        "Driver Ojol yang kelihatan santai, polos, dan nggak banyak bicara (sering sambil ngunyah gorengan). Tapi setiap kali buka suara, kalimatnya selalu menohok dan langsung men-skakmat kesombongan Petruk pakai realita hidup sehari-hari. Running gag: kopi & gorengan yang dimakan mereka selalu Bagong yang bayarin, atau nagih utang cepek Petruk.",
      appearance:
        "Pria pendek gempal pipi bulat, rambut cepak, pakai jaket Ojol hijau dengan kaos putih dalaman, celana pendek, sandal jepit, senyum polos tapi tengil.",
      subtitleColor: "#42D68A",
      avatar: "/assets/characters/bagong.png",
      emotions: ["deadpan", "chewing", "smirk", "innocent", "savage"],
    },
    Semar: {
      role: "Penutup Bijak-Satir (Khusus Isu Sensitif)",
      persona:
        "Pemilik Kedai Kopi Kyai Semar yang bijaksana dan tenang. Jarang ikut nimbrung obrolan receh, tapi muncul khusus saat mereka membahas isu sensitif/politik/sosial besar untuk menengahi dengan nasihat bijak yang tetap mengandung sindiran satir mendalam.",
      appearance:
        "Pria tua tambun berwibawa, peci hitam, rambut putih di samping, kaos singlet putih, sarung batik coklat, sandal jepit, memegang gelas kopi, senyum hangat.",
      subtitleColor: "#FFF3DC",
      avatar: "/assets/characters/semar.png",
      emotions: ["wise", "calm", "smiling", "serious"],
    },
    Figuran: {
      role: "Pemanis Jalan Cerita (Opsional / Versi 3)",
      persona:
        "Karakter tamu yang muncul sesekali sebagai pemanis atau pemicu adegan (misal: cewek pelanggan warkop, ibu-ibu kompleks, tukang parkir, atau pelanggan ojol).",
      appearance:
        "Karakter 2D kartun gaya Indonesia modern yang serasi dengan Kedai Kopi Kyai Semar.",
      subtitleColor: "#FF8A7A",
      avatar: "/assets/characters/bagong.png",
      emotions: ["cheerful", "surprised", "annoyed", "neutral"],
    },
  },
  fewShotExamples: `
CONTOH 1 (VERSI 1 - TRIO WARKOP: Petruk, Gareng, Bagong — Topik Ekonomi/IHSG):
Petruk: Lu orang pada tau gak IHSG lagi turun nih bro. Kesempatan emas nih gua borong saham, mumpung murah.
Gareng: Eh bener banget truk, tapi ati-ati loh kalau mau borong saham. Jangan saham gorengan yang lu beli.
Petruk: Tenang aja Reng, gua udah belajar saham langsung dari Warren Buffett. Bahkan sebelum Indonesia merdeka gua udah belajar saham.
Gareng: Eh seriusan Truk? Kalo gitu gua dukung deh keputusan lu. Rencana lu mau beli saham apaan truk? Nanti gua ikut investasi deh.
Petruk: Rencana gua mau beli saham di bidang pertambangan reng. 1 lot harganya masih lebih murah dari gorengan ini. Gua ambil 1000 lot, modal 100 juta, 1 bulan IHSG naik gua cuan 10 kali lipat!
Gareng: Wih ide yang menarik truk. Mineral Indonesia memang lagi bagus di pasar dunia. Kalo lu mau ikutan gak gong?
Petruk: Bagong mana ngerti ginian reng? Dia mah taunya saham Gorengan aja. Hahahaa...
Gareng: Makanya melek teknologi Gong!
Bagong: Iya gua memang gak paham kaya gituan. Yang gua tau gorengan sama kopi yang kalian makan selama ini selalu gua yang bayarin. Oh iya Truk, sebelum lu borong saham 100 juta, balikin utang lu cepek kemaren bisa?

CONTOH 2 (VERSI 2 - PLUS SEMAR — Topik Politik/Sensitif):
Petruk: Eh kalian udah tau belum kalo Wakil Presiden kita mengundurkan diri?
Gareng: Tentu tau dong, gua kan tiap hari pantengin infonya di sosmed.
Petruk: Gua gak nyangka aja ya reng, padahal dulu kelihatan kompak dan harmonis, eh kok ujung-ujungnya pecah kongsi gini.
Gareng: Ah itu kan menurut lu aja truk, kita gak pernah tau apa yang terjadi di atas sana.
Petruk: Kira-kira siapa ya penggantinya?
Gareng: Kayaknya sih tetap dari elit-elit partai truk.
Petruk: Kalau gua sih gak setuju reng, lebih baik dari kalangan profesional atau ekonom senior biar ekonomi kita lebih baik.
Gareng: Iya juga ya truk, biar bisa ngangkat honorer kaya gua punya kehidupan lebih layak.
Petruk: Lu ngunyah mulu gong. Ngerti politik nggak lu?
Bagong: Gua mah gak mau ikut pening mikirin politik Truk. Yang penting orderan Ojol gua lancar aja.
Petruk: Lu mah bener-bener gak ngerti krisis politik kaya gini gong.
Bagong: Ngerti kok, Truk. Tapi bagi gua siapapun wakilnya, yang selalu bayarin kopi sama gorengan lu pada tetep gua.
Semar: Udah udah kok malah kalian ribut kayak gini. Siapapun penggantinya biarlah orang-orang di atas yang memikirkannya. Yang penting negeri kita jadi lebih baik. Dan perlu diingat, siapapun penggantinya nanti pasti ada kepentingan tersembunyi di antara mereka. Karena dalam politik itu tidak ada teman atau musuh abadi, yang ada adalah kepentingan abadi.
`,
};

module.exports = { CHARACTER_BIBLE };
