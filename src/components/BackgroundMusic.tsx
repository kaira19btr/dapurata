import { useEffect, useRef, useState } from 'react';
import { Music, VolumeX } from 'lucide-react';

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

/**
 * Controls the single persistent <audio id="dapurata-bgm"> element defined in index.html
 * so music starts immediately during loading and never restarts across 3D steps, scroll, or Demo navigation.
 */
export default function BackgroundMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const fadeRafRef = useRef<number>(0);
  const wantsMusicRef = useRef<boolean>(true);
  const resumeOnVisibleRef = useRef<boolean>(false);

  const [isPlaying, setIsPlaying] = useState(false);

  const stopFade = () => {
    if (fadeRafRef.current) {
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = 0;
    }
  };

  const fadeVolumeTo = (audio: HTMLAudioElement, target: number, durationMs: number) => {
    stopFade();
    const startVol = Math.max(0, Math.min(1, audio.volume));
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 2);
      try {
        audio.volume = startVol + (target - startVol) * eased;
      } catch {
        // Ignore read-only volume (e.g. iOS Safari)
      }
      if (progress < 1 && !audio.paused && wantsMusicRef.current) {
        fadeRafRef.current = requestAnimationFrame(step);
      } else {
        fadeRafRef.current = 0;
      }
    };

    fadeRafRef.current = requestAnimationFrame(step);
  };

  const startPlayback = async (withFadeFromZero: boolean): Promise<boolean> => {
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
  };

  useEffect(() => {
    const savedMuted = readSavedMuted();
    wantsMusicRef.current = !savedMuted;

    // Adopt the single <audio id="dapurata-bgm"> created in index.html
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

    // Take over smoothly from the inline loading script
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
        if (btnRef.current && ev.target instanceof Node && btnRef.current.contains(ev.target)) {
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
      // Already started playing during the loading screen — keep playing seamlessly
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
    // Mount once for lifetime of App
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggle = () => {
    const audio = audioRef.current;
    if (!audio) return;

    window.__dapurataCancelBootAudio?.();

    if (isPlaying) {
      wantsMusicRef.current = false;
      resumeOnVisibleRef.current = false;
      writeSavedMuted(true);
      stopFade();
      audio.pause();
      setIsPlaying(false);
    } else {
      wantsMusicRef.current = true;
      writeSavedMuted(false);
      const fromStart = audio.currentTime < 0.1;
      void startPlayback(fromStart);
    }
  };

  return (
    <button
      ref={btnRef}
      type="button"
      className="music-btn"
      aria-pressed={isPlaying}
      onClick={handleToggle}
    >
      {isPlaying ? (
        <VolumeX size={18} aria-hidden="true" />
      ) : (
        <Music size={18} aria-hidden="true" />
      )}
      <span>{isPlaying ? 'Matikan musik' : 'Putar musik'}</span>
    </button>
  );
}
