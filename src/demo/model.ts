export type Role = 'takmir' | 'dapur' | 'pengawas' | 'penerima';
export type JenisPesanan = 'buka' | 'rutin' | 'acara';

export type BatchStage = 'menunggu_suhu' | 'belum_matang' | 'minta_siaga' | 'lolos' | 'ditahan';

export interface TempCheck {
  temps: [string, string, string];
  parsed: [number, number, number] | null;
  stage: BatchStage;
  checkedAt?: string;
}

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

export const ROLE_LIST: ReadonlyArray<{ id: Role; label: string }> = [
  { id: 'takmir', label: 'Takmir' },
  { id: 'dapur', label: 'Dapur' },
  { id: 'pengawas', label: 'Pengawas' },
  { id: 'penerima', label: 'Penerima' },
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
    },
  ];
}

export function createInitialDemoState(): DemoState {
  return {
    role: 'takmir',
    phase: 'draft',
    orderType: 'buka',
    portions: 180,
    handoverTime: '16:45',
    selectedKitchenId: 'ani',
    reallocDraft: { ani: '0', budi: '0', citra: '0' },
    kitchens: createInitialKitchens(),
    submittedAt: '',
    deliveredAt: '',
  };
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
