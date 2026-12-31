import { useState } from 'react';
import {
  allocateOrder,
  BatchStage,
  calculatePrice,
  canDeliver,
  computeNewScore,
  computeOrderScore,
  createEmptyTempCheck,
  DemoState,
  formatRupiah,
  formatScore,
  formatTimeDot,
  getActiveDeliveredPortions,
  getAssignedReplacementPortions,
  getHeldPortions,
  JenisPesanan,
  KitchenState,
  ORDER_PRICES,
  Role,
  ROLE_LIST,
  SAFE_CORE_TEMP,
  shiftTime,
  suggestBalancedSplit,
} from './model';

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

function StatusBadge({ label, tone }: { label: string; tone: string }) {
  return <span className={`demo-badge ${tone}`}>{label}</span>;
}

function nowTimeDot(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function DemoPage({ state, setState, onReset, onBackToHome }: DemoPageProps) {
  const [formError, setFormError] = useState<string | null>(null);
  const [tempError, setTempError] = useState<string | null>(null);
  const [repTempError, setRepTempError] = useState<string | null>(null);
  const [reallocError, setReallocError] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);

  const setRole = (role: Role) => {
    setFormError(null);
    setTempError(null);
    setRepTempError(null);
    setReallocError(null);
    setRatingError(null);
    setState((prev) => ({ ...prev, role }));
  };

  // --- Step 1: Takmir handlers ---
  const handleOrderTypeChange = (orderType: JenisPesanan) => {
    setFormError(null);
    setState((prev) => ({
      ...prev,
      orderType,
      portions: Math.max(prev.portions, ORDER_PRICES[orderType].min),
    }));
  };

  const handlePortionsChange = (raw: string) => {
    setFormError(null);
    const num = parseInt(raw, 10);
    setState((prev) => ({
      ...prev,
      portions: Number.isNaN(num) ? 0 : Math.max(0, Math.min(999, num)),
    }));
  };

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const minReq = ORDER_PRICES[state.orderType].min;
    if (state.portions < minReq) {
      setFormError(
        `Pesanan ${ORDER_PRICES[state.orderType].label.toLowerCase()} minimal ${minReq} porsi.`,
      );
      return;
    }
    if (!state.handoverTime) {
      setFormError('Isi jam serah terima terlebih dahulu.');
      return;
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
  };

  // --- Step 2: Pengawas send tasks ---
  const handleSendTasks = () => {
    const alloc = allocateOrder(state.portions, state.kitchens);
    if (!alloc.ok) return;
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

  const submitTempCheck = (kitchenId: KitchenState['id'], target: 'main' | 'replacement') => {
    const kitchen = state.kitchens.find((k) => k.id === kitchenId);
    if (!kitchen) return;
    const check = target === 'main' ? kitchen.mainCheck : kitchen.replacementCheck;
    if (!check) return;

    const nums = check.temps.map((t) => Number(t.replace(',', '.')));
    if (check.temps.some((t) => t.trim() === '') || nums.some((n) => Number.isNaN(n) || n <= 0 || n > 150)) {
      const msg = 'Masukkan suhu ketiga potong ayam dalam °C (1 sampai 150).';
      if (target === 'main') setTempError(msg);
      else setRepTempError(msg);
      return;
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

  const handleAssignReplacements = () => {
    const heldTotal = getHeldPortions(state.kitchens);
    const eligible = state.kitchens.filter((k) => !k.frozen);
    let sum = 0;

    for (const k of eligible) {
      const raw = state.reallocDraft[k.id].trim();
      const val = raw === '' ? 0 : parseInt(raw, 10);
      if (Number.isNaN(val) || val < 0) {
        setReallocError(`Jumlah porsi pengganti untuk ${k.name} tidak valid.`);
        return;
      }
      if (k.mainPortions + val > k.capacity) {
        setReallocError(
          `${k.name} melebihi kapasitas ${k.capacity} porsi (utama ${k.mainPortions} + pengganti ${val} = ${k.mainPortions + val}).`,
        );
        return;
      }
      sum += val;
    }

    if (sum !== heldTotal) {
      setReallocError(
        `Total porsi pengganti harus tepat ${heldTotal} porsi (saat ini ${sum} porsi).`,
      );
      return;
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
  };

  const handleDeliverOrder = () => {
    const check = canDeliver(state);
    if (!check.ready) return;
    setState((prev) => ({
      ...prev,
      phase: 'delivered',
      deliveredAt: formatTimeDot(prev.handoverTime),
      role: 'penerima',
    }));
  };

  // --- Step 6 & 7: Penerima rating & score update ---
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
        return {
          ...k,
          orderScore,
          newScore,
          score: newScore,
        };
      }),
    }));
  };

  const priceInfo = calculatePrice(state.orderType, state.portions);
  const allocation = allocateOrder(state.portions, state.kitchens);
  const heldTotal = getHeldPortions(state.kitchens);
  const assignedReplTotal = getAssignedReplacementPortions(state.kitchens);
  const needsReallocation = heldTotal > 0 && assignedReplTotal !== heldTotal;
  const deliveryCheck = canDeliver(state);
  const eatBefore = shiftTime(state.handoverTime, 120);
  const sentTime = shiftTime(state.handoverTime, -60);

  const selectedKitchen =
    state.kitchens.find((k) => k.id === state.selectedKitchenId) ?? state.kitchens[0];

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
        </header>

        <div className="demo-bar" aria-label="Kendali demo aplikasi">
          <div className="demo-bar-meta">
            <span className="demo-title">Demo aplikasi</span>
            <button
              type="button"
              className="demo-reset-btn"
              onClick={() => {
                setFormError(null);
                setTempError(null);
                setRepTempError(null);
                setReallocError(null);
                setRatingError(null);
                onReset();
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
                onClick={() => setRole(r.id)}
              >
                {r.label}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <main className="demo-main">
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
              <div className="demo-panel">
                <h2>Pesanan aktif</h2>
                <dl className="demo-dl">
                  <div>
                    <dt>Jenis pesanan</dt>
                    <dd>{ORDER_PRICES[state.orderType].label}</dd>
                  </div>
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
                    onClick={() => setRole('pengawas')}
                  >
                    Buka peran Pengawas
                  </button>
                </div>
              </div>
            ) : (
              <form className="demo-grid-2" onSubmit={handleSubmitOrder}>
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
                  <button type="submit" className="demo-btn-primary">
                    Kirim pesanan
                  </button>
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
                    : `${ORDER_PRICES[state.orderType].label}, ${state.portions} porsi, serah terima ${formatTimeDot(state.handoverTime)}.`}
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
              <div className="demo-panel demo-stack">
                <p>Kirim pesanan dari peran Takmir terlebih dahulu untuk melihat pembagian dapur.</p>
                <div className="demo-actions">
                  <button
                    type="button"
                    className="demo-btn-primary"
                    onClick={() => setRole('takmir')}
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
                        onClick={() => setState((prev) => ({ ...prev, phase: 'draft', role: 'takmir' }))}
                      >
                        Ubah jumlah porsi
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="demo-panel">
                      <h2>Pembagian tiga dapur</h2>
                      <p className="demo-hint">
                        Rumus: pesanan x (kapasitas x skor) / total (kapasitas x skor). Total bobot{' '}
                        {allocation.sumWeights.toLocaleString('id-ID')}.
                      </p>
                      <div className="demo-table-wrap">
                        <table className="demo-table">
                          <thead>
                            <tr>
                              <th>Dapur</th>
                              <th>Kapasitas</th>
                              <th>Skor</th>
                              <th>Batas</th>
                              <th>Jatah</th>
                            </tr>
                          </thead>
                          <tbody>
                            {state.kitchens.map((k) => {
                              const lim = allocation.limitsById[k.id];
                              return (
                                <tr key={k.id}>
                                  <td>
                                    <strong>{k.name}</strong>
                                  </td>
                                  <td>{k.capacity} porsi</td>
                                  <td>{formatScore(k.baseScore)}</td>
                                  <td>
                                    {lim.min} sampai {lim.max} porsi
                                  </td>
                                  <td>
                                    <strong>{allocation.portionsById[k.id]} porsi</strong>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr>
                              <td colSpan={4}>Total pesanan</td>
                              <td>
                                <strong>
                                  {state.kitchens.reduce(
                                    (sum, k) => sum + allocation.portionsById[k.id],
                                    0,
                                  )}{' '}
                                  porsi
                                </strong>
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                      <div className="demo-actions">
                        <button
                          type="button"
                          className="demo-btn-primary"
                          onClick={handleSendTasks}
                        >
                          Kirim tugas ke dapur
                        </button>
                        <button
                          type="button"
                          className="demo-btn-secondary"
                          onClick={() => setState((prev) => ({ ...prev, phase: 'draft', role: 'takmir' }))}
                        >
                          Ubah pesanan
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {(state.phase === 'assigned' || state.phase === 'delivered' || state.phase === 'rated') && (
              <div className="demo-stack">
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
                      <article key={k.id} className="demo-panel demo-stack-sm">
                        <div className="demo-card-head">
                          <div>
                            <h2>{k.name}</h2>
                            <span className="demo-hint">
                              Kapasitas {k.capacity} porsi, skor {formatScore(k.score)}
                            </span>
                          </div>
                          <StatusBadge
                            label={k.frozen ? 'Ditahan / Dibekukan' : mainMeta.label}
                            tone={k.frozen ? 'demo-status-fail' : mainMeta.tone}
                          />
                        </div>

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
                          <button
                            type="button"
                            className={
                              !failedMainKitchen && needsReallocation
                                ? 'demo-btn-primary'
                                : 'demo-btn-secondary'
                            }
                            onClick={handleAssignReplacements}
                          >
                            {needsReallocation ? 'Kirim porsi pengganti' : 'Perbarui pembagian'}
                          </button>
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
                          <button
                            type="button"
                            className="demo-btn-primary"
                            onClick={handleDeliverOrder}
                          >
                            Kirim ke penerima
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="demo-btn-primary"
                            onClick={() => setRole('dapur')}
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
                  Pilih dapur untuk melihat jatah porsi, mencatat suhu inti 3 potong ayam, dan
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
              <div className="demo-panel demo-stack">
                <p>Belum ada tugas yang dikirim Pengawas ke dapur.</p>
                <div className="demo-actions">
                  <button
                    type="button"
                    className="demo-btn-primary"
                    onClick={() => setRole(state.phase === 'draft' ? 'takmir' : 'pengawas')}
                  >
                    {state.phase === 'draft' ? 'Buka peran Takmir' : 'Buka peran Pengawas'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="demo-stack">
                {/* Frozen / Held view */}
                {selectedKitchen.frozen ? (
                  <div className="demo-panel demo-stack">
                    <div className="demo-card-head">
                      <h2>{selectedKitchen.name}</h2>
                      <StatusBadge label="Ditahan / Dibekukan" tone="demo-status-fail" />
                    </div>
                    <p className="demo-alert demo-status-fail">
                      Batch {selectedKitchen.mainPortions} porsi ditahan oleh Pengawas karena suhu
                      ayam tidak memenuhi batas 70°C.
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
                            tebal tiga potong ayam (minimal 70°C).
                          </span>
                        </div>
                        <StatusBadge
                          label={STAGE_META[selectedKitchen.mainCheck.stage].label}
                          tone={STAGE_META[selectedKitchen.mainCheck.stage].tone}
                        />
                      </div>

                      {selectedKitchen.mainCheck.stage === 'lolos' ? (
                        <div className="demo-stack-sm">
                          <p className="demo-alert demo-status-ok">
                            Ketiga potong ayam lolos cek suhu inti:{' '}
                            {selectedKitchen.mainCheck.parsed?.join('°C, ')}°C.
                          </p>
                        </div>
                      ) : selectedKitchen.mainCheck.stage === 'belum_matang' ||
                        selectedKitchen.mainCheck.stage === 'minta_siaga' ? (
                        <div className="demo-stack">
                          <p className="demo-alert demo-status-fail">
                            Belum matang. Ada potong ayam di bawah 70°C (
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
                          <div className="demo-temp-grid">
                            {([0, 1, 2] as const).map((idx) => (
                              <div key={idx} className="demo-field">
                                <label htmlFor={`main-temp-${idx}`} className="demo-label">
                                  Potong {idx + 1} (°C)
                                </label>
                                <input
                                  id={`main-temp-${idx}`}
                                  type="number"
                                  inputMode="decimal"
                                  className="demo-input"
                                  placeholder="75"
                                  value={selectedKitchen.mainCheck.temps[idx]}
                                  onChange={(e) =>
                                    updateTempInput(
                                      selectedKitchen.id,
                                      'main',
                                      idx,
                                      e.target.value,
                                    )
                                  }
                                />
                              </div>
                            ))}
                          </div>
                          {tempError && <p className="demo-alert demo-status-fail">{tempError}</p>}
                          <div className="demo-actions">
                            <button
                              type="button"
                              className="demo-btn-primary"
                              onClick={() => submitTempCheck(selectedKitchen.id, 'main')}
                            >
                              Simpan hasil suhu
                            </button>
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
                              <div className="demo-temp-grid">
                                {([0, 1, 2] as const).map((idx) => (
                                  <div key={idx} className="demo-field">
                                    <label htmlFor={`rep-temp-${idx}`} className="demo-label">
                                      Potong {idx + 1} (°C)
                                    </label>
                                    <input
                                      id={`rep-temp-${idx}`}
                                      type="number"
                                      inputMode="decimal"
                                      className="demo-input"
                                      placeholder="75"
                                      value={selectedKitchen.replacementCheck?.temps[idx] ?? ''}
                                      onChange={(e) =>
                                        updateTempInput(
                                          selectedKitchen.id,
                                          'replacement',
                                          idx,
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </div>
                                ))}
                              </div>
                              {repTempError && (
                                <p className="demo-alert demo-status-fail">{repTempError}</p>
                              )}
                              <div className="demo-actions">
                                <button
                                  type="button"
                                  className={
                                    selectedKitchen.mainCheck.stage === 'lolos'
                                      ? 'demo-btn-primary'
                                      : 'demo-btn-secondary'
                                  }
                                  onClick={() =>
                                    submitTempCheck(selectedKitchen.id, 'replacement')
                                  }
                                >
                                  Simpan suhu pengganti
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                  </>
                )}

                {/* Step 7: Updated report score */}
                <div className="demo-panel demo-stack-sm">
                  <div className="demo-card-head">
                    <h2>Rapor {selectedKitchen.name}</h2>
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
              <div className="demo-panel demo-stack">
                <p>Pesanan belum dikirim ke penerima.</p>
                <div className="demo-actions">
                  <button
                    type="button"
                    className="demo-btn-primary"
                    onClick={() => setRole('pengawas')}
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
                    .map((k) => (
                      <article key={k.id} className="demo-batch-card">
                        <div className="demo-card-head">
                          <div>
                            <span className="demo-hint">Batch P014-{k.id[0].toUpperCase()}</span>
                            <h2>Dimasak oleh {k.name}</h2>
                          </div>
                          <StatusBadge label="Lolos suhu" tone="demo-status-ok" />
                        </div>

                        <div className="demo-eat-before">Makan sebelum {eatBefore}</div>

                        <dl className="demo-dl">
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
                            <dd>
                              {k.mainCheck.parsed?.join('°C, ')}°C (lolos)
                            </dd>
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
                          <span className="demo-label">Nilai masakan (1 sampai 5)</span>
                          <div className="demo-rating-row" role="group" aria-label={`Nilai ${k.name}`}>
                            {[1, 2, 3, 4, 5].map((val) => {
                              const selected = k.buyerRating === val;
                              return (
                                <button
                                  key={val}
                                  type="button"
                                  disabled={state.phase === 'rated'}
                                  aria-pressed={selected}
                                  className={
                                    selected ? 'demo-rate-btn active' : 'demo-rate-btn'
                                  }
                                  onClick={() => handleSelectRating(k.id, val)}
                                >
                                  {val}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </article>
                    ))}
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
                      onClick={() => setRole('dapur')}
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
      <footer className="demo-footer">
        <p>Prototipe lomba. Nama dapur, angka, dan harga adalah simulasi.</p>
      </footer>
    </div>
  );
}
