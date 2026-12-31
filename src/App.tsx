import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import DemoPage from './demo/DemoPage';
import { createInitialDemoState, DemoState } from './demo/model';
import { buildNasiKotak, createFoodAssets, FoodAssets } from './scene/nasiKotak';

type Jenis = 'buka' | 'rutin' | 'acara';

const S: ReadonlyArray<readonly [string, string]> = [
  [
    'Buka tudungnya',
    'Di bawah tudung ini ada 180 porsi untuk satu acara. Terlalu banyak untuk satu dapur rumahan, tetapi pas untuk tiga dapur.',
  ],
  [
    'Bagi ke tiga dapur',
    'Satu pesanan, satu harga, satu penanggung jawab. Pembeli tidak perlu mengurus tiga dapur sendiri.',
  ],
  [
    'Cek suhu ayamnya',
    'Jatah mengikuti kapasitas dan rapor. Dapur Ani memasak 68 porsi, Dapur Budi 62, dan Dapur Citra 50.',
  ],
  [
    'Ganti yang ditahan',
    'Ayam di Dapur Citra baru 62°C, padahal batasnya 70°C. Lima puluh porsi itu ditahan dan tidak ikut diantar.',
  ],
  [
    'Ulangi dari awal',
    'Dapur Ani dan Dapur Budi memasak 25 porsi tambahan. Pembeli tetap menerima 180 porsi.',
  ],
];

const KITCHEN_NAMES = ['Dapur Ani', 'Dapur Budi', 'Dapur Citra'] as const;

const LABEL_STATUS: Record<number, readonly [string, string, string]> = {
  2: ['68 porsi', '62 porsi', '50 porsi'],
  3: ['68 porsi', '62 porsi', 'Ditahan, 62°C'],
  4: ['68 + 25 porsi', '62 + 25 porsi', 'Ditahan'],
};

const J: Record<Jenis, readonly [number, number, string]> = {
  buka: [15000, 100, 'buka puasa'],
  rutin: [15000, 150, 'rutin'],
  acara: [25000, 100, 'acara'],
};

const WARNA = [
  '#007E5D',
  '#F8C828',
  '#8A5A2B',
  '#14211C',
  '#5FA98F',
  '#C99A0A',
  '#B98A5E',
  '#56615B',
  '#003F2F',
];

const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID');

interface KotakItem {
  g: THREE.Group;
  t: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshPhysicalMaterial>;
  dari: THREE.Vector3;
  ke: THREE.Vector3;
  w: THREE.Color;
  s: number;
  ks: number;
  ds: number;
  mulai: number;
  tinggi: number;
}

function LandingPage({ onOpenDemo }: { onOpenDemo: () => void }) {
  const [langkah, setLangkah] = useState(0);
  const [webglReady, setWebglReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const [jenis, setJenis] = useState<Jenis>('rutin');
  const [porsi, setPorsi] = useState(180);

  const layarRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const langkahRef = useRef(0);
  const ubahRef = useRef<() => void>(() => {});

  langkahRef.current = langkah;

  const ke = (n: number) => {
    langkahRef.current = n;
    setLangkah(n);
    ubahRef.current();
  };

  useEffect(() => {
    const kotak = layarRef.current;
    if (!kotak) return;

    let disposed = false;
    let rafId = 0;
    let ro: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let pmrem: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    let foodAssets: FoodAssets | null = null;
    let cleanupPointer = () => {};
    let cleanupContextLost = () => {};

    const extraGeos: THREE.BufferGeometry[] = [];
    const extraMats: THREE.Material[] = [];

    try {
      const T = THREE;
      const diam = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
      const isPhone =
        window.matchMedia('(max-width: 860px)').matches ||
        window.matchMedia('(pointer: coarse)').matches;

      const R = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      renderer = R;
      R.outputColorSpace = T.SRGBColorSpace;
      R.toneMapping = T.ACESFilmicToneMapping;
      R.toneMappingExposure = 1.08;
      R.setPixelRatio(Math.min(window.devicePixelRatio || 1, isPhone ? 1.5 : 2));
      R.shadowMap.enabled = true;
      R.shadowMap.type = T.PCFSoftShadowMap;

      const onContextLost = (e: Event) => {
        e.preventDefault();
        if (!disposed) {
          setWebglReady(false);
          setWebglFailed(true);
        }
      };
      R.domElement.addEventListener('webglcontextlost', onContextLost, false);
      cleanupContextLost = () =>
        R.domElement.removeEventListener('webglcontextlost', onContextLost, false);

      const sc = new T.Scene();
      const cam = new T.PerspectiveCamera(28, 1, 0.1, 40);
      const dunia = new T.Group();
      sc.add(dunia);

      // Warm studio reflection box for glossy soy glaze, oil sheen, and sambal cup
      const st = new T.Scene();
      const stGeos: THREE.BufferGeometry[] = [];
      const stMats: THREE.Material[] = [];
      const addPanel = (
        w: number,
        h: number,
        x: number,
        y: number,
        z: number,
        c: string,
        k: number,
      ) => {
        const g = new T.PlaneGeometry(w, h);
        const mt = new T.MeshBasicMaterial({
          color: new T.Color(c).multiplyScalar(k),
          side: T.DoubleSide,
        });
        stGeos.push(g);
        stMats.push(mt);
        const m = new T.Mesh(g, mt);
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        st.add(m);
      };
      const envDomeGeo = new T.SphereGeometry(20, 20, 12);
      const envDomeMat = new T.MeshBasicMaterial({ color: 0xaab8ae, side: T.BackSide });
      stGeos.push(envDomeGeo);
      stMats.push(envDomeMat);
      st.add(new T.Mesh(envDomeGeo, envDomeMat));
      addPanel(8, 8, -7, 8, 6, '#fff3dc', 5.5);
      addPanel(6, 8, 8, 5, 5, '#ffffff', 2.5);
      addPanel(5, 6, 4, 4, -8, '#ffe3a8', 3.5);
      addPanel(24, 24, 0, -8, 0, '#00563f', 1.1);

      pmrem = new T.PMREMGenerator(R);
      envTarget = pmrem.fromScene(st, 0.03);
      sc.environment = envTarget.texture;
      stGeos.forEach((g) => g.dispose());
      stMats.forEach((m) => m.dispose());
      pmrem.dispose();
      pmrem = null;

      // Warm key light from the upper left
      const keyLight = new T.DirectionalLight('#FFF1D4', 2.55);
      keyLight.position.set(-4.2, 6.2, 3.8);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(isPhone ? 1024 : 2048, isPhone ? 1024 : 2048);
      Object.assign(keyLight.shadow.camera, {
        left: -2.6,
        right: 2.6,
        top: 2.6,
        bottom: -2.6,
        near: 1,
        far: 18,
      });
      keyLight.shadow.radius = 5;
      keyLight.shadow.normalBias = 0.025;
      keyLight.shadow.bias = -0.0005;
      sc.add(keyLight);

      // Soft warm/cool fill light
      const fillLight = new T.HemisphereLight('#FFF8EC', '#274538', 0.92);
      sc.add(fillLight);

      // Subtle rim light to pop glossy ayam kecap, rice peaks, and sambal rim
      const rimLight = new T.DirectionalLight('#FFE4B5', 0.95);
      rimLight.position.set(4.0, 3.6, -4.2);
      sc.add(rimLight);

      // Ground shadow catcher matching green stage
      const groundGeo = new T.PlaneGeometry(24, 24);
      const groundMat = new T.ShadowMaterial({ color: 0x00261b, opacity: 0.42 });
      extraGeos.push(groundGeo);
      extraMats.push(groundMat);
      const lantai = new T.Mesh(groundGeo, groundMat);
      lantai.rotation.x = -Math.PI / 2;
      lantai.receiveShadow = true;
      dunia.add(lantai);

      // Single hero nasi kotak box (variation 0, high detail, starts closed with hinged lid)
      const maxAniso = R.capabilities.getMaxAnisotropy();
      foodAssets = createFoodAssets(maxAniso);
      const heroBox = buildNasiKotak(foodAssets, 0, 'high');
      const lidPivot = heroBox.userData.lidPivot as THREE.Group | undefined;
      dunia.add(heroBox);

      // Soft wispy steam sprites rising from hot rice & ayam kecap (only once lid opens)
      interface SteamPuff {
        sprite: THREE.Sprite;
        baseX: number;
        baseZ: number;
        phase: number;
        speed: number;
        drift: number;
      }
      const steamPuffs: SteamPuff[] = [];
      if (!diam) {
        const anchors = [
          [-0.57, 0.34],
          [-0.48, 0.42],
          [-0.68, 0.30],
          [0.52, -0.38],
          [0.42, -0.32],
          [-0.56, -0.44],
        ];
        for (let i = 0; i < 12; i++) {
          const anchor = anchors[i % anchors.length];
          const sm = new T.SpriteMaterial({
            map: foodAssets.steamTex,
            transparent: true,
            depthWrite: false,
            opacity: 0,
          });
          extraMats.push(sm);
          const sp = new T.Sprite(sm);
          sp.position.set(anchor[0], 0.55, anchor[1]);
          dunia.add(sp);
          steamPuffs.push({
            sprite: sp,
            baseX: anchor[0] + Math.sin(i * 3.7) * 0.08,
            baseZ: anchor[1] + Math.cos(i * 2.9) * 0.08,
            phase: i / 12,
            speed: 0.14 + (i % 3) * 0.03,
            drift: 0.1 + (i % 4) * 0.02,
          });
        }
      }

      // Close-up framing fitted to container aspect ratio
      const lookTarget = new T.Vector3(0, 0.28, 0.02);
      const lookClosed = new T.Vector3(0, 0.28, 0.02);
      const lookOpen = new T.Vector3(0, 0.46, -0.14);
      let baseDist = 4.4;
      let distClosed = 4.4;
      let distOpen = 5.2;
      function fitCamera() {
        if (!kotak) return;
        const w = kotak.clientWidth;
        const h = kotak.clientHeight;
        if (w <= 0 || h <= 0) return;
        const asp = w / h;
        R.setSize(w, h, false);
        cam.aspect = asp;
        cam.updateProjectionMatrix();
        const t = Math.tan((cam.fov * Math.PI) / 360);
        distClosed = Math.max(1.52 / (t * asp), 1.18 / t);
        distOpen = Math.max(1.62 / (t * asp), 1.48 / t);
        baseDist = isOpen ? distOpen : distClosed;
      }

      // Hinged lid opening state & spring animation
      let isOpen = false;
      let lidAngle = 0; // 0 = closed, -Math.PI * 0.64 = open leaning back
      let lidVel = 0;
      const openAngle = -Math.PI * 0.64;

      // Drag to rotate box; short click/tap toggles lid open/close
      let yaw = -0.32;
      let pitch = 0.64;
      let targetPitch = 0.64;
      let vy = 0;
      let tarikX: number | null = null;
      let tarikY: number | null = null;
      let dragDist = 0;

      const toggleLid = () => {
        isOpen = !isOpen;
        targetPitch = isOpen ? 0.86 : 0.64;
        if (diam && lidPivot) {
          lidAngle = isOpen ? openAngle : 0;
          lidVel = 0;
          lidPivot.rotation.x = lidAngle;
          pitch = targetPitch;
          baseDist = isOpen ? distOpen : distClosed;
          lookTarget.copy(isOpen ? lookOpen : lookClosed);
        }
      };

      const onPointerDown = (e: PointerEvent) => {
        tarikX = e.clientX;
        tarikY = e.clientY;
        dragDist = 0;
        try {
          kotak.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      };
      const onPointerMove = (e: PointerEvent) => {
        if (tarikX != null && tarikY != null) {
          const dx = e.clientX - tarikX;
          const dy = e.clientY - tarikY;
          dragDist += Math.hypot(dx, dy);
          vy = dx * 0.008;
          yaw += vy;
          const nextPitch = Math.max(0.38, Math.min(1.32, pitch + dy * 0.006));
          pitch = nextPitch;
          targetPitch = nextPitch;
          tarikX = e.clientX;
          tarikY = e.clientY;
        }
      };
      const onPointerUp = () => {
        if (tarikX != null && dragDist < 8) {
          toggleLid();
        }
        tarikX = null;
        tarikY = null;
      };

      kotak.addEventListener('pointerdown', onPointerDown);
      kotak.addEventListener('pointermove', onPointerMove);
      kotak.addEventListener('pointerup', onPointerUp);
      kotak.addEventListener('pointercancel', onPointerUp);
      cleanupPointer = () => {
        kotak.removeEventListener('pointerdown', onPointerDown);
        kotak.removeEventListener('pointermove', onPointerMove);
        kotak.removeEventListener('pointerup', onPointerUp);
        kotak.removeEventListener('pointercancel', onPointerUp);
      };

      let lama = performance.now();
      let jalan = true;

      function renderFrame(now: number) {
        const dt = Math.min((now - lama) / 1000, 0.05);
        lama = now;
        const damp = diam ? 1 : 1 - Math.exp(-dt * 4.5);

        if (tarikX == null) {
          vy *= 0.92;
          yaw += vy;
          if (!diam) {
            if (isOpen) {
              // Gently settle back toward appetizing front 3/4 view when opening
              const pull = Math.atan2(Math.sin(-0.22 - yaw), Math.cos(-0.22 - yaw));
              if (Math.abs(vy) < 0.001) yaw += pull * dt * 0.35;
            } else {
              yaw += dt * 0.09;
            }
          }
        }
        dunia.rotation.y = yaw;

        // Smooth spring physics for hinged lid opening/closing
        const targetAngle = isOpen ? openAngle : 0;
        if (diam) {
          lidAngle = targetAngle;
          lidVel = 0;
        } else {
          const stiffness = 62;
          const damping = 10.5;
          const accel = (targetAngle - lidAngle) * stiffness - lidVel * damping;
          lidVel += accel * dt;
          lidAngle += lidVel * dt;
          // Prevent lid from clipping below closed surface when shutting
          if (!isOpen && lidAngle > 0.02) {
            lidAngle = 0.02;
            lidVel *= -0.25;
          }
        }
        if (lidPivot) {
          lidPivot.rotation.x = lidAngle;
        }

        const openProgress = Math.max(0, Math.min(1, lidAngle / openAngle));

        // Subtle lift of entire box right as lid breaks open
        heroBox.position.y = diam ? 0 : Math.sin(openProgress * Math.PI) * 0.06;

        // Smoothly glide camera framing between closed and open views
        baseDist += ((isOpen ? distOpen : distClosed) - baseDist) * damp;
        lookTarget.lerp(isOpen ? lookOpen : lookClosed, damp);
        if (tarikX == null) {
          pitch += (targetPitch - pitch) * damp;
        }

        // Animate gentle wispy steam only once the lid opens
        if (!diam) {
          const steamGain = Math.max(0, (openProgress - 0.25) / 0.75);
          const tSec = now * 0.001;
          for (const p of steamPuffs) {
            const age = (tSec * p.speed + p.phase) % 1;
            const y = 0.42 + age * 1.15;
            const sway = Math.sin(tSec * 0.9 + p.phase * 12) * p.drift * age;
            p.sprite.position.set(
              p.baseX + sway,
              y,
              p.baseZ + Math.cos(tSec * 0.7 + p.phase * 9) * 0.05 * age,
            );
            const scale = 0.34 + age * 0.58;
            p.sprite.scale.set(scale, scale * 1.18, 1);
            const alpha = Math.sin(age * Math.PI) * 0.24 * steamGain;
            (p.sprite.material as THREE.SpriteMaterial).opacity = alpha;
          }
        }

        cam.position
          .set(0, Math.sin(pitch), Math.cos(pitch))
          .multiplyScalar(baseDist)
          .add(lookTarget);
        cam.lookAt(lookTarget);
        R.render(sc, cam);
      }

      const putar = (t: number) => {
        if (disposed || !jalan) return;
        renderFrame(t);
        rafId = requestAnimationFrame(putar);
      };

      ubahRef.current = () => {};
      fitCamera();

      ro = new ResizeObserver(() => {
        fitCamera();
        renderFrame(performance.now());
      });
      ro.observe(kotak);

      io = new IntersectionObserver(([e]) => {
        if (disposed) return;
        const j = e.isIntersecting;
        if (j && !jalan) {
          jalan = true;
          lama = performance.now();
          rafId = requestAnimationFrame(putar);
        } else if (!j) {
          jalan = false;
          cancelAnimationFrame(rafId);
        }
      });
      io.observe(kotak);

      kotak.prepend(R.domElement);
      setWebglReady(true);
      rafId = requestAnimationFrame(putar);
    } catch (e) {
      console.error(e);
      if (!disposed) {
        setWebglReady(false);
        setWebglFailed(true);
      }
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ubahRef.current = () => {};
      ro?.disconnect();
      io?.disconnect();
      cleanupPointer();
      cleanupContextLost();
      pmrem?.dispose();
      envTarget?.dispose();
      foodAssets?.dispose();
      extraGeos.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
      if (renderer) {
        renderer.domElement.remove();
        renderer.dispose();
      }
    };
  }, []);

  const [harga, minimal] = J[jenis];
  const jumlahDapur = Math.ceil(porsi / 70);
  const jumlahKotak = Math.round(porsi / 10);
  const rincian: ReadonlyArray<readonly [string, string]> = [
    [`${porsi} porsi x ${rp(harga)}`, rp(porsi * harga)],
    ['Pajak daerah 10%', rp(porsi * harga * 0.1)],
    ['Total', rp(porsi * harga * 1.1)],
    ['Uang muka 50%', rp(porsi * harga * 0.55)],
  ];

  const handleJenisChange = (next: Jenis) => {
    setJenis(next);
    setPorsi((prev) => Math.max(prev, J[next][1]));
  };

  return (
    <>
      <div className="panggung">
        <header className="top">
          <b>
            <svg width="38" height="38" viewBox="0 0 48 48" aria-hidden="true">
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
            Dapurata
          </b>
          <a href="#mutu">Cek mutu</a>
          <a href="#jejak">Jejak kotak</a>
          <a href="#rapor">Rapor Dapur</a>
          <a href="#hitung">Hitung pesanan</a>
          <a
            href="#demo"
            onClick={(e) => {
              e.preventDefault();
              onOpenDemo();
            }}
          >
            Demo aplikasi
          </a>
        </header>
        <section id="cerita">
          <h1>Satu pesanan besar, banyak dapur warga</h1>
          <div
            id="layar"
            ref={layarRef}
            role="img"
            aria-label="Tudung saji tiga dimensi berisi 18 kotak makan"
          >
            {!webglReady && (
              <div id="tunggu">
                <svg width="150" height="110" viewBox="0 0 150 110" aria-hidden="true">
                  <path d="M15 84a60 60 0 0 1 120 0Z" fill="#F8C828" />
                  <circle cx="75" cy="16" r="9" fill="#F8C828" />
                  <rect x="4" y="90" width="142" height="10" rx="5" fill="#fff" />
                </svg>
                <span id="muat">
                  {webglFailed
                    ? 'Tampilan 3D tidak didukung di perangkat ini. Ceritanya tetap bisa dibaca di bawah.'
                    : 'Menyiapkan tudung saji'}
                </span>
              </div>
            )}
            {KITCHEN_NAMES.map((name, i) => {
              const aktif = langkah >= 2;
              const gagal = i === 2 && langkah > 2;
              const sub = LABEL_STATUS[langkah]?.[i];
              return (
                <div
                  key={name}
                  ref={(el) => {
                    labelRefs.current[i] = el;
                  }}
                  className={gagal ? 'lab gagal' : 'lab'}
                  data-n={name}
                  style={{ opacity: 0 }}
                >
                  {sub ? (
                    <>
                      {name}
                      <b>{sub}</b>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="sambung">
            <p id="kisah" aria-live="polite">
              {S[langkah][1]}
            </p>
            <div className="aksi">
              <button
                className="btn"
                id="lanjut"
                type="button"
                onClick={() => ke((langkah + 1) % S.length)}
              >
                {S[langkah][0]}
              </button>
              <div id="titik" aria-label="Langkah cerita">
                {S.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Langkah ${i + 1}`}
                    aria-current={i === langkah}
                    onClick={() => ke(i)}
                  >
                    <i />
                  </button>
                ))}
              </div>
            </div>
            <p className="kecil" style={{ marginTop: 14 }}>
              Satu kotak mewakili sekitar 10 porsi. Nama dapur dan angka adalah data contoh.
            </p>
          </div>
        </section>
      </div>

      <section id="mutu">
        <h2>Makanan yang belum lolos tidak ikut berangkat</h2>
        <p>
          Satu dapur yang lalai bisa merugikan semua dapur. Karena itu setiap batch melewati lima
          pemeriksaan sebelum sampai ke pembeli.
        </p>
        <ol id="gerbang">
          <li>
            <strong>50 porsi</strong>
            <h3>Masuk jaringan</h3>
            <p>Dapur diinspeksi, lalu uji masak 50 porsi dalam 2,5 jam.</p>
          </li>
          <li>
            <strong>11.30</strong>
            <h3>Bahan datang</h3>
            <p>Foto bahan dikirim ke pengawas sebelum mulai masak.</p>
          </li>
          <li>
            <strong>70°C</strong>
            <h3>Suhu inti</h3>
            <p>Tiga potong lauk diukur di bagian paling tebal.</p>
          </li>
          <li>
            <strong>60°C</strong>
            <h3>Sebelum antar</h3>
            <p>Makanan masih panas, takaran sesuai, segel dan QR terpasang.</p>
          </li>
          <li>
            <strong>2 jam</strong>
            <h3>Serah terima</h3>
            <p>Batas makan tertulis di label sejak makanan diterima.</p>
          </li>
        </ol>
        <p className="aturan">Rapor 95 pun tetap ditahan kalau suhunya tidak tercapai.</p>
      </section>

      <section id="jejak">
        <div>
          <div>
            <h2>Penerima tahu siapa yang memasak</h2>
            <p>
              Pindai QR di kotak untuk melihat dapur, jam matang, hasil cek suhu, dan batas waktu
              makan.
            </p>
            <p style={{ marginTop: 28, fontWeight: 600 }}>Dari Rp15.000 per porsi buka puasa</p>
            <div className="uang" style={{ marginTop: 8 }}>
              <span style={{ flex: 83, background: 'var(--daun)', color: '#fff' }}>
                Rp12.500 untuk dapur
              </span>
              <span style={{ flex: 34, background: 'var(--malam)', color: '#fff' }}>
                Rp2.500 antar, cek, layanan
              </span>
            </div>
          </div>
          <div className="kartu">
            <span className="kecil">Contoh kartu batch P014-A</span>
            <h3>Dimasak oleh Dapur Ani</h3>
            <div className="batas">Makan sebelum 18.40</div>
            <dl>
              <div>
                <dt>Menu</dt>
                <dd>Nasi, ayam kecap, tahu, tempe, tumis buncis</dd>
              </div>
              <div>
                <dt>Matang</dt>
                <dd>14.30</dd>
              </div>
              <div>
                <dt>Suhu ayam</dt>
                <dd>78°C, lolos</dd>
              </div>
              <div>
                <dt>Diantar</dt>
                <dd>15.45</dd>
              </div>
              <div>
                <dt>Diterima</dt>
                <dd>16.40</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section id="rapor">
        <div>
          <div>
            <h2>Kerja yang baik membuka pesanan berikutnya</h2>
            <p>
              Setiap pesanan dinilai. Dapur dengan rapor lebih tinggi mendapat jatah lebih besar,
              maksimal 70% dari kapasitasnya supaya masakan tetap terjaga.
            </p>
            <div className="naik">
              <b>94</b>
              <span>
                Contoh rapor Dapur Ani,
                <br />
                naik dari 92 setelah satu pesanan
              </span>
            </div>
          </div>
          <div>
            <div id="nilai">
              <div>
                <span>Kebersihan</span>
                <i style={{ width: '100%' }}>35%</i>
              </div>
              <div>
                <span>Ketepatan waktu</span>
                <i style={{ width: '71.4%' }}>25%</i>
              </div>
              <div>
                <span>Takaran</span>
                <i style={{ width: '57.1%' }}>20%</i>
              </div>
              <div>
                <span>Penilaian pembeli</span>
                <i style={{ width: '57.1%' }}>20%</i>
              </div>
            </div>
            <p style={{ marginTop: 22 }}>
              Dapur baru tidak harus menunggu punya nama. Sebanyak 10% porsi disisihkan untuk
              mereka.
            </p>
          </div>
        </div>
      </section>

      <section id="hitung">
        <h2>Tidak hanya saat Ramadan</h2>
        <p>Hitung perkiraan untuk buka puasa, Jumat Berkah, kajian, atau acara kampus.</p>
        <div>
          <form id="isian" onSubmit={(e) => e.preventDefault()}>
            <fieldset>
              <legend>Jenis pesanan</legend>
              <div className="pilih">
                <label>
                  <input
                    type="radio"
                    name="jenis"
                    id="j-buka"
                    value="buka"
                    checked={jenis === 'buka'}
                    onChange={() => handleJenisChange('buka')}
                  />
                  <span>Buka puasa</span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="jenis"
                    id="j-rutin"
                    value="rutin"
                    checked={jenis === 'rutin'}
                    onChange={() => handleJenisChange('rutin')}
                  />
                  <span>Rutin</span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="jenis"
                    id="j-acara"
                    value="acara"
                    checked={jenis === 'acara'}
                    onChange={() => handleJenisChange('acara')}
                  />
                  <span>Acara</span>
                </label>
              </div>
            </fieldset>
            <div>
              <label htmlFor="porsi">Jumlah porsi</label>
              <output id="angka" htmlFor="porsi">
                {porsi}
              </output>
              <input
                type="range"
                id="porsi"
                min={minimal}
                max={600}
                step={10}
                value={porsi}
                onChange={(e) => setPorsi(Number(e.target.value))}
              />
              <span className="kecil" id="min">
                Minimal {minimal} porsi
              </span>
            </div>
          </form>
          <div id="hasil">
            <b id="dapur">Dikerjakan sekitar {jumlahDapur} dapur rumahan</b>
            <div id="strip" aria-hidden="true">
              {Array.from({ length: jumlahKotak }, (_, i) => (
                <i
                  key={i}
                  style={{ background: WARNA[Math.floor((i * jumlahDapur) / jumlahKotak)] }}
                />
              ))}
            </div>
            <dl id="rinci">
              {rincian.map(([a, b], i) => (
                <div key={a} className={i === 2 ? 'tot' : undefined}>
                  <dt>{a}</dt>
                  <dd>{b}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <p className="kecil" style={{ marginTop: 16 }}>
          Prototipe untuk lomba, belum menerima pesanan. Harga adalah asumsi yang masih diuji.
        </p>
      </section>
      <footer>
        <strong>Dapurata</strong>
        <span>Kota Yogyakarta dan Sleman</span>
      </footer>
    </>
  );
}

export default function App() {
  const [isDemo, setIsDemo] = useState(() => window.location.hash === '#demo');
  const [demoState, setDemoState] = useState<DemoState>(createInitialDemoState);

  useEffect(() => {
    const onHashChange = () => {
      setIsDemo(window.location.hash === '#demo');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const openDemo = () => {
    window.location.hash = '#demo';
    setIsDemo(true);
    window.scrollTo(0, 0);
  };

  const backToHome = () => {
    history.replaceState(null, '', window.location.pathname + window.location.search);
    setIsDemo(false);
    window.scrollTo(0, 0);
  };

  const resetDemo = () => {
    setDemoState(createInitialDemoState());
  };

  if (isDemo) {
    return (
      <DemoPage
        state={demoState}
        setState={setDemoState}
        onReset={resetDemo}
        onBackToHome={backToHome}
      />
    );
  }

  return <LandingPage onOpenDemo={openDemo} />;
}
