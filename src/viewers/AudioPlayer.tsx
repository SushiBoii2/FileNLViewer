import { useEffect, useRef, useState } from 'react';
import type { PreviewTab } from '../types';
import { getBackend } from '../backend';
import { store } from '../store/store';
import { formatBytes, formatDuration, clamp } from '../utils/format';
import { stemOf } from '../utils/path';
import { Icon } from '../components/Icon';
import { ViewerHeader } from './ViewerHeader';

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const BARS = 88;

export function AudioPlayer({ tab }: { tab: PreviewTab }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visualRef = useRef<HTMLDivElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const rafRef = useRef(0);
  const levelsRef = useRef<number[]>(new Array(BARS).fill(0));
  const sampleRateRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [error, setError] = useState(false);
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);

  const entry = store.findEntry(tab.path);
  const media = getBackend().mediaUrl(tab.path);
  const progress = duration > 0 ? current / duration : 0;

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const middle = height / 2;
    const analyser = analyserRef.current;
    const levels = levelsRef.current;
    if (analyser && playing) {
      const data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);
      for (let i = 0; i < BARS; i += 1) {
        const t = i / BARS;
        const index = Math.floor(Math.pow(t, 1.4) * 0.72 * data.length);
        const value = (data[index] ?? 0) / 255;
        levels[i] = levels[i] * 0.55 + value * 0.45;
      }
    } else if (!analyser) {
      for (let i = 0; i < BARS; i += 1) {
        const idle = Math.abs(Math.sin(i * 0.23 + 1.2)) * 0.09 + 0.02;
        levels[i] = levels[i] * 0.9 + idle * 0.1;
      }
    }

    const gap = 3;
    const barWidth = Math.max(1, (width - gap * (BARS - 1)) / BARS);
    const playX = progress * width;
    const radius = Math.min(barWidth / 2, 2);

    ctx.fillStyle = 'rgba(233,233,237,0.06)';
    ctx.fillRect(0, middle - 0.5, width, 1);

    for (let i = 0; i < BARS; i += 1) {
      const level = clamp(levels[i], 0, 1);
      const barHeight = Math.max(2, level * height * 0.82);
      const x = i * (barWidth + gap);
      const played = x + barWidth / 2 <= playX;
      ctx.fillStyle = played ? 'rgba(233,233,237,0.72)' : 'rgba(233,233,237,0.19)';
      const y = middle - barHeight / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, radius);
      ctx.fill();
    }

    if (playX > 0) {
      ctx.fillStyle = 'rgba(233,233,237,0.55)';
      ctx.fillRect(playX, 0, 1, height);
    }

    if (playing) rafRef.current = requestAnimationFrame(draw);
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.src = media;
    audio.volume = volume;
    audio.muted = muted;
    audio.playbackRate = rate;
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
    setError(false);
    levelsRef.current = new Array(BARS).fill(0);
    audio.load();
    draw();
    return () => {
      audio.pause();
    };
  }, [tab.path, media]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    draw();
    const observer = new ResizeObserver(() => draw());
    if (canvasRef.current?.parentElement) observer.observe(canvasRef.current.parentElement);
    return () => observer.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
      }
      try {
        sourceRef.current?.disconnect();
        analyserRef.current?.disconnect();
        void audioContextRef.current?.close();
      } catch {
        /* already closed */
      }
      audioContextRef.current = null;
      analyserRef.current = null;
      sourceRef.current = null;
    };
  }, []);

  const ensureGraph = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audioContextRef.current) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const context = new Ctor();
      const source = context.createMediaElementSource(audio);
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(analyser);
      analyser.connect(context.destination);
      audioContextRef.current = context;
      sourceRef.current = source;
      analyserRef.current = analyser;
      sampleRateRef.current = context.sampleRate;
      setSampleRate(context.sampleRate);
    }
    if (audioContextRef.current.state === 'suspended') await audioContextRef.current.resume().catch(() => {});
  };

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      await ensureGraph();
      try {
        await audio.play();
      } catch {
        setError(true);
      }
    } else {
      audio.pause();
    }
  };

  const startDraw = () => {
    cancelAnimationFrame(rafRef.current);
    draw();
  };

  const seek = (event: React.PointerEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    const container = visualRef.current;
    if (!audio || !container || !Number.isFinite(audio.duration)) return;
    const rect = container.getBoundingClientRect();
    const fraction = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    audio.currentTime = fraction * audio.duration;
    setCurrent(audio.currentTime);
    draw();
  };

  return (
    <div className="file-view">
      <ViewerHeader tab={tab}>
        <button className="icon-btn" title="Rewind 10 seconds" aria-label="Rewind 10 seconds" onClick={() => {
          const audio = audioRef.current;
          if (audio) audio.currentTime = Math.max(0, audio.currentTime - 10);
        }}>
          <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}>−10</span>
        </button>
        <button className="icon-btn" title="Forward 10 seconds" aria-label="Forward 10 seconds" onClick={() => {
          const audio = audioRef.current;
          if (audio) audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 10);
        }}>
          <span style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}>+10</span>
        </button>
        <span className="divider" />
        <span className="tag">
          <Icon name="audio" size={11} /> Web Audio
        </span>
      </ViewerHeader>

      <div
        className="audio-view"
        tabIndex={0}
        onKeyDown={(event) => {
          const audio = audioRef.current;
          if (!audio) return;
          if (event.key === ' ') {
            event.preventDefault();
            void toggle();
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
          } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            audio.currentTime = Math.max(0, audio.currentTime - 5);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            audio.volume = Math.min(1, audio.volume + 0.05);
          } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            audio.volume = Math.max(0, audio.volume - 0.05);
          } else if (event.key.toLowerCase() === 'm') {
            audio.muted = !audio.muted;
            setMuted(audio.muted);
          }
        }}
      >
        <div className={`audio-art ${playing ? 'playing' : ''}`}>
          <Icon name="audio" size={56} />
        </div>

        <div className="audio-meta">
          <h2>{stemOf(tab.name)}</h2>
          <p>
            {(entry?.extension || 'audio').toUpperCase()} · {formatBytes(entry?.size ?? 0)} · {formatDuration(duration)}
          </p>
        </div>

        <div
          className="waveform"
          ref={visualRef}
          role="slider"
          aria-label="Audio timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(current)}
          tabIndex={0}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setScrubbing(true);
            seek(event);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId) && event.buttons === 1) seek(event);
          }}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
            setScrubbing(false);
          }}
          style={{ cursor: scrubbing ? 'grabbing' : 'pointer' }}
        >
          <canvas ref={canvasRef} />
        </div>

        <div className="audio-controls">
          <div className="audio-controls-row">
            <span className="audio-time">{formatDuration(current)}</span>
            <div
              className={`media-timeline ${scrubbing ? 'scrubbing' : ''}`}
              style={{ flex: 1, ['--progress' as string]: `${progress * 100}%` }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                seek(event);
                setScrubbing(true);
              }}
              onPointerMove={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId) && event.buttons === 1) seek(event);
              }}
              onPointerUp={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                setScrubbing(false);
              }}
            >
              <span className="knob" />
            </div>
            <span className="audio-time right">{formatDuration(duration)}</span>
          </div>

          <div className="audio-controls-row">
            <button className="media-btn play" title={playing ? 'Pause (Space)' : 'Play (Space)'} aria-label={playing ? 'Pause' : 'Play'} onClick={() => void toggle()}>
              <Icon name={playing ? 'pause' : 'play'} size={15} />
            </button>
            <div className="volume-wrap">
              <button
                className="media-btn"
                title={muted ? 'Unmute' : 'Mute'}
                aria-label="Mute"
                onClick={() => {
                  const audio = audioRef.current;
                  if (!audio) return;
                  audio.muted = !audio.muted;
                  setMuted(audio.muted);
                }}
              >
                <Icon name={muted || volume === 0 ? 'volumeX' : 'volume'} size={14} />
              </button>
              <input
                className="volume-slider"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                aria-label="Volume"
                onChange={(event) => {
                  const audio = audioRef.current;
                  if (!audio) return;
                  const value = Number(event.target.value);
                  audio.volume = value;
                  audio.muted = value === 0;
                  setVolume(value);
                  setMuted(value === 0);
                }}
              />
            </div>
            <span className="media-spacer" />
            <select
              className="rate-select"
              value={rate}
              aria-label="Playback speed"
              onChange={(event) => {
                const value = Number(event.target.value);
                setRate(value);
                if (audioRef.current) audioRef.current.playbackRate = value;
              }}
            >
              {RATES.map((value) => (
                <option key={value} value={value}>
                  {value}×
                </option>
              ))}
            </select>
          </div>

          <div className="audio-extra">
            <span>{entry?.extension?.toUpperCase() || 'AUDIO'}</span>
            {sampleRate && <span>{(sampleRate / 1000).toFixed(1)} kHz</span>}
            <span>stereo mix</span>
            <span>{formatBytes(entry?.size ?? 0)}</span>
            <span>tags are not read by this player</span>
          </div>
        </div>

        {error && (
          <div className="media-error">
            <div className="graph-message-card">
              <div className="glyph">
                <Icon name="alert" size={18} />
              </div>
              <h3>This audio file cannot be played</h3>
              <p>The codec may not be supported. FLAC and OGG need a WebView codec; MP3 and WAV always work.</p>
              <div className="graph-message-actions">
                <button className="btn" onClick={() => void store.openExternal(tab.path)}>
                  <Icon name="external" size={13} /> Open with default app
                </button>
                <button className="btn ghost" onClick={() => setError(false)}>
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="editor-status">
        <span>AUDIO</span>
        <span>{formatDuration(duration)}</span>
        <span>{rate}×</span>
        <span>{playing ? 'playing' : 'paused'}</span>
        <span className="spacer" />
        <span>{sampleRate ? `${(sampleRate / 1000).toFixed(1)} kHz` : 'codec native'}</span>
        <span>{formatBytes(entry?.size ?? 0)}</span>
      </div>

      <audio
        ref={audioRef}
        src={media || undefined}
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          startDraw();
        }}
        onPause={() => {
          setPlaying(false);
          cancelAnimationFrame(rafRef.current);
          draw();
        }}
        onTimeUpdate={(event) => {
          setCurrent(event.currentTarget.currentTime);
          if (!event.currentTarget.paused) draw();
        }}
        onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onVolumeChange={(event) => {
          setVolume(event.currentTarget.volume);
          setMuted(event.currentTarget.muted);
        }}
        onError={() => setError(true)}
        onEnded={() => {
          setPlaying(false);
          cancelAnimationFrame(rafRef.current);
          draw();
        }}
      />
    </div>
  );
}
