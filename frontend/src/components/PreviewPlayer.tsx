import { useRef, useEffect, useState, useCallback } from 'react';
import { useEditorStore } from '../store/useEditorStore';
import type { ChromaKeySettings } from '../store/useEditorStore';
import { Play, Pause, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { subtitleApi } from '../api';

const PreviewPlayer: React.FC = () => {
  const {
    currentTime,
    setCurrentTime,
    isPlaying,
    setPlaying,
    tracks,
    aspectRatio,
    updateClip
  } = useEditorStore();
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayVideoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const chromaRafRef = useRef<number>(0);
  const [activeSubtitles, setActiveSubtitles] = useState<any[]>([]);
  const [currentSubtitleText, setCurrentSubtitleText] = useState("");
  const [isDraggingOverlay, setIsDraggingOverlay] = useState(false);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number } | null>(null);

  const activeVideoClip = tracks
    .find(t => t.id === 'v1')
    ?.clips.find(c => currentTime >= c.startTime && currentTime <= c.startTime + c.duration);

  const overlayClip = tracks
    .find(t => t.id === 'v2')
    ?.clips.find(c => currentTime >= c.startTime && currentTime <= c.startTime + c.duration);

  const subtitleTrack = tracks.find(t => t.type === 'subtitle');
  const style = subtitleTrack?.subtitleStyle;
  const activeTrackId = style?.activeSubtitleTrackId;
  const styleVersion = style?.version || 0;

  // Handle Subtitle Loading
  useEffect(() => {
    const loadSubs = async () => {
      if (!activeVideoClip || !activeTrackId) {
        setActiveSubtitles([]);
        return;
      }
      try {
        const { content } = await subtitleApi.getContent(activeTrackId);
        setActiveSubtitles(parseSRT(content));
      } catch (err) {
        console.error("Failed to load subs", err);
      }
    };
    loadSubs();
  }, [activeVideoClip?.assetId, activeTrackId, styleVersion]);

  // Sync Subtitle Text with currentTime
  useEffect(() => {
    const sub = activeSubtitles.find(s => currentTime >= s.start && currentTime <= s.end);
    setCurrentSubtitleText(sub ? sub.text : "");
  }, [currentTime, activeSubtitles]);

  // Play/Pause logic — sync both main and overlay videos
  useEffect(() => {
    if (videoRef.current) {
      if (isPlaying) videoRef.current.play().catch(() => {});
      else videoRef.current.pause();
    }
    if (overlayVideoRef.current) {
      if (isPlaying) overlayVideoRef.current.play().catch(() => {});
      else overlayVideoRef.current.pause();
    }
  }, [isPlaying]);

  // Sync Store Time from Video (Native Speed)
  const onTimeUpdate = () => {
    if (videoRef.current && activeVideoClip && isPlaying) {
      const newTime = videoRef.current.currentTime + activeVideoClip.startTime - activeVideoClip.sourceStart;
      setCurrentTime(newTime);
    }
  };

  // Sync Video from Store (Seeking)
  useEffect(() => {
    if (videoRef.current && activeVideoClip && !isPlaying) {
      const targetTime = currentTime - activeVideoClip.startTime + activeVideoClip.sourceStart;
      if (Math.abs(videoRef.current.currentTime - targetTime) > 0.1) {
        videoRef.current.currentTime = targetTime;
      }
    }
  }, [currentTime, activeVideoClip, isPlaying]);

  // Sync overlay video time with main timeline
  useEffect(() => {
    if (overlayVideoRef.current && overlayClip) {
      const targetTime = currentTime - overlayClip.startTime + overlayClip.sourceStart;
      if (targetTime >= 0 && Math.abs(overlayVideoRef.current.currentTime - targetTime) > 0.15) {
        overlayVideoRef.current.currentTime = targetTime;
      }
    }
  }, [currentTime, overlayClip]);

  const getFilterStyle = (effects: any[]) => {
    let filters = "";
    effects?.forEach(e => {
      const type = e.type.toLowerCase();
      if (type === 'grayscale') filters += "grayscale(100%) ";
      if (type === 'sepia') filters += "sepia(100%) ";
      if (type === 'invert') filters += "invert(100%) ";
      if (type === 'blur' || type === 'box blur') filters += "blur(5px) ";
    });
    return filters;
  };

  // Overlay drag-to-reposition
  const handleOverlayMouseDown = useCallback((e: React.MouseEvent) => {
    if (!overlayClip) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOverlay(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: overlayClip.properties.x || 0,
      startY: overlayClip.properties.y || 0,
    };
  }, [overlayClip]);

  useEffect(() => {
    if (!isDraggingOverlay) return;

    const onMouseMove = (e: MouseEvent) => {
      if (!dragStartRef.current || !overlayClip || !previewContainerRef.current) return;
      const container = previewContainerRef.current;
      const rect = container.getBoundingClientRect();

      // Convert pixel delta to percentage of container
      const dx = ((e.clientX - dragStartRef.current.mouseX) / rect.width) * 100;
      const dy = ((e.clientY - dragStartRef.current.mouseY) / rect.height) * 100;

      const newX = Math.max(-20, Math.min(100, dragStartRef.current.startX + dx));
      const newY = Math.max(-20, Math.min(100, dragStartRef.current.startY + dy));

      updateClip(overlayClip.id, {
        properties: { ...overlayClip.properties, x: Math.round(newX), y: Math.round(newY) },
      });
    };

    const onMouseUp = () => {
      setIsDraggingOverlay(false);
      dragStartRef.current = null;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isDraggingOverlay, overlayClip, updateClip]);

  // Chroma key canvas rendering loop for overlay video
  const chromaKeyColor = overlayClip?.properties?.chromaKey;

  const renderChromaFrame = useCallback(() => {
    const video = overlayVideoRef.current;
    const canvas = overlayCanvasRef.current;
    if (!video || !canvas || video.paused || video.ended || !chromaKeyColor?.enabled) return;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    canvas.width = video.videoWidth || 320;
    canvas.height = video.videoHeight || 240;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = frame.data;

    // Parse key color
    const hex = chromaKeyColor.color.replace('#', '');
    const kr = parseInt(hex.substring(0, 2), 16);
    const kg = parseInt(hex.substring(2, 4), 16);
    const kb = parseInt(hex.substring(4, 6), 16);

    const sim = (chromaKeyColor.similarity || 0.3) * 442; // max distance = sqrt(3*255^2) ≈ 442
    const blend = chromaKeyColor.blend || 0.0;

    for (let i = 0; i < d.length; i += 4) {
      const dr = d[i] - kr;
      const dg = d[i + 1] - kg;
      const db = d[i + 2] - kb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);

      if (dist < sim) {
        d[i + 3] = 0; // fully transparent
      } else if (blend > 0 && dist < sim * (1 + blend)) {
        // Smooth edge blend
        const alpha = (dist - sim) / (sim * blend);
        d[i + 3] = Math.round(Math.min(1, alpha) * 255);
      }
    }

    ctx.putImageData(frame, 0, 0);
    chromaRafRef.current = requestAnimationFrame(renderChromaFrame);
  }, [chromaKeyColor]);

  useEffect(() => {
    const video = overlayVideoRef.current;
    if (!video || !chromaKeyColor?.enabled) return;

    const onPlay = () => {
      chromaRafRef.current = requestAnimationFrame(renderChromaFrame);
    };
    video.addEventListener('play', onPlay);

    // If already playing, start immediately
    if (!video.paused) {
      chromaRafRef.current = requestAnimationFrame(renderChromaFrame);
    }

    return () => {
      video.removeEventListener('play', onPlay);
      cancelAnimationFrame(chromaRafRef.current);
    };
  }, [chromaKeyColor, renderChromaFrame, overlayClip]);

  function parseSRT(data: string) {
    const subs = [];
    const parts = data.trim().split('\n\n');
    for (const part of parts) {
      const lines = part.split('\n');
      if (lines.length >= 3) {
        const timeMatch = lines[1].match(/(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)/);
        if (timeMatch) {
          const start = parseInt(timeMatch[1]) * 3600 + parseInt(timeMatch[2]) * 60 + parseInt(timeMatch[3]) + parseInt(timeMatch[4]) / 1000;
          const end = parseInt(timeMatch[5]) * 3600 + parseInt(timeMatch[6]) * 60 + parseInt(timeMatch[7]) + parseInt(timeMatch[8]) / 1000;
          subs.push({ start, end, text: lines.slice(2).join('\n') });
        }
      }
    }
    return subs;
  }

  return (
    <div className="flex-1 flex flex-col bg-neutral-950">
      <div className="flex-1 flex items-center justify-center p-8 bg-black relative">
        <div
          ref={previewContainerRef}
          className={`bg-neutral-900 rounded shadow-2xl border border-neutral-800 flex items-center justify-center relative overflow-hidden transition-all duration-500 ${
            aspectRatio === '16:9' ? 'aspect-video w-full max-w-4xl' : 'aspect-[9/16] h-full max-h-[80vh]'
          }`}
        >
          {activeVideoClip ? (
            <div className="relative w-full h-full flex items-center justify-center">
              <video 
                ref={videoRef}
                src={`http://localhost:8000/api/v1/media/file/${activeVideoClip.assetId}`}
                onTimeUpdate={onTimeUpdate}
                className="w-full h-full object-contain"
                style={{ 
                  filter: getFilterStyle(activeVideoClip.effects),
                  opacity: activeVideoClip.properties.opacity,
                  transform: `scale(${activeVideoClip.properties.scale}) rotate(${activeVideoClip.properties.rotation}deg)`
                }}
              />
              
              {overlayClip && (
                <div
                  onMouseDown={handleOverlayMouseDown}
                  className={`absolute z-10 ${isDraggingOverlay ? 'cursor-grabbing' : 'cursor-grab'} ring-1 ring-transparent hover:ring-purple-500/50 rounded`}
                  style={{
                    width: `${(overlayClip.properties.scale || 1) * 100}%`,
                    height: `${(overlayClip.properties.scale || 1) * 100}%`,
                    left: `${overlayClip.properties.x || 0}%`,
                    top: `${overlayClip.properties.y || 0}%`,
                    opacity: overlayClip.properties.opacity ?? 1,
                  }}
                >
                  {/* Hidden video element feeding the canvas */}
                  <video
                    ref={overlayVideoRef}
                    src={`http://localhost:8000/api/v1/media/file/${overlayClip.assetId}`}
                    className={chromaKeyColor?.enabled ? 'hidden' : 'w-full h-full object-contain'}
                    style={!chromaKeyColor?.enabled ? { border: '1px solid rgba(168,85,247,0.5)' } : undefined}
                    muted
                    crossOrigin="anonymous"
                  />
                  {/* Canvas shows chroma-keyed frames */}
                  {chromaKeyColor?.enabled && (
                    <canvas
                      ref={overlayCanvasRef}
                      className="w-full h-full object-contain"
                    />
                  )}
                </div>
              )}

              {currentSubtitleText && style && (
                <div 
                  className="absolute flex items-center justify-center z-20 pointer-events-none transition-all duration-300"
                  style={{
                    left: `${style.x}%`,
                    top: `${style.y}%`,
                    transform: 'translate(-50%, -50%)',
                    width: `${style.width}%`,
                    height: `${style.height}px`,
                    backgroundColor: `rgba(0,0,0,${style.backgroundOpacity})`,
                    backdropFilter: `blur(${style.blurIntensity}px)`,
                    borderRadius: '4px',
                    border: style.backgroundOpacity > 0 ? '1px solid rgba(255,255,255,0.1)' : 'none'
                  }}
                >
                  <p 
                    className="text-center whitespace-pre-wrap leading-tight px-4"
                    style={{
                      fontSize: `${style.fontSize}px`,
                      color: style.color,
                      fontFamily: "'Padauk', 'Noto Sans Myanmar', sans-serif",
                      WebkitTextStroke: `${style.strokeWidth}px ${style.strokeColor}`
                    }}
                  >
                    {currentSubtitleText}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs font-bold uppercase tracking-widest opacity-20">Preview Output</div>
          )}
        </div>
      </div>

      <div className="h-12 border-y border-neutral-800 flex items-center justify-center gap-6 px-4 bg-neutral-900/30 relative">
        <button onClick={() => setCurrentTime(Math.max(0, currentTime - 5))} className="text-neutral-400 hover:text-white"><SkipBack size={18} /></button>
        <button onClick={() => setPlaying(!isPlaying)} className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center hover:bg-neutral-200">
          {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} className="ml-0.5" fill="currentColor" />}
        </button>
        <button onClick={() => setCurrentTime(currentTime + 5)} className="text-neutral-400 hover:text-white"><SkipForward size={18} /></button>
        
        <div className="absolute right-8 flex items-center gap-2">
          <Volume2 size={16} className="text-neutral-500" />
          <div className="w-20 h-1 bg-neutral-800 rounded-full"><div className="w-full h-full bg-purple-500 rounded-full" /></div>
        </div>
      </div>
    </div>
  );
};

export default PreviewPlayer;
