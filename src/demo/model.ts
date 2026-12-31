export type Role = 'takmir' | 'dapur' | 'pengawas' | 'penerima';
export type JenisPesanan = 'buka' | 'rutin' | 'acara';

export type BatchStage = 'menunggu_suhu' | 'belum_matang' | 'minta_siaga' | 'lolos' | 'ditahan';

export interface TempCheck {
  temps: [string, string, string];
  parsed: [number, number, number] | null;
  stage: BatchStage;
  checkedAt?: string;
}

export type MenuId =
  | 'ayam_kecap'
  | 'telur_balado'
  | 'ayam_suwir_kemangi'
  | 'ayam_bakar'
  | 'nasi_kuning';

export interface MenuItemSpec {
  id: MenuId;
  tier: 'harian' | 'acara';
  name: string;
  price: number;
  items: ReadonlyArray<{ label: string; weight: string }>;
  allergens: ReadonlyArray<string>;
}

export const MENU_LIST: ReadonlyArray<MenuItemSpec> = [
  {
    id: 'ayam_kecap',
    tier: 'harian',
    name: 'Ayam Kecap',
    price: 15000,
    items: [
      { label: 'Nasi', weight: '180 g' },
      { label: 'Ayam kecap', weight: '80 g' },
      { label: 'Tahu', weight: '40 g' },
      { label: 'Tempe', weight: '40 g' },
      { label: 'Buncis', weight: '50 g' },
      { label: 'Sambal', weight: '10 g' },
    ],
    allergens: ['kedelai', 'mungkin gandum'],
  },
  {
    id: 'telur_balado',
    tier: 'harian',
    name: 'Telur Balado',
    price: 15000,
    items: [
      { label: 'Nasi', weight: '180 g' },
      { label: 'Telur balado', weight: '55 g' },
      { label: 'Tempe orek', weight: '50 g' },
      { label: 'Kangkung', weight: '60 g' },
    ],
    allergens: ['telur', 'kedelai', 'mungkin gandum'],
  },
  {
    id: 'ayam_suwir_kemangi',
    tier: 'harian',
    name: 'Ayam Suwir Kemangi',
    price: 15000,
    items: [
      { label: 'Nasi', weight: '180 g' },
      { label: 'Ayam suwir', weight: '70 g' },
      { label: 'Tahu bacem', weight: '50 g' },
      { label: 'Urap', weight: '60 g' },
    ],
    allergens: ['kedelai', 'mungkin gandum'],
  },
  {
    id: 'ayam_bakar',
    tier: 'acara',
    name: 'Ayam Bakar',
    price: 25000,
    items: [
      { label: 'Nasi', weight: '200 g' },
      { label: 'Ayam bakar', weight: '120 g' },
      { label: 'Tahu', weight: '40 g' },
      { label: 'Tempe', weight: '40 g' },
      { label: 'Lalapan', weight: '40 g' },
      { label: 'Sambal', weight: '15 g' },
      { label: 'Buah', weight: '80 g' },
    ],
    allergens: ['kedelai', 'mungkin gandum'],
  },
  {
    id: 'nasi_kuning',
    tier: 'acara',
    name: 'Nasi Kuning',
    price: 25000,
    items: [
      { label: 'Nasi kuning', weight: '200 g' },
      { label: 'Ayam goreng', weight: '100 g' },
      { label: 'Telur iris', weight: '25 g' },
      { label: 'Tempe orek', weight: '40 g' },
      { label: 'Perkedel', weight: '40 g' },
      { label: 'Buah', weight: '80 g' },
    ],
    allergens: ['telur', 'kedelai', 'mungkin gandum'],
  },
];

export function getMenusForOrderType(type: JenisPesanan): MenuItemSpec[] {
  const tier = type === 'acara' ? 'acara' : 'harian';
  return MENU_LIST.filter((m) => m.tier === tier);
}

export function getDefaultMenuId(type: JenisPesanan): MenuId {
  return type === 'acara' ? 'ayam_bakar' : 'ayam_kecap';
}

export function getMenuById(id: MenuId): MenuItemSpec {
  return MENU_LIST.find((m) => m.id === id) ?? MENU_LIST[0];
}

export interface KitchenReview {
  id: string;
  roleLabel: string;
  rating: number;
  dateLabel: string;
  comment: string;
  isNew?: boolean;
}

export interface KitchenOrderHistory {
  code: string;
  menu: string;
  portions: number;
  dateLabel: string;
  tempResult: string;
  status: 'Selesai' | 'Ditahan';
}

export interface KitchenReportSeed {
  avgStars: number;
  starCounts: Record<1 | 2 | 3 | 4 | 5, number>;
  reviews: ReadonlyArray<KitchenReview>;
  goodPoints: ReadonlyArray<string>;
  improvePoints: ReadonlyArray<string>;
  history: ReadonlyArray<KitchenOrderHistory>;
}

export const KITCHEN_REPORTS: Record<KitchenState['id'], KitchenReportSeed> = {
  ani: {
    avgStars: 4.8,
    starCounts: { 5: 19, 4: 4, 3: 0, 2: 0, 1: 0 },
    reviews: [
      {
        id: 'ani-r1',
        roleLabel: 'Takmir masjid',
        rating: 5,
        dateLabel: '12 hari lalu',
        comment: 'Bumbu ayam kecap meresap, nasi hangat saat dibuka, dan datang tepat waktu.',
      },
      {
        id: 'ani-r2',
        roleLabel: 'Panitia kajian',
        rating: 5,
        dateLabel: '20 hari lalu',
        comment: 'Segel rapi, label batas makan jelas, dan semua porsi sesuai catatan menu.',
      },
      {
        id: 'ani-r3',
        roleLabel: 'Koordinator Jumat Berkah',
        rating: 3,
        dateLabel: '28 hari lalu',
        comment: 'Rasa enak, tetapi dua kotak sambalnya agak bocor saat diangkat dari dus.',
      },
    ],
    goodPoints: [
      'Area masak bersih dan rutin mengirim foto bahan sebelum pukul 11.30.',
      'Suhu inti lauk konsisten di atas 75°C pada tiga pesanan terakhir.',
      'Takaran nasi dan lauk sesuai rincian timbangan.',
    ],
    improvePoints: [
      'Pastikan tutup wadah sambal dikunci rapat sebelum kotak disegel.',
      'Siapkan cadangan label batch saat menerima porsi pengganti mendadak.',
    ],
    history: [
      { code: 'P011-A', menu: 'Ayam Kecap', portions: 70, dateLabel: '5 hari lalu', tempResult: '78°C', status: 'Selesai' },
      { code: 'P009-A', menu: 'Ayam Suwir Kemangi', portions: 65, dateLabel: '12 hari lalu', tempResult: '76°C', status: 'Selesai' },
      { code: 'P006-A', menu: 'Ayam Bakar', portions: 60, dateLabel: '20 hari lalu', tempResult: '79°C', status: 'Selesai' },
    ],
  },
  budi: {
    avgStars: 4.4,
    starCounts: { 5: 10, 4: 6, 3: 3, 2: 0, 1: 0 },
    reviews: [
      {
        id: 'budi-r1',
        roleLabel: 'Panitia acara kampus',
        rating: 5,
        dateLabel: '8 hari lalu',
        comment: 'Porsi pas, lauk matang merata, dan pengantaran sesuai jadwal.',
      },
      {
        id: 'budi-r2',
        roleLabel: 'Takmir masjid',
        rating: 4,
        dateLabel: '16 hari lalu',
        comment: 'Tempe dan sayur segar, hanya bumbu agak sedikit lebih asin dari biasanya.',
      },
      {
        id: 'budi-r3',
        roleLabel: 'Koordinator Jumat Berkah',
        rating: 3,
        dateLabel: '25 hari lalu',
        comment: 'Kotak datang terlambat sekitar 15 menit karena penataan akhir agak lama.',
      },
    ],
    goodPoints: [
      'Cepat merespons ketika diminta menangani porsi pengganti.',
      'Kemas kotak rapi dan suhu hangat masih terjaga saat serah terima.',
    ],
    improvePoints: [
      'Mulai proses penataan kotak 15 menit lebih awal untuk menjaga ketepatan waktu.',
      'Jaga konsistensi takaran garam pada menu tumis dan orek tempe.',
    ],
    history: [
      { code: 'P011-B', menu: 'Ayam Kecap', portions: 60, dateLabel: '5 hari lalu', tempResult: '75°C', status: 'Selesai' },
      { code: 'P008-B', menu: 'Telur Balado', portions: 58, dateLabel: '16 hari lalu', tempResult: '74°C', status: 'Selesai' },
      { code: 'P005-B', menu: 'Nasi Kuning', portions: 55, dateLabel: '25 hari lalu', tempResult: '73°C', status: 'Selesai' },
    ],
  },
  citra: {
    avgStars: 3.9,
    starCounts: { 5: 5, 4: 6, 3: 3, 2: 2, 1: 0 },
    reviews: [
      {
        id: 'citra-r1',
        roleLabel: 'Panitia kajian',
        rating: 5,
        dateLabel: '10 hari lalu',
        comment: 'Rasa rumahan dan potongan sayur buncis masih segar saat disantap.',
      },
      {
        id: 'citra-r2',
        roleLabel: 'Takmir masjid',
        rating: 4,
        dateLabel: '19 hari lalu',
        comment: 'Porsi sesuai pesanan dan kotak bersih, hanya tiba sedikit mendekati jadwal.',
      },
      {
        id: 'citra-r3',
        roleLabel: 'Panitia buka puasa',
        rating: 2,
        dateLabel: '27 hari lalu',
        comment: 'Satu batch sebelumnya belum cukup hangat dan harus ditahan pengawas.',
      },
    ],
    goodPoints: [
      'Rasa bumbu rumahan disukai penerima dan tampilan sayur segar.',
      'Kooperatif mengikuti arahan pemeriksaan ulang dari pengawas.',
    ],
    improvePoints: [
      'Pastikan api stabil dan waktu masak cukup agar semua lauk mencapai minimal 70°C.',
      'Percepat pengecekan bahan datang agar tidak memotong waktu pemasakan.',
    ],
    history: [
      { code: 'P011-C', menu: 'Ayam Kecap', portions: 50, dateLabel: '5 hari lalu', tempResult: '71°C', status: 'Selesai' },
      { code: 'P007-C', menu: 'Telur Balado', portions: 50, dateLabel: '19 hari lalu', tempResult: '72°C', status: 'Selesai' },
      { code: 'P004-C', menu: 'Ayam Suwir Kemangi', portions: 50, dateLabel: '27 hari lalu', tempResult: '64°C', status: 'Ditahan' },
    ],
  },
};

export interface KitchenState {
  id: 'ani' | 'budi' | 'citra';
  name: string;
  capacity: number;
  baseScore: number;
  score: number;
  frozen: boolean;
  // Portions assigned in initial allocation
  mainPortions: number;
  mainCheck: TempCheck;
  // Portions assigned from another kitchen's held batch
  replacementPortions: number;
  replacementCheck: TempCheck | null;
  // Operational scores for order score formula (0-100)
  cleanliness: number;
  punctuality: number;
  portionAccuracy: number;
  // Buyer rating (1-5) submitted by Penerima
  buyerRating: number | null;
  // Calculated after rating
  orderScore: number | null;
  newScore: number | null;
  // New buyer reviews added live from Penerima role during this session
  liveReviews: KitchenReview[];
}

export type OrderPhase =
  | 'draft'
  | 'allocated'
  | 'assigned'
  | 'delivered'
  | 'rated';

export interface DemoState {
  role: Role;
  phase: OrderPhase;
  // Takmir order fields
  orderType: JenisPesanan;
  menuId: MenuId;
  allergyNote: string;
  portions: number;
  handoverTime: string; // "HH:MM"
  // Active kitchen selected inside Dapur role
  selectedKitchenId: KitchenState['id'];
  // Reallocation draft amounts entered by Pengawas
  reallocDraft: Record<KitchenState['id'], string>;
  // Kitchen records
  kitchens: KitchenState[];
  // Order summary timestamps
  submittedAt: string;
  deliveredAt: string;
}

export const ORDER_PRICES: Record<
  JenisPesanan,
  { label: string; price: number; min: number }
> = {
  buka: { label: 'Buka puasa', price: 15000, min: 100 },
  rutin: { label: 'Rutin', price: 15000, min: 150 },
  acara: { label: 'Acara', price: 25000, min: 100 },
};

export const ROLE_LIST: ReadonlyArray<{ id: Role; label: string; desc: string }> = [
  { id: 'takmir', label: 'Takmir', desc: 'Buat pesanan, pilih menu, dan lihat estimasi biaya.' },
  { id: 'dapur', label: 'Dapur', desc: 'Catat suhu inti lauk dan pantau rapor dapur.' },
  { id: 'pengawas', label: 'Pengawas', desc: 'Bagi porsi, pantau suhu, dan tangani batch tertahan.' },
  { id: 'penerima', label: 'Penerima', desc: 'Cek kartu batch dan beri nilai pesanan.' },
];

export const MIN_PORTION_PER_KITCHEN = 50;
export const MAX_CAPACITY_RATIO = 0.7;
export const MAX_ORDER_RATIO = 0.45;
export const SAFE_CORE_TEMP = 70;

export function createEmptyTempCheck(): TempCheck {
  return {
    temps: ['', '', ''],
    parsed: null,
    stage: 'menunggu_suhu',
  };
}

export function createInitialKitchens(): KitchenState[] {
  return [
    {
      id: 'ani',
      name: 'Dapur Ani',
      capacity: 100,
      baseScore: 92,
      score: 92,
      frozen: false,
      mainPortions: 0,
      mainCheck: createEmptyTempCheck(),
      replacementPortions: 0,
      replacementCheck: null,
      cleanliness: 95,
      punctuality: 92,
      portionAccuracy: 95,
      buyerRating: null,
      orderScore: null,
      newScore: null,
      liveReviews: [],
    },
    {
      id: 'budi',
      name: 'Dapur Budi',
      capacity: 100,
      baseScore: 84,
      score: 84,
      frozen: false,
      mainPortions: 0,
      mainCheck: createEmptyTempCheck(),
      replacementPortions: 0,
      replacementCheck: null,
      cleanliness: 90,
      punctuality: 88,
      portionAccuracy: 92,
      buyerRating: null,
      orderScore: null,
      newScore: null,
      liveReviews: [],
    },
    {
      id: 'citra',
      name: 'Dapur Citra',
      capacity: 90,
      baseScore: 75,
      score: 75,
      frozen: false,
      mainPortions: 0,
      mainCheck: createEmptyTempCheck(),
      replacementPortions: 0,
      replacementCheck: null,
      cleanliness: 88,
      punctuality: 85,
      portionAccuracy: 90,
      buyerRating: null,
      orderScore: null,
      newScore: null,
      liveReviews: [],
    },
  ];
}

export function createInitialDemoState(): DemoState {
  return {
    role: 'takmir',
    phase: 'draft',
    orderType: 'buka',
    menuId: 'ayam_kecap',
    allergyNote: '',
    portions: 180,
    handoverTime: '16:45',
    selectedKitchenId: 'ani',
    reallocDraft: { ani: '0', budi: '0', citra: '0' },
    kitchens: createInitialKitchens(),
    submittedAt: '',
    deliveredAt: '',
  };
}

export function createSampleStateForRole(targetRole: Role): DemoState {
  const base = createInitialDemoState();
  const alloc = allocateOrder(180, base.kitchens);
  const kitchens = base.kitchens.map((k) => ({
    ...k,
    mainPortions: alloc.portionsById[k.id],
  }));

  if (targetRole === 'pengawas') {
    return {
      ...base,
      role: 'pengawas',
      phase: 'allocated',
      submittedAt: '11.00',
      allergyNote: 'Pisahkan sambal untuk 20 kotak lansia',
      kitchens,
    };
  }

  if (targetRole === 'dapur') {
    return {
      ...base,
      role: 'dapur',
      phase: 'assigned',
      submittedAt: '11.00',
      allergyNote: 'Pisahkan sambal untuk 20 kotak lansia',
      selectedKitchenId: 'citra',
      kitchens: kitchens.map((k) => {
        if (k.id === 'ani') {
          return {
            ...k,
            mainCheck: {
              temps: ['77', '78', '76'],
              parsed: [77, 78, 76],
              stage: 'lolos',
              checkedAt: '14.28',
            },
          };
        }
        if (k.id === 'budi') {
          return {
            ...k,
            mainCheck: {
              temps: ['74', '75', '76'],
              parsed: [74, 75, 76],
              stage: 'lolos',
              checkedAt: '14.32',
            },
          };
        }
        return {
          ...k,
          mainCheck: {
            temps: ['62', '66', '64'],
            parsed: [62, 66, 64],
            stage: 'belum_matang',
            checkedAt: '14.35',
          },
        };
      }),
    };
  }

  if (targetRole === 'penerima') {
    return {
      ...base,
      role: 'penerima',
      phase: 'delivered',
      submittedAt: '11.00',
      deliveredAt: '16.45',
      allergyNote: 'Pisahkan sambal untuk 20 kotak lansia',
      kitchens: kitchens.map((k) => {
        if (k.id === 'citra') {
          return {
            ...k,
            frozen: true,
            mainCheck: {
              temps: ['62', '66', '64'],
              parsed: [62, 66, 64],
              stage: 'ditahan',
              checkedAt: '14.35',
            },
          };
        }
        return {
          ...k,
          mainCheck: {
            temps: ['77', '78', '76'],
            parsed: [77, 78, 76],
            stage: 'lolos',
            checkedAt: '14.30',
          },
          replacementPortions: 25,
          replacementCheck: {
            temps: ['76', '77', '75'],
            parsed: [76, 77, 75],
            stage: 'lolos',
            checkedAt: '15.20',
          },
        };
      }),
    };
  }

  return base;
}

export function formatRupiah(n: number): string {
  return 'Rp' + Math.round(n).toLocaleString('id-ID');
}

export function formatScore(n: number): string {
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
}

export function formatTimeDot(hhmm: string): string {
  return hhmm.replace(':', '.');
}

export function shiftTime(hhmm: string, deltaMinutes: number): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const total = ((h * 60 + m + deltaMinutes) % 1440 + 1440) % 1440;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}.${String(nm).padStart(2, '0')}`;
}

export function calculatePrice(type: JenisPesanan, portions: number) {
  const unitPrice = ORDER_PRICES[type].price;
  const subtotal = portions * unitPrice;
  const tax = subtotal * 0.1;
  const total = subtotal + tax;
  const downPayment = total * 0.5;
  return { unitPrice, subtotal, tax, total, downPayment };
}

export interface AllocationResult {
  ok: boolean;
  portionsById: Record<KitchenState['id'], number>;
  limitsById: Record<
    KitchenState['id'],
    { min: number; maxCap: number; maxOrder: number; max: number; weight: number; raw: number }
  >;
  sumWeights: number;
  maxTotal: number;
  minTotal: number;
  reason?: string;
}

export function allocateOrder(
  order: number,
  kitchens: ReadonlyArray<Pick<KitchenState, 'id' | 'capacity' | 'baseScore'>>,
): AllocationResult {
  const weights = kitchens.map((k) => k.capacity * k.baseScore);
  const sumWeights = weights.reduce((a, b) => a + b, 0);

  const limitsById = {} as AllocationResult['limitsById'];
  const mins: number[] = [];
  const maxs: number[] = [];

  kitchens.forEach((k, i) => {
    const maxCap = Math.floor(k.capacity * MAX_CAPACITY_RATIO + 1e-9);
    const maxOrder = Math.floor(order * MAX_ORDER_RATIO + 1e-9);
    const max = Math.min(maxCap, maxOrder);
    const min = MIN_PORTION_PER_KITCHEN;
    const raw = (order * weights[i]) / sumWeights;
    limitsById[k.id] = { min, maxCap, maxOrder, max, weight: weights[i], raw };
    mins.push(min);
    maxs.push(max);
  });

  const maxTotal = maxs.reduce((a, b) => a + b, 0);
  const minTotal = mins.reduce((a, b) => a + b, 0);
  const maxCapTotal = kitchens.reduce(
    (a, k) => a + Math.floor(k.capacity * MAX_CAPACITY_RATIO + 1e-9),
    0,
  );
  const emptyPortions: Record<KitchenState['id'], number> = {
    ani: 0,
    budi: 0,
    citra: 0,
  };

  if (order < minTotal) {
    return {
      ok: false,
      portionsById: emptyPortions,
      limitsById,
      sumWeights,
      maxTotal,
      minTotal,
      reason: `Tiga dapur tidak dapat menerima ${order} porsi karena batas minimal setiap dapur adalah ${MIN_PORTION_PER_KITCHEN} porsi (minimal ${minTotal} porsi untuk tiga dapur).`,
    };
  }

  if (maxs.some((m, i) => m < mins[i])) {
    return {
      ok: false,
      portionsById: emptyPortions,
      limitsById,
      sumWeights,
      maxTotal,
      minTotal,
      reason: `Tiga dapur tidak cukup seimbang untuk ${order} porsi dengan batas maksimal 45% pesanan (${Math.floor(order * MAX_ORDER_RATIO + 1e-9)} porsi) dan minimal 50 porsi per dapur.`,
    };
  }

  if (order > maxTotal) {
    return {
      ok: false,
      portionsById: emptyPortions,
      limitsById,
      sumWeights,
      maxTotal,
      minTotal,
      reason: `Tiga dapur tidak cukup untuk ${order} porsi. Batas aman 70% kapasitas dari ketiga dapur totalnya ${maxCapTotal} porsi.`,
    };
  }

  // Iterative weighted clamping within [min_i, max_i]
  const fixed: Array<number | null> = kitchens.map(() => null);
  let remaining = order;
  const continuous = kitchens.map(() => 0);

  for (let guard = 0; guard < kitchens.length + 2; guard++) {
    const freeIdx = fixed
      .map((val, i) => (val === null ? i : -1))
      .filter((i) => i >= 0);
    if (freeIdx.length === 0) break;

    const freeWeightSum = freeIdx.reduce((acc, i) => acc + weights[i], 0);
    let worstIdx = -1;
    let worstTarget = 0;
    let worstExcess = 1e-9;

    for (const i of freeIdx) {
      const share = (remaining * weights[i]) / freeWeightSum;
      continuous[i] = share;
      if (share < mins[i] - worstExcess) {
        worstExcess = mins[i] - share;
        worstIdx = i;
        worstTarget = mins[i];
      } else if (share > maxs[i] + worstExcess) {
        worstExcess = share - maxs[i];
        worstIdx = i;
        worstTarget = maxs[i];
      }
    }

    if (worstIdx === -1) break;
    fixed[worstIdx] = worstTarget;
    remaining -= worstTarget;
  }

  const finalAlloc = kitchens.map((_, i) =>
    fixed[i] !== null ? (fixed[i] as number) : Math.floor(continuous[i]),
  );

  let diff = order - finalAlloc.reduce((a, b) => a + b, 0);

  if (diff > 0) {
    const candidates = kitchens
      .map((_, i) => ({
        i,
        frac: fixed[i] !== null ? -1 : continuous[i] - Math.floor(continuous[i]),
        weight: weights[i],
      }))
      .sort((a, b) => b.frac - a.frac || b.weight - a.weight);

    while (diff > 0) {
      let changed = false;
      for (const c of candidates) {
        if (diff <= 0) break;
        if (finalAlloc[c.i] < maxs[c.i]) {
          finalAlloc[c.i] += 1;
          diff -= 1;
          changed = true;
        }
      }
      if (!changed) break;
    }
  } else if (diff < 0) {
    const candidates = kitchens
      .map((_, i) => ({
        i,
        frac: fixed[i] !== null ? 2 : continuous[i] - Math.floor(continuous[i]),
        weight: weights[i],
      }))
      .sort((a, b) => a.frac - b.frac || a.weight - b.weight);

    while (diff < 0) {
      let changed = false;
      for (const c of candidates) {
        if (diff >= 0) break;
        if (finalAlloc[c.i] > mins[c.i]) {
          finalAlloc[c.i] -= 1;
          diff += 1;
          changed = true;
        }
      }
      if (!changed) break;
    }
  }

  const portionsById: Record<KitchenState['id'], number> = {
    ani: 0,
    budi: 0,
    citra: 0,
  };
  kitchens.forEach((k, i) => {
    portionsById[k.id] = finalAlloc[i];
  });

  return {
    ok: true,
    portionsById,
    limitsById,
    sumWeights,
    maxTotal,
    minTotal,
  };
}

export function getHeldPortions(kitchens: ReadonlyArray<KitchenState>): number {
  return kitchens
    .filter((k) => k.frozen)
    .reduce((sum, k) => sum + k.mainPortions, 0);
}

export function getAssignedReplacementPortions(
  kitchens: ReadonlyArray<KitchenState>,
): number {
  return kitchens
    .filter((k) => !k.frozen)
    .reduce((sum, k) => sum + k.replacementPortions, 0);
}

export function getActiveDeliveredPortions(
  kitchens: ReadonlyArray<KitchenState>,
): number {
  return kitchens
    .filter((k) => !k.frozen)
    .reduce((sum, k) => sum + k.mainPortions + k.replacementPortions, 0);
}

export function canDeliver(state: DemoState): {
  ready: boolean;
  reason?: string;
} {
  if (state.phase !== 'assigned') {
    return { ready: false, reason: 'Tugas belum dikirim ke dapur.' };
  }
  const activeKitchens = state.kitchens.filter((k) => !k.frozen);
  if (activeKitchens.length === 0) {
    return { ready: false, reason: 'Semua batch ditahan.' };
  }
  const heldTotal = getHeldPortions(state.kitchens);
  const replacedTotal = getAssignedReplacementPortions(state.kitchens);
  if (heldTotal > replacedTotal) {
    return {
      ready: false,
      reason: `Masih ada ${heldTotal - replacedTotal} porsi ditahan yang belum dibagi ulang.`,
    };
  }
  for (const k of activeKitchens) {
    if (k.mainCheck.stage !== 'lolos') {
      return {
        ready: false,
        reason: `${k.name} belum lolos cek suhu batch utama.`,
      };
    }
    if (k.replacementPortions > 0 && k.replacementCheck?.stage !== 'lolos') {
      return {
        ready: false,
        reason: `${k.name} belum lolos cek suhu porsi pengganti.`,
      };
    }
  }
  const delivered = getActiveDeliveredPortions(state.kitchens);
  if (delivered !== state.portions) {
    return {
      ready: false,
      reason: `Total porsi siap antar (${delivered}) belum sama dengan pesanan (${state.portions}).`,
    };
  }
  return { ready: true };
}

export function suggestBalancedSplit(
  heldPortions: number,
  eligible: ReadonlyArray<KitchenState>,
): Record<KitchenState['id'], string> {
  const result: Record<KitchenState['id'], string> = {
    ani: '0',
    budi: '0',
    citra: '0',
  };
  if (eligible.length === 0 || heldPortions <= 0) return result;

  const caps = eligible.map((k) => Math.max(0, k.capacity - k.mainPortions));
  const totalCap = caps.reduce((a, b) => a + b, 0);
  if (totalCap < heldPortions) return result;

  let remaining = heldPortions;
  const assigned = eligible.map(() => 0);
  while (remaining > 0) {
    let progress = false;
    for (let i = 0; i < eligible.length && remaining > 0; i++) {
      if (assigned[i] < caps[i]) {
        assigned[i] += 1;
        remaining -= 1;
        progress = true;
      }
    }
    if (!progress) break;
  }

  eligible.forEach((k, i) => {
    result[k.id] = String(assigned[i]);
  });
  return result;
}

export function computeOrderScore(
  cleanliness: number,
  punctuality: number,
  portionAccuracy: number,
  buyerRating: number,
): number {
  const ratingScore = buyerRating * 20;
  return (
    cleanliness * 0.35 +
    punctuality * 0.25 +
    portionAccuracy * 0.2 +
    ratingScore * 0.2
  );
}

export function computeNewScore(oldScore: number, orderScore: number): number {
  return oldScore * 0.7 + orderScore * 0.3;
}
