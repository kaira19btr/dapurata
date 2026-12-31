import { useState } from 'react';
import { Mail, MessageCircle } from 'lucide-react';

type ContactTopic = 'pengurus' | 'dapur' | 'umum';

const TOPICS: ReadonlyArray<{ id: ContactTopic; label: string; message: string }> = [
  {
    id: 'pengurus',
    label: 'Pengurus masjid atau panitia',
    message:
      'Halo tim Dapurata, saya pengurus masjid atau panitia acara. Saya ingin bertanya mengenai alur prototipe Dapurata untuk pesanan rombongan.',
  },
  {
    id: 'dapur',
    label: 'Pemilik dapur rumahan',
    message:
      'Halo tim Dapurata, saya pemilik dapur rumahan. Saya ingin mengenal lebih lanjut skema kerja sama dan standar uji mutu Dapurata.',
  },
  {
    id: 'umum',
    label: 'Pertanyaan umum',
    message:
      'Halo tim Dapurata, saya ingin mengajukan pertanyaan umum mengenai prototipe Dapurata.',
  },
];

export default function ContactSection() {
  const [topic, setTopic] = useState<ContactTopic>('pengurus');
  const active = TOPICS.find((t) => t.id === topic) ?? TOPICS[0];
  const waHref = `https://wa.me/62[NOMOR]?text=${encodeURIComponent(active.message)}`;

  return (
    <section id="kontak">
      <div className="kontak-wrap">
        <div className="kontak-copy">
          <h2>Hubungi Dapurata</h2>
          <p>
            Pilih topik di samping untuk menyiapkan pesan awal WhatsApp secara otomatis, atau
            kirim email ke tim.
          </p>
          <p className="kontak-proto">Dapurata masih prototipe dan belum menerima pesanan.</p>
        </div>

        <div className="kontak-card">
          <fieldset className="kontak-fieldset">
            <legend className="kontak-legend">Saya menghubungi sebagai</legend>
            <div className="kontak-topics">
              {TOPICS.map((item) => (
                <label key={item.id} className="kontak-topic">
                  <input
                    type="radio"
                    name="kontak-topik"
                    value={item.id}
                    checked={topic === item.id}
                    onChange={() => setTopic(item.id)}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <p className="kontak-preview">
            <strong>Pesan awal:</strong> {active.message}
          </p>

          <div className="kontak-links">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="kontak-btn kontak-btn-wa"
            >
              <MessageCircle size={18} aria-hidden="true" />
              <span>WhatsApp (+62[NOMOR])</span>
            </a>
            <a href="mailto:[EMAIL TIM]" className="kontak-btn kontak-btn-mail">
              <Mail size={18} aria-hidden="true" />
              <span>[EMAIL TIM]</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
