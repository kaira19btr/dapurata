import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Pause,
  Play,
  SkipForward,
  Star,
  X,
} from 'lucide-react';
import {
  allocateOrder,
  BatchStage,
  calculatePrice,
  canDeliver,
  computeNewScore,
  computeOrderScore,
  createEmptyTempCheck,
  createSampleStateForRole,
  DemoState,
  formatRupiah,
  formatScore,
  formatTimeDot,
  getActiveDeliveredPortions,
  getAssignedReplacementPortions,
  getDefaultMenuId,
  getHeldPortions,
  getMenuById,
  getMenusForOrderType,
  JenisPesanan,
  KitchenState,
  MenuId,
  MenuItemSpec,
  ORDER_PRICES,
  Role,
  ROLE_LIST,
  SAFE_CORE_TEMP,
  shiftTime,
  suggestBalancedSplit,
} from './model';
import {
  BatchQrSvg,
  EmptyStateSvg,
  MenuBoxSvg,
  ThermometerInput,
} from './MenuIllustrations';
import KitchenReportModal from './KitchenReportModal';
import { SpeakerButton } from '../components/UnifiedAudio';
import { RoleIcon } from '../components/RoleIcon';
import { ProgressButton, usePageTransition } from '../components/TransitionSystem';

interface DemoPageProps {
  state: DemoState;
  setState: React.Dispatch<React.SetStateAction<DemoState>>;
  onReset: () => void;
  onBackToHome: () => void;
}

const STAGE_META: Record<BatchStage, { label: string; tone: string }> = {
  menunggu_suhu: { label: 'Menunggu suhu', tone: 'demo-status-warn' },
  belum_matang: { label: 'Belum matang', tone: 'demo-status-fail' },
  minta_siaga: { label: 'Minta dapur siaga', tone: 'demo-status-fail' },
  lolos: { label: 'Lolos suhu', tone: 'demo-status-ok' },
  ditahan: { label: 'Ditahan', tone: 'demo-status-fail' },
};

const PIPELINE_STEPS = [
  'Dipesan',
  'Dibagi',
  'Dimasak',
  'Dicek',
  'Dikirim',
  'Diterima',
] as const;

const KITCHEN_BAR_COLORS: Record<KitchenState['id'], string> = {
  ani: '#007E5D',
  budi: '#C99A0A',
  citra: '#8A5A2B',
};

const TOUR_STEPS: ReadonlyArray<{ label: string; durationMs: number }> = [
  { label: 'Takmir memilih menu Ayam Kecap, 180 porsi.', durationMs: 4200 },
  { label: 'Pesanan dikirim ke Pengawas.', durationMs: 4200 },
  { label: 'Pengawas membagi 68, 62, dan 50 porsi.', durationMs: 4600 },
  { label: 'Tugas dikirim ke tiga dapur.', durationMs: 4200 },
  { label: 'Dapur Ani lolos cek suhu (77°C, 78°C, 76°C).', durationMs: 4600 },
  { label: 'Dapur Budi lolos cek suhu (74°C, 75°C, 76°C).', durationMs: 4600 },
  { label: 'Dapur Citra belum matang (62°C, 66°C, 64°C).', durationMs: 5200 },
  { label: 'Pengawas menahan batch Citra.', durationMs: 4800 },
  { label: 'Pengawas membagi 25 + 25 porsi pengganti.', durationMs: 5000 },
  { label: 'Porsi pengganti Ani dan Budi lolos suhu.', durationMs: 4800 },
  { label: 'Pesanan dikirim ke Penerima.', durationMs: 4800 },
  { label: 'Penerima memberi bintang 5; rapor dapur diperbarui.', durationMs: 5200 },
];

function StatusBadge({ label, tone }: { label: string; tone: string }) {
  return <span className={`demo-badge ${tone}`}>{label}</span>;
}

function nowTimeDot(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function DemoPage({ state, setState, onReset, onBackToHome }: DemoPageProps) {
  const { runTransition } = usePageTransition();

  const [formError, setFormError] = useState<string | null>(null);
  const [tempError, setTempError] = useState<string | null>(null);
  const [repTempError, setRepTempError] = useState<string | null>(null);
  const [reallocError, setReallocError] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);

  const [menuDetail, setMenuDetail] = useState<MenuItemSpec | null>(null);
  const [reportKitchenId, setReportKitchenId] = useState<KitchenState['id'] | null>(null);

  // Onboarding choice ("Lihat contoh 1 menit" vs "Coba sendiri")
  const [showIntro, setShowIntro] = useState<boolean>(() => state.phase === 'draft');
  const [tourActive, setTourActive] = useState(false);
  const [tourPaused, setTourPaused] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const tourTimerRef = useRef<number>(0);

  const clearErrors = () => {
    setFormError(null);
    setTempError(null);
    setRepTempError(null);
    setReallocError(null);
    setRatingError(null);
  };

  // Switch roles with full-screen 600ms moon transition
  const switchRole = (role: Role) => {
    if (role === state.role) return;
    runTransition(role, 600, () => {
      clearErrors();
      setState((prev) => ({ ...prev, role }));
    });
  };

  // Escape key closes menu detail modal
  useEffect(() => {
    if (!menuDetail) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuDetail(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuDetail]);

  // Guided 1-minute tour runner (real state transitions using the existing demo flow)
  const applyTourStep = (stepIdx: number) => {
    setState((prev) => {
      const alloc = allocateOrder(180, prev.kitchens);
      if (stepIdx === 0) {
        return {
          ...prev,
          role: 'takmir',
          phase: 'draft',
          orderType: 'buka',
          menuId: 'ayam_kecap',
          portions: 180,
          handoverTime: '16:45',
          allergyNote: 'Pisahkan sambal untuk 20 kotak lansia',
        };
      }
      if (stepIdx === 1 || stepIdx === 2) {
        return {
          ...prev,
          role: 'pengawas',
          phase: 'allocated',
          orderType: 'buka',
          menuId: 'ayam_kecap',
          portions: 180,
          handoverTime: '16:45',
          allergyNote: 'Pisahkan sambal untuk 20 kotak lansia',
          submittedAt: '11.00',
          deliveredAt: '',
          kitchens: prev.kitchens.map((k) => ({
            ...k,
            score: k.baseScore,
            frozen: false,
            mainPortions: alloc.portionsById[k.id],
            mainCheck: createEmptyTempCheck(),
            replacementPortions: 0,
            replacementCheck: null,
            buyerRating: null,
            orderScore: null,
            newScore: null,
          })),
        };
      }
      if (stepIdx === 3) {
        return {
          ...prev,
          role: 'dapur',
          phase: 'assigned',
          selectedKitchenId: 'ani',
          kitchens: prev.kitchens.map((k) => ({
            ...k,
            frozen: false,
            mainPortions: alloc.portionsById[k.id],
            mainCheck: createEmptyTempCheck(),
            replacementPortions: 0,
            replacementCheck: null,
          })),
        };
      }
      if (stepIdx === 4) {
        return {
          ...prev,
          role: 'dapur',
          phase: 'assigned',
          selectedKitchenId: 'ani',
          kitchens: prev.kitchens.map((k) =>
            k.id === 'ani'
              ? {
                  ...k,
                  mainCheck: {
                    temps: ['77', '78', '76'],
                    parsed: [77, 78, 76],
                    stage: 'lolos',
                    checkedAt: '14.28',
                  },
                }
              : k,
          ),
        };
      }
      if (stepIdx === 5) {
        return {
          ...prev,
          role: 'dapur',
          phase: 'assigned',
          selectedKitchenId: 'budi',
          kitchens: prev.kitchens.map((k) =>
            k.id === 'budi'
              ? {
                  ...k,
                  mainCheck: {
                    temps: ['74', '75', '76'],
                    parsed: [74, 75, 76],
                    stage: 'lolos',
                    checkedAt: '14.32',
                  },
                }
              : k,
          ),
        };
      }
      if (stepIdx === 6) {
        return {
          ...prev,
          role: 'dapur',
          phase: 'assigned',
          selectedKitchenId: 'citra',
          kitchens: prev.kitchens.map((k) =>
            k.id === 'citra'
              ? {
                  ...k,
                  mainCheck: {
                    temps: ['62', '66', '64'],
                    parsed: [62, 66, 64],
                    stage: 'belum_matang',
                    checkedAt: '14.35',
                  },
                }
              : k,
          ),
        };
      }
      if (stepIdx === 7) {
        const updated = prev.kitchens.map((k) =>
          k.id === 'citra'
            ? {
                ...k,
                frozen: true,
                mainCheck: {
                  ...k.mainCheck,
                  parsed: [62, 66, 64] as [number, number, number],
                  temps: ['62', '66', '64'] as [string, string, string],
                  stage: 'ditahan' as BatchStage,
                },
              }
            : k,
        );
        return {
          ...prev,
          role: 'pengawas',
          phase: 'assigned',
          kitchens: updated,
          reallocDraft: { ani: '25', budi: '25', citra: '0' },
        };
      }
      if (stepIdx === 8) {
        return {
          ...prev,
          role: 'pengawas',
          phase: 'assigned',
          reallocDraft: { ani: '25', budi: '25', citra: '0' },
          kitchens: prev.kitchens.map((k) =>
            k.frozen
              ? k
              : {
                  ...k,
                  replacementPortions: 25,
                  replacementCheck: createEmptyTempCheck(),
                },
          ),
        };
      }
      if (stepIdx === 9) {
        return {
          ...prev,
          role: 'dapur',
          phase: 'assigned',
          selectedKitchenId: 'ani',
          kitchens: prev.kitchens.map((k) =>
            k.frozen
              ? k
              : {
                  ...k,
                  replacementPortions: 25,
                  replacementCheck: {
                    temps: ['76', '77', '75'],
                    parsed: [76, 77, 75],
                    stage: 'lolos',
                    checkedAt: '15.20',
                  },
                },
          ),
        };
      }
      if (stepIdx === 10) {
        return {
          ...prev,
          role: 'penerima',
          phase: 'delivered',
          deliveredAt: '16.45',
        };
      }
      // Step 11: Rated + updated kitchen reports
      return {
        ...prev,
        role: 'dapur',
        phase: 'rated',
        selectedKitchenId: 'ani',
        kitchens: prev.kitchens.map((k) => {
          if (k.frozen) return { ...k, orderScore: null, newScore: null, score: k.baseScore };
          const buyerRating = 5;
          const orderScore = computeOrderScore(
            k.cleanliness,
            k.punctuality,
            k.portionAccuracy,
            buyerRating,
          );
          const newScore = computeNewScore(k.baseScore, orderScore);
          const newRev = {
            id: `tour-${k.id}-${Date.now()}`,
            roleLabel: 'Takmir masjid',
            rating: buyerRating,
            dateLabel: 'Baru saja',
            comment: 'Pesanan contoh diterima hangat, lengkap, dan sesuai batas waktu makan.',
            isNew: true,
          };
          return {
            ...k,
            buyerRating,
            orderScore,
            newScore,
            score: newScore,
            liveReviews: [newRev, ...k.liveReviews.filter((r) => !r.id.startsWith('tour-'))],
          };
        }),
      };
    });
  };

  const startTour = () => {
    clearErrors();
    setShowIntro(false);
    setTourActive(true);
    setTourPaused(false);
    setTourIndex(0);
    applyTourStep(0);
  };

  const stopTour = () => {
    window.clearTimeout(tourTimerRef.current);
    setTourActive(false);
    setTourPaused(false);
  };

  useEffect(() => {
    if (!tourActive || tourPaused) return;
    if (tourIndex >= TOUR_STEPS.length - 1) {
      tourTimerRef.current = window.setTimeout(() => {
        setTourActive(false);
      }, TOUR_STEPS[tourIndex].durationMs);
      return () => window.clearTimeout(tourTimerRef.current);
    }
    tourTimerRef.current = window.setTimeout(() => {
      const next = tourIndex + 1;
      setTourIndex(next);
      applyTourStep(next);
    }, TOUR_STEPS[tourIndex].durationMs);
    return () => window.clearTimeout(tourTimerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourActive, tourPaused, tourIndex]);

  // --- Step 1: Takmir handlers ---
  const handleOrderTypeChange = (orderType: JenisPesanan) => {
    setFormError(null);
    setState((prev) => {
      const allowedMenus = getMenusForOrderType(orderType);
      const keepMenu = allowedMenus.some((m) => m.id === prev.menuId);
      return {
        ...prev,
        orderType,
        menuId: keepMenu ? prev.menuId : getDefaultMenuId(orderType),
        portions: Math.max(prev.portions, ORDER_PRICES[orderType].min),
      };
    });
  };

  const handleMenuChange = (menuId: MenuId) => {
    setState((prev) => ({ ...prev, menuId }));
  };

  const handlePortionsChange = (raw: string) => {
    setFormError(null);
    const num = parseInt(raw, 10);
    setState((prev) => ({
      ...prev,
      portions: Number.isNaN(num) ? 0 : Math.max(0, Math.min(999, num)),
    }));
  };

  const submitOrderAction = (): 'ok' | 'abort' => {
    const minReq = ORDER_PRICES[state.orderType].min;
    if (state.portions < minReq) {
      setFormError(
        `Pesanan ${ORDER_PRICES[state.orderType].label.toLowerCase()} minimal ${minReq} porsi.`,
      );
      return 'abort';
    }
    if (!state.handoverTime) {
      setFormError('Isi jam serah terima terlebih dahulu.');
      return 'abort';
    }
    setFormError(null);
    const alloc = allocateOrder(state.portions, state.kitchens);
    setState((prev) => ({
      ...prev,
      phase: 'allocated',
      submittedAt: nowTimeDot(),
      deliveredAt: '',
      role: 'pengawas',
      reallocDraft: { ani: '0', budi: '0', citra: '0' },
      kitchens: prev.kitchens.map((k) => ({
        ...k,
        score: k.baseScore,
        frozen: false,
        mainPortions: alloc.ok ? alloc.portionsById[k.id] : 0,
        mainCheck: createEmptyTempCheck(),
        replacementPortions: 0,
        replacementCheck: null,
        buyerRating: null,
        orderScore: null,
        newScore: null,
      })),
    }));
    return 'ok';
  };

  // --- Step 2: Pengawas send tasks ---
  const sendTasksAction = (): 'ok' | 'abort' => {
    const alloc = allocateOrder(state.portions, state.kitchens);
    if (!alloc.ok) return 'abort';
    setState((prev) => ({
      ...prev,
      phase: 'assigned',
      role: 'dapur',
      selectedKitchenId: 'ani',
      kitchens: prev.kitchens.map((k) => ({
        ...k,
        frozen: false,
        mainPortions: alloc.portionsById[k.id],
        mainCheck: createEmptyTempCheck(),
        replacementPortions: 0,
        replacementCheck: null,
        buyerRating: null,
        orderScore: null,
        newScore: null,
      })),
    }));
    return 'ok';
  };

  // --- Step 3 & 4: Dapur temperature checks ---
  const updateTempInput = (
    kitchenId: KitchenState['id'],
    target: 'main' | 'replacement',
    index: 0 | 1 | 2,
    value: string,
  ) => {
    if (target === 'main') setTempError(null);
    else setRepTempError(null);

    setState((prev) => ({
      ...prev,
      kitchens: prev.kitchens.map((k) => {
        if (k.id !== kitchenId) return k;
        if (target === 'main') {
          const nextTemps: [string, string, string] = [...k.mainCheck.temps] as [
            string,
            string,
            string,
          ];
          nextTemps[index] = value;
          return { ...k, mainCheck: { ...k.mainCheck, temps: nextTemps } };
        }
        if (!k.replacementCheck) return k;
        const nextTemps: [string, string, string] = [...k.replacementCheck.temps] as [
          string,
          string,
          string,
        ];
        nextTemps[index] = value;
        return { ...k, replacementCheck: { ...k.replacementCheck, temps: nextTemps } };
      }),
    }));
  };

  const submitTempAction = (
    kitchenId: KitchenState['id'],
    target: 'main' | 'replacement',
  ): 'ok' | 'fail' | 'abort' => {
    const kitchen = state.kitchens.find((k) => k.id === kitchenId);
    if (!kitchen) return 'abort';
    const check = target === 'main' ? kitchen.mainCheck : kitchen.replacementCheck;
    if (!check) return 'abort';

    const nums = check.temps.map((t) => Number(t.replace(',', '.')));
    if (
      check.temps.some((t) => t.trim() === '') ||
      nums.some((n) => Number.isNaN(n) || n <= 0 || n > 150)
    ) {
      const msg = 'Masukkan suhu ketiga potong lauk dalam °C (1 sampai 150).';
      if (target === 'main') setTempError(msg);
      else setRepTempError(msg);
      return 'abort';
    }

    const parsed = [nums[0], nums[1], nums[2]] as [number, number, number];
    const passed = parsed.every((n) => n >= SAFE_CORE_TEMP);
    const stage: BatchStage = passed ? 'lolos' : 'belum_matang';
    const checkedAt = nowTimeDot();

    if (target === 'main') setTempError(null);
    else setRepTempError(null);

    setState((prev) => ({
      ...prev,
      kitchens: prev.kitchens.map((k) => {
        if (k.id !== kitchenId) return k;
        if (target === 'main') {
          return {
            ...k,
            mainCheck: { ...k.mainCheck, parsed, stage, checkedAt },
          };
        }
        return {
          ...k,
          replacementCheck: { ...k.replacementCheck!, parsed, stage, checkedAt },
        };
      }),
    }));

    return passed ? 'ok' : 'fail';
  };

  const resetTempCheck = (kitchenId: KitchenState['id'], target: 'main' | 'replacement') => {
    if (target === 'main') setTempError(null);
    else setRepTempError(null);
    setState((prev) => ({
      ...prev,
      kitchens: prev.kitchens.map((k) => {
        if (k.id !== kitchenId) return k;
        if (target === 'main') {
          return { ...k, mainCheck: createEmptyTempCheck() };
        }
        return { ...k, replacementCheck: createEmptyTempCheck() };
      }),
    }));
  };

  const requestStandby = (kitchenId: KitchenState['id'], target: 'main' | 'replacement') => {
    setState((prev) => ({
      ...prev,
      kitchens: prev.kitchens.map((k) => {
        if (k.id !== kitchenId) return k;
        if (target === 'main') {
          return { ...k, mainCheck: { ...k.mainCheck, stage: 'minta_siaga' } };
        }
        if (!k.replacementCheck) return k;
        return {
          ...k,
          replacementCheck: { ...k.replacementCheck, stage: 'minta_siaga' },
        };
      }),
    }));
  };

  // --- Step 5: Pengawas hold & reallocate ---
  const handleHoldBatch = (kitchenId: KitchenState['id']) => {
    setReallocError(null);
    setState((prev) => {
      const updated = prev.kitchens.map((k) => {
        if (k.id !== kitchenId) return k;
        return {
          ...k,
          frozen: true,
          mainCheck: { ...k.mainCheck, stage: 'ditahan' as BatchStage },
          replacementPortions: 0,
          replacementCheck: null,
        };
      });
      const heldTotal = getHeldPortions(updated);
      const eligible = updated.filter((k) => !k.frozen);
      const draft = suggestBalancedSplit(heldTotal, eligible);
      return {
        ...prev,
        kitchens: updated,
        reallocDraft: draft,
      };
    });
  };

  const handleReallocDraftChange = (kitchenId: KitchenState['id'], value: string) => {
    setReallocError(null);
    setState((prev) => ({
      ...prev,
      reallocDraft: { ...prev.reallocDraft, [kitchenId]: value },
    }));
  };

  const assignReplacementsAction = (): 'ok' | 'abort' => {
    const heldTotal = getHeldPortions(state.kitchens);
    const eligible = state.kitchens.filter((k) => !k.frozen);
    let sum = 0;

    for (const k of eligible) {
      const raw = state.reallocDraft[k.id].trim();
      const val = raw === '' ? 0 : parseInt(raw, 10);
      if (Number.isNaN(val) || val < 0) {
        setReallocError(`Jumlah porsi pengganti untuk ${k.name} tidak valid.`);
        return 'abort';
      }
      if (k.mainPortions + val > k.capacity) {
        setReallocError(
          `${k.name} melebihi kapasitas ${k.capacity} porsi (utama ${k.mainPortions} + pengganti ${val} = ${k.mainPortions + val}).`,
        );
        return 'abort';
      }
      sum += val;
    }

    if (sum !== heldTotal) {
      setReallocError(
        `Total porsi pengganti harus tepat ${heldTotal} porsi (saat ini ${sum} porsi).`,
      );
      return 'abort';
    }

    setReallocError(null);
    setState((prev) => ({
      ...prev,
      kitchens: prev.kitchens.map((k) => {
        if (k.frozen) return k;
        const val = parseInt(prev.reallocDraft[k.id].trim() || '0', 10) || 0;
        if (val === 0) {
          return { ...k, replacementPortions: 0, replacementCheck: null };
        }
        const keepExisting =
          k.replacementPortions === val && k.replacementCheck !== null;
        return {
          ...k,
          replacementPortions: val,
          replacementCheck: keepExisting ? k.replacementCheck : createEmptyTempCheck(),
        };
      }),
    }));
    return 'ok';
  };

  const deliverOrderAction = (): 'ok' | 'abort' => {
    const check = canDeliver(state);
    if (!check.ready) return 'abort';
    setState((prev) => ({
      ...prev,
      phase: 'delivered',
      deliveredAt: formatTimeDot(prev.handoverTime),
      role: 'penerima',
    }));
    return 'ok';
  };

  // --- Step 6 & 7: Penerima rating & score update + live review prepend ---
  const handleSelectRating = (kitchenId: KitchenState['id'], rating: number) => {
    setRatingError(null);
    setState((prev) => ({
      ...prev,
      kitchens: prev.kitchens.map((k) =>
        k.id === kitchenId ? { ...k, buyerRating: rating } : k,
      ),
    }));
  };

  const handleSubmitRatings = () => {
    const deliveredKitchens = state.kitchens.filter((k) => !k.frozen);
    if (deliveredKitchens.some((k) => k.buyerRating === null)) {
      setRatingError('Berikan nilai 1 sampai 5 untuk setiap dapur sebelum mengirim.');
      return;
    }
    setRatingError(null);
    const activeMenu = getMenuById(state.menuId);
    setState((prev) => ({
      ...prev,
      phase: 'rated',
      role: 'dapur',
      kitchens: prev.kitchens.map((k) => {
        if (k.frozen || k.buyerRating === null) {
          return { ...k, orderScore: null, newScore: null, score: k.baseScore };
        }
        const orderScore = computeOrderScore(
          k.cleanliness,
          k.punctuality,
          k.portionAccuracy,
          k.buyerRating,
        );
        const newScore = computeNewScore(k.baseScore, orderScore);
        const reviewComment =
          k.buyerRating >= 4
            ? `Pesanan ${activeMenu.name} (${k.mainPortions + k.replacementPortions} porsi) diterima hangat dan rapi.`
            : `Pesanan ${activeMenu.name} diterima, namun perlu peningkatan dari catatan penerima.`;
        const newReview = {
          id: `live-${k.id}-${Date.now()}`,
          roleLabel: 'Takmir masjid',
          rating: k.buyerRating,
          dateLabel: 'Baru saja',
          comment: reviewComment,
          isNew: true,
        };
        return {
          ...k,
          orderScore,
          newScore,
          score: newScore,
          liveReviews: [newReview, ...k.liveReviews],
        };
      }),
    }));
  };

  const fillExampleForRole = (role: Role) => {
    clearErrors();
    setShowIntro(false);
    setState(createSampleStateForRole(role));
  };

  const priceInfo = calculatePrice(state.orderType, state.portions);
  const allocation = allocateOrder(state.portions, state.kitchens);
  const heldTotal = getHeldPortions(state.kitchens);
  const assignedReplTotal = getAssignedReplacementPortions(state.kitchens);
  const needsReallocation = heldTotal > 0 && assignedReplTotal !== heldTotal;
  const deliveryCheck = canDeliver(state);
  const eatBefore = shiftTime(state.handoverTime, 120);
  const sentTime = shiftTime(state.handoverTime, -60);
  const activeMenu = getMenuById(state.menuId);
  const availableMenus = getMenusForOrderType(state.orderType);

  const selectedKitchen =
    state.kitchens.find((k) => k.id === state.selectedKitchenId) ?? state.kitchens[0];
  const reportKitchen =
    reportKitchenId !== null
      ? state.kitchens.find((k) => k.id === reportKitchenId) ?? null
      : null;

  const failedMainKitchen = state.kitchens.find(
    (k) =>
      !k.frozen &&
      (k.mainCheck.stage === 'belum_matang' || k.mainCheck.stage === 'minta_siaga'),
  );

  const eligibleForRealloc = state.kitchens.filter((k) => !k.frozen);
  const totalRemainingCapacity = eligibleForRealloc.reduce(
    (sum, k) => sum + Math.max(0, k.capacity - k.mainPortions),
    0,
  );

  // Pipeline status progression (0..5) + held flag
  const hasHeld = state.kitchens.some(
    (k) =>
      k.frozen ||
      k.mainCheck.stage === 'belum_matang' ||
      k.mainCheck.stage === 'minta_siaga',
  );
  const anyTempChecked = state.kitchens.some(
    (k) => k.mainCheck.parsed !== null || k.replacementCheck?.parsed != null,
  );
  const activeStepIdx =
    state.phase === 'draft'
      ? 0
      : state.phase === 'allocated'
        ? 1
        : state.phase === 'assigned'
          ? deliveryCheck.ready
            ? 4
            : anyTempChecked
              ? 3
              : 2
          : 5;

  // Pending task yellow dot per role tab
  const roleNeedsAction: Record<Role, boolean> = {
    takmir: state.phase === 'draft',
    pengawas:
      state.phase === 'allocated' ||
      (state.phase === 'assigned' &&
        (Boolean(failedMainKitchen) || needsReallocation || deliveryCheck.ready)),
    dapur:
      state.phase === 'assigned' &&
      state.kitchens.some(
        (k) =>
          !k.frozen &&
          (k.mainCheck.stage !== 'lolos' ||
            (k.replacementPortions > 0 && k.replacementCheck?.stage !== 'lolos')),
      ),
    penerima: state.phase === 'delivered',
  };

  return (
    <div className="demo-page">
      <div className="demo-top-wrap">
        <header className="demo-header">
          <button type="button" className="demo-brand" onClick={onBackToHome}>
            <svg width="32" height="32" viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="24" r="24" fill="#14211C" />
              <g stroke="#14211C" strokeWidth="1.500">
                <path d="M24 31H9.500A14.500 14.500 0 0 1 13.700 20.700Z" fill="#F8C828" />
                <path d="M24 31 13.700 20.700A14.500 14.500 0 0 1 24 16.500Z" fill="#fff" />
                <path d="M24 31V16.500A14.500 14.500 0 0 1 34.300 20.700Z" fill="#F8C828" />
                <path d="M24 31 34.300 20.700A14.500 14.500 0 0 1 38.500 31Z" fill="#fff" />
              </g>
              <circle cx="24" cy="13.500" r="2.600" fill="#F8C828" />
              <rect x="7" y="32.500" width="34" height="3" rx="1.500" fill="#fff" />
            </svg>
            <span>Dapurata</span>
          </button>
          <div className="demo-header-right">
            <a
              href="#"
              className="demo-home-link"
              onClick={(e) => {
                e.preventDefault();
                onBackToHome();
              }}
            >
              Beranda
            </a>
            <SpeakerButton variant="demo" />
          </div>
        </header>

        <div className="demo-bar" aria-label="Kendali demo aplikasi">
          <div className="demo-bar-meta">
            <span className="demo-title">Demo aplikasi</span>
            <button
              type="button"
              className="demo-reset-btn"
              onClick={() => {
                stopTour();
                clearErrors();
                onReset();
                setShowIntro(true);
              }}
            >
              Mulai ulang
            </button>
          </div>
          <nav className="demo-roles" aria-label="Pilih peran">
            {ROLE_LIST.map((r) => (
              <button
                key={r.id}
                type="button"
                className={state.role === r.id ? 'demo-role active' : 'demo-role'}
                aria-current={state.role === r.id ? 'page' : undefined}
                data-no-sparkle="true"
                onClick={() => switchRole(r.id)}
              >
                <span className="demo-role-inner">
                  <RoleIcon role={r.id} size={15} />
                  <span>{r.label}</span>
                  {roleNeedsAction[r.id] && (
                    <span className="demo-role-dot" aria-label="Ada tugas" />
                  )}
                </span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <main className="demo-main">
        {/* Global 6-step status line above all roles */}
        <ol className="demo-pipeline" aria-label="Tahap pesanan">
          {PIPELINE_STEPS.map((label, idx) => {
            const isHeldStep = hasHeld && idx === 3 && state.phase === 'assigned';
            const isDone = idx < activeStepIdx || (state.phase === 'rated' && idx === 5);
            const isCurrent = idx === activeStepIdx && !isDone;
            return (
              <li
                key={label}
                className={[
                  'demo-pipe-step',
                  isDone ? 'is-done' : '',
                  isCurrent ? 'is-current' : '',
                  isHeldStep ? 'is-held' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <span className="demo-pipe-dot" aria-hidden="true" />
                <span className="demo-pipe-label">{label}</span>
              </li>
            );
          })}
        </ol>

        {/* Onboarding choice */}
        {showIntro && !tourActive && (
          <section className="demo-intro-card" aria-label="Mulai demo">
            <div>
              <h2>Pilih cara mencoba demo</h2>
              <p>
                Lihat alur lengkap 1 menit secara otomatis, atau jalankan tiap peran sendiri.
              </p>
            </div>
            <div className="demo-actions">
              <button type="button" className="demo-btn-primary" onClick={startTour}>
                Lihat contoh 1 menit
              </button>
              <button
                type="button"
                className="demo-btn-secondary"
                onClick={() => setShowIntro(false)}
              >
                Coba sendiri
              </button>
            </div>
          </section>
        )}

        {/* Tour playback bar */}
        {tourActive && (
          <div className="demo-tour-bar" role="region" aria-label="Pemutar contoh otomatis">
            <div className="demo-tour-info">
              <strong>
                Contoh otomatis ({tourIndex + 1}/{TOUR_STEPS.length})
              </strong>
              <span>{TOUR_STEPS[tourIndex].label}</span>
            </div>
            <div className="demo-tour-controls">
              <button
                type="button"
                className="demo-tour-btn"
                onClick={() => setTourPaused((p) => !p)}
              >
                {tourPaused ? (
                  <>
                    <Play size={16} aria-hidden="true" />
                    <span>Lanjut</span>
                  </>
                ) : (
                  <>
                    <Pause size={16} aria-hidden="true" />
                    <span>Jeda</span>
                  </>
                )}
              </button>
              <button type="button" className="demo-tour-btn" onClick={stopTour}>
                <SkipForward size={16} aria-hidden="true" />
                <span>Lewati</span>
              </button>
            </div>
          </div>
        )}

        {/* ==================== TAKMIR ==================== */}
        {state.role === 'takmir' && (
          <section className="demo-section">
            <div className="demo-head-row">
              <div>
                <h1>Buat pesanan</h1>
                <p className="demo-lead">
                  Satu pesanan dikirim ke pengawas untuk dibagi ke Dapur Ani, Dapur Budi, dan
                  Dapur Citra.
                </p>
              </div>
              <StatusBadge
                label={state.phase === 'draft' ? 'Belum dikirim' : 'Sudah dikirim'}
                tone={state.phase === 'draft' ? 'demo-status-warn' : 'demo-status-ok'}
              />
            </div>

            {state.phase !== 'draft' ? (
              <div className="demo-panel demo-stack">
                <h2>Pesanan aktif</h2>
                <dl className="demo-dl">
                  <div>
                    <dt>Jenis pesanan</dt>
                    <dd>{ORDER_PRICES[state.orderType].label}</dd>
                  </div>
                  <div>
                    <dt>Menu pilihan</dt>
                    <dd>{activeMenu.name}</dd>
                  </div>
                  {state.allergyNote.trim() !== '' && (
                    <div>
                      <dt>Catatan alergi</dt>
                      <dd>{state.allergyNote}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Jumlah porsi</dt>
                    <dd>{state.portions} porsi</dd>
                  </div>
                  <div>
                    <dt>Jam serah terima</dt>
                    <dd>{formatTimeDot(state.handoverTime)}</dd>
                  </div>
                  <div>
                    <dt>Batas makan</dt>
                    <dd>{eatBefore}</dd>
                  </div>
                  <div>
                    <dt>Harga ({state.portions} x {formatRupiah(priceInfo.unitPrice)})</dt>
                    <dd>{formatRupiah(priceInfo.subtotal)}</dd>
                  </div>
                  <div>
                    <dt>Pajak daerah 10%</dt>
                    <dd>{formatRupiah(priceInfo.tax)}</dd>
                  </div>
                  <div className="demo-dl-total">
                    <dt>Total</dt>
                    <dd>{formatRupiah(priceInfo.total)}</dd>
                  </div>
                  <div>
                    <dt>Uang muka 50%</dt>
                    <dd>{formatRupiah(priceInfo.downPayment)}</dd>
                  </div>
                </dl>
                <div className="demo-actions">
                  <button
                    type="button"
                    className="demo-btn-primary"
                    data-no-sparkle="true"
                    onClick={() => switchRole('pengawas')}
                  >
                    Buka peran Pengawas
                  </button>
                </div>
              </div>
            ) : (
              <form className="demo-grid-2" onSubmit={(e) => e.preventDefault()}>
                <div className="demo-panel demo-stack">
                  <fieldset className="demo-fieldset">
                    <legend className="demo-label">Jenis pesanan</legend>
                    <div className="demo-choices">
                      {(['buka', 'rutin', 'acara'] as JenisPesanan[]).map((type) => {
                        const info = ORDER_PRICES[type];
                        return (
                          <label key={type} className="demo-choice">
                            <input
                              type="radio"
                              name="demo-jenis"
                              value={type}
                              checked={state.orderType === type}
                              onChange={() => handleOrderTypeChange(type)}
                            />
                            <span>
                              {info.label} ({formatRupiah(info.price)})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {/* Menu Selection right after order type */}
                  <fieldset className="demo-fieldset">
                    <legend className="demo-label">
                      Pilih menu (satu pesanan memakai satu menu)
                    </legend>
                    <div className="demo-menu-grid">
                      {availableMenus.map((menu) => {
                        const selected = state.menuId === menu.id;
                        return (
                          <article
                            key={menu.id}
                            className={`demo-menu-card ${selected ? 'is-selected' : ''}`}
                          >
                            <button
                              type="button"
                              className="demo-menu-select"
                              aria-pressed={selected}
                              onClick={() => handleMenuChange(menu.id)}
                            >
                              <MenuBoxSvg menuId={menu.id} />
                              <strong className="demo-menu-name">{menu.name}</strong>
                              <span className="demo-menu-price">{formatRupiah(menu.price)}</span>
                            </button>
                            <button
                              type="button"
                              className="demo-menu-detail-btn"
                              onClick={() => setMenuDetail(menu)}
                            >
                              Lihat rincian
                            </button>
                          </article>
                        );
                      })}
                    </div>
                    <span className="demo-hint">
                      Takaran dan alergen adalah contoh, dikonfirmasi dapur sebelum memasak.
                    </span>
                  </fieldset>

                  <div className="demo-field">
                    <label htmlFor="demo-alergi" className="demo-label">
                      Catatan alergi atau pantangan (opsional)
                    </label>
                    <input
                      id="demo-alergi"
                      type="text"
                      className="demo-input"
                      placeholder="Contoh: pisahkan sambal untuk 20 kotak"
                      value={state.allergyNote}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, allergyNote: e.target.value }))
                      }
                    />
                  </div>

                  <div className="demo-field">
                    <label htmlFor="demo-porsi" className="demo-label">
                      Jumlah porsi
                    </label>
                    <input
                      id="demo-porsi"
                      type="number"
                      className="demo-input"
                      min={ORDER_PRICES[state.orderType].min}
                      max={999}
                      step={1}
                      value={state.portions === 0 ? '' : state.portions}
                      onChange={(e) => handlePortionsChange(e.target.value)}
                    />
                    <span className="demo-hint">
                      Minimal {ORDER_PRICES[state.orderType].min} porsi untuk{' '}
                      {ORDER_PRICES[state.orderType].label.toLowerCase()}. Kapasitas aman 3
                      dapur saat ini 150 sampai 203 porsi.
                    </span>
                  </div>

                  <div className="demo-field">
                    <label htmlFor="demo-jam" className="demo-label">
                      Jam serah terima
                    </label>
                    <input
                      id="demo-jam"
                      type="time"
                      className="demo-input"
                      value={state.handoverTime}
                      onChange={(e) =>
                        setState((prev) => ({ ...prev, handoverTime: e.target.value }))
                      }
                    />
                    <span className="demo-hint">
                      Batas makan otomatis 2 jam setelah serah terima ({eatBefore}).
                    </span>
                  </div>

                  {formError && <p className="demo-alert demo-status-fail">{formError}</p>}
                </div>

                <div className="demo-panel demo-panel-santan demo-stack">
                  <h2>Ringkasan biaya</h2>
                  <dl className="demo-dl demo-dl-santan">
                    <div>
                      <dt>Menu</dt>
                      <dd>{activeMenu.name}</dd>
                    </div>
                    <div>
                      <dt>
                        Harga ({state.portions} x {formatRupiah(priceInfo.unitPrice)})
                      </dt>
                      <dd>{formatRupiah(priceInfo.subtotal)}</dd>
                    </div>
                    <div>
                      <dt>Pajak daerah 10%</dt>
                      <dd>{formatRupiah(priceInfo.tax)}</dd>
                    </div>
                    <div className="demo-dl-total">
                      <dt>Total</dt>
                      <dd>{formatRupiah(priceInfo.total)}</dd>
                    </div>
                    <div>
                      <dt>Uang muka 50%</dt>
                      <dd>{formatRupiah(priceInfo.downPayment)}</dd>
                    </div>
                  </dl>
                  <ProgressButton type="submit" onAction={submitOrderAction}>
                    Kirim pesanan
                  </ProgressButton>
                </div>
              </form>
            )}
          </section>
        )}

        {/* ==================== PENGAWAS ==================== */}
        {state.role === 'pengawas' && (
          <section className="demo-section">
            <div className="demo-head-row">
              <div>
                <h1>Pengawasan pesanan</h1>
                <p className="demo-lead">
                  {state.phase === 'draft'
                    ? 'Belum ada pesanan masuk dari Takmir.'
                    : `${ORDER_PRICES[state.orderType].label} (${activeMenu.name}), ${state.portions} porsi, serah terima ${formatTimeDot(state.handoverTime)}.`}
                </p>
              </div>
              {state.phase === 'draft' && (
                <StatusBadge label="Menunggu pesanan" tone="demo-status-muted" />
              )}
              {state.phase === 'allocated' && (
                <StatusBadge
                  label={allocation.ok ? 'Siap dikirim' : 'Tidak mencukupi'}
                  tone={allocation.ok ? 'demo-status-warn' : 'demo-status-fail'}
                />
              )}
              {state.phase === 'assigned' && (
                <StatusBadge
                  label={
                    failedMainKitchen
                      ? 'Perlu tindakan'
                      : needsReallocation
                        ? 'Bagi porsi ulang'
                        : deliveryCheck.ready
                          ? 'Siap antar'
                          : 'Menunggu suhu'
                  }
                  tone={
                    failedMainKitchen || needsReallocation
                      ? 'demo-status-fail'
                      : deliveryCheck.ready
                        ? 'demo-status-ok'
                        : 'demo-status-warn'
                  }
                />
              )}
              {(state.phase === 'delivered' || state.phase === 'rated') && (
                <StatusBadge
                  label={state.phase === 'rated' ? 'Selesai dinilai' : 'Sudah dikirim'}
                  tone="demo-status-ok"
                />
              )}
            </div>

            {state.phase === 'draft' && (
              <div className="demo-panel demo-empty-panel">
                <EmptyStateSvg kind="pengawas" />
                <p>Kirim pesanan dari peran Takmir terlebih dahulu untuk melihat pembagian dapur.</p>
                <div className="demo-actions">
                  <button
                    type="button"
                    className="demo-btn-primary"
                    onClick={() => fillExampleForRole('pengawas')}
                  >
                    Isi dengan contoh
                  </button>
                  <button
                    type="button"
                    className="demo-btn-secondary"
                    data-no-sparkle="true"
                    onClick={() => switchRole('takmir')}
                  >
                    Buka peran Takmir
                  </button>
                </div>
              </div>
            )}

            {state.phase === 'allocated' && (
              <div className="demo-stack">
                {!allocation.ok ? (
                  <div className="demo-panel demo-stack">
                    <p className="demo-alert demo-status-fail">{allocation.reason}</p>
                    <p>
                      Batas per dapur: minimal 50 porsi, maksimal 70% dari kapasitas dapur, dan
                      maksimal 45% dari total pesanan. Pesanan tidak dialokasikan.
                    </p>
                    <div className="demo-actions">
                      <button
                        type="button"
                        className="demo-btn-primary"
                        onClick={() =>
                          setState((prev) => ({ ...prev, phase: 'draft', role: 'takmir' }))
                        }
                      >
                        Ubah jumlah porsi
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="demo-panel demo-stack">
                    <div className="demo-card-head">
                      <h2>Pembagian tiga dapur</h2>
                      <span className="demo-hint">Ketuk kartu dapur untuk melihat laporan</span>
                    </div>
                    <p className="demo-hint">
                      Rumus: pesanan x (kapasitas x skor) / total (kapasitas x skor). Total bobot{' '}
                      {allocation.sumWeights.toLocaleString('id-ID')}.
                    </p>

                    {/* Animated portion bars */}
                    <div className="demo-alloc-bars">
                      {state.kitchens.map((k) => {
                        const share = allocation.portionsById[k.id];
                        const lim = allocation.limitsById[k.id];
                        const pct = Math.min(100, (share / k.capacity) * 100);
                        return (
                          <button
                            key={k.id}
                            type="button"
                            className="demo-alloc-bar-card"
                            onClick={() => setReportKitchenId(k.id)}
                          >
                            <div className="demo-alloc-bar-top">
                              <strong>{k.name}</strong>
                              <span className="demo-alloc-num">
                                <b>{share}</b> / {k.capacity} porsi
                              </span>
                            </div>
                            <div className="demo-alloc-track">
                              <div
                                className="demo-alloc-fill"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: KITCHEN_BAR_COLORS[k.id],
                                }}
                              />
                            </div>
                            <span className="demo-hint">
                              Skor {formatScore(k.baseScore)} · batas {lim.min}–{lim.max} porsi
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="demo-actions">
                      <ProgressButton onAction={sendTasksAction}>
                        Kirim tugas ke dapur
                      </ProgressButton>
                      <button
                        type="button"
                        className="demo-btn-secondary"
                        onClick={() =>
                          setState((prev) => ({ ...prev, phase: 'draft', role: 'takmir' }))
                        }
                      >
                        Ubah pesanan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {(state.phase === 'assigned' || state.phase === 'delivered' || state.phase === 'rated') && (
              <div className="demo-stack">
                {/* Animated portion distribution bars summary */}
                <div className="demo-panel demo-stack-sm">
                  <div className="demo-card-head">
                    <h2>Sebaran porsi aktif</h2>
                    <span className="demo-hint">
                      Total aktif: <strong>{getActiveDeliveredPortions(state.kitchens)}</strong> / {state.portions} porsi
                    </span>
                  </div>
                  <div className="demo-alloc-bars">
                    {state.kitchens.map((k) => {
                      const mainPct = Math.min(100, (k.mainPortions / k.capacity) * 100);
                      const repPct = k.frozen
                        ? 0
                        : Math.min(100 - mainPct, (k.replacementPortions / k.capacity) * 100);
                      return (
                        <div key={k.id} className="demo-alloc-inline">
                          <div className="demo-alloc-bar-top">
                            <strong>{k.name}</strong>
                            <span className="demo-alloc-num">
                              <b>{k.frozen ? 0 : k.mainPortions + k.replacementPortions}</b> / {k.capacity}
                              {k.frozen ? ' (ditahan)' : ''}
                            </span>
                          </div>
                          <div className="demo-alloc-track">
                            <div
                              className="demo-alloc-fill"
                              style={{
                                width: `${mainPct}%`,
                                backgroundColor: k.frozen ? '#B3261E' : KITCHEN_BAR_COLORS[k.id],
                              }}
                            />
                            {repPct > 0 && (
                              <div
                                className="demo-alloc-fill demo-alloc-repl"
                                style={{
                                  left: `${mainPct}%`,
                                  width: `${repPct}%`,
                                  backgroundColor: '#14211C',
                                }}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="demo-kitchen-list">
                  {state.kitchens.map((k) => {
                    const mainMeta = STAGE_META[k.mainCheck.stage];
                    const canHold =
                      state.phase === 'assigned' &&
                      !k.frozen &&
                      (k.mainCheck.stage === 'belum_matang' ||
                        k.mainCheck.stage === 'minta_siaga');
                    const isPrimaryHold = canHold && failedMainKitchen?.id === k.id;
                    return (
                      <article
                        key={k.id}
                        className="demo-panel demo-stack-sm demo-kitchen-clickable"
                      >
                        <button
                          type="button"
                          className="demo-card-report-trigger"
                          onClick={() => setReportKitchenId(k.id)}
                        >
                          <div className="demo-card-head">
                            <div>
                              <h2>{k.name}</h2>
                              <span className="demo-hint">
                                Kapasitas {k.capacity} porsi · skor {formatScore(k.score)}
                              </span>
                            </div>
                            <StatusBadge
                              label={k.frozen ? 'Ditahan / Dibekukan' : mainMeta.label}
                              tone={k.frozen ? 'demo-status-fail' : mainMeta.tone}
                            />
                          </div>
                          <span className="demo-report-link">
                            Lihat laporan <ChevronRight size={15} aria-hidden="true" />
                          </span>
                        </button>

                        <dl className="demo-dl">
                          <div>
                            <dt>Batch utama</dt>
                            <dd>{k.mainPortions} porsi</dd>
                          </div>
                          <div>
                            <dt>Hasil suhu utama</dt>
                            <dd>
                              {k.mainCheck.parsed
                                ? `${k.mainCheck.parsed.join('°C, ')}°C`
                                : 'Belum diukur'}
                            </dd>
                          </div>
                          {k.replacementPortions > 0 && (
                            <>
                              <div>
                                <dt>Porsi pengganti</dt>
                                <dd>{k.replacementPortions} porsi</dd>
                              </div>
                              <div>
                                <dt>Suhu pengganti</dt>
                                <dd>
                                  <StatusBadge
                                    label={
                                      k.replacementCheck
                                        ? STAGE_META[k.replacementCheck.stage].label
                                        : 'Menunggu suhu'
                                    }
                                    tone={
                                      k.replacementCheck
                                        ? STAGE_META[k.replacementCheck.stage].tone
                                        : 'demo-status-warn'
                                    }
                                  />
                                </dd>
                              </div>
                            </>
                          )}
                          <div>
                            <dt>Total ditanggung</dt>
                            <dd>
                              {k.frozen ? '0 porsi (ditahan)' : `${k.mainPortions + k.replacementPortions} porsi`}
                            </dd>
                          </div>
                        </dl>

                        {canHold && (
                          <div className="demo-actions">
                            <button
                              type="button"
                              className={isPrimaryHold ? 'demo-btn-primary' : 'demo-btn-secondary'}
                              onClick={() => handleHoldBatch(k.id)}
                            >
                              Tahan batch
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Reallocation box once at least one batch is held */}
                {state.phase === 'assigned' && heldTotal > 0 && (
                  <div className="demo-panel demo-panel-santan demo-stack">
                    <div className="demo-card-head">
                      <h2>Bagi ulang {heldTotal} porsi yang ditahan</h2>
                      <StatusBadge
                        label={needsReallocation ? 'Belum dibagi' : 'Sudah dibagi'}
                        tone={needsReallocation ? 'demo-status-fail' : 'demo-status-ok'}
                      />
                    </div>
                    <p>
                      Porsi pengganti tidak boleh melebihi kapasitas penuh dapur dan wajib
                      lolos cek suhu ulang sebelum diantar.
                    </p>
                    {totalRemainingCapacity < heldTotal ? (
                      <p className="demo-alert demo-status-fail">
                        Sisa kapasitas dapur lain ({totalRemainingCapacity} porsi) tidak cukup
                        untuk menampung {heldTotal} porsi yang ditahan.
                      </p>
                    ) : (
                      <>
                        <div className="demo-realloc-grid">
                          {eligibleForRealloc.map((k) => {
                            const maxAdd = Math.max(0, k.capacity - k.mainPortions);
                            const draftNum = parseInt(state.reallocDraft[k.id] || '0', 10) || 0;
                            const totalAfter = k.mainPortions + draftNum;
                            const overCap = totalAfter > k.capacity;
                            return (
                              <div key={k.id} className="demo-field">
                                <label htmlFor={`realloc-${k.id}`} className="demo-label">
                                  {k.name} (sisa kapasitas {maxAdd} porsi)
                                </label>
                                <input
                                  id={`realloc-${k.id}`}
                                  type="number"
                                  min={0}
                                  max={maxAdd}
                                  className="demo-input"
                                  value={state.reallocDraft[k.id]}
                                  onChange={(e) => handleReallocDraftChange(k.id, e.target.value)}
                                />
                                <span
                                  className={overCap ? 'demo-hint demo-text-fail' : 'demo-hint'}
                                >
                                  Total menjadi {totalAfter} dari {k.capacity} porsi.
                                </span>
                              </div>
                            );
                          })}
                        </div>
                        {reallocError && (
                          <p className="demo-alert demo-status-fail">{reallocError}</p>
                        )}
                        <div className="demo-actions">
                          <ProgressButton
                            className={
                              !failedMainKitchen && needsReallocation
                                ? 'demo-btn-primary'
                                : 'demo-btn-secondary'
                            }
                            onAction={assignReplacementsAction}
                          >
                            {needsReallocation ? 'Bagi porsi' : 'Perbarui pembagian'}
                          </ProgressButton>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Delivery action */}
                {state.phase === 'assigned' && (
                  <div className="demo-panel demo-stack-sm">
                    <div className="demo-card-head">
                      <h2>Status pengiriman</h2>
                      <StatusBadge
                        label={deliveryCheck.ready ? 'Siap antar' : 'Tertahan'}
                        tone={deliveryCheck.ready ? 'demo-status-ok' : 'demo-status-warn'}
                      />
                    </div>
                    <p>
                      {deliveryCheck.ready
                        ? `Semua ${getActiveDeliveredPortions(state.kitchens)} porsi sudah lolos cek suhu 70°C.`
                        : deliveryCheck.reason}
                    </p>
                    {!failedMainKitchen && !needsReallocation && (
                      <div className="demo-actions">
                        {deliveryCheck.ready ? (
                          <ProgressButton onAction={deliverOrderAction}>
                            Kirim ke penerima
                          </ProgressButton>
                        ) : (
                          <button
                            type="button"
                            className="demo-btn-primary"
                            data-no-sparkle="true"
                            onClick={() => switchRole('dapur')}
                          >
                            Buka peran Dapur
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* ==================== DAPUR ==================== */}
        {state.role === 'dapur' && (
          <section className="demo-section">
            <div className="demo-head-row">
              <div>
                <h1>Pekerjaan dapur</h1>
                <p className="demo-lead">
                  Pilih dapur untuk melihat jatah porsi, mencatat suhu inti 3 potong lauk, dan
                  melihat rapor.
                </p>
              </div>
            </div>

            {/* Kitchen switcher */}
            <div className="demo-kitchen-tabs" role="tablist" aria-label="Pilih dapur">
              {state.kitchens.map((k) => {
                const active = k.id === selectedKitchen.id;
                const badge = k.frozen
                  ? { label: 'Dibekukan', tone: 'demo-status-fail' }
                  : state.phase === 'rated'
                    ? { label: `Skor ${formatScore(k.score)}`, tone: 'demo-status-ok' }
                    : state.phase === 'assigned'
                      ? STAGE_META[k.mainCheck.stage]
                      : { label: `Skor ${formatScore(k.score)}`, tone: 'demo-status-muted' };
                return (
                  <button
                    key={k.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={active ? 'demo-ktab active' : 'demo-ktab'}
                    onClick={() => {
                      setTempError(null);
                      setRepTempError(null);
                      setState((prev) => ({ ...prev, selectedKitchenId: k.id }));
                    }}
                  >
                    <strong>{k.name}</strong>
                    <StatusBadge label={badge.label} tone={badge.tone} />
                  </button>
                );
              })}
            </div>

            {state.phase === 'draft' || state.phase === 'allocated' ? (
              <div className="demo-panel demo-empty-panel">
                <EmptyStateSvg kind="dapur" />
                <p>Belum ada tugas yang dikirim Pengawas ke dapur.</p>
                <div className="demo-actions">
                  <button
                    type="button"
                    className="demo-btn-primary"
                    onClick={() => fillExampleForRole('dapur')}
                  >
                    Isi dengan contoh
                  </button>
                  <button
                    type="button"
                    className="demo-btn-secondary"
                    data-no-sparkle="true"
                    onClick={() => switchRole(state.phase === 'draft' ? 'takmir' : 'pengawas')}
                  >
                    {state.phase === 'draft' ? 'Buka peran Takmir' : 'Buka peran Pengawas'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="demo-stack">
                {/* Order menu & allergy summary strip for kitchen */}
                <div className="demo-task-meta">
                  <span>
                    <strong>Menu:</strong> {activeMenu.name}
                  </span>
                  {state.allergyNote.trim() !== '' && (
                    <span>
                      <strong>Catatan:</strong> {state.allergyNote}
                    </span>
                  )}
                </div>

                {/* Frozen / Held view */}
                {selectedKitchen.frozen ? (
                  <div className="demo-panel demo-stack">
                    <div className="demo-card-head">
                      <h2>{selectedKitchen.name}</h2>
                      <StatusBadge label="Ditahan / Dibekukan" tone="demo-status-fail" />
                    </div>
                    <p className="demo-alert demo-status-fail">
                      Batch {selectedKitchen.mainPortions} porsi ditahan oleh Pengawas karena suhu
                      lauk tidak memenuhi batas 70°C.
                    </p>
                    <dl className="demo-dl">
                      <div>
                        <dt>Hasil suhu terakhir</dt>
                        <dd>
                          {selectedKitchen.mainCheck.parsed
                            ? `${selectedKitchen.mainCheck.parsed.join('°C, ')}°C`
                            : '-'}
                        </dd>
                      </div>
                      <div>
                        <dt>Status rapor</dt>
                        <dd>Dibekukan, tetap {formatScore(selectedKitchen.baseScore)}</dd>
                      </div>
                    </dl>
                  </div>
                ) : (
                  <>
                    {/* Main batch temperature check */}
                    <div className="demo-panel demo-stack">
                      <div className="demo-card-head">
                        <div>
                          <h2>
                            {selectedKitchen.name} — {selectedKitchen.mainPortions} porsi
                          </h2>
                          <span className="demo-hint">
                            Kapasitas {selectedKitchen.capacity} porsi. Ukur di bagian paling
                            tebal 3 potong lauk (minimal 70°C).
                          </span>
                        </div>
                        <StatusBadge
                          label={STAGE_META[selectedKitchen.mainCheck.stage].label}
                          tone={STAGE_META[selectedKitchen.mainCheck.stage].tone}
                        />
                      </div>

                      {selectedKitchen.mainCheck.stage === 'lolos' ? (
                        <p className="demo-alert demo-status-ok">
                          Ketiga potong lauk lolos cek suhu inti:{' '}
                          {selectedKitchen.mainCheck.parsed?.join('°C, ')}°C.
                        </p>
                      ) : selectedKitchen.mainCheck.stage === 'belum_matang' ||
                        selectedKitchen.mainCheck.stage === 'minta_siaga' ? (
                        <div className="demo-stack">
                          <p className="demo-alert demo-status-fail">
                            Belum matang. Ada potong lauk di bawah 70°C (
                            {selectedKitchen.mainCheck.parsed?.join('°C, ')}°C). Batch tidak
                            dapat dilanjutkan.
                          </p>
                          {selectedKitchen.mainCheck.stage === 'minta_siaga' && (
                            <p>
                              Permintaan dapur siaga sudah dikirim ke Pengawas. Tunggu tindakan
                              tahan batch dan pembagian ulang.
                            </p>
                          )}
                          <div className="demo-actions">
                            <button
                              type="button"
                              className="demo-btn-primary"
                              onClick={() => resetTempCheck(selectedKitchen.id, 'main')}
                            >
                              Ukur ulang
                            </button>
                            {selectedKitchen.mainCheck.stage !== 'minta_siaga' && (
                              <button
                                type="button"
                                className="demo-btn-secondary"
                                onClick={() => requestStandby(selectedKitchen.id, 'main')}
                              >
                                Minta dapur siaga
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="demo-stack">
                          <div className="demo-thermo-grid">
                            {([0, 1, 2] as const).map((idx) => (
                              <ThermometerInput
                                key={idx}
                                id={`main-temp-${idx}`}
                                label={`Potong ${idx + 1}`}
                                value={selectedKitchen.mainCheck.temps[idx]}
                                onChange={(val) =>
                                  updateTempInput(selectedKitchen.id, 'main', idx, val)
                                }
                              />
                            ))}
                          </div>
                          {tempError && <p className="demo-alert demo-status-fail">{tempError}</p>}
                          <div className="demo-actions">
                            <ProgressButton
                              onAction={() => submitTempAction(selectedKitchen.id, 'main')}
                            >
                              Cek suhu
                            </ProgressButton>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Replacement batch temperature check (if assigned) */}
                    {selectedKitchen.replacementPortions > 0 &&
                      selectedKitchen.replacementCheck && (
                        <div className="demo-panel demo-panel-santan demo-stack">
                          <div className="demo-card-head">
                            <div>
                              <h2>
                                Porsi pengganti — {selectedKitchen.replacementPortions} porsi
                              </h2>
                              <span className="demo-hint">
                                Porsi pengganti wajib lolos cek suhu inti minimal 70°C.
                              </span>
                            </div>
                            <StatusBadge
                              label={STAGE_META[selectedKitchen.replacementCheck.stage].label}
                              tone={STAGE_META[selectedKitchen.replacementCheck.stage].tone}
                            />
                          </div>

                          {selectedKitchen.replacementCheck.stage === 'lolos' ? (
                            <p className="demo-alert demo-status-ok">
                              Porsi pengganti lolos cek suhu:{' '}
                              {selectedKitchen.replacementCheck.parsed?.join('°C, ')}°C.
                            </p>
                          ) : selectedKitchen.replacementCheck.stage === 'belum_matang' ||
                            selectedKitchen.replacementCheck.stage === 'minta_siaga' ? (
                            <div className="demo-stack">
                              <p className="demo-alert demo-status-fail">
                                Belum matang ({selectedKitchen.replacementCheck.parsed?.join('°C, ')}
                                °C). Porsi pengganti tidak boleh diantar.
                              </p>
                              <div className="demo-actions">
                                <button
                                  type="button"
                                  className={
                                    selectedKitchen.mainCheck.stage === 'lolos'
                                      ? 'demo-btn-primary'
                                      : 'demo-btn-secondary'
                                  }
                                  onClick={() =>
                                    resetTempCheck(selectedKitchen.id, 'replacement')
                                  }
                                >
                                  Ukur ulang
                                </button>
                                {selectedKitchen.replacementCheck.stage !== 'minta_siaga' && (
                                  <button
                                    type="button"
                                    className="demo-btn-secondary"
                                    onClick={() =>
                                      requestStandby(selectedKitchen.id, 'replacement')
                                    }
                                  >
                                    Minta dapur siaga
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="demo-stack">
                              <div className="demo-thermo-grid">
                                {([0, 1, 2] as const).map((idx) => (
                                  <ThermometerInput
                                    key={idx}
                                    id={`rep-temp-${idx}`}
                                    label={`Pengganti ${idx + 1}`}
                                    value={selectedKitchen.replacementCheck?.temps[idx] ?? ''}
                                    onChange={(val) =>
                                      updateTempInput(
                                        selectedKitchen.id,
                                        'replacement',
                                        idx,
                                        val,
                                      )
                                    }
                                  />
                                ))}
                              </div>
                              {repTempError && (
                                <p className="demo-alert demo-status-fail">{repTempError}</p>
                              )}
                              <div className="demo-actions">
                                <ProgressButton
                                  className={
                                    selectedKitchen.mainCheck.stage === 'lolos'
                                      ? 'demo-btn-primary'
                                      : 'demo-btn-secondary'
                                  }
                                  onAction={() =>
                                    submitTempAction(selectedKitchen.id, 'replacement')
                                  }
                                >
                                  Cek suhu pengganti
                                </ProgressButton>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                  </>
                )}

                {/* Step 7: Updated report score (tappable to full report modal) */}
                <div className="demo-panel demo-stack-sm">
                  <div className="demo-card-head">
                    <h2>Rapor {selectedKitchen.name}</h2>
                    <div className="demo-card-head-actions">
                      <StatusBadge
                        label={
                          selectedKitchen.frozen
                            ? 'Dibekukan'
                            : state.phase === 'rated'
                              ? 'Diperbarui'
                              : 'Menunggu nilai'
                        }
                        tone={
                          selectedKitchen.frozen
                            ? 'demo-status-fail'
                            : state.phase === 'rated'
                              ? 'demo-status-ok'
                              : 'demo-status-muted'
                        }
                      />
                    </div>
                  </div>
                  {selectedKitchen.frozen ? (
                    <p>
                      Batch ditahan sehingga dapur ini tidak diberi nilai. Rapor tetap{' '}
                      <strong>{formatScore(selectedKitchen.baseScore)}</strong>.
                    </p>
                  ) : state.phase === 'rated' &&
                    selectedKitchen.orderScore !== null &&
                    selectedKitchen.newScore !== null &&
                    selectedKitchen.buyerRating !== null ? (
                    <dl className="demo-dl">
                      <div>
                        <dt>Skor lama (bobot 70%)</dt>
                        <dd>{formatScore(selectedKitchen.baseScore)}</dd>
                      </div>
                      <div>
                        <dt>Kebersihan (35%)</dt>
                        <dd>{selectedKitchen.cleanliness}</dd>
                      </div>
                      <div>
                        <dt>Ketepatan waktu (25%)</dt>
                        <dd>{selectedKitchen.punctuality}</dd>
                      </div>
                      <div>
                        <dt>Takaran (20%)</dt>
                        <dd>{selectedKitchen.portionAccuracy}</dd>
                      </div>
                      <div>
                        <dt>Penilaian penerima (20%)</dt>
                        <dd>
                          {selectedKitchen.buyerRating} / 5 ({selectedKitchen.buyerRating * 20})
                        </dd>
                      </div>
                      <div>
                        <dt>Skor pesanan (bobot 30%)</dt>
                        <dd>{formatScore(selectedKitchen.orderScore)}</dd>
                      </div>
                      <div className="demo-dl-total">
                        <dt>Skor baru</dt>
                        <dd>{formatScore(selectedKitchen.newScore)}</dd>
                      </div>
                    </dl>
                  ) : (
                    <p>
                      Skor saat ini <strong>{formatScore(selectedKitchen.baseScore)}</strong>.
                      Skor baru dihitung setelah Penerima mengirim penilaian (70% skor lama +
                      30% skor pesanan).
                    </p>
                  )}
                  <div className="demo-actions">
                    <button
                      type="button"
                      className="demo-btn-secondary"
                      onClick={() => setReportKitchenId(selectedKitchen.id)}
                    >
                      Lihat laporan lengkap {selectedKitchen.name}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ==================== PENERIMA ==================== */}
        {state.role === 'penerima' && (
          <section className="demo-section">
            <div className="demo-head-row">
              <div>
                <h1>Kartu batch diterima</h1>
                <p className="demo-lead">
                  {state.phase === 'delivered' || state.phase === 'rated'
                    ? `Pesanan ${state.portions} porsi diterima pukul ${state.deliveredAt}.`
                    : 'Kartu batch muncul setelah semua porsi lolos cek suhu dan dikirim Pengawas.'}
                </p>
              </div>
              <StatusBadge
                label={
                  state.phase === 'rated'
                    ? 'Sudah dinilai'
                    : state.phase === 'delivered'
                      ? 'Menunggu nilai'
                      : 'Belum tiba'
                }
                tone={
                  state.phase === 'rated'
                    ? 'demo-status-ok'
                    : state.phase === 'delivered'
                      ? 'demo-status-warn'
                      : 'demo-status-muted'
                }
              />
            </div>

            {state.phase !== 'delivered' && state.phase !== 'rated' ? (
              <div className="demo-panel demo-empty-panel">
                <EmptyStateSvg kind="penerima" />
                <p>Pesanan belum dikirim ke penerima.</p>
                <div className="demo-actions">
                  <button
                    type="button"
                    className="demo-btn-primary"
                    onClick={() => fillExampleForRole('penerima')}
                  >
                    Isi dengan contoh
                  </button>
                  <button
                    type="button"
                    className="demo-btn-secondary"
                    data-no-sparkle="true"
                    onClick={() => switchRole('pengawas')}
                  >
                    Buka peran Pengawas
                  </button>
                </div>
              </div>
            ) : (
              <div className="demo-stack">
                <div className="demo-batch-grid">
                  {state.kitchens
                    .filter((k) => !k.frozen)
                    .map((k) => {
                      const batchCode = `P014-${k.id[0].toUpperCase()}`;
                      return (
                        <article key={k.id} className="demo-label-card">
                          <div className="demo-label-top">
                            <div>
                              <span className="demo-label-brand">Dapurata</span>
                              <span className="demo-label-code">Batch {batchCode}</span>
                            </div>
                            <BatchQrSvg seed={`${batchCode}-${state.menuId}`} />
                          </div>

                          <div className="demo-card-head">
                            <h2>Dimasak oleh {k.name}</h2>
                            <StatusBadge label="Lolos suhu" tone="demo-status-ok" />
                          </div>

                          <div className="demo-eat-before">Makan sebelum {eatBefore}</div>

                          <dl className="demo-dl">
                            <div>
                              <dt>Menu</dt>
                              <dd>{activeMenu.name}</dd>
                            </div>
                            {state.allergyNote.trim() !== '' && (
                              <div>
                                <dt>Catatan</dt>
                                <dd>{state.allergyNote}</dd>
                              </div>
                            )}
                            <div>
                              <dt>Jumlah porsi</dt>
                              <dd>
                                {k.mainPortions} porsi
                                {k.replacementPortions > 0
                                  ? ` + ${k.replacementPortions} pengganti`
                                  : ''}
                              </dd>
                            </div>
                            <div>
                              <dt>Suhu inti utama</dt>
                              <dd>{k.mainCheck.parsed?.join('°C, ')}°C (lolos)</dd>
                            </div>
                            {k.replacementPortions > 0 && k.replacementCheck?.parsed && (
                              <div>
                                <dt>Suhu pengganti</dt>
                                <dd>
                                  {k.replacementCheck.parsed.join('°C, ')}°C (lolos)
                                </dd>
                              </div>
                            )}
                            <div>
                              <dt>Jam antar</dt>
                              <dd>{sentTime}</dd>
                            </div>
                            <div>
                              <dt>Diterima</dt>
                              <dd>{state.deliveredAt}</dd>
                            </div>
                          </dl>

                          <div className="demo-rating-block">
                            <span className="demo-label">Nilai masakan (bintang 1 sampai 5)</span>
                            <div className="demo-star-row" role="group" aria-label={`Nilai ${k.name}`}>
                              {[1, 2, 3, 4, 5].map((val) => {
                                const filled = k.buyerRating !== null && val <= k.buyerRating;
                                const exact = k.buyerRating === val;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    disabled={state.phase === 'rated'}
                                    aria-pressed={exact}
                                    aria-label={`${val} bintang`}
                                    className={
                                      filled ? 'demo-star-btn active' : 'demo-star-btn'
                                    }
                                    onClick={() => handleSelectRating(k.id, val)}
                                  >
                                    <Star
                                      size={22}
                                      fill={filled ? '#F8C828' : 'none'}
                                      color={filled ? '#14211C' : '#56615B'}
                                      aria-hidden="true"
                                    />
                                    <span>{val}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                </div>

                {ratingError && <p className="demo-alert demo-status-fail">{ratingError}</p>}

                <div className="demo-actions">
                  {state.phase === 'delivered' ? (
                    <button
                      type="button"
                      className="demo-btn-primary"
                      onClick={handleSubmitRatings}
                    >
                      Kirim penilaian
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="demo-btn-primary"
                      data-no-sparkle="true"
                      onClick={() => switchRole('dapur')}
                    >
                      Lihat rapor di Dapur
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Menu Detail Modal */}
      {menuDetail && (
        <div
          className="krep-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="menu-detail-title"
          onClick={() => setMenuDetail(null)}
        >
          <div className="krep-modal krep-modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="krep-head">
              <div>
                <p className="krep-kicker">Rincian menu contoh</p>
                <h2 id="menu-detail-title">{menuDetail.name}</h2>
              </div>
              <button
                type="button"
                className="krep-close"
                aria-label="Tutup rincian menu"
                onClick={() => setMenuDetail(null)}
              >
                <X size={22} aria-hidden="true" />
              </button>
            </div>
            <div className="demo-menu-modal-svg">
              <MenuBoxSvg menuId={menuDetail.id} />
            </div>
            <dl className="demo-dl">
              {menuDetail.items.map((it) => (
                <div key={it.label}>
                  <dt>{it.label}</dt>
                  <dd>{it.weight}</dd>
                </div>
              ))}
              <div>
                <dt>Alergen</dt>
                <dd>{menuDetail.allergens.join(', ')}</dd>
              </div>
            </dl>
            <p className="demo-hint">
              Takaran dan alergen adalah contoh, dikonfirmasi dapur sebelum memasak.
            </p>
          </div>
        </div>
      )}

      {/* Full Kitchen Report Modal */}
      <KitchenReportModal
        kitchen={reportKitchen}
        onClose={() => setReportKitchenId(null)}
      />

      <footer className="demo-footer">
        <p>Prototipe lomba. Nama dapur, angka, dan harga adalah simulasi.</p>
      </footer>
    </div>
  );
}
