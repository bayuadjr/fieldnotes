import { db } from './localDb';
import {
  createHashedPasswordFields,
  DEMO_LOCAL_PASSPHRASE,
} from '../utils/localAuth';
import type {
  FieldNote,
  MediaAttachment,
  NoteLink,
  ProjectFolder,
  ResearcherProfile,
  ThemeSuggestion,
} from '../types/fieldnotes';

function createFieldSketchSvgDataUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 340" width="640" height="340">
    <rect width="640" height="340" fill="#F6F2E9"/>
    <g stroke="#D8D0C1" stroke-width="0.6">
      <line x1="0" y1="60" x2="640" y2="60"/>
      <line x1="0" y1="120" x2="640" y2="120"/>
      <line x1="0" y1="180" x2="640" y2="180"/>
      <line x1="0" y1="240" x2="640" y2="240"/>
      <line x1="0" y1="300" x2="640" y2="300"/>
    </g>
    <text x="24" y="34" font-family="monospace" font-size="11" fill="#6E665B">SKETSA LAPANGAN · TITIK TANDON KOMUNAL DESA KARANGKATES · OBS: ANDI P.</text>
    <rect x="40" y="130" width="130" height="90" fill="#EAE3D3" stroke="#221F1B" stroke-width="1.8" rx="3"/>
    <polygon points="32,130 105,82 178,130" fill="#DFD5C2" stroke="#221F1B" stroke-width="1.8"/>
    <text x="54" y="168" font-family="serif" font-size="12" font-weight="bold" fill="#221F1B">Rumah Ibu S.</text>
    <text x="54" y="185" font-family="monospace" font-size="10" fill="#6E665B">Sumur kering total</text>
    <text x="54" y="200" font-family="monospace" font-size="10" fill="#B83A3A">Pekarangan berdebu</text>
    <line x1="175" y1="175" x2="315" y2="175" stroke="#C85A32" stroke-width="2" stroke-dasharray="5,4"/>
    <rect x="200" y="152" width="95" height="20" fill="#F6F2E9" rx="3"/>
    <text x="206" y="166" font-family="monospace" font-size="11" font-weight="bold" fill="#C85A32">← 15 Langkah →</text>
    <rect x="325" y="105" width="115" height="125" fill="#DCE8F0" stroke="#2B5B84" stroke-width="2.2" rx="8"/>
    <line x1="325" y1="145" x2="440" y2="145" stroke="#2B5B84" stroke-width="1.2" stroke-dasharray="3,3"/>
    <text x="339" y="132" font-family="sans-serif" font-size="12" font-weight="bold" fill="#2B5B84">TANDON AIR</text>
    <text x="339" y="168" font-family="monospace" font-size="10" fill="#221F1B">Kapasitas: 2200L</text>
    <text x="339" y="184" font-family="monospace" font-size="10" fill="#221F1B">Droping: 1x/minggu</text>
    <text x="339" y="202" font-family="monospace" font-size="10" fill="#B83A3A">Rebutan keran</text>
    <rect x="458" y="185" width="22" height="36" fill="#C85A32" stroke="#221F1B" stroke-width="1.4" rx="2"/>
    <rect x="486" y="192" width="18" height="29" fill="#2F6F4E" stroke="#221F1B" stroke-width="1.4" rx="2"/>
    <rect x="510" y="178" width="26" height="43" fill="#A66E1E" stroke="#221F1B" stroke-width="1.4" rx="2"/>
    <rect x="542" y="195" width="16" height="26" fill="#2B5B84" stroke="#221F1B" stroke-width="1.4" rx="2"/>
    <text x="458" y="242" font-family="monospace" font-size="10" fill="#3D3831">Wadah besar vs ember 3kg</text>
    <text x="40" y="295" font-family="serif" font-style="italic" font-size="12" fill="#3D3831">Catatan Visual: Paradoks spasial Desa Karangkates: berjarak dekat dari Waduk Sutami namun mengalami krisis air domestik.</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function createSampleAudioWavDataUrl(): string {
  const sampleRate = 16000;
  const durationSeconds = 3;
  const numSamples = sampleRate * durationSeconds;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  // Clean, silent-Ready WAV container with a soft 0.15s start click-chime
  // (Actual demo voice playback uses Indonesian Web Speech synthesis on play so there is zero buzzing drone)
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    if (t < 0.12) {
      const env = Math.exp(-t * 35);
      sample = Math.sin(2 * Math.PI * 587.33 * t) * env * 0.18;
    } else if (t >= 0.13 && t < 0.28) {
      const t2 = t - 0.13;
      const env = Math.exp(-t2 * 28);
      sample = Math.sin(2 * Math.PI * 880 * t2) * env * 0.18;
    }
    view.setInt16(44 + i * 2, sample * 32767, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

export const SEED_RESEARCHERS: ResearcherProfile[] = [
  {
    id: 'res_bayu',
    full_name: 'Bayu Adji Ramadhan',
    email: 'bayu@fieldnotes.id',
    institution: 'Universitas Brawijaya',
    bio: 'Peneliti etnografi dengan fokus pada ekologi politik air, ekonomi moral pasar, dan ruang hidup domestik.',
    color_hex: '#2B5B84',
    initials: 'BA',
    theoretical_lens: 'Ekonomi Rumah Tangga & Hierarki Domestik Air (Amber Wutich)',
    created_at: '2026-06-01T08:00:00.000Z',
  },
  {
    id: 'res_andi',
    full_name: 'Andi Pratama',
    email: 'andi@fieldnotes.id',
    institution: 'Universitas Brawijaya',
    bio: 'Peneliti lapangan dengan ketertarikan pada mikropolitik infrastruktur komunal dan artefak material.',
    color_hex: '#2F6F4E',
    initials: 'AP',
    theoretical_lens: 'Mikropolitik Ruang Komunal & Konflik Tandon (Farhana Sultana)',
    created_at: '2026-06-01T08:05:00.000Z',
  },
  {
    id: 'res_citra',
    full_name: 'Citra Dewi Larasati',
    email: 'citra@fieldnotes.id',
    institution: 'Universitas Brawijaya',
    bio: 'Fokus kajian pada antropologi sensorik, solastalgia, dan dimensi gender dalam krisis ekologis.',
    color_hex: '#C85A32',
    initials: 'CD',
    theoretical_lens: 'Solastalgia, Lanskap Sensorik & Beban Tubuh Perempuan (Albrecht & Ingold)',
    created_at: '2026-06-01T08:10:00.000Z',
  },
];

async function buildHashedSeedResearchers(): Promise<ResearcherProfile[]> {
  return Promise.all(
    SEED_RESEARCHERS.map(async (r) => {
      const hashed = await createHashedPasswordFields(DEMO_LOCAL_PASSPHRASE);
      return {
        ...r,
        password_hash: hashed.password_hash,
        password_salt: hashed.password_salt,
      };
    })
  );
}

async function migrateLegacyPlaintextAccounts(): Promise<void> {
  const allResearchers = await db.researchers.toArray();
  const seedIds = new Set(SEED_RESEARCHERS.map((r) => r.id));

  for (const r of allResearchers) {
    if (!r.password_hash || !r.password_salt) {
      // Migrate legacy demo accounts off insecure plaintext password123 to DEMO_LOCAL_PASSPHRASE
      const secretToHash =
        r.password && !(seedIds.has(r.id) && r.password === 'password123')
          ? r.password
          : DEMO_LOCAL_PASSPHRASE;
      const hashed = await createHashedPasswordFields(secretToHash);
      const { password: _removed, ...rest } = r;
      await db.researchers.put({
        ...rest,
        password_hash: hashed.password_hash,
        password_salt: hashed.password_salt,
      });
    } else if (r.password) {
      // Strip any lingering plaintext password field once hash exists
      const { password: _removed, ...rest } = r;
      await db.researchers.put(rest);
    }
  }
}

export async function ensureSeedData(forceReset = false): Promise<void> {
  if (forceReset) {
    await db.transaction(
      'rw',
      [db.researchers, db.projects, db.notes, db.attachments, db.themes, db.links],
      async () => {
        await db.researchers.clear();
        await db.projects.clear();
        await db.notes.clear();
        await db.attachments.clear();
        await db.themes.clear();
        await db.links.clear();
      }
    );
  } else {
    const existingCount = await db.projects.count();
    if (existingCount > 0) {
      // Ensure seeded profiles exist and migrate any legacy plaintext accounts to PBKDF2 hashes
      for (const r of SEED_RESEARCHERS) {
        const current = await db.researchers.get(r.id);
        if (!current) {
          const hashed = await createHashedPasswordFields(DEMO_LOCAL_PASSPHRASE);
          await db.researchers.put({
            ...r,
            password_hash: hashed.password_hash,
            password_salt: hashed.password_salt,
          });
        }
      }
      await migrateLegacyPlaintextAccounts();
      // Patch legacy buzzing demo WAV attachment if present
      const existingDemoAudio = await db.attachments.get('att_krgk_audio');
      if (existingDemoAudio) {
        await db.attachments.update('att_krgk_audio', {
          data_url: createSampleAudioWavDataUrl(),
        });
      }
      const hasGlobalLinks = await db.links
        .where('project_id')
        .equals('GLOBAL_PERSONAL')
        .count();
      if (hasGlobalLinks === 0) {
        await db.links.bulkPut([
          {
            id: 'lnk_global_1',
            project_id: 'GLOBAL_PERSONAL',
            source_note_id: 'note_krgk_1',
            target_note_id: 'note_jati_1',
            link_type: 'manual',
            relation_label: 'menjelaskan',
            rationale:
              'Perubahan lanskap pekarangan di Jatimulyo dan krisis air pekarangan di Karangkates sama-sama menunjukkan pergeseran relasi ekologis rumah tangga desa di Malang.',
            status: 'confirmed',
            created_by_id: 'res_bayu',
            created_by_name: 'Bayu Adji Ramadhan',
            created_at: '2026-06-10T18:00:00.000Z',
          },
          {
            id: 'lnk_global_2',
            project_id: 'GLOBAL_PERSONAL',
            source_note_id: 'note_krgk_1',
            target_note_id: 'note_pasar_1',
            link_type: 'ai_suggested',
            relation_label: 'memperkuat',
            rationale:
              'Lintas Turlap: Baik pengorbanan uang sembako demi air di Karangkates maupun negosiasi beras "imbuh" Pak P. di Pasar Besar memperlihatkan ketahanan moral ekonomi warga lapis bawah.',
            confidence_score: 0.9,
            status: 'confirmed',
            created_by_id: 'res_bayu',
            created_by_name: 'Bayu Adji Ramadhan',
            created_at: '2026-06-11T09:00:00.000Z',
          },
        ]);
      }
      return;
    }
  }

  const projects: ProjectFolder[] = [
    {
      id: 'proj_karangkates',
      title: 'Desa Karangkates',
      location: 'Desa Karangkates, Kec. Sumberpucung, Kab. Malang',
      description:
        'Riset etnografi kelompok mengenai paradoks kekeringan di desa sekitar Waduk Karangkates: hierarki air domestik, beban emosional perempuan, dan mikropolitik antrean tandon komunal.',
      folder_color: '#2B5B84',
      lobby_code: 'KRGK-26',
      is_team_lobby: true,
      owner_id: 'res_bayu',
      owner_name: 'Bayu Adji Ramadhan',
      members: [
        {
          user_id: 'res_bayu',
          full_name: 'Bayu Adji Ramadhan',
          institution: 'Universitas Brawijaya',
          color_hex: '#2B5B84',
          initials: 'BA',
          role: 'owner',
          theoretical_lens: 'Hierarki Domestik & Ekonomi Rumah Tangga (Amber Wutich)',
          joined_at: '2026-06-02T07:00:00.000Z',
        },
        {
          user_id: 'res_andi',
          full_name: 'Andi Pratama',
          institution: 'Universitas Brawijaya',
          color_hex: '#2F6F4E',
          initials: 'AP',
          role: 'collaborator',
          theoretical_lens: 'Mikropolitik Titik Tandon Komunal (Farhana Sultana)',
          joined_at: '2026-06-02T07:12:00.000Z',
        },
        {
          user_id: 'res_citra',
          full_name: 'Citra Dewi Larasati',
          institution: 'Universitas Brawijaya',
          color_hex: '#C85A32',
          initials: 'CD',
          role: 'collaborator',
          theoretical_lens: 'Solastalgia & Politik Emosional Tubuh (Albrecht & Sultana)',
          joined_at: '2026-06-02T07:15:00.000Z',
        },
      ],
      fieldwork_start: '2026-06-02',
      created_at: '2026-06-02T07:00:00.000Z',
      updated_at: '2026-06-11T16:30:00.000Z',
    },
    {
      id: 'proj_pasar',
      title: 'Investigasi Masyarakat Pasar',
      location: 'Pasar Tradisional Blok Beras & Sayur, Kota Malang',
      description:
        'Observasi kolaboratif tentang resistensi pedagang terhadap timbangan digital, jaringan utang kepercayaan (nyaur) dengan tengkulak, dan solidaritas los basah.',
      folder_color: '#C85A32',
      lobby_code: 'PASR-09',
      is_team_lobby: true,
      owner_id: 'res_bayu',
      owner_name: 'Bayu Adji Ramadhan',
      members: [
        {
          user_id: 'res_bayu',
          full_name: 'Bayu Adji Ramadhan',
          institution: 'Universitas Brawijaya',
          color_hex: '#2B5B84',
          initials: 'BA',
          role: 'owner',
          theoretical_lens: 'Ekonomi Moral & Kepercayaan Transaksional',
          joined_at: '2026-05-14T06:00:00.000Z',
        },
        {
          user_id: 'res_andi',
          full_name: 'Andi Pratama',
          institution: 'Universitas Brawijaya',
          color_hex: '#2F6F4E',
          initials: 'AP',
          role: 'collaborator',
          theoretical_lens: 'Materialitas Artefak Timbangan & Ruang Los',
          joined_at: '2026-05-14T06:20:00.000Z',
        },
      ],
      fieldwork_start: '2026-05-14',
      created_at: '2026-05-14T06:00:00.000Z',
      updated_at: '2026-05-29T11:20:00.000Z',
    },
    {
      id: 'proj_jatimulyo',
      title: 'Desa Jatimulyo',
      location: 'Desa Jatimulyo, Kec. Lowokwaru / Dau',
      description:
        'Catatan lapangan mandiri mengenai pergeseran fungsi pekarangan warga dari ruang subsisten ke kos-kosan mahasiswa serta negosiasi ritual bersih desa.',
      folder_color: '#2F6F4E',
      is_team_lobby: false,
      owner_id: 'res_bayu',
      owner_name: 'Bayu Adji Ramadhan',
      members: [
        {
          user_id: 'res_bayu',
          full_name: 'Bayu Adji Ramadhan',
          institution: 'Universitas Brawijaya',
          color_hex: '#2B5B84',
          initials: 'BA',
          role: 'owner',
          theoretical_lens: 'Ekologi Politik & Transformasi Ruang Desa-Kota',
          joined_at: '2026-04-10T09:00:00.000Z',
        },
      ],
      fieldwork_start: '2026-04-10',
      created_at: '2026-04-10T09:00:00.000Z',
      updated_at: '2026-04-28T17:45:00.000Z',
    },
  ];

  const notes: FieldNote[] = [
    {
      id: 'note_krgk_1',
      project_id: 'proj_karangkates',
      author_id: 'res_bayu',
      author_name: 'Bayu Adji Ramadhan',
      author_color: '#2B5B84',
      author_initials: 'BA',
      note_type: 'wawancara',
      title: 'Ibu S. (58 thn): Hierarki Gayung Terakhir & Pengorbanan Uang Sembako',
      informant_name: 'Ibu S. (58 tahun)',
      informant_code: 'Informan S-01 (58 thn, IRT)',
      is_anonymized: false,
      location_detail: 'Teras rumah Ibu S. (15 langkah dari tandon komunal RT 04)',
      observed_at: '2026-06-08T09:30',
      observation_text: `Jarak rumah Ibu S. ke tandon komunal hanya sekitar 15 langkah dari halaman rumah. Saat diwawancarai mengenai kondisi sumur dan jadwal bantuan air, beliau menyampaikan kutipan kunci:\n\n"Baru tahun ini kekeringan paling parah, biasanya kemarau ga sampai harus nunggu dari bantuan, sumur masih ada tapi baru tahun ini sumur kering, padahal deket sama waduk tapi bantuan air ga nentu jadwalnya, aku juga ga ngerti sampai bisa seperti ini."\n\nTerkait pembagian air di dalam rumah: ketika air bersih dari tandon hanya tersisa beberapa ember, Ibu S. mandi duluan karena harus menyiapkan urusan dapur pagi-pagi, namun ketika air tinggal satu gayung terakhir di ember, keputusan penggunaan diserahkan kepada Bapak (suami). Beliau mengakui sering terjadi omelan kecil di rumah bila ada anggota keluarga yang memakai air terlalu banyak ("pasti banyak yang kaya gitu, ibu juga ngerasanya kasian yang lain").\n\nKarena bantuan tangki hanya datang seminggu sekali dan tidak mencukupi, keluarga terpaksa membeli air tambahan sendiri minimal Rp 80.000 per minggu. Pos belanja rumah tangga yang dikorbankan adalah uang sembako harian ("uang sembako kalau di musim kemarau pasti kena tombok buat uang air mas").`,
      interpretation_text: `Mengacu pada kerangka Domestic Water Hierarchy dari Amber Wutich (2009, 2014), kelangkaan air di Karangkates tidak dialami secara netral di dalam rumah tangga, melainkan memicu negosiasi mikro atas hak tubuh dan pengorbanan ekonomi.\n\nMenariknya, otoritas "gayung terakhir" tetap berada pada figur kepala keluarga (Bapak), sementara beban manajerial untuk menghemat dan memotong anggaran sembako sebesar Rp 80.000/minggu ditanggung sepenuhnya oleh Ibu S.. Kedekatan geografis dengan Waduk Karangkates menciptakan ironi struktural: warga hidup di sebelah infrastruktur air raksasa namun harus memotong gizi/sembako demi membeli air bersih.`,
      followup_text: `- Konfirmasi ke informan lain apakah nominal Rp 80.000/minggu adalah harga standar tangki keliling swasta atau galon isi ulang.\n- Bandingkan dengan catatan Citra soal beban emosional Ibu S. saat menerima tamu.`,
      tags: ['hierarki-domestik', 'ekonomi-air', 'amber-wutich', 'informan-s01', 'sembako', 'pekarangan'],
      field_insight: {
        who_benefits_or_burdens:
          'Ibu rumah tangga menanggung beban ganda: mengatur kecukupan ember harian sekaligus mengorbankan anggaran sembako dapur.',
        who_is_unheard:
          'Keluhan warga lansia perempuan yang harus bolak-balik mengangkut air karena dianggap pekerjaan domestik biasa.',
        researcher_positionality:
          'Sebagai mahasiswa laki-laki dari kampus kota, awalnya saya hanya fokus pada angka pengeluaran Rp 80.000 sebelum menyadari dimensi rasa bersalah domestik.',
      },
      sync_status: 'local_only',
      created_at: '2026-06-08T10:15:00.000Z',
      updated_at: '2026-06-08T11:00:00.000Z',
    },
    {
      id: 'note_krgk_2',
      project_id: 'proj_karangkates',
      author_id: 'res_citra',
      author_name: 'Citra Dewi Larasati',
      author_color: '#C85A32',
      author_initials: 'CD',
      note_type: 'wawancara',
      title: 'Beban Mental, Rasa Sungkan pada Tamu, & Martabat Dapur (Ibu S.)',
      informant_name: 'Ibu S. (58 tahun)',
      informant_code: 'Informan S-01 (58 thn, IRT)',
      is_anonymized: false,
      location_detail: 'Dapur & Ruang Tengah Rumah Ibu S.',
      observed_at: '2026-06-08T10:20',
      observation_text: `Melanjutkan obrolan di bagian dalam rumah, saya menggali bagaimana rasanya ketika persediaan air menipis terhadap relasi sosial dan perasaan diri Ibu S..\n\nKetika ditanya apakah pernah merasa risih atau malu saat keluar rumah karena belum mandi bersih atau cucian pakaian kurang maksimal, Ibu S. menjawab pelan sambil menunduk:\n"Kadang ya malu si mbak/mas karena ya gimana lagi kan ga cukup juga."\n\nSaat ditanya bagaimana jika ada tamu atau saudara dari luar kota datang berkunjung sementara kamar mandi kering:\n"Pasti ada rasa gaenaknya, sungkan, dan malu."\n\nBeliau juga menegaskan bahwa sebagai pengurus dapur dan rumah tangga, ada rasa bersalah yang terus membayangi ketika tidak mampu menyediakan air yang cukup bagi anggota keluarga ("Ibu merasa bersalah dan merasa bertanggung jawab juga untuk airnya").`,
      interpretation_text: `Temuan ini sangat sejalan dengan tesis Farhana Sultana (2011) dalam "Suffering for Water, Suffering from Water": penderitaan air paling menyakitkan bukanlah dahaga biologis semata, melainkan kikisan terhadap martabat sosial (dignity) dan rasa malu (shame).\n\nKetika kloset kering saat tamu datang, yang terancam adalah kehormatan keramahtamahan Jawa (tuan rumah yang baik). Rasa bersalah ("merasa bertanggung jawab untuk airnya") menunjukkan bagaimana kegagalan infrastruktur publik diinternalisasi oleh perempuan menjadi seolah-olah kegagalan moral domestik mereka sendiri.`,
      followup_text: `- Tanyakan pada Ibu E. apakah ia juga mengalami rasa sungkan serupa saat ada pengajian atau tamu keluarga.`,
      tags: ['farhana-sultana', 'rasa-malu', 'martabat-perempuan', 'politik-emosional', 'informan-s01'],
      field_insight: {
        who_benefits_or_burdens:
          'Perempuan memikul beban psikologis rasa malu (sungkan) ketika rumah tidak memenuhi standar kebersihan sosial.',
        who_is_unheard:
          'Rasa bersalah batin ibu rumah tangga yang jarang dianggap sebagai dampak bencana kekeringan oleh pemerintah desa.',
        researcher_positionality:
          'Kedekatan saya sebagai peneliti perempuan membantu informan lebih terbuka menceritakan rasa malu soal kebersihan tubuh dan kamar mandi.',
      },
      sync_status: 'local_only',
      created_at: '2026-06-08T11:10:00.000Z',
      updated_at: '2026-06-08T11:45:00.000Z',
    },
    {
      id: 'note_krgk_3',
      project_id: 'proj_karangkates',
      author_id: 'res_andi',
      author_name: 'Andi Pratama',
      author_color: '#2F6F4E',
      author_initials: 'AP',
      note_type: 'observasi',
      title: 'Paradoks Kerukunan vs Rebutan Keran & Wadah Jumbo di Titik Tandon',
      informant_name: 'Warga Antrean Tandon RT 04 & Ibu S.',
      informant_code: 'Komunal RT 04',
      is_anonymized: false,
      location_detail: 'Titik Tandon Biru Komunal RT 04 Desa Karangkates',
      observed_at: '2026-06-08T15:10',
      observation_text: `Saya mengamati langsung area sekitar tandon plastik biru berkapasitas 2.200 liter di pinggir jalan lingkungan. Di permukaan, ketika ditanya soal sindir-sindiran antar-warga, informan selalu menjawab normatif: "Alhamdulillah di sini pada menyadari mas, engga ada yang booking ember subuh-subuh."\n\nNAMUN, ketika digali lebih spesifik dan diamati jejak artefaknya di lapangan, muncul ketegangan nyata:\n1. Banyak warga yang membawa wadah/jeriken berukuran terlalu besar saat air tandon tinggal sedikit ("Banyak yang kaya gitu mas, memakai wadah yang terlalu besar, ada yang pernah ditegur juga").\n2. Begitu tandon kosong lalu truk tangki bantuan datang menyuplai air, suasana yang tadinya diklaim "tertib menyadari" berubah drastis menjadi kepanikan kolektif: warga buru-buru merangsek dan rebutan keran ("Buru-buru rebutan kerannya").`,
      interpretation_text: `Di sinilah letak "Fault Line" (garis patahan data) yang krusial! Jika kita hanya mencatat jawaban wawancara pertama ("warga rukun dan saling menyadari"), kita terjebak pada etika harmoni semu masyarakat Jawa (rukun di permukaan).\n\nNamun data perilaku konkret menunjukkan adanya mikropolitik perebutan sumber daya: penggunaan wadah jumbo yang memicu teguran sosial serta rebutan fisik di mulut keran saat truk tangki tiba. Kerukunan tidak hilang, tetapi mengalami retakan mikro setiap kali volume air di tandon menyentuh batas bawah.`,
      followup_text: `- Dokumentasikan ukuran wadah yang dibawa warga saat jadwal droping tangki berikutnya.\n- Diskusikan di Tension Log bersama Bayu & Citra: bagaimana menampilkan kontradiksi antara narasi 'rukun' vs praktik 'rebutan keran' di laporan akhir.`,
      tags: ['mikropolitik-tandon', 'kontradiksi-data', 'rebutan-keran', 'harmoni-semu', 'farhana-sultana'],
      field_insight: {
        who_benefits_or_burdens:
          'Warga yang memiliki wadah besar dan tenaga fisik kuat diuntungkan saat momen rebutan keran dibanding lansia.',
        who_is_unheard:
          'Ketegangan kecil dan rasa dongkol warga yang ditekan demi menjaga citra kerukunan RT.',
        researcher_positionality:
          'Saya cenderung mencari konflik terbuka, sehingga harus hati-hati agar tidak mengabaikan mekanisme redam-konflik lokal yang tetap bekerja.',
      },
      sync_status: 'local_only',
      created_at: '2026-06-08T16:00:00.000Z',
      updated_at: '2026-06-08T16:40:00.000Z',
    },
    {
      id: 'note_krgk_4',
      project_id: 'proj_karangkates',
      author_id: 'res_bayu',
      author_name: 'Bayu Adji Ramadhan',
      author_color: '#2B5B84',
      author_initials: 'BA',
      note_type: 'wawancara',
      title: 'Ibu E.: Sumur 4 Meter Bertahan 2 Minggu & Beban Angkut 3 Kilo',
      informant_name: 'Ibu E.',
      informant_code: 'Informan E-02 (IRT)',
      is_anonymized: false,
      location_detail: 'Halaman rumah Ibu E. (30 langkah dari tandon komunal)',
      observed_at: '2026-06-09T09:15',
      observation_text: `Rumah Ibu E. berjarak sekitar 30 langkah dari titik tandon (dua kali lebih jauh dibanding rumah Ibu S.). Kutipan langsung dari Ibu E. yang sangat emosional:\n\n"Tahun ini kemaraunya tidak kira-kira, sumur baru digali 2 meter 4 meter cuman hasilin 2 minggu aja, sebelum-sebelumnya ga kaya gini, bantuan seminggu baru mampir, itupun dibagi-bagi dan belum tentu dapet banyak, saya juga capek harus angkat sendiri itu air ada mungkin 3 kilo."\n\nUpaya adaptasi mandiri warga dengan memperdalam galian sumur (2 hingga 4 meter tambahan) ternyata gagal total karena muka air tanah turun drastis; air hanya keluar selama dua minggu lalu kering kembali. Setiap kali jadwal bantuan datang, Ibu E. harus menenteng beban air bolak-balik sejauh 30 langkah seorang diri.`,
      interpretation_text: `Kasus Ibu E. memperlihatkan kegagalan solusi teknis skala rumah tangga (gali sumur lebih dalam) menghadapi krisis ekologis skala lanskap. Biaya menggali sumur 2–4 meter yang hanya bertahan 2 minggu adalah kerugian finansial berlapis bagi warga.\n\nSelain itu, jarak 30 langkah dengan beban ember terus-menerus menyoroti dimensi kelelahan tubuh lansia/perempuan ("saya juga capek harus angkat sendiri").`,
      followup_text: `- Cek berapa biaya tukang gali sumur 4 meter yang sudah dikeluarkan keluarga Ibu E..`,
      tags: ['sumur-kering', 'beban-tubuh', 'informan-e02', 'kegagalan-adaptasi', 'jarak-tandon'],
      sync_status: 'local_only',
      created_at: '2026-06-09T10:00:00.000Z',
      updated_at: '2026-06-09T10:30:00.000Z',
    },
    {
      id: 'note_krgk_5',
      project_id: 'proj_karangkates',
      author_id: 'res_citra',
      author_name: 'Citra Dewi Larasati',
      author_color: '#C85A32',
      author_initials: 'CD',
      note_type: 'observasi',
      title: 'Solastalgia Pekarangan: Tanaman Meranggas, Debu Siang Bolong, & Hilangnya Suara Air',
      informant_name: 'Ibu S. & Observasi Lanskap RT 04',
      informant_code: 'Lanskap RT 04',
      is_anonymized: false,
      location_detail: 'Pekarangan depan & teras rumah warga RT 04 Karangkates',
      observed_at: '2026-06-09T13:15',
      observation_text: `Pada siang hari pukul 13.15 WIB, hawa di dalam dan luar rumah terasa sangat pengap dan berdebu. Lantai rumah warga tidak lagi dipel setiap hari karena air harus dihemat ketat ("lebih berdebu tahun ini mas, cape gituin debu").\n\nDi halaman depan, pot-pot tanaman hias yang dulunya rimbun kini tampak layu kecokelatan. Ibu S. bercerita dengan nada sedih bahwa tanaman hanya disiram menggunakan air sisa cucian dapur: "Air sisaan pasti untuk siram tanaman mas, sedih juga gitu udah punya tanaman bagus-bagus."\n\nKetika ditanya perubahan suasana malam hari dibanding saat sumur masih hidup, beliau mengenang: "Sekarang tuh suasana kemaraunya beda banget, banyak orang bingung nyari-nyari air tidak seperti tahun-tahun sebelumnya walaupun kemarau tapi persediaan air walau kecil tetap aman."`,
      interpretation_text: `Konsep "Solastalgia" dari Glenn Albrecht (2007) — yakni rasa duka atau keterasingan psikologis ketika lingkungan rumah sendiri berubah menjadi rusak/gersang tanpa kita berpindah tempat — tampak sangat nyata di sini.\n\nKekeringan bukan sekadar defisit liter air, melainkan kematian estetika pekarangan (tanaman kesayangan yang layu) dan perubahan atmosfer sensorik (Tim Ingold, 2010): debu yang menempel di lantai dan kulit karena tak ada air pel, serta hilangnya ketenangan suara air sumur di malam hari yang berganti dengan kecemasan kolektif mencari air.`,
      followup_text: `- Ambil foto detail pot tanaman yang disiram air cucian beras sebagai bukti visual di laporan.`,
      tags: ['solastalgia', 'glenn-albrecht', 'tim-ingold', 'lanskap-sensorik', 'pekarangan'],
      sync_status: 'local_only',
      created_at: '2026-06-09T14:00:00.000Z',
      updated_at: '2026-06-09T14:20:00.000Z',
    },
    {
      id: 'note_krgk_6',
      project_id: 'proj_karangkates',
      author_id: 'res_andi',
      author_name: 'Andi Pratama',
      author_color: '#2F6F4E',
      author_initials: 'AP',
      note_type: 'artefak',
      title: 'Sketsa Spasial Tandon Komunal & Rekaman Suara Keluhan Warga',
      informant_name: 'Ibu S. & Warga Sekitar Tandon',
      informant_code: 'Artefak Tandon-01',
      is_anonymized: false,
      location_detail: 'Simpang Jalan RT 04 — Titik Tandon Biru',
      observed_at: '2026-06-10T08:45',
      observation_text: `Mendokumentasikan posisi spasial antara rumah Ibu S. (15 langkah), rumah Ibu E. (30 langkah), dan posisi tandon komunal kapasitas 2.200 liter. Di sekitar kaki tandon tampak bekas tanah becek yang mengeras serta antrean jeriken plastik modifikasi ukuran 20–30 liter milik warga yang ditaruh berjajar.\n\nDisertakan juga rekaman voice note pendek wawancara lapangan terkait jadwal truk bantuan yang tidak menentu.`,
      interpretation_text: `Pemetaan jarak mikro (15 langkah vs 30 langkah) dan ukuran wadah (ember 3 kg vs jeriken 25 liter) memperlihatkan ketimpangan akses fisik terhadap infrastruktur komunal. Artefak jeriken besar adalah strategi adaptasi sebagian warga yang secara tak sengaja mengurangi jatah warga lansia yang hanya sanggup mengangkat ember kecil.`,
      followup_text: `- Verifikasi hasil transkripsi AI pada lampiran rekaman suara di bawah.`,
      tags: ['sketsa-spasial', 'artefak-tandon', 'jeriken', 'voice-note'],
      sync_status: 'local_only',
      created_at: '2026-06-10T09:15:00.000Z',
      updated_at: '2026-06-10T09:30:00.000Z',
    },

    {
      id: 'note_pasar_1',
      project_id: 'proj_pasar',
      author_id: 'res_bayu',
      author_name: 'Bayu Adji Ramadhan',
      author_color: '#2B5B84',
      author_initials: 'BA',
      note_type: 'wawancara',
      title: 'Pak P. (Pedagang Beras): Politik Timbangan Manual vs Timbangan Digital Dinas',
      informant_name: 'Pak P. (61 tahun)',
      informant_code: 'Informan P-01',
      is_anonymized: false,
      location_detail: 'Kios Beras Blok B-12 Pasar Besar',
      observed_at: '2026-05-18T07:30',
      observation_text: `Pak P. meletakkan timbangan digital bantuan dinas pasar di kolong meja dalam keadaan berdebu, sementara di atas meja utama ia tetap menggunakan timbangan bebek (dacin kuningan) tua yang bandulnya sudah mengilap karena puluhan tahun dipegang.\n\nSaat saya tanya alasannya, beliau berkata: "Timbangan listrik itu kalau angka komanya loncat-loncat pembeli malah curiga mas. Kalau pakai timbangan bebek ini, pembeli bisa lihat sendiri besinya miring ke bawah, ada bunyi 'klontang' pas lebih dikit. Itu tanda berkah, imbuh (bonus) kelihatan mata."`,
      interpretation_text: `Kepercayaan (trust) di pasar tradisional tidak dibangun melalui presisi desimal algoritmik, melainkan melalui performativitas visual dan auditori ("bunyi klontang" saat bandul timbangan berat sebelah ke arah pembeli).\n\nTimbangan digital menghapus ruang negosiasi moral "imbuh/lebih sedikit" yang selama puluhan tahun menjadi pengikat langganan antara pedagang dan ibu-ibu pembeli.`,
      followup_text: `- Tanyakan ke pembeli langganan Pak P. bagaimana persepsi mereka terhadap timbangan digital.`,
      tags: ['ekonomi-moral', 'timbangan-bebek', 'kepercayaan', 'informan-p01', 'sembako'],
      sync_status: 'local_only',
      created_at: '2026-05-18T08:30:00.000Z',
      updated_at: '2026-05-18T09:00:00.000Z',
    },
    {
      id: 'note_pasar_2',
      project_id: 'proj_pasar',
      author_id: 'res_andi',
      author_name: 'Andi Pratama',
      author_color: '#2F6F4E',
      author_initials: 'AP',
      note_type: 'observasi',
      title: 'Ritual "Nyaur" (Bayar Mundur) & Buku Kecil Lusuh Tengkulak Sayur',
      informant_name: 'Ibu K. & Tengkulak Los Basah',
      informant_code: 'Informan P-02',
      is_anonymized: false,
      location_detail: 'Los Sayur Basah Pintu Timur, pukul 05.15 WIB',
      observed_at: '2026-05-19T05:15',
      observation_text: `Pukul 05.15 pagi, transaksi antara tengkulak sayur dari Batu dengan pedagang los berjalan tanpa uang tunai untuk barang hari itu. Pedagang mengambil 3 keranjang kubis dan wortel, lalu menyerahkan uang hasil jualan kemarin ("nyaur"). Semua dicatat di buku tulis bergaris yang sampulnya dibungkus plastik bening agar tidak basah.\n\nTidak ada kuitansi atau tanda tangan, hanya coretan pensil pendek di buku tengkulak.`,
      interpretation_text: `Sistem "nyaur" menciptakan ketergantungan timbal-balik yang mengikat: pedagang kecil mendapat modal barang tanpa bunga harian, namun mereka tidak bisa pindah ke tengkulak lain meskipun harga sedang selisih Rp 500/kg karena terikat utang barang hari sebelumnya.`,
      followup_text: `- Bandingkan dengan catatan Bayu soal kepercayaan performatif di kios beras.`,
      tags: ['nyaur', 'utang-kepercayaan', 'tengkulak', 'los-sayur', 'ekonomi-moral'],
      sync_status: 'local_only',
      created_at: '2026-05-19T06:15:00.000Z',
      updated_at: '2026-05-19T06:45:00.000Z',
    },

    {
      id: 'note_jati_1',
      project_id: 'proj_jatimulyo',
      author_id: 'res_bayu',
      author_name: 'Bayu Adji Ramadhan',
      author_color: '#2B5B84',
      author_initials: 'BA',
      note_type: 'observasi',
      title: 'Alih Fungsi Pekarangan Menjadi Kos Mahasiswa & Penyempitan Ruang Rukun Tetangga',
      informant_name: 'Pak R. (Ketua RW)',
      informant_code: 'Informan J-01',
      is_anonymized: false,
      location_detail: 'Eks-Kampung Pertanian Jatimulyo',
      observed_at: '2026-04-15T16:00',
      observation_text: `Halaman depan rumah warga yang 10 tahun lalu ditanami pohon mangga, singkong, dan tempat menjemur gabah kini telah dibeton menjadi bangunan kos 2 lantai dengan pagar besi tinggi. Saat ada kerja bakti persiapan Bersih Desa, hanya warga sepuh pemilik rumah induk yang keluar, sementara puluhan penghuni kamar kos menutup pintu.`,
      interpretation_text: `Komodifikasi ruang pekarangan mengubah relasi ekologis dan sosial kampung: warga memperoleh pendapatan sewa pasif, namun kehilangan ruang transisi semi-publik (teras dan pekarangan terbuka) yang dulunya menjadi tempat srawung (interaksi harian) antar-tetangga.`,
      followup_text: `- Wawancarai pemilik kos mengenai iuran wajib Bersih Desa bagi pemilik usaha kos-kosan.`,
      tags: ['komodifikasi-ruang', 'pekarangan', 'srawung', 'bersih-desa'],
      sync_status: 'local_only',
      created_at: '2026-04-15T17:00:00.000Z',
      updated_at: '2026-04-15T17:30:00.000Z',
    },
    {
      id: 'note_jati_2',
      project_id: 'proj_jatimulyo',
      author_id: 'res_bayu',
      author_name: 'Bayu Adji Ramadhan',
      author_color: '#2B5B84',
      author_initials: 'BA',
      note_type: 'wawancara',
      title: 'Negosiasi Iuran Tumpeng Bersih Desa antara Warga Lama & Pemilik Kos Baru',
      informant_name: 'Ibu M. (54 tahun, Pemilik Warung)',
      informant_code: 'Informan J-02',
      is_anonymized: false,
      location_detail: 'Warung Kopi RT 02 Desa Jatimulyo',
      observed_at: '2026-04-18T10:00',
      observation_text: `Ibu M. mengeluhkan bahwa beberapa pemilik bangunan kos baru yang tinggal di luar daerah hanya mentransfer uang iuran Bersih Desa via rekening RW tanpa pernah hadir dalam prosesi masak bersama (rewang). Bagi warga sepuh, ketidakhadiran tubuh saat rewang membuat esensi selamatan kampung terasa hampa meskipun kas panitia surplus.`,
      interpretation_text: `Monetisasi partisipasi ritual (mengganti kerja tubuh "rewang" dengan transfer uang) menunjukkan gesekan antara rasionalitas ekonomi perkotaan dengan etika timbal-balik komunal desa.`,
      followup_text: `- Lihat apakah ada kaitan dengan konsep ekonomi moral di turlap Pasar Besar.`,
      tags: ['bersih-desa', 'rewang', 'ekonomi-moral', 'srawung'],
      sync_status: 'local_only',
      created_at: '2026-04-18T11:00:00.000Z',
      updated_at: '2026-04-18T11:30:00.000Z',
    },
  ];

  const attachments: MediaAttachment[] = [
    {
      id: 'att_krgk_sketch',
      note_id: 'note_krgk_6',
      project_id: 'proj_karangkates',
      author_id: 'res_andi',
      attachment_type: 'image',
      file_name: 'Sketsa-Spasial-Tandon-Karangkates.svg',
      mime_type: 'image/svg+xml',
      data_url: createFieldSketchSvgDataUrl(),
      caption:
        'Sketsa jarak rumah Ibu S. (15 langkah) ke Tandon Komunal RT 04 & deretan jeriken warga.',
      created_at: '2026-06-10T09:16:00.000Z',
    },
    {
      id: 'att_krgk_audio',
      note_id: 'note_krgk_6',
      project_id: 'proj_karangkates',
      author_id: 'res_andi',
      attachment_type: 'audio',
      file_name: 'Rekaman-Wawancara-Informan-S01.wav',
      mime_type: 'audio/wav',
      data_url: createSampleAudioWavDataUrl(),
      caption: 'Cuplikan wawancara Ibu S. soal jadwal truk tangki & rebutan keran (00:03)',
      duration_seconds: 3,
      transcription_text:
        '[00:00] Informan (Jawa Ngoko/Indonesia): "Baru tahun ini kekeringan paling parah mas, sumur kering total padahal deket waduk... nek tangki teko yo buru-buru rebutan keran, wedi gak kebagian banyu."',
      transcription_confidence: 0.91,
      verification_status: 'unverified',
      created_at: '2026-06-10T09:18:00.000Z',
    },
  ];

  const themes: ThemeSuggestion[] = [
    {
      id: 'thm_1',
      note_id: 'note_krgk_1',
      project_id: 'proj_karangkates',
      theme_name: 'Hierarki Domestik & Otoritas Gayung Terakhir',
      rationale:
        'Menunjukkan pembagian akses air yang timpang di dalam rumah tangga, di mana keputusan air terakhir dipegang kepala keluarga sementara beban penghematan ada di pundak ibu.',
      quote_snippet: 'Kalau airnya tinggal satu gayung terakhir di ember, keputusan siapa yang berhak pakai itu air? Bapak.',
      confidence_score: 0.95,
      status: 'accepted',
      suggested_by: 'ai',
      created_at: '2026-06-08T12:00:00.000Z',
    },
    {
      id: 'thm_2',
      note_id: 'note_krgk_1',
      project_id: 'proj_karangkates',
      theme_name: 'Substitusi Gizi/Sembako demi Air Bersih',
      rationale:
        'Pengeluaran Rp 80.000/minggu untuk air langsung memotong anggaran sembako keluarga.',
      quote_snippet: 'uang sembako kalau di musim kemarau pasti kena tombok buat uang air mas',
      confidence_score: 0.92,
      status: 'accepted',
      suggested_by: 'ai',
      created_at: '2026-06-08T12:01:00.000Z',
    },
    {
      id: 'thm_3',
      note_id: 'note_krgk_3',
      project_id: 'proj_karangkates',
      theme_name: 'Harmoni Komunal vs Agresi Sumber Daya',
      rationale:
        'Terdapat ketegangan menarik antara klaim verbal warga bahwa "semua saling menyadari" dengan praktik nyata "rebutan keran" dan "wadah kegedean".',
      quote_snippet: 'alhamdulilah di sini pada menyadari mas ... vs ... Buru-buru rebutan kerannya',
      confidence_score: 0.89,
      status: 'ambiguous',
      ambiguity_note:
        'Sengaja ditandai Ambigu: Warga bukan berbohong saat bilang rukun, tapi kerukunan Jawa memang menghindari konfrontasi verbal meski terjadi kompetisi fisik di keran.',
      suggested_by: 'ai',
      created_at: '2026-06-08T17:00:00.000Z',
    },
  ];

  const links: NoteLink[] = [
    {
      id: 'lnk_krgk_1',
      project_id: 'proj_karangkates',
      source_note_id: 'note_krgk_1',
      target_note_id: 'note_krgk_2',
      link_type: 'manual',
      relation_label: 'memperkuat',
      rationale:
        'Catatan Bayu soal pemotongan uang sembako Rp 80rb/minggu memperkuat temuan Citra tentang rasa bersalah moral Ibu S. sebagai pengelola dapur.',
      status: 'confirmed',
      created_by_id: 'res_bayu',
      created_by_name: 'Bayu Adji Ramadhan',
      created_at: '2026-06-08T19:00:00.000Z',
    },
    {
      id: 'lnk_krgk_2',
      project_id: 'proj_karangkates',
      source_note_id: 'note_krgk_2',
      target_note_id: 'note_krgk_3',
      link_type: 'ai_suggested',
      relation_label: 'berkontradiksi',
      rationale:
        'AI Matchmaker: Di wawancara privat bersama Citra, informan menekankan rasa sungkan dan menjaga perasaan orang lain, namun di observasi tandon Andi tampak warga saling berebut keran dan membawa wadah jumbo.',
      confidence_score: 0.91,
      status: 'pending',
      created_by_id: 'ai_gemini',
      created_by_name: 'Gemini Ethnographic Linker',
      created_at: '2026-06-09T20:00:00.000Z',
    },
    {
      id: 'lnk_krgk_3',
      project_id: 'proj_karangkates',
      source_note_id: 'note_krgk_4',
      target_note_id: 'note_krgk_6',
      link_type: 'ai_suggested',
      relation_label: 'menjelaskan',
      rationale:
        'AI Matchmaker: Sketsa spasial Andi tentang dominasi jeriken 25L di tandon menjelaskan mengapa Ibu E. (jarak 30 langkah, hanya kuat angkat ember 3kg) sering tidak kebagian jatah air bantuan.',
      confidence_score: 0.94,
      status: 'pending',
      created_by_id: 'ai_gemini',
      created_by_name: 'Gemini Ethnographic Linker',
      created_at: '2026-06-10T10:00:00.000Z',
    },
    {
      id: 'lnk_krgk_4',
      project_id: 'proj_karangkates',
      source_note_id: 'note_krgk_1',
      target_note_id: 'note_krgk_5',
      link_type: 'manual',
      relation_label: 'menjelaskan',
      rationale:
        'Penghematan ekstrem air bersih di rumah Ibu S. menjelaskan mengapa tanaman pekarangan hanya boleh disiram air cucian dapur dan lantai rumah dibiarkan berdebu.',
      status: 'confirmed',
      created_by_id: 'res_citra',
      created_by_name: 'Citra Dewi Larasati',
      created_at: '2026-06-09T21:10:00.000Z',
    },
    {
      id: 'lnk_pasar_1',
      project_id: 'proj_pasar',
      source_note_id: 'note_pasar_1',
      target_note_id: 'note_pasar_2',
      link_type: 'manual',
      relation_label: 'memperkuat',
      rationale:
        'Baik bunyi timbangan bebek Pak P. (Bayu) maupun buku tulis lusuh sistem nyaur (Andi) sama-sama membuktikan bahwa pasar tradisional bertumpu pada materialitas kepercayaan tatap muka.',
      status: 'confirmed',
      created_by_id: 'res_bayu',
      created_by_name: 'Bayu Adji Ramadhan',
      created_at: '2026-05-20T19:00:00.000Z',
    },
    // Cross-Folder Global Personal Links for Bayu
    {
      id: 'lnk_global_1',
      project_id: 'GLOBAL_PERSONAL',
      source_note_id: 'note_krgk_1',
      target_note_id: 'note_jati_1',
      link_type: 'manual',
      relation_label: 'menjelaskan',
      rationale:
        'Lintas Turlap (Karangkates ↔ Jatimulyo): Krisis air domestik di Karangkates dan alih fungsi pekarangan di Jatimulyo sama-sama memperlihatkan kerentanan ekologis rumah tangga desa di Malang.',
      status: 'confirmed',
      created_by_id: 'res_bayu',
      created_by_name: 'Bayu Adji Ramadhan',
      created_at: '2026-06-10T18:00:00.000Z',
    },
    {
      id: 'lnk_global_2',
      project_id: 'GLOBAL_PERSONAL',
      source_note_id: 'note_pasar_1',
      target_note_id: 'note_jati_2',
      link_type: 'manual',
      relation_label: 'memperkuat',
      rationale:
        'Lintas Turlap (Pasar Besar ↔ Jatimulyo): Penolakan timbangan digital oleh Pak P. dan protes warga terhadap transfer uang pengganti rewang Bersih Desa sama-sama berakar pada Ekonomi Moral kehadiran fisik.',
      status: 'confirmed',
      created_by_id: 'res_bayu',
      created_by_name: 'Bayu Adji Ramadhan',
      created_at: '2026-06-11T09:00:00.000Z',
    },
  ];

  const hashedResearchers = await buildHashedSeedResearchers();

  await db.transaction(
    'rw',
    [db.researchers, db.projects, db.notes, db.attachments, db.themes, db.links],
    async () => {
      await db.researchers.bulkPut(hashedResearchers);
      await db.projects.bulkPut(projects);
      await db.notes.bulkPut(notes);
      await db.attachments.bulkPut(attachments);
      await db.themes.bulkPut(themes);
      await db.links.bulkPut(links);
    }
  );
}
