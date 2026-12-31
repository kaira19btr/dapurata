import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Check, X } from 'lucide-react';

export type TransitionTarget = 'takmir' | 'dapur' | 'pengawas' | 'penerima' | 'beranda';

const TARGET_TEXT: Record<TransitionTarget, string> = {
  takmir: 'Menyiapkan pesanan',
  dapur: 'Menyalakan kompor',
  pengawas: 'Memeriksa suhu',
  penerima: 'Mengantar nasi kotak',
  beranda: 'Kembali ke beranda',
};

interface ActiveTransition {
  target: TransitionTarget;
  durationMs: number;
  phase: 'fill' | 'flash' | 'lift' | 'reduced';
  percent: number;
}

interface TransitionContextValue {
  isTransitioning: boolean;
  runTransition: (
    target: TransitionTarget,
    durationMs: 600 | 900,
    onSwap: () => void,
  ) => void;
}

const TransitionContext = createContext<TransitionContextValue>({
  isTransitioning: false,
  runTransition: (_t, _d, onSwap) => onSwap(),
});

export function usePageTransition(): TransitionContextValue {
  return useContext(TransitionContext);
}

interface StarDot {
  x: number;
  y: number;
  size: number;
  color: string;
  dur: number;
  del: number;
}

function buildStars(count: number): StarDot[] {
  let seed = 8219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  return Array.from({ length: count }, () => ({
    x: rand() * 100,
    y: rand() * 100,
    size: 1.5 + rand() * 2.2,
    color: rand() > 0.35 ? '#FFF1C2' : '#F8C828',
    dur: 1.4 + rand() * 1.8,
    del: rand() * 1.2,
  }));
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function TransitionProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<ActiveTransition | null>(null);
  const busyRef = useRef(false);
  const rafRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const stars = useMemo(() => buildStars(46), []);

  const clearScheduled = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearScheduled();
  }, [clearScheduled]);

  const runTransition = useCallback(
    (target: TransitionTarget, durationMs: 600 | 900, onSwap: () => void) => {
      if (busyRef.current) return;
      busyRef.current = true;
      clearScheduled();

      if (prefersReducedMotion()) {
        setActive({ target, durationMs, phase: 'reduced', percent: 100 });
        const t1 = window.setTimeout(() => {
          onSwap();
        }, 70);
        const t2 = window.setTimeout(() => {
          setActive(null);
          busyRef.current = false;
        }, 220);
        timersRef.current.push(t1, t2);
        return;
      }

      // Split total duration cleanly: ~64% moon fill, ~11% golden flash + swap, ~25% lid lift
      const fillMs = Math.round(durationMs * 0.64);
      const flashMs = Math.round(durationMs * 0.11);
      const liftMs = durationMs - fillMs - flashMs;
      const start = performance.now();

      setActive({ target, durationMs, phase: 'fill', percent: 0 });

      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / fillMs);
        const pct = Math.round(p * 100);
        setActive((prev) => (prev ? { ...prev, percent: pct } : null));
        if (p < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          rafRef.current = 0;
          onSwap();
          setActive({ target, durationMs, phase: 'flash', percent: 100 });
          const tLift = window.setTimeout(() => {
            setActive({ target, durationMs, phase: 'lift', percent: 100 });
            const tDone = window.setTimeout(() => {
              setActive(null);
              busyRef.current = false;
            }, liftMs);
            timersRef.current.push(tDone);
          }, flashMs);
          timersRef.current.push(tLift);
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [clearScheduled],
  );

  // Crescent -> full moon mask offset (0% = thin crescent, 100% = full golden circle)
  const maskOffsetX = active ? 22 + (active.percent / 100) * 68 : 22;

  return (
    <TransitionContext.Provider value={{ isTransitioning: active !== null, runTransition }}>
      {children}
      {active && (
        <div
          className={`tr-overlay tr-phase-${active.phase}`}
          role="status"
          aria-live="polite"
          data-no-sparkle="true"
          style={
            active.phase === 'lift'
              ? {
                  transitionDuration: `${Math.round(active.durationMs * 0.25)}ms`,
                }
              : undefined
          }
        >
          {active.phase !== 'reduced' && (
            <div className="tr-stars" aria-hidden="true">
              {stars.map((s, i) => (
                <span
                  key={i}
                  className="tr-star"
                  style={
                    {
                      left: `${s.x}%`,
                      top: `${s.y}%`,
                      width: `${s.size}px`,
                      height: `${s.size}px`,
                      backgroundColor: s.color,
                      '--tr-dur': `${s.dur}s`,
                      '--tr-del': `${s.del}s`,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}

          <div className="tr-center">
            {active.phase !== 'reduced' && (
              <div className="tr-moon-wrap" aria-hidden="true">
                <svg className="tr-moon-svg" viewBox="0 0 120 120" width="120" height="120">
                  <defs>
                    <mask id="tr-moon-mask">
                      <rect x="0" y="0" width="120" height="120" fill="#fff" />
                      <circle cx={60 + maskOffsetX} cy="56" r="46" fill="#000" />
                    </mask>
                  </defs>
                  <circle cx="60" cy="60" r="48" fill="rgba(248, 200, 40, 0.14)" />
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="#F8C828"
                    mask="url(#tr-moon-mask)"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke="#FFF1C2"
                    strokeWidth="1.5"
                    strokeOpacity="0.45"
                  />
                </svg>
                <span className="tr-pct">{active.percent}%</span>
              </div>
            )}
            <p className="tr-label">{TARGET_TEXT[active.target]}</p>
          </div>

          {active.phase === 'flash' && <div className="tr-flash" aria-hidden="true" />}
        </div>
      )}
    </TransitionContext.Provider>
  );
}

interface ProgressButtonProps {
  children: React.ReactNode;
  className?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  /** Runs the action and returns 'ok' | 'fail' | 'abort' (if validation failed). */
  onAction: () => 'ok' | 'fail' | 'abort' | void;
}

/**
 * Important action button (500ms #F8C828 fill left-to-right with 0-100%,
 * ending in a check icon or a #B3261E cross when result is 'fail').
 */
export function ProgressButton({
  children,
  className = 'demo-btn-primary',
  type = 'button',
  disabled = false,
  onAction,
}: ProgressButtonProps) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ok' | 'fail'>('idle');
  const [pct, setPct] = useState(0);
  const busyRef = useRef(false);
  const rafRef = useRef(0);
  const timerRef = useRef(0);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (type === 'submit') e.preventDefault();
    if (disabled || busyRef.current) return;
    busyRef.current = true;

    if (prefersReducedMotion()) {
      const outcome = onAction();
      if (outcome === 'abort') {
        busyRef.current = false;
        return;
      }
      setStatus(outcome === 'fail' ? 'fail' : 'ok');
      timerRef.current = window.setTimeout(() => {
        setStatus('idle');
        busyRef.current = false;
      }, 280);
      return;
    }

    const start = performance.now();
    const fillMs = 500;
    setStatus('loading');
    setPct(0);

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / fillMs);
      setPct(Math.round(p * 100));
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      rafRef.current = 0;
      const outcome = onAction();
      if (outcome === 'abort') {
        setStatus('idle');
        setPct(0);
        busyRef.current = false;
        return;
      }
      setStatus(outcome === 'fail' ? 'fail' : 'ok');
      timerRef.current = window.setTimeout(() => {
        setStatus('idle');
        setPct(0);
        busyRef.current = false;
      }, 380);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  return (
    <button
      type={type}
      className={`${className} pbtn ${status === 'fail' ? 'pbtn-fail' : ''}`}
      disabled={disabled}
      data-no-sparkle="true"
      onClick={handleClick}
    >
      {status === 'loading' && (
        <span
          className="pbtn-fill"
          aria-hidden="true"
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      )}
      <span className="pbtn-content">
        {status === 'loading' && <span className="pbtn-pct">{pct}%</span>}
        {status === 'ok' && <Check size={20} strokeWidth={3} aria-label="Berhasil" />}
        {status === 'fail' && <X size={20} strokeWidth={3} aria-label="Gagal" />}
        {status === 'idle' && children}
      </span>
    </button>
  );
}

interface SparkleItem {
  id: number;
  x: number;
  y: number;
}

/**
 * Tiny 250ms golden sparkle burst at click coordinates for secondary controls.
 */
export function SparkleLayer() {
  const [sparkles, setSparkles] = useState<SparkleItem[]>([]);
  const idRef = useRef(0);

  useEffect(() => {
    const onClick = (ev: MouseEvent) => {
      if (prefersReducedMotion()) return;
      const target = ev.target as Element | null;
      if (!target) return;
      if (target.closest('[data-no-sparkle="true"]')) return;
      const interactive = target.closest('button, a, label, [role="tab"]');
      if (!interactive) return;

      const x = ev.clientX || window.innerWidth / 2;
      const y = ev.clientY || window.innerHeight / 2;
      const id = ++idRef.current;

      setSparkles((prev) => [...prev.slice(-4), { id, x, y }]);
      window.setTimeout(() => {
        setSparkles((prev) => prev.filter((item) => item.id !== id));
      }, 260);
    };

    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, []);

  if (sparkles.length === 0) return null;

  return (
    <div className="sparkle-layer" aria-hidden="true">
      {sparkles.map((sp) => (
        <span
          key={sp.id}
          className="sparkle-burst"
          style={{ left: `${sp.x}px`, top: `${sp.y}px` }}
        >
          <span className="sparkle-ring" />
          <i className="sp-1" />
          <i className="sp-2" />
          <i className="sp-3" />
          <i className="sp-4" />
        </span>
      ))}
    </div>
  );
}
