import { useEffect } from 'react';
import { Star, X } from 'lucide-react';
import { formatScore, KITCHEN_REPORTS, KitchenState } from './model';

interface KitchenReportModalProps {
  kitchen: KitchenState | null;
  onClose: () => void;
}

/**
 * Detailed kitchen report modal opened by tapping any kitchen card.
 * Includes live reviews from Penerima prepended at the very top.
 */
export default function KitchenReportModal({ kitchen, onClose }: KitchenReportModalProps) {
  useEffect(() => {
    if (!kitchen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [kitchen, onClose]);

  if (!kitchen) return null;

  const seed = KITCHEN_REPORTS[kitchen.id];
  const combinedReviews = [...kitchen.liveReviews, ...seed.reviews];
  const starCounts: Record<1 | 2 | 3 | 4 | 5, number> = { ...seed.starCounts };
  kitchen.liveReviews.forEach((rv) => {
    const key = Math.min(5, Math.max(1, Math.round(rv.rating))) as 1 | 2 | 3 | 4 | 5;
    starCounts[key] += 1;
  });

  const totalCount =
    starCounts[1] + starCounts[2] + starCounts[3] + starCounts[4] + starCounts[5];
  const weightedSum =
    starCounts[1] * 1 +
    starCounts[2] * 2 +
    starCounts[3] * 3 +
    starCounts[4] * 4 +
    starCounts[5] * 5;
  const avgStars =
    kitchen.liveReviews.length > 0 && totalCount > 0
      ? weightedSum / totalCount
      : seed.avgStars;

  const buyerScore = kitchen.buyerRating !== null ? kitchen.buyerRating * 20 : Math.round(seed.avgStars * 20);
  const breakdown: ReadonlyArray<{ label: string; weight: string; value: number }> = [
    { label: 'Kebersihan', weight: '35%', value: kitchen.cleanliness },
    { label: 'Ketepatan waktu', weight: '25%', value: kitchen.punctuality },
    { label: 'Takaran', weight: '20%', value: kitchen.portionAccuracy },
    { label: 'Penilaian pembeli', weight: '20%', value: buyerScore },
  ];

  return (
    <div
      className="krep-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="krep-title"
      onClick={onClose}
    >
      <div className="krep-modal" onClick={(e) => e.stopPropagation()}>
        <div className="krep-head">
          <div>
            <p className="krep-kicker">Contoh ulasan, data simulasi</p>
            <h2 id="krep-title">Laporan {kitchen.name}</h2>
          </div>
          <button
            type="button"
            className="krep-close"
            aria-label="Tutup laporan dapur"
            onClick={onClose}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <div className="krep-summary-grid">
          <div className="krep-stat">
            <span className="krep-stat-label">Rata-rata bintang</span>
            <strong className="krep-stat-val">
              <Star size={22} fill="#F8C828" color="#14211C" aria-hidden="true" />
              <span>{avgStars.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}/5</span>
            </strong>
          </div>
          <div className="krep-stat">
            <span className="krep-stat-label">Skor rapor</span>
            <strong className="krep-stat-val">{formatScore(kitchen.score)}</strong>
          </div>
          <div className="krep-stat">
            <span className="krep-stat-label">Kapasitas</span>
            <strong className="krep-stat-val">{kitchen.capacity} porsi</strong>
          </div>
        </div>

        {/* Weighted bars */}
        <section className="krep-block">
          <h3>Rincian nilai rapor</h3>
          <div className="krep-bars">
            {breakdown.map((b) => (
              <div key={b.label} className="krep-bar-row">
                <div className="krep-bar-meta">
                  <span>{b.label} ({b.weight})</span>
                  <strong>{b.value}</strong>
                </div>
                <div className="krep-bar-track">
                  <div
                    className="krep-bar-fill"
                    style={{ width: `${Math.min(100, b.value)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Star distribution */}
        <section className="krep-block">
          <h3>Sebaran bintang</h3>
          <div className="krep-bars">
            {([5, 4, 3, 2, 1] as const).map((st) => {
              const count = starCounts[st];
              const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
              return (
                <div key={st} className="krep-star-row">
                  <span className="krep-star-label">
                    {st} <Star size={13} fill="#F8C828" color="#14211C" aria-hidden="true" />
                  </span>
                  <div className="krep-bar-track">
                    <div
                      className="krep-bar-fill krep-bar-gold"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="krep-star-count">{count}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Reviews */}
        <section className="krep-block">
          <h3>Masukan penerima</h3>
          <div className="krep-reviews">
            {combinedReviews.map((rv) => (
              <article key={rv.id} className={`krep-review ${rv.isNew ? 'is-new' : ''}`}>
                <div className="krep-review-top">
                  <strong>{rv.roleLabel}</strong>
                  <span className="krep-review-meta">
                    {rv.rating}/5 · {rv.dateLabel}
                  </span>
                </div>
                <p>{rv.comment}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Strengths & Improvements */}
        <div className="krep-two-col">
          <section className="krep-block">
            <h3>Yang sudah baik</h3>
            <ul className="krep-list">
              {seed.goodPoints.map((pt) => (
                <li key={pt}>{pt}</li>
              ))}
            </ul>
          </section>
          <section className="krep-block">
            <h3>Yang perlu diperbaiki</h3>
            <ul className="krep-list">
              {seed.improvePoints.map((pt) => (
                <li key={pt}>{pt}</li>
              ))}
            </ul>
          </section>
        </div>

        {/* History of 3 past orders */}
        <section className="krep-block">
          <h3>Riwayat tiga pesanan</h3>
          <div className="demo-table-wrap">
            <table className="demo-table">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Menu</th>
                  <th>Porsi</th>
                  <th>Suhu</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {seed.history.map((h) => (
                  <tr key={h.code}>
                    <td><strong>{h.code}</strong></td>
                    <td>{h.menu}</td>
                    <td>{h.portions}</td>
                    <td>{h.tempResult}</td>
                    <td>
                      <span
                        className={`demo-badge ${h.status === 'Selesai' ? 'demo-status-ok' : 'demo-status-fail'}`}
                      >
                        {h.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
