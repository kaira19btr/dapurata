import { MenuId, SAFE_CORE_TEMP } from './model';

/**
 * Simple top-down inline SVG illustrations for each Dapurata meal box option.
 */
export function MenuBoxSvg({ menuId }: { menuId: MenuId }) {
  return (
    <svg
      className="menu-box-svg"
      viewBox="0 0 180 120"
      width="180"
      height="120"
      aria-hidden="true"
    >
      {/* Cream tray shell */}
      <rect x="4" y="4" width="172" height="112" rx="10" fill="#F2E8D2" stroke="#14211C" strokeWidth="2.5" />
      <rect x="10" y="10" width="160" height="100" rx="6" fill="#E5D7BA" />

      {/* Dividers */}
      <line x1="88" y1="10" x2="88" y2="110" stroke="#C7B691" strokeWidth="2.5" />
      <line x1="88" y1="60" x2="170" y2="60" stroke="#C7B691" strokeWidth="2.5" />
      <line x1="129" y1="60" x2="129" y2="110" stroke="#C7B691" strokeWidth="2.5" />

      {menuId === 'ayam_kecap' && (
        <>
          {/* Nasi putih + bawang goreng */}
          <rect x="14" y="14" width="70" height="92" rx="6" fill="#FFFDF7" />
          <circle cx="49" cy="60" r="24" fill="#F4F0E5" />
          <rect x="42" y="54" width="5" height="2" rx="1" fill="#8A5A2B" />
          <rect x="51" y="61" width="6" height="2" rx="1" fill="#A06B34" />
          <rect x="46" y="65" width="4" height="2" rx="1" fill="#6E441E" />
          {/* Ayam kecap */}
          <ellipse cx="129" cy="35" rx="28" ry="16" fill="#5D2E15" />
          <ellipse cx="122" cy="32" rx="14" ry="7" fill="#7D4321" />
          <rect x="150" y="31" width="10" height="7" rx="3" fill="#EAE2D2" />
          {/* Tahu & tempe */}
          <rect x="93" y="66" width="14" height="14" rx="3" fill="#DFAA44" />
          <rect x="109" y="68" width="14" height="14" rx="3" fill="#E6B856" />
          <rect x="95" y="87" width="26" height="7" rx="2" fill="#A86931" />
          <rect x="98" y="96" width="24" height="7" rx="2" fill="#925826" />
          {/* Tumis buncis + sambal */}
          <g stroke="#2F7D42" strokeWidth="4" strokeLinecap="round">
            <line x1="136" y1="70" x2="160" y2="76" />
            <line x1="138" y1="81" x2="162" y2="72" />
            <line x1="136" y1="90" x2="158" y2="96" />
          </g>
          <line x1="142" y1="76" x2="155" y2="85" stroke="#E06D22" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="154" cy="96" r="10" fill="#FFFDF6" stroke="#C7B691" strokeWidth="1.5" />
          <circle cx="154" cy="96" r="7" fill="#B3261E" />
        </>
      )}

      {menuId === 'telur_balado' && (
        <>
          <rect x="14" y="14" width="70" height="92" rx="6" fill="#FFFDF7" />
          <circle cx="49" cy="60" r="24" fill="#F4F0E5" />
          {/* Telur balado */}
          <ellipse cx="129" cy="35" rx="22" ry="15" fill="#B3261E" />
          <ellipse cx="129" cy="35" rx="13" ry="10" fill="#FFFDF6" />
          <circle cx="129" cy="35" r="5" fill="#F8C828" />
          {/* Tempe orek */}
          <g fill="#7F411E">
            <rect x="95" y="67" width="16" height="5" rx="2" />
            <rect x="108" y="75" width="15" height="5" rx="2" />
            <rect x="94" y="83" width="18" height="5" rx="2" />
            <rect x="105" y="92" width="17" height="5" rx="2" />
          </g>
          <rect x="97" y="78" width="10" height="3" rx="1" fill="#B3261E" />
          {/* Kangkung */}
          <g stroke="#2B7A3E" strokeWidth="4.5" strokeLinecap="round">
            <line x1="136" y1="70" x2="162" y2="80" />
            <line x1="136" y1="84" x2="162" y2="75" />
            <line x1="136" y1="96" x2="162" y2="90" />
            <line x1="142" y1="103" x2="158" y2="99" />
          </g>
        </>
      )}

      {menuId === 'ayam_suwir_kemangi' && (
        <>
          <rect x="14" y="14" width="70" height="92" rx="6" fill="#FFFDF7" />
          <circle cx="49" cy="60" r="24" fill="#F4F0E5" />
          {/* Ayam suwir kemangi */}
          <rect x="95" y="16" width="68" height="38" rx="6" fill="#E8C98F" />
          <g stroke="#C6964B" strokeWidth="2.5" strokeLinecap="round">
            <line x1="103" y1="26" x2="128" y2="28" />
            <line x1="110" y1="36" x2="146" y2="33" />
            <line x1="104" y1="45" x2="136" y2="43" />
          </g>
          <ellipse cx="144" cy="24" rx="8" ry="4" fill="#1F6F3F" transform="rotate(-18 144 24)" />
          <ellipse cx="116" cy="40" rx="7" ry="3.5" fill="#2A844D" transform="rotate(14 116 40)" />
          {/* Tahu bacem */}
          <rect x="95" y="68" width="28" height="17" rx="4" fill="#6D3C1D" />
          <rect x="95" y="88" width="28" height="17" rx="4" fill="#7C4624" />
          {/* Urap */}
          <ellipse cx="149" cy="85" rx="16" ry="18" fill="#3D874B" />
          <circle cx="144" cy="79" r="3" fill="#FFF5DF" />
          <circle cx="154" cy="86" r="3" fill="#FFF5DF" />
          <circle cx="147" cy="94" r="2.8" fill="#E2A44D" />
        </>
      )}

      {menuId === 'ayam_bakar' && (
        <>
          <rect x="14" y="14" width="70" height="92" rx="6" fill="#FFFDF7" />
          <circle cx="49" cy="60" r="25" fill="#F4F0E5" />
          {/* Ayam bakar besar */}
          <ellipse cx="129" cy="35" rx="31" ry="18" fill="#6A2F13" />
          <g stroke="#2C1408" strokeWidth="2.5" strokeLinecap="round" opacity="0.65">
            <line x1="112" y1="24" x2="122" y2="46" />
            <line x1="126" y1="21" x2="136" y2="48" />
            <line x1="140" y1="25" x2="147" y2="43" />
          </g>
          {/* Tahu & tempe */}
          <rect x="94" y="66" width="14" height="14" rx="3" fill="#DFAA44" />
          <rect x="110" y="66" width="14" height="14" rx="3" fill="#A06530" />
          {/* Lalapan + sambal */}
          <circle cx="101" cy="95" r="8" fill="#61AC4B" />
          <circle cx="116" cy="95" r="8" fill="#8CC46A" />
          <circle cx="117" cy="95" r="4" fill="#B3261E" />
          {/* Buah */}
          <path d="M135 96 A16 16 0 0 1 164 96 Z" fill="#F5A623" />
          <path d="M139 94 A12 12 0 0 1 160 94 Z" fill="#FFD166" />
          <circle cx="148" cy="76" r="8" fill="#4BA257" />
        </>
      )}

      {menuId === 'nasi_kuning' && (
        <>
          <rect x="14" y="14" width="70" height="92" rx="6" fill="#F8C828" />
          <circle cx="49" cy="60" r="24" fill="#F2BA11" />
          <circle cx="49" cy="60" r="8" fill="#FFE070" opacity="0.6" />
          {/* Ayam goreng */}
          <ellipse cx="122" cy="35" rx="24" ry="15" fill="#B56E25" />
          <ellipse cx="118" cy="33" rx="14" ry="7" fill="#CE8534" />
          {/* Telur iris */}
          <g stroke="#F8C828" strokeWidth="2.5" strokeLinecap="round">
            <line x1="146" y1="22" x2="162" y2="28" />
            <line x1="146" y1="31" x2="164" y2="35" />
            <line x1="147" y1="41" x2="161" y2="44" />
          </g>
          {/* Tempe orek + perkedel */}
          <rect x="94" y="68" width="28" height="10" rx="2" fill="#7F411E" />
          <ellipse cx="108" cy="94" rx="13" ry="10" fill="#C98A3E" />
          {/* Buah */}
          <path d="M136 96 A15 15 0 0 1 163 96 Z" fill="#E35336" />
          <path d="M136 96 A15 15 0 0 1 163 96" fill="none" stroke="#398548" strokeWidth="3.5" />
          <circle cx="150" cy="75" r="7" fill="#F5A623" />
        </>
      )}
    </svg>
  );
}

/**
 * Deterministic inline SVG QR code for the Penerima batch label.
 */
export function BatchQrSvg({ seed }: { seed: string }) {
  const cells = 11;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const rects: React.ReactNode[] = [];

  const isFinder = (r: number, c: number) =>
    (r < 4 && c < 4) || (r < 4 && c >= cells - 4) || (r >= cells - 4 && c < 4);

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      if (isFinder(r, c)) continue;
      hash = (hash * 1664525 + 1013904223) >>> 0;
      if ((hash & 7) < 4) {
        rects.push(<rect key={`${r}-${c}`} x={c * 8 + 6} y={r * 8 + 6} width="7" height="7" rx="1" />);
      }
    }
  }

  return (
    <svg
      className="batch-qr-svg"
      viewBox="0 0 100 100"
      width="78"
      height="78"
      role="img"
      aria-label={`Kode QR batch ${seed}`}
    >
      <rect width="100" height="100" rx="6" fill="#fff" stroke="#14211C" strokeWidth="2" />
      <g fill="#14211C">
        {/* Top-left finder */}
        <path d="M6 6h24v24H6zM10 10v16h16V10z" fillRule="evenodd" />
        <rect x="14" y="14" width="8" height="8" />
        {/* Top-right finder */}
        <path d="M70 6h24v24H70zM74 10v16h16V10z" fillRule="evenodd" />
        <rect x="78" y="14" width="8" height="8" />
        {/* Bottom-left finder */}
        <path d="M6 70h24v24H6zM10 74v16h16V74z" fillRule="evenodd" />
        <rect x="14" y="78" width="8" height="8" />
        {rects}
      </g>
    </svg>
  );
}

/**
 * Simple inline SVG empty-state illustration matching Dapurata's flat palette.
 */
export function EmptyStateSvg({ kind }: { kind: 'pengawas' | 'dapur' | 'penerima' }) {
  return (
    <svg
      className="demo-empty-svg"
      viewBox="0 0 140 96"
      width="140"
      height="96"
      aria-hidden="true"
    >
      <rect x="10" y="14" width="120" height="72" rx="10" fill="#FFF1C2" stroke="#14211C" strokeWidth="2" />
      {kind === 'pengawas' && (
        <>
          <rect x="26" y="34" width="88" height="8" rx="4" fill="#D9C988" />
          <rect x="26" y="34" width="52" height="8" rx="4" fill="#007E5D" />
          <rect x="26" y="50" width="88" height="8" rx="4" fill="#D9C988" />
          <rect x="26" y="50" width="38" height="8" rx="4" fill="#F8C828" />
          <rect x="26" y="66" width="88" height="8" rx="4" fill="#D9C988" />
          <rect x="26" y="66" width="28" height="8" rx="4" fill="#8A5A2B" />
        </>
      )}
      {kind === 'dapur' && (
        <>
          <rect x="30" y="42" width="80" height="30" rx="6" fill="#F2E8D2" stroke="#14211C" strokeWidth="2" />
          <rect x="26" y="32" width="88" height="14" rx="4" fill="#007E5D" stroke="#14211C" strokeWidth="2" />
          <rect x="62" y="32" width="16" height="20" rx="2" fill="#F8C828" />
        </>
      )}
      {kind === 'penerima' && (
        <>
          <rect x="26" y="26" width="88" height="48" rx="6" fill="#fff" stroke="#14211C" strokeWidth="2" />
          <rect x="26" y="26" width="88" height="14" fill="#14211C" />
          <rect x="36" y="48" width="44" height="6" rx="3" fill="#007E5D" />
          <rect x="36" y="59" width="32" height="5" rx="2.5" fill="#9AA59F" />
          <rect x="88" y="47" width="18" height="18" rx="3" fill="#F8C828" stroke="#14211C" strokeWidth="1.5" />
        </>
      )}
    </svg>
  );
}

interface ThermometerInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
}

/**
 * Moving thermometer bar + range slider + numeric input with crisp 70°C threshold marker.
 */
export function ThermometerInput({ id, label, value, onChange }: ThermometerInputProps) {
  const MIN = 35;
  const MAX = 100;
  const parsed = Number(value.replace(',', '.'));
  const hasValue = value.trim() !== '' && !Number.isNaN(parsed);
  const clamped = hasValue ? Math.max(MIN, Math.min(MAX, parsed)) : 75;
  const pct = ((clamped - MIN) / (MAX - MIN)) * 100;
  const safePct = ((SAFE_CORE_TEMP - MIN) / (MAX - MIN)) * 100;
  const isPass = hasValue && parsed >= SAFE_CORE_TEMP;
  const isFail = hasValue && parsed < SAFE_CORE_TEMP;

  return (
    <div className="demo-thermo-card">
      <div className="demo-thermo-head">
        <label htmlFor={id} className="demo-label">
          {label}
        </label>
        <span
          className={`demo-thermo-val ${isFail ? 'is-fail' : isPass ? 'is-pass' : ''}`}
        >
          {hasValue ? `${parsed}°C` : '-'}
        </span>
      </div>

      <div className="demo-thermo-track" aria-hidden="true">
        <div
          className={`demo-thermo-fill ${isFail ? 'is-fail' : 'is-pass'}`}
          style={{ transform: `scaleX(${hasValue ? pct / 100 : 0})` }}
        />
        <span className="demo-thermo-limit" style={{ left: `${safePct}%` }}>
          <b>70°C</b>
        </span>
      </div>

      <div className="demo-thermo-controls">
        <input
          type="range"
          min={MIN}
          max={MAX}
          step={1}
          aria-label={`Geser suhu ${label}`}
          className={`demo-thermo-range ${isFail ? 'is-fail' : 'is-pass'}`}
          value={clamped}
          onChange={(e) => onChange(e.target.value)}
        />
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={1}
          max={150}
          className="demo-input demo-thermo-num"
          placeholder="75"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}
