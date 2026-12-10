import { useEffect, useRef, useState } from 'react';
import type { PreviewTab } from '../types';
import { getBackend } from '../backend';
import { store } from '../store/store';
import { formatBytes, formatDate, formatDuration } from '../utils/format';
import { Icon } from '../components/Icon';
import { ViewerHeader } from './ViewerHeader';

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function VideoPlayer({ tab }: { tab: PreviewTab }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(true);
  const [scrubbing, setScrubbing] = useState(false);
  const entry = store.findEntry(tab.path);
  const media = getBackend().mediaUrl(tab.path);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reset = () => {
      setPlaying(false);
      setCurrent(0);
      setDuration(0);
      setError(null);
      setWaiting(true);
      setDims(null);
      video.load();
    };
    video.src = media;
    video.volume = volume;
    video.muted = muted;
    video.playbackRate = rate;
    reset();
    return () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [tab.path, media]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onFullscreen = () => setFullscreen(document.fullscreenElement === wrapperRef.current);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, []);

  const toggle = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        await video.play();
      } catch {
        setError('Playback could not start. The format may not be supported.');
      }
    } else {
      video.pause();
    }
  };

  const seek = (event: React.PointerEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    video.currentTime = fraction * video.duration;
    setCurrent(video.currentTime);
  };

  const toggleFullscreen = async () => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await wrapper.requestFullscreen();
    } catch {
      store.notify('Fullscreen is not available in this window.', 'error');
    }
  };

  const progress = duration > 0 ? (current / duration) * 100 : 0;

  return (
    <div className="file-view">
      <ViewerHeader tab={tab}>
        <button
          className={`icon-btn ${muted ? 'is-active' : ''}`}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
          aria-label="Mute"
          onClick={() => {
            const video = videoRef.current;
            if (!video) return;
            video.muted = !video.muted;
            setMuted(video.muted);
          }}
        >
          <Icon name={muted ? 'volumeX' : 'volume'} size={15} />
        </button>
        <button className="icon-btn" title="Fullscreen (F)" aria-label="Fullscreen" onClick={() => void toggleFullscreen()}>
          <Icon name={fullscreen ? 'minimize' : 'maximize'} size={15} />
        </button>
        <span className="divider" />
        <span className="tag">
          <Icon name="video" size={11} /> {media ? 'WebView player' : 'no source'}
        </span>
      </ViewerHeader>

      <div
        className="media-stage"
        ref={wrapperRef}
        tabIndex={0}
        onKeyDown={(event) => {
          const video = videoRef.current;
          if (!video) return;
          if (event.key === ' ') {
            event.preventDefault();
            void toggle();
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            video.currentTime = Math.min(video.duration || 0, video.currentTime + 5);
          } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            video.currentTime = Math.max(0, video.currentTime - 5);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            video.volume = Math.min(1, video.volume + 0.05);
          } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            video.volume = Math.max(0, video.volume - 0.05);
          } else if (event.key.toLowerCase() === 'm') {
            video.muted = !video.muted;
            setMuted(video.muted);
          } else if (event.key.toLowerCase() === 'f') {
            void toggleFullscreen();
          }
        }}
      >
        <div className="video-frame">
          <video
            ref={videoRef}
            src={media || undefined}
            preload="metadata"
            playsInline
            onClick={() => void toggle()}
            onPlay={() => {
              setPlaying(true);
              setError(null);
            }}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
            onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
            onLoadedMetadata={(event) => {
              setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0);
              setDims({ w: event.currentTarget.videoWidth, h: event.currentTarget.videoHeight });
              setWaiting(false);
            }}
            onVolumeChange={(event) => {
              setVolume(event.currentTarget.volume);
              setMuted(event.currentTarget.muted);
            }}
            onWaiting={() => setWaiting(true)}
            onPlaying={() => setWaiting(false)}
            onCanPlay={() => {
              setWaiting(false);
              setError(null);
            }}
            onError={() => {
              setWaiting(false);
              setError('This video cannot be decoded. Try MP4 (H.264) or WebM.');
            }}
            onEnded={() => setPlaying(false)}
          />
        </div>

        {waiting && !error && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
            <span className="spinner" style={{ width: 18, height: 18 }} />
          </div>
        )}

        {error && (
          <div className="media-error">
            <div className="graph-message-card">
              <div className="glyph">
                <Icon name="alert" size={18} />
              </div>
              <h3>Playback failed</h3>
              <p>{error}</p>
              <div className="graph-message-actions">
                <button className="btn" onClick={() => void store.openExternal(tab.path)}>
                  <Icon name="external" size={13} /> Open with default app
                </button>
                <button className="btn ghost" onClick={() => setError(null)}>
                  Try again
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="video-controls">
          <div
            className={`media-timeline ${scrubbing ? 'scrubbing' : ''}`}
            style={{ ['--progress' as string]: `${progress}%` }}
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
            role="slider"
            aria-label="Video timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(current)}
            tabIndex={0}
            onKeyDown={(event) => {
              const video = videoRef.current;
              if (!video) return;
              if (event.key === 'ArrowRight') video.currentTime += 5;
              if (event.key === 'ArrowLeft') video.currentTime -= 5;
            }}
          >
            <span className="knob" />
          </div>
          <div className="media-controls-row">
            <button className="media-btn play" title={playing ? 'Pause (Space)' : 'Play (Space)'} aria-label={playing ? 'Pause' : 'Play'} onClick={() => void toggle()}>
              <Icon name={playing ? 'pause' : 'play'} size={15} />
            </button>
            <span className="media-time">
              <b>{formatDuration(current)}</b> / {formatDuration(duration)}
            </span>
            <div className="volume-wrap">
              <button
                className="media-btn"
                title={muted ? 'Unmute' : 'Mute'}
                aria-label="Mute"
                onClick={() => {
                  const video = videoRef.current;
                  if (!video) return;
                  video.muted = !video.muted;
                  setMuted(video.muted);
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
                  const video = videoRef.current;
                  if (!video) return;
                  const value = Number(event.target.value);
                  video.volume = value;
                  video.muted = value === 0;
                  setVolume(value);
                  setMuted(value === 0);
                }}
              />
            </div>
            <span className="media-spacer" />
            <select
              className="rate-select"
              value={rate}
              title="Playback speed"
              aria-label="Playback speed"
              onChange={(event) => {
                const value = Number(event.target.value);
                setRate(value);
                if (videoRef.current) videoRef.current.playbackRate = value;
              }}
            >
              {RATES.map((value) => (
                <option key={value} value={value}>
                  {value}×
                </option>
              ))}
            </select>
            <button className="media-btn" title="Fullscreen (F)" aria-label="Fullscreen" onClick={() => void toggleFullscreen()}>
              <Icon name={fullscreen ? 'minimize' : 'maximize'} size={14} />
            </button>
          </div>
        </div>
      </div>

      <div className="editor-status">
        <span>VIDEO</span>
        <span>{dims ? `${dims.w} × ${dims.h}` : 'metadata pending'}</span>
        <span>{formatDuration(duration)}</span>
        <span>{rate}×</span>
        <span className="spacer" />
        <span>{entry ? formatBytes(entry.size) : ''}</span>
        <span>{formatDate(entry?.modified ?? null)}</span>
      </div>
    </div>
  );
}
