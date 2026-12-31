import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

declare global {
  interface Window {
    __dapurataMusicManaged?: boolean;
    __dapurataCancelBootAudio?: () => void;
  }
}

const STORAGE_KEY = 'dapurata-music-muted';
const TARGET_VOLUME = 0.2;
const FADE_MS = 2000;
const AUDIO_ELEMENT_ID = 'dapurata-bgm';

function readSavedMuted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSavedMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore restricted storage contexts
  }
}

function getSharedAudioElement(): HTMLAudioElement | null {
  return document.getElementById(AUDIO_ELEMENT_ID) as HTMLAudioElement | null;
}

interface UnifiedAudioContextValue {
  /** True when user intends sound/music on (synced to both music & 3D SFX). */
  soundEnabled: boolean;
  /** True when background music is actively playing right now. */
  isPlaying: boolean;
  toggleSound: () => void;
}

const UnifiedAudioContext = createContext<UnifiedAudioContextValue>({
  soundEnabled: true,
  isPlaying: false,
  toggleSound: () => {},
});

export function useUnifiedAudio(): UnifiedAudioContextValue {
  return useContext(UnifiedAudioContext);
}

/**
 * Preserves the exact single <audio id="dapurata-bgm"> element and playback behavior
 * while unifying background music and 3D SFX controls into one header speaker button.
 */
export function UnifiedAudioProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeRafRef = useRef<number>(0);
  const wantsMusicRef = useRef<boolean>(true);
  const resumeOnVisibleRef = useRef<boolean>(false);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => !readSavedMuted());
  const [isPlaying, setIsPlaying] = useState(false);

  const stopFade = useCallback(() => {
    if (fadeRafRef.current) {
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = 0;
    }
  }, []);

  const fadeVolumeTo = useCallback(
    (audio: HTMLAudioElement, target: number, durationMs: number) => {
      stopFade();
      const startVol = Math.max(0, Math.min(1, audio.volume));
      const startTime = performance.now();

      const step = (now: number) => {
        const progress = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - Math.pow(1 - progress, 2);
        try {
          audio.volume = startVol + (target - startVol) * eased;
        } catch {
          // ignore read-only volume (e.g. iOS Safari)
        }
        if (progress < 1 && !audio.paused && wantsMusicRef.current) {
          fadeRafRef.current = requestAnimationFrame(step);
        } else {
          fadeRafRef.current = 0;
        }
      };

      fadeRafRef.current = requestAnimationFrame(step);
    },
    [stopFade],
  );

  const startPlayback = useCallback(
    async (withFadeFromZero: boolean): Promise<boolean> => {
      const audio = audioRef.current;
      if (!audio || !wantsMusicRef.current || document.hidden) return false;

      if (withFadeFromZero) {
        try {
          audio.volume = 0;
        } catch {
          // ignore read-only volume
        }
      }

      try {
        await audio.play();
        setIsPlaying(true);
        if (withFadeFromZero) {
          fadeVolumeTo(audio, TARGET_VOLUME, FADE_MS);
        } else {
          try {
            if (audio.volume < TARGET_VOLUME - 0.01) {
              fadeVolumeTo(
                audio,
                TARGET_VOLUME,
                Math.max(400, FADE_MS * (1 - audio.volume / TARGET_VOLUME)),
              );
            }
          } catch {
            // ignore
          }
        }
        return true;
      } catch {
        setIsPlaying(false);
        return false;
      }
    },
    [fadeVolumeTo],
  );

  useEffect(() => {
    const savedMuted = readSavedMuted();
    wantsMusicRef.current = !savedMuted;
    setSoundEnabled(!savedMuted);

    let audio = getSharedAudioElement();
    if (!audio) {
      audio = document.createElement('audio');
      audio.id = AUDIO_ELEMENT_ID;
      audio.src = '/musik-dapurata.mp3';
      audio.loop = true;
      audio.preload = 'auto';
      document.body.appendChild(audio);
    }
    audioRef.current = audio;

    window.__dapurataMusicManaged = true;
    window.__dapurataCancelBootAudio?.();

    const clearLoaderHint = () => {
      document.getElementById('dapurata-loader')?.classList.remove('is-audio-blocked');
    };

    const onPlay = () => {
      clearLoaderHint();
      setIsPlaying(true);
    };
    const onPause = () => setIsPlaying(false);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);

    let cleanupGesture = () => {};

    const attachGestureFallback = () => {
      const onFirstGesture = (ev: Event) => {
        if (
          ev.target instanceof Element &&
          (ev.target.closest('.speaker-btn') || ev.target.closest('.music-btn'))
        ) {
          return;
        }
        if (!wantsMusicRef.current || document.hidden) {
          cleanupGesture();
          return;
        }
        void startPlayback(audio!.currentTime < 0.1).then((ok) => {
          if (ok) cleanupGesture();
        });
      };

      const events: ReadonlyArray<keyof WindowEventMap> = [
        'pointerdown',
        'click',
        'touchstart',
        'keydown',
      ];
      events.forEach((evt) => window.addEventListener(evt, onFirstGesture, { passive: true }));

      cleanupGesture = () => {
        events.forEach((evt) => window.removeEventListener(evt, onFirstGesture));
      };
    };

    if (savedMuted) {
      audio.pause();
      setIsPlaying(false);
    } else if (!audio.paused) {
      clearLoaderHint();
      setIsPlaying(true);
      try {
        if (audio.volume < TARGET_VOLUME - 0.01) {
          fadeVolumeTo(
            audio,
            TARGET_VOLUME,
            Math.max(400, FADE_MS * (1 - audio.volume / TARGET_VOLUME)),
          );
        }
      } catch {
        // ignore read-only volume
      }
    } else {
      void startPlayback(audio.currentTime < 0.1).then((ok) => {
        if (!ok && wantsMusicRef.current) {
          attachGestureFallback();
        }
      });
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        resumeOnVisibleRef.current = !audio!.paused && wantsMusicRef.current;
        stopFade();
        audio!.pause();
      } else if (resumeOnVisibleRef.current && wantsMusicRef.current) {
        resumeOnVisibleRef.current = false;
        void startPlayback(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopFade();
      cleanupGesture();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      audio!.removeEventListener('play', onPlay);
      audio!.removeEventListener('pause', onPause);
    };
  }, [fadeVolumeTo, startPlayback, stopFade]);

  const toggleSound = useCallback(() => {
    const audio = audioRef.current;
    window.__dapurataCancelBootAudio?.();

    const nextEnabled = !wantsMusicRef.current;
    wantsMusicRef.current = nextEnabled;
    setSoundEnabled(nextEnabled);
    writeSavedMuted(!nextEnabled);

    if (!audio) return;

    if (!nextEnabled) {
      resumeOnVisibleRef.current = false;
      stopFade();
      audio.pause();
      setIsPlaying(false);
    } else {
      const fromStart = audio.currentTime < 0.1;
      void startPlayback(fromStart);
    }
  }, [startPlayback, stopFade]);

  return (
    <UnifiedAudioContext.Provider value={{ soundEnabled, isPlaying, toggleSound }}>
      {children}
    </UnifiedAudioContext.Provider>
  );
}

/**
 * Single 44x44px speaker icon button used in both Beranda and Demo headers.
 */
export function SpeakerButton({ variant = 'hero' }: { variant?: 'hero' | 'demo' }) {
  const { soundEnabled, toggleSound } = useUnifiedAudio();
  return (
    <button
      type="button"
      className={`speaker-btn speaker-btn-${variant}`}
      aria-pressed={soundEnabled}
      aria-label={soundEnabled ? 'Matikan musik dan suara' : 'Nyalakan musik dan suara'}
      title={soundEnabled ? 'Suara aktif' : 'Suara mati'}
      onClick={toggleSound}
    >
      {soundEnabled ? (
        <Volume2 size={20} aria-hidden="true" />
      ) : (
        <VolumeX size={20} aria-hidden="true" />
      )}
    </button>
  );
}
