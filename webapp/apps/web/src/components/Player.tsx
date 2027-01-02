import { useQueryClient } from "@tanstack/react-query";
import { type SubtitleTrack, spriteFrameAt, type VideoDetail } from "@xmo/shared";
import type Hls from "hls.js";
import {
  Captions,
  Check,
  Maximize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Theater,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  forwardRef,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "../lib/api";
import { formatDuration, formatTimePrecise, spriteSheetUrl, thumbnailUrl } from "../lib/format";
import { usePrefs } from "../lib/prefs";
import { usePlayback, useSettings } from "../lib/queries";
import { Button, cn, Spinner } from "./ui";

export interface PlayerHandle {
  seek(ms: number): void;
  getTimeMs(): number;
}

const HIDE_DELAY_MS = 2600;

function subtitleLanguageName(code: string | null): string | null {
  if (!code) return null;
  const normalized = code.trim().toLowerCase();
  if (!normalized || normalized === "und") return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(normalized) ?? normalized;
  } catch {
    return normalized.toUpperCase();
  }
}

function subtitleDisplay(track: SubtitleTrack): { name: string; meta: string } {
  const language = subtitleLanguageName(track.language);
  const name = track.title || language || "Subtitle";
  const meta = [
    track.title && language ? language : null,
    track.format.toUpperCase(),
    track.forced ? "Forced" : null,
    track.bitmap ? "Bitmap" : null,
  ].filter(Boolean);
  return { name, meta: meta.join(" · ") };
}

export const Player = forwardRef<
  PlayerHandle,
  { video: VideoDetail; theatre?: boolean; onToggleTheatre?: () => void }
>(function Player({ video, theatre = false, onToggleTheatre }, ref) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const [forceHls, setForceHls] = useState(false);
  const playbackQuery = usePlayback(video.id, forceHls);
  const { data: settings } = useSettings();
  const { muted: globalMuted } = usePrefs();

  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(video.durationMs ?? 0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [showResume, setShowResume] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [hover, setHover] = useState<{ x: number; timeMs: number } | null>(null);
  const [selectedSubtitle, setSelectedSubtitle] = useState<number | null | undefined>(undefined);
  const [subtitleMenuOpen, setSubtitleMenuOpen] = useState(false);

  const subtitles = useMemo(() => playbackQuery.data?.subtitles ?? [], [playbackQuery.data]);
  const selectableSubtitles = useMemo(() => subtitles.filter((track) => track.url), [subtitles]);
  const activeSubtitle = selectedSubtitle ?? null;
  const activeSubtitleTrack =
    selectableSubtitles.find((track) => track.index === activeSubtitle) ?? null;

  const endedRef = useRef(false);
  const playedRef = useRef(false);
  const lastSavedRef = useRef(0);
  const draggingRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);
  const subtitleMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setForceHls(false);
    setSelectedSubtitle(undefined);
    setSubtitleMenuOpen(false);
  }, [video.id]);

  useEffect(() => {
    if (!playbackQuery.data) return;
    setSelectedSubtitle((current) => {
      if (current !== undefined) return current;
      const preferred = playbackQuery.data?.subtitles.find((track) => track.url && track.default);
      return preferred ? preferred.index : null;
    });
  }, [playbackQuery.data]);

  const applySubtitleMode = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    selectableSubtitles.forEach((track, index) => {
      const textTrack = el.textTracks[index];
      if (!textTrack) return;
      textTrack.mode = track.index === selectedSubtitle ? "showing" : "disabled";
    });
  }, [selectableSubtitles, selectedSubtitle]);

  useEffect(() => {
    applySubtitleMode();
  }, [applySubtitleMode, playbackQuery.data]);

  useEffect(() => {
    if (!subtitleMenuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!subtitleMenuRef.current?.contains(event.target as Node)) setSubtitleMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSubtitleMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [subtitleMenuOpen]);

  const persistProgress = useCallback(
    (completed: boolean, keepalive = false) => {
      const el = videoRef.current;
      if (!el) return;
      const positionMs = Math.round((el.currentTime || 0) * 1000);
      if (!completed && positionMs < 500) return;
      lastSavedRef.current = positionMs;
      void fetch(`/api/videos/${video.id}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ positionMs, completed }),
        keepalive,
      })
        .then((res) => {
          if (res.ok && completed) {
            void qc.invalidateQueries({ queryKey: ["video", video.id] });
            void qc.invalidateQueries({ queryKey: ["videos"] });
          }
        })
        .catch(() => {});
    },
    [video.id, qc],
  );

  useEffect(() => {
    const info = playbackQuery.data;
    const el = videoRef.current;
    if (!info || !el) return;
    let cancelled = false;
    let hls: Hls | null = null;
    setError(null);
    setLoading(true);
    setEnded(false);
    endedRef.current = false;
    playedRef.current = false;

    if (info.strategy === "direct" || el.canPlayType("application/vnd.apple.mpegurl")) {
      el.src = info.url;
      el.load();
    } else {
      void import("hls.js")
        .then(({ default: HlsCtor }) => {
          if (cancelled) return;
          if (!HlsCtor.isSupported()) {
            setError("HLS playback is not supported in this browser.");
            setLoading(false);
            return;
          }
          hls = new HlsCtor({
            maxBufferLength: 60,
            ...(video.resumeMs > 3000 &&
            (video.durationMs ?? 0) > 0 &&
            video.resumeMs < (video.durationMs ?? 0) - 5000
              ? { startPosition: video.resumeMs / 1000 }
              : {}),
          });
          hls.on(HlsCtor.Events.ERROR, (_event, data) => {
            if (!data.fatal) return;
            setError(`Playback failed: ${data.details}`);
            setLoading(false);
          });
          hls.loadSource(info.url);
          hls.attachMedia(el);
        })
        .catch(() => {
          if (!cancelled) {
            setError("Could not load the HLS player.");
            setLoading(false);
          }
        });
    }

    return () => {
      cancelled = true;
      if (hls) {
        hls.destroy();
        hls = null;
      }
      el.pause();
      el.removeAttribute("src");
      try {
        el.load();
      } catch {
        // ignore
      }
    };
  }, [playbackQuery.data]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const initial = settings?.defaultVolume ?? 1;
    el.volume = initial;
    setVolume(initial);
  }, [settings?.defaultVolume]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = globalMuted || muted;
  }, [globalMuted, muted]);

  useEffect(() => {
    const onUnload = () => {
      if (!endedRef.current) persistProgress(false, true);
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      const el = videoRef.current;
      if (!endedRef.current && el && el.currentTime > 0.5 && !el.ended)
        persistProgress(false, true);
    };
  }, [persistProgress]);

  const seekTo = useCallback(
    (ms: number) => {
      const el = videoRef.current;
      if (!el) return;
      const max = durationMs > 0 ? durationMs : ms;
      let clamped = Math.max(0, Math.min(max, ms));
      if (el.seekable.length > 0) {
        const seekableEndMs = el.seekable.end(el.seekable.length - 1) * 1000;
        if (seekableEndMs > 0 && clamped > seekableEndMs) {
          clamped = Math.max(0, Math.min(max, seekableEndMs));
        }
      }
      el.currentTime = clamped / 1000;
      setCurrentMs(clamped);
    },
    [durationMs],
  );

  useImperativeHandle(
    ref,
    () => ({
      seek: (ms: number) => seekTo(ms),
      getTimeMs: () => Math.round((videoRef.current?.currentTime ?? 0) * 1000),
    }),
    [seekTo],
  );

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused || el.ended) {
      if (endedRef.current || el.ended) el.currentTime = 0;
      void el.play().catch(() => {
        setError("Playback was blocked by the browser or failed to start.");
      });
    } else {
      el.pause();
    }
  };

  const seekBy = (deltaMs: number) => {
    const el = videoRef.current;
    if (!el) return;
    seekTo(el.currentTime * 1000 + deltaMs);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen?.().catch(() => {});
    }
  };

  const togglePip = () => {
    const el = videoRef.current as
      | (HTMLVideoElement & {
          requestPictureInPicture?: () => Promise<unknown>;
        })
      | null;
    if (!el?.requestPictureInPicture) return;
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => {});
    } else {
      void el.requestPictureInPicture().catch(() => {});
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const el = videoRef.current;
      if (!el) return;
      switch (event.key) {
        case " ":
        case "k":
          event.preventDefault();
          togglePlay();
          break;
        case "ArrowLeft":
          event.preventDefault();
          seekBy(-5000);
          break;
        case "ArrowRight":
          event.preventDefault();
          seekBy(5000);
          break;
        case "j":
          event.preventDefault();
          seekBy(-10000);
          break;
        case "l":
          event.preventDefault();
          seekBy(10000);
          break;
        case "f":
          event.preventDefault();
          toggleFullscreen();
          break;
        case "m":
          event.preventDefault();
          setMuted((value) => !value);
          break;
        case "t":
          if (onToggleTheatre) {
            event.preventDefault();
            onToggleTheatre();
          }
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [seekTo]);

  useEffect(() => {
    if (!playing || subtitleMenuOpen) {
      setControlsVisible(true);
      return;
    }
    const timer = window.setTimeout(() => setControlsVisible(false), HIDE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [playing, controlsVisible, subtitleMenuOpen]);

  const wakeControls = () => {
    if (!controlsVisible) setControlsVisible(true);
  };

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    applySubtitleMode();
    const mediaMs = Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : 0;
    const ms = Math.max(mediaMs, video.durationMs ?? 0);
    setDurationMs(ms);
    setLoading(false);
    const seekableEndMs =
      el.seekable.length > 0 ? Math.round(el.seekable.end(el.seekable.length - 1) * 1000) : ms;
    const resumeMs = video.resumeMs;
    if (resumeMs > 3000 && resumeMs < (seekableEndMs > 0 ? seekableEndMs : ms) - 5000) {
      el.currentTime = resumeMs / 1000;
      setCurrentMs(resumeMs);
      setShowResume(true);
      if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = window.setTimeout(() => setShowResume(false), 7000);
    }
    if (settings?.autoplay) {
      void el.play().catch(() => {});
    }
  };

  const handleDurationChange = () => {
    const el = videoRef.current;
    if (!el || !Number.isFinite(el.duration)) return;
    const mediaMs = Math.round(el.duration * 1000);
    setDurationMs((current) => Math.max(current, mediaMs, video.durationMs ?? 0));
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const ms = Math.round(el.currentTime * 1000);
    if (!draggingRef.current) setCurrentMs(ms);
    if (!el.paused && !el.ended && Math.abs(ms - lastSavedRef.current) > 10000) {
      persistProgress(false);
    }
  };

  const handlePlay = () => {
    setEnded(false);
    endedRef.current = false;
    setPlaying(true);
  };

  const handlePlaying = () => {
    setLoading(false);
    setShowResume(false);
    if (!playedRef.current) {
      playedRef.current = true;
      void api
        .played(video.id)
        .then(() => {
          void qc.invalidateQueries({ queryKey: ["video", video.id] });
          void qc.invalidateQueries({ queryKey: ["videos"] });
        })
        .catch(() => {});
    }
  };

  const handlePause = () => {
    setPlaying(false);
    if (!endedRef.current) persistProgress(false);
  };

  const handleEnded = () => {
    setEnded(true);
    endedRef.current = true;
    setPlaying(false);
    setCurrentMs(durationMs);
    persistProgress(true);
  };

  const handleError = () => {
    const el = videoRef.current;
    if (!el?.error) return;
    if (playbackQuery.data?.strategy === "direct" && !forceHls) {
      setError(null);
      setLoading(true);
      setForceHls(true);
      return;
    }
    setError("The video could not be loaded.");
    setLoading(false);
  };

  const timeFromClientX = (clientX: number): number => {
    const el = timelineRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const fraction =
      rect.width > 0 ? Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) : 0;
    return fraction * durationMs;
  };

  const handleTimelineDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    const rect = event.currentTarget.getBoundingClientRect();
    const time = timeFromClientX(event.clientX);
    setHover({ x: event.clientX - rect.left, timeMs: time });
    setCurrentMs(time);
  };

  const handleTimelineMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const time = timeFromClientX(event.clientX);
    setHover({ x: event.clientX - rect.left, timeMs: time });
    if (draggingRef.current) setCurrentMs(time);
  };

  const handleTimelineUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const time = timeFromClientX(event.clientX);
    seekTo(time);
    persistProgress(false);
  };

  const effectiveDuration = durationMs || video.durationMs || 0;
  const pct =
    effectiveDuration > 0 ? Math.min(100, Math.max(0, (currentMs / effectiveDuration) * 100)) : 0;
  const previewMeta = video.spriteMeta && video.spriteState === "ready" ? video.spriteMeta : null;
  const previewFrame = hover && previewMeta ? spriteFrameAt(previewMeta, hover.timeMs) : null;
  const timelineWidth = timelineRef.current?.clientWidth ?? 0;
  const hoverLeft =
    hover && timelineWidth > 0
      ? Math.max(84, Math.min(timelineWidth - 84, hover.x))
      : (hover?.x ?? 0);

  const queryError = playbackQuery.isError
    ? ((playbackQuery.error as Error)?.message ?? "Playback is not available.")
    : null;
  const fatalError = queryError ?? error;

  return (
    <div
      ref={containerRef}
      className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black fullscreen:aspect-auto fullscreen:h-screen fullscreen:rounded-none"
      onMouseMove={wakeControls}
      onMouseLeave={() => {
        if (playing && !subtitleMenuOpen) setControlsVisible(false);
        if (!draggingRef.current) setHover(null);
      }}
    >
      <video
        ref={videoRef}
        poster={thumbnailUrl(video) ?? undefined}
        playsInline
        preload="metadata"
        className={cn(
          "player-video h-full w-full object-contain",
          controlsVisible && "player-controls-visible",
        )}
        onClick={togglePlay}
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={handleDurationChange}
        onTimeUpdate={handleTimeUpdate}
        onPlay={handlePlay}
        onPlaying={handlePlaying}
        onPause={handlePause}
        onEnded={handleEnded}
        onError={handleError}
        onWaiting={() => setLoading(true)}
        onCanPlay={() => setLoading(false)}
        onVolumeChange={(event) => {
          const el = event.currentTarget;
          setVolume(el.volume);
          if (!globalMuted) setMuted(el.muted);
        }}
      >
        {selectableSubtitles.map((track) => {
          const { name, meta } = subtitleDisplay(track);
          return (
            <track
              key={track.index}
              kind="subtitles"
              src={track.url ?? undefined}
              srcLang={track.language ?? "und"}
              label={meta ? `${name} (${meta})` : name}
            />
          );
        })}
      </video>

      {fatalError ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center">
          <div className="text-sm font-medium text-red-300">Playback unavailable</div>
          <div className="max-w-md text-xs leading-relaxed text-zinc-400">{fatalError}</div>
          {!queryError && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setError(null);
                void playbackQuery.refetch();
              }}
            >
              Retry
            </Button>
          )}
        </div>
      ) : (playbackQuery.isLoading || loading) && !ended ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 text-sm text-zinc-300">
          <Spinner className="h-6 w-6" />
          <span>Preparing playback…</span>
        </div>
      ) : null}

      {!fatalError && !loading && !playing && !ended && !showResume && (
        <button
          type="button"
          onClick={togglePlay}
          className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/25"
          aria-label="Play"
        >
          <Play className="ml-1 h-7 w-7 fill-white" />
        </button>
      )}

      {!fatalError && ended && (
        <button
          type="button"
          onClick={togglePlay}
          className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/25"
          aria-label="Replay"
        >
          <RotateCcw className="h-7 w-7" />
        </button>
      )}

      {showResume && !fatalError && (
        <div className="absolute left-3 top-3 flex items-center gap-2 rounded-lg border border-line bg-black/75 px-2.5 py-1.5 text-xs text-zinc-200 backdrop-blur">
          <span>Resumed at {formatDuration(video.resumeMs)}</span>
          <button
            type="button"
            className="font-medium text-indigo-300 hover:text-indigo-200"
            onClick={() => {
              setShowResume(false);
              seekTo(0);
            }}
          >
            Start over
          </button>
        </div>
      )}

      {!fatalError && (
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-3 pb-2.5 pt-12 transition-opacity duration-200",
            controlsVisible || !playing ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        >
          <div className="relative">
            {hover && (
              <div
                className="pointer-events-none absolute bottom-full z-10 mb-3 -translate-x-1/2"
                style={{ left: hoverLeft }}
              >
                <div className="overflow-hidden rounded-lg border border-white/15 bg-black/90 shadow-xl">
                  {previewFrame && previewMeta && previewFrame.sheet < previewMeta.sheetCount ? (
                    <div
                      className="bg-no-repeat"
                      style={{
                        width: previewMeta.tileW,
                        height: previewMeta.tileH,
                        backgroundImage: `url(${spriteSheetUrl(video.id, previewFrame.sheet, video.spriteKey)})`,
                        backgroundSize: `${previewFrame.bgWidth}px ${previewFrame.bgHeight}px`,
                        backgroundPosition: `-${previewFrame.left}px -${previewFrame.top}px`,
                      }}
                    />
                  ) : (
                    <div className="flex h-[54px] w-[96px] items-center justify-center text-[11px] text-zinc-400">
                      No scrub preview
                    </div>
                  )}
                  <div className="bg-black/90 px-2 py-1 text-center text-[11px] font-medium tabular-nums text-zinc-100">
                    {formatTimePrecise(hover.timeMs)}
                  </div>
                </div>
              </div>
            )}

            <div
              ref={timelineRef}
              className="relative flex h-5 cursor-pointer touch-none select-none items-center"
              onPointerDown={handleTimelineDown}
              onPointerMove={handleTimelineMove}
              onPointerUp={handleTimelineUp}
              onPointerCancel={handleTimelineUp}
              onPointerLeave={() => {
                if (!draggingRef.current) setHover(null);
              }}
              role="slider"
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={effectiveDuration}
              aria-valuenow={currentMs}
              tabIndex={-1}
            >
              <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-white/25">
                <div className="h-full rounded-full bg-indigo-400" style={{ width: `${pct}%` }} />
              </div>
              {video.markers.map((marker) =>
                effectiveDuration > 0 ? (
                  <span
                    key={marker.id}
                    title={marker.title || "Marker"}
                    className="pointer-events-none absolute top-1/2 h-3 w-[3px] -translate-y-1/2 rounded-sm bg-amber-300 shadow"
                    style={{
                      left: `${Math.min(100, (marker.startMs / effectiveDuration) * 100)}%`,
                    }}
                  />
                ) : null,
              )}
              {hover && (
                <span
                  className="pointer-events-none absolute top-0 h-5 w-[2px] -translate-x-1/2 bg-white/80"
                  style={{ left: hover.x }}
                />
              )}
            </div>
          </div>

          <div className="mt-1 flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-white hover:bg-white/15"
              onClick={togglePlay}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? (
                <Pause className="h-4 w-4 fill-white" />
              ) : (
                <Play className="h-4 w-4 fill-white" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-zinc-200 hover:bg-white/15"
              onClick={() => seekBy(-10000)}
              aria-label="Back 10 seconds"
              title="Back 10s (J)"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-zinc-200 hover:bg-white/15"
              onClick={() => seekBy(10000)}
              aria-label="Forward 10 seconds"
              title="Forward 10s (L)"
            >
              <RotateCw className="h-4 w-4" />
            </Button>
            <span className="ml-1 text-xs tabular-nums text-zinc-200">
              {formatDuration(currentMs)} <span className="text-zinc-500">/</span>{" "}
              {formatDuration(effectiveDuration || null)}
            </span>
            <span className="flex-1" />
            {subtitles.length > 0 && (
              <div className="relative" ref={subtitleMenuRef}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    "hover:bg-white/15",
                    activeSubtitleTrack ? "text-indigo-300" : "text-zinc-200",
                  )}
                  onClick={() => setSubtitleMenuOpen((open) => !open)}
                  aria-label="Subtitles"
                  aria-haspopup="menu"
                  aria-expanded={subtitleMenuOpen}
                  title={
                    activeSubtitleTrack
                      ? `Subtitles: ${subtitleDisplay(activeSubtitleTrack).name}`
                      : "Subtitles"
                  }
                >
                  <Captions className="h-4 w-4" />
                </Button>
                {subtitleMenuOpen && (
                  <div
                    role="menu"
                    className="absolute bottom-full right-0 z-40 mb-2 w-72 rounded-xl border border-line bg-surface-2 p-2 shadow-2xl shadow-black/50"
                  >
                    <div className="label px-2 pb-1">Subtitles</div>
                    <div className="max-h-64 overflow-y-auto">
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={activeSubtitle === null}
                        onClick={() => {
                          setSelectedSubtitle(null);
                          setSubtitleMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] text-zinc-200 transition-colors hover:bg-surface-3"
                      >
                        <span className="min-w-0 flex-1">Off</span>
                        {activeSubtitle === null && (
                          <Check className="h-4 w-4 shrink-0 text-indigo-300" />
                        )}
                      </button>
                      {subtitles.map((track) => {
                        const { name, meta } = subtitleDisplay(track);
                        const active = activeSubtitle === track.index;
                        const disabled = !track.url;
                        return (
                          <button
                            key={track.index}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            disabled={disabled}
                            onClick={() => {
                              setSelectedSubtitle(track.index);
                              setSubtitleMenuOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
                              disabled ? "cursor-not-allowed opacity-40" : "hover:bg-surface-3",
                              active ? "text-white" : "text-zinc-200",
                            )}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px]">{name}</span>
                              <span className="block truncate font-mono text-[10px] uppercase tracking-[0.06em] text-zinc-500">
                                {disabled ? `Not supported in browser · ${meta}` : meta}
                              </span>
                            </span>
                            {active && <Check className="h-4 w-4 shrink-0 text-indigo-300" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-zinc-200 hover:bg-white/15"
              onClick={() => setMuted((value) => !value)}
              aria-label={muted || globalMuted ? "Unmute" : "Mute"}
              title={globalMuted ? "Muted globally from the top bar" : undefined}
            >
              {muted || globalMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </Button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted || globalMuted ? 0 : volume}
              onChange={(event) => {
                const el = videoRef.current;
                if (!el) return;
                const value = Number(event.target.value);
                el.volume = value;
                el.muted = globalMuted || value === 0;
              }}
              className="h-1 w-20 cursor-pointer"
              aria-label="Volume"
            />
            <Button
              variant="ghost"
              size="icon-sm"
              className="hidden text-zinc-200 hover:bg-white/15 sm:inline-flex"
              onClick={togglePip}
              aria-label="Picture in picture"
              title="Picture in picture"
            >
              <PictureInPicture2 className="h-4 w-4" />
            </Button>
            {onToggleTheatre && (
              <Button
                variant="ghost"
                size="icon-sm"
                className={cn("hover:bg-white/15", theatre ? "text-indigo-300" : "text-zinc-200")}
                onClick={onToggleTheatre}
                aria-label={theatre ? "Exit theatre mode" : "Theatre mode"}
                aria-pressed={theatre}
                title={theatre ? "Exit theatre mode (T)" : "Theatre mode (T)"}
              >
                <Theater className="h-4 w-4" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-zinc-200 hover:bg-white/15"
              onClick={toggleFullscreen}
              aria-label="Fullscreen"
              title="Fullscreen (F)"
            >
              <Maximize className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
});
