import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ChevronDown, Menu, X } from 'lucide-react';
import DemoPage from './demo/DemoPage';
import { createInitialDemoState, DemoState, Role, ROLE_LIST } from './demo/model';
import {
  buildFoodThermometer,
  buildNasiKotak,
  createFoodAssets,
  FoodAssets,
} from './scene/nasiKotak';
import { StorySoundEngine } from './scene/sound';
import {
  SpeakerButton,
  UnifiedAudioProvider,
  useUnifiedAudio,
} from './components/UnifiedAudio';
import {
  SparkleLayer,
  TransitionProvider,
  usePageTransition,
} from './components/TransitionSystem';
import { RoleIcon } from './components/RoleIcon';
import ContactSection from './components/ContactSection';

const NAV_SECTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'mutu', label: 'Cek mutu' },
  { id: 'jejak', label: 'Jejak kotak' },
  { id: 'rapor', label: 'Rapor Dapur' },
  { id: 'hitung', label: 'Hitung pesanan' },
  { id: 'kontak', label: 'Kontak' },
];

declare global {
  interface Window {
    __dapurataReady?: () => void;
  }
}

type Jenis = 'buka' | 'rutin' | 'acara';

const S: ReadonlyArray<readonly [string, string]> = [
  [
    'Buka kotaknya',
    'Satu kotak mudah dimasak. Untuk 180 kotak, satu dapur rumahan tidak sanggup sendirian.',
  ],
  [
    'Bagi ke tiga dapur',
    'Nasi, ayam kecap, tahu, tempe, dan tumis buncis. Setiap kotak memakai menu dan takaran yang sama.',
  ],
  [
    'Cek suhu ayamnya',
    'Pesanan dibagi menurut kapasitas dan rapor. Dapur Ani 68 porsi, Dapur Budi 62, dan Dapur Citra 50.',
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

// Reusable math helpers outside render loop
const _projVec = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _startLook = new THREE.Vector3();
const _colBrown = new THREE.Color(0x8a5a2b);
const _colRed = new THREE.Color(0xb3261e);
const _colAni = new THREE.Color(0x007e5d);
const _colBudi = new THREE.Color(0xf8c828);
const _anchorsStep34: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
  new THREE.Vector3(-1.68, 0.84, -0.58),
  new THREE.Vector3(1.68, 0.84, -0.58),
  new THREE.Vector3(0.0, 0.14, 2.02),
];
const _anchorsStep5: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
  new THREE.Vector3(-1.34, 1.24, 0.10),
  new THREE.Vector3(1.34, 1.06, 0.10),
  new THREE.Vector3(0.0, 0.68, -1.86),
];

function easeOutCubic(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - k, 3);
}

function easeInOutCubic(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function shortestAngleDiff(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

interface MiniBoxItem {
  group: THREE.Group;
  lidPivot: THREE.Group;
  lidMat: THREE.MeshPhysicalMaterial;
  kitchen: 'ani' | 'budi' | 'citra';
  isReplacement: boolean;
  isInspected: boolean;
  baseColor: THREE.Color;
  delay: number;
  arcH: number;
  // Target layouts per step
  step3Pos: THREE.Vector3;
  step3RotY: number;
  step3Scale: number;
  step5Pos: THREE.Vector3;
  step5RotY: number;
  step5Scale: number;
  // Snapshot captured when a new step starts (supports rapid clicks & backwards jumps)
  snapPos: THREE.Vector3;
  snapRotY: number;
  snapScale: number;
  snapLidAngle: number;
  snapColor: THREE.Color;
  snapVisible: boolean;
}

const ANI_COLOR_HEX = 0x007e5d;
const BUDI_COLOR_HEX = 0xf8c828;
const CITRA_COLOR_HEX = 0x8a5a2b;
const LID_OPEN_ANGLE = -Math.PI * 0.64;

function LandingPage({
  onOpenDemo,
  onGoHome,
  onSceneReady,
}: {
  onOpenDemo: (role?: Role) => void;
  onGoHome: () => void;
  onSceneReady: () => void;
}) {
  const { soundEnabled } = useUnifiedAudio();
  const [langkah, setLangkah] = useState(0);
  const [webglReady, setWebglReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const [activeNav, setActiveNav] = useState<string>('mutu');
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const demoDropRef = useRef<HTMLDivElement | null>(null);

  const [jenis, setJenis] = useState<Jenis>('rutin');
  const [porsi, setPorsi] = useState(180);

  const layarRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const stepRef = useRef(0);
  const soundRef = useRef<StorySoundEngine | null>(null);
  const reducedMotionRef = useRef(false);
  const sceneGoToStepRef = useRef<(n: number) => void>(() => {});
  const setStepRef = useRef<(n: number) => void>(() => {});
  const onSceneReadyRef = useRef(onSceneReady);
  onSceneReadyRef.current = onSceneReady;

  useEffect(() => {
    const engine = new StorySoundEngine();
    soundRef.current = engine;
    engine.setMuted(!soundEnabled);
    reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    return () => {
      engine.dispose();
      soundRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    soundRef.current?.setMuted(!soundEnabled);
  }, [soundEnabled]);

  // Track visible landing section for #F8C828 active nav underline
  useEffect(() => {
    const els = NAV_SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (els.length === 0) return;

    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveNav(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.35, 0.6] },
    );
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  // Close desktop dropdown & mobile drawer on outside click / Escape
  useEffect(() => {
    if (!demoMenuOpen && !mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDemoMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    const onOutside = (e: MouseEvent) => {
      if (
        demoMenuOpen &&
        demoDropRef.current &&
        e.target instanceof Node &&
        !demoDropRef.current.contains(e.target)
      ) {
        setDemoMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onOutside);
    };
  }, [demoMenuOpen, mobileMenuOpen]);

  const setStep = (n: number) => {
    const prev = stepRef.current;
    const next = ((Math.round(n) % S.length) + S.length) % S.length;
    stepRef.current = next;
    setLangkah(next);
    soundRef.current?.playStepTransition(prev, next, reducedMotionRef.current);
    sceneGoToStepRef.current(next);
  };
  setStepRef.current = setStep;

  useEffect(() => {
    const kotak = layarRef.current;
    const canvasHost = canvasHostRef.current;
    if (!kotak || !canvasHost) return;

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
    let readyTimer = 0;

    const notifyReady = () => {
      if (disposed || readyTimer) return;
      // Let React flush the updated scene state before fading out the inline loader
      readyTimer = window.setTimeout(() => {
        if (!disposed) onSceneReadyRef.current();
      }, 0);
    };

    const extraGeos: THREE.BufferGeometry[] = [];
    const extraMats: THREE.Material[] = [];

    try {
      const T = THREE;
      const diam = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
      const isPhone =
        window.matchMedia('(max-width: 860px)').matches ||
        window.matchMedia('(pointer: coarse)').matches;

      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const R = new T.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer = R;
      R.outputColorSpace = T.SRGBColorSpace;
      R.toneMapping = T.ACESFilmicToneMapping;
      R.toneMappingExposure = 1.08;
      R.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isPhone ? 1.5 : 2),
      );
      R.shadowMap.enabled = !isSoftwareGl;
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
      const cam = new T.PerspectiveCamera(28, 1, 0.1, 50);
      const dunia = new T.Group();
      sc.add(dunia);

      // Warm studio reflection box for glossy soy glaze, oil sheen, and stainless thermometer probe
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

      // Warm key light from the upper left with wide shadow bounds for all 3 kitchen clusters
      const keyLight = new T.DirectionalLight('#FFF1D4', 2.55);
      keyLight.position.set(-4.6, 7.2, 4.4);
      keyLight.castShadow = !isSoftwareGl;
      keyLight.shadow.mapSize.set(isPhone ? 1024 : 2048, isPhone ? 1024 : 2048);
      Object.assign(keyLight.shadow.camera, {
        left: -4.8,
        right: 4.8,
        top: 4.8,
        bottom: -4.8,
        near: 1,
        far: 22,
      });
      keyLight.shadow.radius = 7;
      keyLight.shadow.normalBias = 0.025;
      keyLight.shadow.bias = -0.0005;
      sc.add(keyLight);

      // Soft warm/cool fill light
      const fillLight = new T.HemisphereLight('#FFF8EC', '#274538', 0.94);
      sc.add(fillLight);

      // Subtle rim light to pop glossy ayam kecap, rice peaks, and box edges
      const rimLight = new T.DirectionalLight('#FFE4B5', 0.95);
      rimLight.position.set(4.4, 4.0, -4.6);
      sc.add(rimLight);

      // Soft ground shadow catcher blended over the Golden Midnight stage
      const groundGeo = new T.PlaneGeometry(32, 32);
      const groundMat = new T.ShadowMaterial({ color: 0x0d1b15, opacity: 0.24 });
      extraGeos.push(groundGeo);
      extraMats.push(groundMat);
      const lantai = new T.Mesh(groundGeo, groundMat);
      lantai.rotation.x = -Math.PI / 2;
      lantai.receiveShadow = true;
      dunia.add(lantai);

      // Shared procedural food & box assets
      const maxAniso = R.capabilities.getMaxAnisotropy();
      foodAssets = createFoodAssets(maxAniso);

      // --- Hero cream nasi kotak (Steps 1 & 2) ---
      const heroBox = buildNasiKotak(foodAssets, 0, 'high');
      const heroLidPivot = heroBox.userData.lidPivot as THREE.Group;
      dunia.add(heroBox);

      // --- 18 main small boxes + 5 replacement boxes (Steps 3, 4, 5) ---
      const miniBoxes: MiniBoxItem[] = [];
      const addMini = (
        kitchen: 'ani' | 'budi' | 'citra',
        colorHex: number,
        isReplacement: boolean,
        isInspected: boolean,
        delay: number,
        arcH: number,
        step3Pos: [number, number, number],
        step3RotY: number,
        step3Scale: number,
        step5Pos: [number, number, number],
        step5RotY: number,
        step5Scale: number,
      ) => {
        const g = buildNasiKotak(
          foodAssets!,
          miniBoxes.length % 3,
          isInspected ? 'high' : 'low',
          {
            lidColor: colorHex,
            includeFood: isInspected,
            includeLabel: false,
          },
        );
        g.visible = false;
        g.scale.setScalar(0.01);
        dunia.add(g);

        const item: MiniBoxItem = {
          group: g,
          lidPivot: g.userData.lidPivot as THREE.Group,
          lidMat: g.userData.lidMaterial as THREE.MeshPhysicalMaterial,
          kitchen,
          isReplacement,
          isInspected,
          baseColor: new T.Color(colorHex),
          delay,
          arcH,
          step3Pos: new T.Vector3(...step3Pos),
          step3RotY,
          step3Scale,
          step5Pos: new T.Vector3(...step5Pos),
          step5RotY,
          step5Scale,
          snapPos: new T.Vector3(0, 0, 0),
          snapRotY: 0,
          snapScale: 0.01,
          snapLidAngle: 0,
          snapColor: new T.Color(colorHex),
          snapVisible: false,
        };
        miniBoxes.push(item);
        return item;
      };

      const S3 = 0.40;
      const S5_OK = 0.42;
      const S5_HELD = 0.25;
      const STACK_H = 0.228;
      const STACK_H5 = 0.238;

      // Dapur Ani (7 green initial + 3 green replacements in step 5) — back-left
      const aniS3: Array<[[number, number, number], number]> = [
        [[-2.18, 0, -0.98], 0.04],
        [[-1.18, 0, -0.98], -0.05],
        [[-2.18, 0, -0.18], -0.03],
        [[-1.18, 0, -0.18], 0.06],
        [[-2.18, STACK_H, -0.98], -0.06],
        [[-1.18, STACK_H, -0.98], 0.05],
        [[-2.18, STACK_H, -0.18], 0.04],
      ];
      aniS3.forEach(([p, r], idx) => {
        const s5x = p[0] + 0.34;
        const s5z = p[2] + 0.84;
        const s5y = p[1] > 0 ? STACK_H5 : 0;
        addMini(
          'ani',
          ANI_COLOR_HEX,
          false,
          false,
          0.18 + idx * 0.055,
          0.95 + (idx % 3) * 0.18,
          p,
          r,
          S3,
          [s5x, s5y, s5z],
          r,
          S5_OK,
        );
      });
      // Ani 3 replacement boxes (land smoothly in step 5)
      const aniReplTargets: Array<[[number, number, number], number]> = [
        [[-0.84, STACK_H5, 0.66], -0.05],
        [[-1.84, STACK_H5 * 2, 0.26], 0.06],
        [[-0.84, STACK_H5 * 2, 0.26], -0.04],
      ];
      aniReplTargets.forEach(([p, r], idx) => {
        addMini(
          'ani',
          ANI_COLOR_HEX,
          true,
          false,
          0.16 + idx * 0.14,
          1.45 + idx * 0.16,
          [p[0], 3.1, p[2]],
          r,
          0.01,
          p,
          r,
          S5_OK,
        );
      });

      // Dapur Budi (6 yellow initial + 2 yellow replacements in step 5) — back-right
      const budiS3: Array<[[number, number, number], number]> = [
        [[1.18, 0, -0.98], -0.04],
        [[2.18, 0, -0.98], 0.05],
        [[1.18, 0, -0.18], 0.03],
        [[2.18, 0, -0.18], -0.05],
        [[1.18, STACK_H, -0.98], 0.06],
        [[2.18, STACK_H, -0.98], -0.04],
      ];
      budiS3.forEach(([p, r], idx) => {
        const s5x = p[0] - 0.34;
        const s5z = p[2] + 0.84;
        const s5y = p[1] > 0 ? STACK_H5 : 0;
        addMini(
          'budi',
          BUDI_COLOR_HEX,
          false,
          false,
          0.22 + idx * 0.055,
          0.95 + (idx % 3) * 0.18,
          p,
          r,
          S3,
          [s5x, s5y, s5z],
          r,
          S5_OK,
        );
      });
      // Budi 2 replacement boxes (land smoothly in step 5)
      const budiReplTargets: Array<[[number, number, number], number]> = [
        [[0.84, STACK_H5, 0.66], 0.05],
        [[1.84, STACK_H5, 0.66], -0.06],
      ];
      budiReplTargets.forEach(([p, r], idx) => {
        addMini(
          'budi',
          BUDI_COLOR_HEX,
          true,
          false,
          0.28 + idx * 0.14,
          1.4 + idx * 0.16,
          [p[0], 3.1, p[2]],
          r,
          0.01,
          p,
          r,
          S5_OK,
        );
      });

      // Dapur Citra (5 brown initial -> turn red #B3261E in step 4 -> smaller & behind in step 5)
      const citraS3: Array<[[number, number, number], number]> = [
        [[-1.02, 0, 0.82], 0.05],
        [[0.0, 0, 0.82], -0.03],
        [[1.02, 0, 0.82], -0.05],
        [[-0.52, 0, 1.56], 0.04],
        [[0.52, 0, 1.56], -0.06], // index 4 = inspected close-up box with full food!
      ];
      const citraS5: Array<[number, number, number]> = [
        [-0.64, 0, -1.78],
        [0.0, 0, -1.78],
        [0.64, 0, -1.78],
        [-0.32, 0, -1.30],
        [0.32, 0, -1.30],
      ];
      let inspectedBox: MiniBoxItem | null = null;
      citraS3.forEach(([p, r], idx) => {
        const isInsp = idx === 4;
        const item = addMini(
          'citra',
          CITRA_COLOR_HEX,
          false,
          isInsp,
          0.26 + idx * 0.06,
          1.0 + (idx % 3) * 0.16,
          p,
          r,
          S3,
          citraS5[idx],
          r * 0.5,
          S5_HELD,
        );
        if (isInsp) inspectedBox = item;
      });

      // Digital probe thermometer attached to the inspected Citra box (tip enters drumstick)
      const thermometer = buildFoodThermometer(foodAssets);
      thermometer.visible = false;
      const thermoSeatedPos = new T.Vector3(0.32, 0.25, -0.45);
      thermometer.position.set(0.32, 2.0, -0.45);
      thermometer.rotation.set(0.16, -0.22, -0.14);
      if (inspectedBox) {
        (inspectedBox as MiniBoxItem).group.add(thermometer);
      }

      // Soft wispy steam sprites rising from hot food in Step 2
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

      // Camera target presets (fitted cleanly to container aspect ratio for 1280px and 360px)
      let cw = 1;
      let ch = 1;
      let asp = 1;
      const lookHeroClosed = new T.Vector3(0, 0.28, 0.02);
      const lookHeroOpen = new T.Vector3(0, 0.78, -0.25);
      const lookGroups = new T.Vector3(0, 0.22, 0.24);
      const lookStep5 = new T.Vector3(0, 0.32, -0.30);
      const lookCitraClose = new T.Vector3(0.08, 0.76, 1.62);

      const getDist = (kind: 'closed' | 'open' | 'groups' | 'step5' | 'citra') => {
        const t = Math.tan((cam.fov * Math.PI) / 360);
        if (kind === 'closed') return Math.max(1.56 / (t * asp), 1.24 / t);
        if (kind === 'open') return Math.max(1.68 / (t * asp), 1.98 / t);
        if (kind === 'groups') return Math.max(2.96 / (t * asp), 2.12 / t);
        if (kind === 'step5') return Math.max(2.74 / (t * asp), 2.02 / t);
        // Step 4 thermometer close-up showing drumstick + 62°C LCD cleanly
        return Math.max(1.22 / (t * asp), 1.22 / t);
      };

      const camLook = lookHeroClosed.clone();
      let camDist = 4.6;
      let camPitch = 0.64;

      // User drag state (always lets user rotate the scene!)
      let yaw = -0.34;
      let vy = 0;
      let userDragging = false;
      let userRotatedThisStep = false;
      let dragPitchOffset = 0;
      let tarikX: number | null = null;
      let tarikY: number | null = null;
      let dragDist = 0;

      // Unified timeline state (driven solely by goToStep(n))
      let currentStep = stepRef.current;
      let stepElapsed = 10; // settled at start
      let snapHeroScale = 1;
      let snapHeroLid = 0;
      let snapHeroPosY = 0;
      let snapHeroVisible = true;
      let snapYaw = yaw;
      let snapPitch = camPitch;
      let snapDist = camDist;
      let snapThermoProgress = 0;
      let snapSteamGain = 0;
      let snapCitraRedMix = 0;

      // Live tracked states so any rapid/backward click blends smoothly from here
      let liveHeroScale = 1;
      let liveHeroLid = 0;
      let liveHeroPosY = 0;
      let liveThermoProgress = 0;
      let liveSteamGain = 0;
      let liveCitraRedMix = 0;
      let liveLabelAlpha = 0;
      let citraTurnedRed = false;

      const updateLabelsDOM = (alpha: number, step: number, showCitraRed: boolean) => {
        const anchors = step === 4 ? _anchorsStep5 : _anchorsStep34;

        const active = step >= 2 && alpha > 0.02;
        const boxes: Array<{
          el: HTMLDivElement;
          x: number;
          y: number;
          w: number;
          h: number;
        }> = [];

        dunia.updateMatrixWorld();
        for (let i = 0; i < 3; i++) {
          const el = labelRefs.current[i];
          if (!el) continue;
          if (!active) {
            el.style.opacity = '0';
            continue;
          }

          const isCitra = i === 2;
          const isRed = isCitra && (step === 4 || (step === 3 && showCitraRed));
          el.className = isRed ? 'lab gagal' : 'lab';

          const sub =
            step === 3 && isCitra && !showCitraRed
              ? '50 porsi'
              : (LABEL_STATUS[step]?.[i] ?? '');
          const key = `${step}:${i}:${sub}`;
          if (el.dataset.key !== key) {
            el.dataset.key = key;
            const bold = document.createElement('b');
            bold.textContent = sub;
            el.replaceChildren(document.createTextNode(KITCHEN_NAMES[i]), bold);
          }

          _projVec.copy(anchors[i]).applyMatrix4(dunia.matrixWorld).project(cam);
          const sx = (_projVec.x * 0.5 + 0.5) * cw;
          const sy = (-_projVec.y * 0.5 + 0.5) * ch;
          const lw = el.offsetWidth || 120;
          const lh = el.offsetHeight || 42;
          const pad = 8;
          const x = Math.max(pad, Math.min(cw - lw - pad, sx - lw * 0.5));
          const y = Math.max(pad, Math.min(ch - lh - pad, sy - lh * 0.5));

          boxes.push({ el, x, y, w: lw, h: lh });
        }

        // Prevent pairwise label overlaps (especially on 360px phones)
        for (let pass = 0; pass < 3; pass++) {
          for (let a = 0; a < boxes.length; a++) {
            for (let b = a + 1; b < boxes.length; b++) {
              const A = boxes[a];
              const B = boxes[b];
              const overlapX = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x) + 6;
              const overlapY = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y) + 6;
              if (overlapX > 0 && overlapY > 0) {
                if (A.y <= B.y) {
                  A.y = Math.max(8, A.y - overlapY * 0.5);
                  B.y = Math.min(ch - B.h - 8, B.y + overlapY * 0.5);
                } else {
                  B.y = Math.max(8, B.y - overlapY * 0.5);
                  A.y = Math.min(ch - A.h - 8, A.y + overlapY * 0.5);
                }
              }
            }
          }
        }

        for (const bx of boxes) {
          bx.el.style.transform = `translate3d(${bx.x.toFixed(1)}px,${bx.y.toFixed(1)}px,0)`;
          bx.el.style.opacity = alpha.toFixed(3);
        }
      };

      const applyFinalInstant = (step: number) => {
        stepElapsed = 10;
        userRotatedThisStep = false;
        dragPitchOffset = 0;
        vy = 0;

        if (step === 0) {
          heroBox.visible = true;
          heroBox.scale.setScalar(1);
          heroBox.position.set(0, 0, 0);
          heroLidPivot.rotation.x = 0;
          liveHeroScale = 1;
          liveHeroLid = 0;
          liveHeroPosY = 0;
          liveSteamGain = 0;
          liveThermoProgress = 0;
          liveCitraRedMix = 0;
          citraTurnedRed = false;
          thermometer.visible = false;
          for (const mb of miniBoxes) {
            mb.group.visible = false;
            mb.lidPivot.rotation.x = 0;
            mb.lidMat.color.copy(mb.baseColor);
          }
          yaw = -0.34;
          camPitch = 0.64;
          camLook.copy(lookHeroClosed);
          camDist = getDist('closed');
          liveLabelAlpha = 0;
        } else if (step === 1) {
          heroBox.visible = true;
          heroBox.scale.setScalar(1);
          heroBox.position.set(0, 0, 0);
          heroLidPivot.rotation.x = LID_OPEN_ANGLE;
          liveHeroScale = 1;
          liveHeroLid = LID_OPEN_ANGLE;
          liveHeroPosY = 0;
          liveSteamGain = 1;
          liveThermoProgress = 0;
          liveCitraRedMix = 0;
          citraTurnedRed = false;
          thermometer.visible = false;
          for (const mb of miniBoxes) {
            mb.group.visible = false;
            mb.lidPivot.rotation.x = 0;
            mb.lidMat.color.copy(mb.baseColor);
          }
          yaw = -0.18;
          camPitch = 0.68;
          camLook.copy(lookHeroOpen);
          camDist = getDist('open');
          liveLabelAlpha = 0;
        } else if (step === 2) {
          heroBox.visible = false;
          heroLidPivot.rotation.x = 0;
          liveHeroScale = 0.01;
          liveHeroLid = 0;
          liveSteamGain = 0;
          liveThermoProgress = 0;
          liveCitraRedMix = 0;
          citraTurnedRed = false;
          thermometer.visible = false;
          for (const mb of miniBoxes) {
            mb.lidPivot.rotation.x = 0;
            if (mb.isReplacement) {
              mb.group.visible = false;
              mb.group.scale.setScalar(0.01);
            } else {
              mb.group.visible = true;
              mb.group.position.copy(mb.step3Pos);
              mb.group.rotation.y = mb.step3RotY;
              mb.group.scale.setScalar(mb.step3Scale);
              mb.lidMat.color.copy(mb.baseColor);
            }
          }
          yaw = 0;
          camPitch = 0.72;
          camLook.copy(lookGroups);
          camDist = getDist('groups');
          liveLabelAlpha = 1;
        } else if (step === 3) {
          heroBox.visible = false;
          liveHeroScale = 0.01;
          liveSteamGain = 0;
          liveThermoProgress = 0;
          liveCitraRedMix = 1;
          citraTurnedRed = true;
          thermometer.visible = false;
          for (const mb of miniBoxes) {
            mb.lidPivot.rotation.x = 0;
            if (mb.isReplacement) {
              mb.group.visible = false;
              mb.group.scale.setScalar(0.01);
            } else {
              mb.group.visible = true;
              mb.group.position.copy(mb.step3Pos);
              mb.group.rotation.y = mb.step3RotY;
              mb.group.scale.setScalar(mb.step3Scale);
              mb.lidMat.color.copy(mb.kitchen === 'citra' ? _colRed : mb.baseColor);
            }
          }
          yaw = 0;
          camPitch = 0.72;
          camLook.copy(lookGroups);
          camDist = getDist('groups');
          liveLabelAlpha = 1;
        } else {
          heroBox.visible = false;
          liveHeroScale = 0.01;
          liveSteamGain = 0;
          liveThermoProgress = 0;
          liveCitraRedMix = 1;
          citraTurnedRed = true;
          thermometer.visible = false;
          for (const mb of miniBoxes) {
            mb.lidPivot.rotation.x = 0;
            mb.group.visible = true;
            mb.group.position.copy(mb.step5Pos);
            mb.group.rotation.y = mb.step5RotY;
            mb.group.scale.setScalar(mb.step5Scale);
            mb.lidMat.color.copy(mb.kitchen === 'citra' ? _colRed : mb.baseColor);
          }
          yaw = 0;
          camPitch = 0.68;
          camLook.copy(lookStep5);
          camDist = getDist('step5');
          liveLabelAlpha = 1;
        }

        dunia.rotation.y = yaw;
        cam.position
          .set(0, Math.sin(camPitch), Math.cos(camPitch))
          .multiplyScalar(camDist)
          .add(camLook);
        cam.lookAt(camLook);
        updateLabelsDOM(liveLabelAlpha, step, citraTurnedRed);
      };

      const captureSnapshots = () => {
        snapHeroScale = liveHeroScale;
        snapHeroLid = liveHeroLid;
        snapHeroPosY = liveHeroPosY;
        snapHeroVisible = heroBox.visible;
        snapYaw = yaw;
        snapPitch = camPitch;
        snapDist = camDist;
        _startLook.copy(camLook);
        snapThermoProgress = liveThermoProgress;
        snapSteamGain = liveSteamGain;
        snapCitraRedMix = liveCitraRedMix;

        for (const mb of miniBoxes) {
          mb.snapVisible = mb.group.visible;
          mb.snapPos.copy(mb.group.position);
          mb.snapRotY = mb.group.rotation.y;
          mb.snapScale = mb.group.scale.x;
          mb.snapLidAngle = mb.lidPivot.rotation.x;
          mb.snapColor.copy(mb.lidMat.color);
        }
      };

      const goToStep = (next: number) => {
        currentStep = next;
        if (diam) {
          applyFinalInstant(next);
          renderFrame(performance.now());
          return;
        }
        captureSnapshots();
        stepElapsed = 0;
        userRotatedThisStep = false;
        dragPitchOffset = 0;
        vy = 0;
        if (next === 3) {
          citraTurnedRed = false;
        }
      };
      sceneGoToStepRef.current = goToStep;

      function fitCamera() {
        if (!kotak) return;
        const w = kotak.clientWidth;
        const h = kotak.clientHeight;
        if (w <= 0 || h <= 0) return;
        cw = w;
        ch = h;
        asp = w / h;
        R.setSize(w, h, false);
        cam.aspect = asp;
        cam.updateProjectionMatrix();
        if (stepElapsed > 5 || diam) {
          applyFinalInstant(currentStep);
        }
      }

      // Pointer handlers: drag rotates freely; short click/tap advances step (same as yellow button)
      const onPointerDown = (e: PointerEvent) => {
        tarikX = e.clientX;
        tarikY = e.clientY;
        dragDist = 0;
        userDragging = true;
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
          if (dragDist >= 6) userRotatedThisStep = true;
          vy = dx * 0.008;
          yaw += vy;
          dragPitchOffset = Math.max(-0.26, Math.min(0.46, dragPitchOffset + dy * 0.005));
          tarikX = e.clientX;
          tarikY = e.clientY;
        }
      };
      const onPointerUp = () => {
        if (tarikX != null && dragDist < 8) {
          setStepRef.current((stepRef.current + 1) % S.length);
        }
        userDragging = false;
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

        if (!diam) {
          stepElapsed += dt;
          if (!userDragging) {
            vy *= 0.92;
            yaw += vy;
          }
        }

        const t = stepElapsed;

        // ---- STEP 0 (Step 1): One closed cream meal box slowly turning ----
        if (currentStep === 0 && !diam) {
          const e = easeOutCubic(t / 1.1);
          liveHeroScale = lerp(snapHeroScale, 1, e);
          liveHeroLid = lerp(snapHeroLid, 0, easeOutCubic(t / 0.55));
          liveHeroPosY = lerp(snapHeroPosY, 0, e);
          heroBox.visible = true;
          heroBox.scale.setScalar(Math.max(0.001, liveHeroScale));
          heroBox.position.set(0, liveHeroPosY, 0);
          heroLidPivot.rotation.x = liveHeroLid;

          for (const mb of miniBoxes) {
            if (mb.snapVisible && e < 0.99) {
              mb.group.visible = true;
              mb.group.position.lerpVectors(mb.snapPos, _targetLook.set(0, 0, 0), e);
              mb.group.scale.setScalar(Math.max(0.001, lerp(mb.snapScale, 0.01, e)));
              mb.lidPivot.rotation.x = lerp(mb.snapLidAngle, 0, e);
            } else {
              mb.group.visible = false;
            }
          }

          thermometer.visible = false;
          liveThermoProgress = 0;
          liveSteamGain = lerp(snapSteamGain, 0, clamp01(t / 0.4));
          liveCitraRedMix = 0;
          citraTurnedRed = false;
          liveLabelAlpha = 0;

          if (!userDragging) yaw += dt * 0.14;
          camPitch = lerp(snapPitch, 0.64, e) + dragPitchOffset;
          camDist = lerp(snapDist, getDist('closed'), e);
          camLook.lerpVectors(_startLook, lookHeroClosed, e);
        }

        // ---- STEP 1 (Step 2): Turn to front, lid swings open, camera moves closer to food ----
        if (currentStep === 1 && !diam) {
          const e = easeInOutCubic(t / 1.25);
          const eLid = easeOutBack(clamp01((t - 0.12) / 0.95));
          liveHeroScale = lerp(snapHeroScale, 1, e);
          liveHeroLid = lerp(snapHeroLid, LID_OPEN_ANGLE, eLid);
          liveHeroPosY = Math.sin(clamp01(t / 1.0) * Math.PI) * 0.05;

          heroBox.visible = true;
          heroBox.scale.setScalar(Math.max(0.001, liveHeroScale));
          heroBox.position.set(0, liveHeroPosY, 0);
          heroLidPivot.rotation.x = liveHeroLid;

          for (const mb of miniBoxes) {
            if (mb.snapVisible && e < 0.99) {
              mb.group.visible = true;
              mb.group.position.lerpVectors(mb.snapPos, _targetLook.set(0, 0, 0), e);
              mb.group.scale.setScalar(Math.max(0.001, lerp(mb.snapScale, 0.01, e)));
              mb.lidPivot.rotation.x = lerp(mb.snapLidAngle, 0, e);
            } else {
              mb.group.visible = false;
            }
          }

          thermometer.visible = false;
          liveThermoProgress = 0;
          liveSteamGain = lerp(snapSteamGain, 1, clamp01((t - 0.35) / 0.8));
          liveCitraRedMix = 0;
          citraTurnedRed = false;
          liveLabelAlpha = 0;

          if (!userRotatedThisStep) {
            yaw = snapYaw + shortestAngleDiff(snapYaw, -0.18) * e;
          }
          camPitch = lerp(snapPitch, 0.68, e) + dragPitchOffset;
          camDist = lerp(snapDist, getDist('open'), e);
          camLook.lerpVectors(_startLook, lookHeroOpen, e);
        }

        // ---- STEP 2 (Step 3): Lid closes, camera backs out, 18 colored boxes fly into 3 groups ----
        if (currentStep === 2 && !diam) {
          const eCam = easeInOutCubic(t / 1.35);
          const eClose = easeOutCubic(t / 0.38);
          liveHeroLid = lerp(snapHeroLid, 0, eClose);
          heroLidPivot.rotation.x = liveHeroLid;

          const heroShrink = easeInOutCubic(clamp01((t - 0.16) / 0.48));
          liveHeroScale = lerp(snapHeroScale, 0.01, heroShrink);
          heroBox.visible = snapHeroVisible && heroShrink < 0.98;
          heroBox.scale.setScalar(Math.max(0.001, liveHeroScale));

          for (const mb of miniBoxes) {
            mb.lidMat.color.lerpColors(mb.snapColor, mb.baseColor, clamp01(t / 0.65));
            mb.lidPivot.rotation.x = lerp(mb.snapLidAngle, 0, clamp01(t / 0.45));

            if (mb.isReplacement) {
              if (mb.snapVisible && t < 0.65) {
                const ru = easeOutCubic(t / 0.65);
                mb.group.visible = true;
                mb.group.scale.setScalar(Math.max(0.001, lerp(mb.snapScale, 0.01, ru)));
              } else {
                mb.group.visible = false;
              }
              continue;
            }

            const u = clamp01((t - mb.delay) / 0.95);
            if (u <= 0 && !mb.snapVisible) {
              mb.group.visible = false;
              continue;
            }
            const eu = easeOutCubic(u);
            mb.group.visible = true;
            const startP = mb.snapVisible ? mb.snapPos : _targetLook.set(0, 0.1, 0);
            mb.group.position.lerpVectors(startP, mb.step3Pos, eu);
            if (!mb.snapVisible) {
              mb.group.position.y += Math.sin(u * Math.PI) * mb.arcH;
            }
            mb.group.rotation.y = lerp(mb.snapRotY, mb.step3RotY, eu);
            const startS = mb.snapVisible ? mb.snapScale : 0.16;
            mb.group.scale.setScalar(Math.max(0.001, lerp(startS, mb.step3Scale, eu)));
          }

          thermometer.visible = false;
          liveThermoProgress = 0;
          liveSteamGain = lerp(snapSteamGain, 0, clamp01(t / 0.3));
          liveCitraRedMix = lerp(snapCitraRedMix, 0, clamp01(t / 0.6));
          citraTurnedRed = false;
          liveLabelAlpha = easeOutCubic(clamp01((t - 0.85) / 0.55));

          if (!userRotatedThisStep) {
            yaw = snapYaw + shortestAngleDiff(snapYaw, 0) * eCam;
          }
          camPitch = lerp(snapPitch, 0.72, eCam) + dragPitchOffset;
          camDist = lerp(snapDist, getDist('groups'), eCam);
          camLook.lerpVectors(_startLook, lookGroups, eCam);
        }

        // ---- STEP 3 (Step 4): Zoom to Citra box, open lid, thermometer 62°C, pull back & turn red ----
        if (currentStep === 3 && !diam) {
          // Hide hero and replacements cleanly if jumping directly from Step 1, 2, or 5
          const hideT = clamp01(t / 0.45);
          liveHeroScale = lerp(snapHeroScale, 0.01, hideT);
          heroBox.visible = snapHeroVisible && hideT < 0.98;
          heroBox.scale.setScalar(Math.max(0.001, liveHeroScale));
          liveSteamGain = lerp(snapSteamGain, 0, clamp01(t / 0.25));

          // Timeline phases (total ~3.9s, silky & unmistakable):
          // 0.00 -> 0.85s: move camera onto Citra box 4 + lift/open lid
          // 0.68 -> 1.28s: thermometer enters chicken drumstick reading 62°C
          // 1.28 -> 2.45s: hold dramatic close-up clearly showing 62°C
          // 2.45 -> 2.95s: thermometer retracts, lid closes, box settles back
          // 2.80 -> 3.85s: camera pulls back & ALL 5 Citra lids turn red #B3261E
          const inPhase = easeInOutCubic(clamp01(t / 0.85));
          const thermoIn = easeOutCubic(clamp01((t - 0.68) / 0.55));
          const thermoOut = easeInOutCubic(clamp01((t - 2.45) / 0.42));
          const thermoProg = thermoIn * (1 - thermoOut);
          liveThermoProgress = thermoProg;

          const closeOut = easeInOutCubic(clamp01((t - 2.52) / 0.55));
          const pullback = easeInOutCubic(clamp01((t - 2.80) / 1.0));
          const redMix = easeInOutCubic(clamp01((t - 2.95) / 0.8));
          liveCitraRedMix = redMix;
          citraTurnedRed = t >= 2.95;

          const boxLift = inPhase * (1 - closeOut);
          const lidOpenU = easeOutBack(clamp01((t - 0.25) / 0.6)) * (1 - closeOut);

          for (const mb of miniBoxes) {
            if (mb.isReplacement) {
              if (mb.snapVisible && hideT < 0.98) {
                mb.group.visible = true;
                mb.group.scale.setScalar(Math.max(0.001, lerp(mb.snapScale, 0.01, hideT)));
              } else {
                mb.group.visible = false;
              }
              continue;
            }

            mb.group.visible = true;
            const settle = easeOutCubic(clamp01(t / 0.55));
            const baseStart = mb.snapVisible ? mb.snapPos : _targetLook.set(0, 0.1, 0);
            mb.group.position.lerpVectors(baseStart, mb.step3Pos, settle);
            mb.group.rotation.y = lerp(
              mb.snapVisible ? mb.snapRotY : 0,
              mb.step3RotY,
              settle,
            );
            mb.group.scale.setScalar(
              Math.max(0.001, lerp(mb.snapVisible ? mb.snapScale : 0.2, mb.step3Scale, settle)),
            );

            if (mb.kitchen === 'citra') {
              mb.lidMat.color.lerpColors(_colBrown, _colRed, redMix);
            } else {
              mb.lidMat.color.copy(mb.kitchen === 'ani' ? _colAni : _colBudi);
            }

            if (mb.isInspected) {
              // Lift & enlarge inspected Citra box toward camera for crisp food + thermometer shot
              const liftedX = lerp(mb.group.position.x, 0.0, boxLift);
              const liftedY = lerp(mb.group.position.y, 0.26, boxLift);
              const liftedZ = lerp(mb.group.position.z, 1.88, boxLift);
              mb.group.position.set(liftedX, liftedY, liftedZ);
              mb.group.rotation.y = lerp(mb.group.rotation.y, -0.18, boxLift);
              mb.group.scale.setScalar(lerp(mb.group.scale.x, 0.64, boxLift));
              mb.lidPivot.rotation.x = LID_OPEN_ANGLE * lidOpenU;
            } else {
              mb.lidPivot.rotation.x = 0;
            }
          }

          if (thermoProg > 0.01) {
            thermometer.visible = true;
            thermometer.position.set(
              thermoSeatedPos.x,
              lerp(2.15, thermoSeatedPos.y, thermoProg),
              thermoSeatedPos.z,
            );
            const tScale = lerp(0.75, 1.0, thermoProg);
            thermometer.scale.setScalar(tScale);
          } else {
            thermometer.visible = false;
          }

          // Camera choreographed zoom-in -> hold -> pullback
          if (!userRotatedThisStep) {
            const targetYaw = lerp(0, -0.04, inPhase * (1 - pullback));
            yaw = snapYaw + shortestAngleDiff(snapYaw, targetYaw) * Math.max(inPhase, pullback);
          }

          const distClose = getDist('citra');
          const distWide = getDist('groups');
          if (t < 2.8) {
            camPitch = lerp(snapPitch, 0.42, inPhase) + dragPitchOffset;
            camDist = lerp(snapDist, distClose, inPhase);
            camLook.lerpVectors(_startLook, lookCitraClose, inPhase);
          } else {
            camPitch = lerp(0.42, 0.72, pullback) + dragPitchOffset;
            camDist = lerp(distClose, distWide, pullback);
            camLook.lerpVectors(lookCitraClose, lookGroups, pullback);
          }

          liveLabelAlpha = easeOutCubic(clamp01((t - 3.25) / 0.55));
        }

        // ---- STEP 4 (Step 5): 3 new green land at Ani, 2 yellow at Budi, red Citra shrinks behind ----
        if (currentStep === 4 && !diam) {
          const e = easeInOutCubic(t / 1.15);
          const hideT = clamp01(t / 0.45);
          liveHeroScale = lerp(snapHeroScale, 0.01, hideT);
          heroBox.visible = snapHeroVisible && hideT < 0.98;
          heroBox.scale.setScalar(Math.max(0.001, liveHeroScale));
          liveSteamGain = lerp(snapSteamGain, 0, clamp01(t / 0.25));
          thermometer.visible = false;
          liveThermoProgress = 0;
          liveCitraRedMix = 1;
          citraTurnedRed = true;

          for (const mb of miniBoxes) {
            mb.lidPivot.rotation.x = lerp(mb.snapLidAngle, 0, clamp01(t / 0.4));
            if (mb.kitchen === 'citra') {
              mb.lidMat.color.lerpColors(mb.snapColor, _colRed, clamp01(t / 0.45));
            } else {
              mb.lidMat.color.copy(mb.baseColor);
            }

            if (mb.isReplacement) {
              const u = clamp01((t - mb.delay) / 0.9);
              if (u <= 0) {
                mb.group.visible = mb.snapVisible;
                continue;
              }
              const eu = easeOutBounceLike(u);
              mb.group.visible = true;
              const dropX = mb.snapVisible ? mb.snapPos.x : mb.step5Pos.x;
              const dropY = mb.snapVisible ? mb.snapPos.y : mb.step5Pos.y + 2.4;
              const dropZ = mb.snapVisible ? mb.snapPos.z : mb.step5Pos.z - 0.35;
              mb.group.position.set(
                lerp(dropX, mb.step5Pos.x, eu),
                lerp(dropY, mb.step5Pos.y, eu),
                lerp(dropZ, mb.step5Pos.z, eu),
              );
              mb.group.rotation.y = mb.step5RotY;
              mb.group.scale.setScalar(
                Math.max(0.001, lerp(mb.snapVisible ? mb.snapScale : 0.28, mb.step5Scale, clamp01(u * 1.4))),
              );
              continue;
            }

            mb.group.visible = true;
            const startP = mb.snapVisible ? mb.snapPos : mb.step3Pos;
            const startS = mb.snapVisible ? mb.snapScale : mb.step3Scale;
            mb.group.position.lerpVectors(startP, mb.step5Pos, e);
            mb.group.rotation.y = lerp(mb.snapRotY, mb.step5RotY, e);
            mb.group.scale.setScalar(Math.max(0.001, lerp(startS, mb.step5Scale, e)));
          }

          if (!userRotatedThisStep) {
            yaw = snapYaw + shortestAngleDiff(snapYaw, 0) * e;
          }
          camPitch = lerp(snapPitch, 0.68, e) + dragPitchOffset;
          camDist = lerp(snapDist, getDist('step5'), e);
          camLook.lerpVectors(_startLook, lookStep5, e);
          liveLabelAlpha = easeOutCubic(clamp01((t - 0.65) / 0.5));
        }

        // Gentle wispy steam in Step 2 (only while open)
        if (!diam) {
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
            const alpha = Math.sin(age * Math.PI) * 0.24 * liveSteamGain;
            (p.sprite.material as THREE.SpriteMaterial).opacity = alpha;
          }
        }

        dunia.rotation.y = yaw;
        cam.position
          .set(0, Math.sin(camPitch), Math.cos(camPitch))
          .multiplyScalar(camDist)
          .add(camLook);
        cam.lookAt(camLook);

        updateLabelsDOM(liveLabelAlpha, currentStep, citraTurnedRed);
        R.render(sc, cam);
      }

      function easeOutBounceLike(x: number): number {
        const k = clamp01(x);
        if (k < 0.72) {
          return easeInOutCubic(k / 0.72);
        }
        // Subtle crisp landing settle
        const u = (k - 0.72) / 0.28;
        return 1 - Math.sin(u * Math.PI) * 0.045 * (1 - u);
      }

      const putar = (t: number) => {
        if (disposed || !jalan) return;
        renderFrame(t);
        rafId = requestAnimationFrame(putar);
      };

      fitCamera();
      applyFinalInstant(stepRef.current);

      if (!isSoftwareGl) {
        R.compile(sc, cam);
      }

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

      canvasHost.appendChild(R.domElement);
      renderFrame(performance.now());
      setWebglReady(true);
      notifyReady();
      rafId = requestAnimationFrame(putar);
    } catch (e) {
      console.error(e);
      if (!disposed) {
        setWebglReady(false);
        setWebglFailed(true);
        notifyReady();
      }
    }

    return () => {
      disposed = true;
      window.clearTimeout(readyTimer);
      cancelAnimationFrame(rafId);
      sceneGoToStepRef.current = () => {};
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
            <button type="button" className="brand-btn" onClick={onGoHome}>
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
              <span>Dapurata</span>
            </button>
          </b>
          <nav className="nav-links" aria-label="Navigasi utama">
            {NAV_SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className={activeNav === s.id ? 'nav-link is-active' : 'nav-link'}
                onClick={() => setActiveNav(s.id)}
              >
                {s.label}
              </a>
            ))}
          </nav>

          <div className="header-actions">
            <SpeakerButton variant="hero" />

            <div className="demo-drop" ref={demoDropRef}>
              <button
                type="button"
                className="demo-cta"
                aria-expanded={demoMenuOpen}
                aria-haspopup="menu"
                onClick={() => setDemoMenuOpen((o) => !o)}
              >
                <span>Demo aplikasi</span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>

              {demoMenuOpen && (
                <div className="demo-drop-panel" role="menu" aria-label="Pilih peran demo">
                  {ROLE_LIST.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      role="menuitem"
                      className="demo-drop-item"
                      data-no-sparkle="true"
                      onClick={() => {
                        setDemoMenuOpen(false);
                        onOpenDemo(r.id);
                      }}
                    >
                      <span className="demo-drop-icon">
                        <RoleIcon role={r.id} size={18} />
                      </span>
                      <span className="demo-drop-text">
                        <strong>{r.label}</strong>
                        <span>{r.desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              className="mobile-menu-btn"
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu'}
              onClick={() => setMobileMenuOpen((o) => !o)}
            >
              {mobileMenuOpen ? (
                <X size={22} aria-hidden="true" />
              ) : (
                <Menu size={22} aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="mobile-drawer" role="dialog" aria-modal="true" aria-label="Menu Dapurata">
            <div className="mobile-drawer-head">
              <strong>Menu</strong>
              <button
                type="button"
                className="mobile-drawer-close"
                aria-label="Tutup menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X size={22} aria-hidden="true" />
              </button>
            </div>
            <div className="mobile-drawer-section">
              <span className="mobile-drawer-label">Bagian halaman</span>
              <nav className="mobile-drawer-links">
                {NAV_SECTIONS.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className={activeNav === s.id ? 'is-active' : undefined}
                    onClick={() => {
                      setActiveNav(s.id);
                      setMobileMenuOpen(false);
                    }}
                  >
                    {s.label}
                  </a>
                ))}
              </nav>
            </div>
            <div className="mobile-drawer-section">
              <span className="mobile-drawer-label">Demo aplikasi</span>
              <div className="mobile-drawer-roles">
                {ROLE_LIST.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="demo-drop-item"
                    data-no-sparkle="true"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenDemo(r.id);
                    }}
                  >
                    <span className="demo-drop-icon">
                      <RoleIcon role={r.id} size={18} />
                    </span>
                    <span className="demo-drop-text">
                      <strong>{r.label}</strong>
                      <span>{r.desc}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        <section id="cerita">
          <h1>Satu pesanan besar, banyak dapur warga</h1>
          <div
            id="layar"
            ref={layarRef}
            role="img"
            aria-label="Kotak makan tiga dimensi Dapurata"
          >
            <div ref={canvasHostRef} style={{ position: 'absolute', inset: 0 }} />
            {!webglReady && (
              <div id="tunggu">
                <svg width="140" height="96" viewBox="0 0 140 96" aria-hidden="true">
                  <rect x="14" y="34" width="112" height="44" rx="8" fill="#F2E8D2" />
                  <rect x="10" y="20" width="120" height="22" rx="6" fill="#007E5D" />
                  <rect x="54" y="20" width="32" height="28" rx="3" fill="#F8C828" />
                </svg>
                <span id="muat">
                  {webglFailed
                    ? 'Tampilan 3D tidak didukung di perangkat ini. Ceritanya tetap bisa dibaca di bawah.'
                    : 'Menyiapkan kotak makan'}
                </span>
              </div>
            )}
            {KITCHEN_NAMES.map((name, i) => (
              <div
                key={name}
                ref={(el) => {
                  labelRefs.current[i] = el;
                }}
                className="lab"
                data-n={name}
                style={{ opacity: 0 }}
              />
            ))}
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
                onClick={() => setStep((stepRef.current + 1) % S.length)}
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
                    onClick={() => setStep(i)}
                  >
                    <i />
                  </button>
                ))}
              </div>
            </div>
            <div className="hero-meta-row">
              <p className="kecil">Satu kotak mewakili sekitar 10 porsi.</p>
            </div>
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
        <p style={{ marginTop: 28 }}>Dapur bersertifikat halal kami dahulukan.</p>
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
            <div className="batas">Makan sebelum 18.45</div>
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
                <dd>16.45</dd>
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
              <b>93</b>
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
      <ContactSection />
      <footer>
        <strong>Dapurata</strong>
        <span>Kota Yogyakarta dan Sleman</span>
        <p className="footer-note">
          Prototipe lomba. Nama dapur, angka, dan harga adalah simulasi.
        </p>
      </footer>
    </>
  );
}

function AppShell() {
  const { runTransition } = usePageTransition();
  const [isDemo, setIsDemo] = useState(() => window.location.hash === '#demo');
  const [demoState, setDemoState] = useState<DemoState>(createInitialDemoState);
  const readySentRef = useRef(false);

  const signalReady = () => {
    if (readySentRef.current) return;
    readySentRef.current = true;
    window.__dapurataReady?.();
  };

  useEffect(() => {
    const onHashChange = () => {
      setIsDemo(window.location.hash === '#demo');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!isDemo) return;
    const timer = window.setTimeout(() => {
      signalReady();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isDemo]);

  const openDemo = (role: Role = 'takmir') => {
    runTransition(role, 900, () => {
      window.location.hash = '#demo';
      setDemoState((prev) => ({ ...prev, role }));
      setIsDemo(true);
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const backToHome = () => {
    if (!isDemo) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    runTransition('beranda', 900, () => {
      history.replaceState(null, '', window.location.pathname + window.location.search);
      setIsDemo(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const resetDemo = () => {
    setDemoState(createInitialDemoState());
  };

  return (
    <>
      {isDemo ? (
        <DemoPage
          state={demoState}
          setState={setDemoState}
          onReset={resetDemo}
          onBackToHome={backToHome}
        />
      ) : (
        <LandingPage
          onOpenDemo={openDemo}
          onGoHome={backToHome}
          onSceneReady={signalReady}
        />
      )}
      <SparkleLayer />
    </>
  );
}

export default function App() {
  return (
    <UnifiedAudioProvider>
      <TransitionProvider>
        <AppShell />
      </TransitionProvider>
    </UnifiedAudioProvider>
  );
}
