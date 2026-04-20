import { useRef, useEffect, useState } from 'react';
import { useEditorStore } from '../store/useEditorStore';
import { Scissors, Square, Minus, Plus } from 'lucide-react';

const Timeline: React.FC = () => {
  const {
    tracks,
    currentTime,
    duration,
    zoom,
    setCurrentTime,
    selectClip,
    selectedClipId,
    setZoom,
    splitClip,
    removeClip,
    reorderClip,
    isPlaying,
    autoScroll
  } = useEditorStore();

  const [dragState, setDragState] = useState<{ clipId: string; trackId: string } | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  
  const timelineRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const handleTimelineClick = (e: React.MouseEvent) => {
    if (!timelineRef.current) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left + (scrollContainerRef.current?.scrollLeft || 0);
    setCurrentTime(x / zoom);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 100);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
  };

  // Auto-scroll logic
  useEffect(() => {
    if (isPlaying && autoScroll && scrollContainerRef.current) {
      const container = scrollContainerRef.current;
      const playheadX = currentTime * zoom;
      const scrollX = container.scrollLeft;
      const width = container.clientWidth;

      if (playheadX > scrollX + width - 100 || playheadX < scrollX) {
        container.scrollTo({
          left: playheadX - width / 2,
          behavior: 'smooth'
        });
      }
    }
  }, [currentTime, isPlaying, zoom, autoScroll]);

  return (
    <div className="h-64 bg-neutral-900 border-t border-neutral-800 flex flex-col select-none">
      {/* Toolbar */}
      <div className="h-10 border-b border-neutral-800 flex items-center px-4 justify-between bg-neutral-900/50">
        <div className="flex items-center gap-4">
          <button 
            onClick={splitClip}
            disabled={!selectedClipId}
            className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white disabled:opacity-30 transition-colors"
          >
            <Scissors size={14} /> Split
          </button>
          <button 
            onClick={() => selectedClipId && removeClip(selectedClipId)}
            disabled={!selectedClipId}
            className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-red-400 disabled:opacity-30 transition-colors"
          >
            <Square size={14} /> Delete
          </button>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 bg-neutral-800/50 rounded px-2 py-0.5 border border-neutral-800">
            <button onClick={() => setZoom(zoom / 1.5)} className="text-neutral-500 hover:text-white"><Minus size={14} /></button>
            <span className="text-[10px] text-neutral-500 w-12 text-center">{Math.round(zoom)} px/s</span>
            <button onClick={() => setZoom(zoom * 1.5)} className="text-neutral-500 hover:text-white"><Plus size={14} /></button>
          </div>
          <div className="text-[11px] font-mono text-purple-400 tabular-nums bg-purple-950/30 px-2 py-0.5 rounded border border-purple-900/30">
            {formatTime(currentTime)} / {formatTime(duration)}
          </div>
        </div>
      </div>

      {/* Timeline Area */}
      <div 
        ref={scrollContainerRef}
        className="flex-1 overflow-auto relative scrollbar-hide"
        onClick={handleTimelineClick}
      >
        <div 
          ref={timelineRef}
          className="relative min-h-full"
          style={{ width: `${duration * zoom}px` }}
        >
          {/* Ruler */}
          <div className="h-6 border-b border-neutral-800 flex items-end">
            {Array.from({ length: Math.ceil(duration / 5) + 1 }).map((_, i) => (
              <div 
                key={i} 
                className="absolute border-l border-neutral-700 h-2 text-[9px] text-neutral-600 pl-1"
                style={{ left: `${i * 5 * zoom}px` }}
              >
                {i * 5}s
              </div>
            ))}
          </div>

          {/* Tracks */}
          <div className="flex flex-col py-1">
            {tracks.map((track) => (
              <div
                key={track.id}
                className="h-12 border-b border-neutral-800/50 relative group"
                onDragOver={(e) => {
                  if (!dragState || dragState.trackId !== track.id) return;
                  e.preventDefault();
                  // If dragging over empty area past last clip, set drop at end
                  const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime);
                  if (sorted.length > 0) {
                    const last = sorted[sorted.length - 1];
                    const endPx = (last.startTime + last.duration) * zoom;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = e.clientX - rect.left + (scrollContainerRef.current?.scrollLeft || 0);
                    if (x > endPx) setDropTarget(sorted.length);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!dragState || dropTarget === null) return;
                  const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime);
                  const fromIndex = sorted.findIndex(c => c.id === dragState.clipId);
                  let toIndex = dropTarget;
                  if (fromIndex < toIndex) toIndex--;
                  if (fromIndex !== toIndex) {
                    reorderClip(track.id, dragState.clipId, toIndex);
                  }
                  setDragState(null);
                  setDropTarget(null);
                }}
              >
                <div className="absolute left-0 top-0 h-full w-24 bg-neutral-900/80 border-r border-neutral-800 text-[10px] font-medium text-neutral-500 flex items-center px-2 z-10 pointer-events-none sticky left-0">
                  {track.name}
                </div>
                
                {/* Sort clips by startTime for correct visual order */}
                {[...track.clips].sort((a, b) => a.startTime - b.startTime).map((clip, clipIndex) => (
                  <div
                    key={clip.id}
                    draggable={track.id === 'v1'}
                    onDragStart={(e) => {
                      if (track.id !== 'v1') return;
                      e.dataTransfer.effectAllowed = 'move';
                      setDragState({ clipId: clip.id, trackId: track.id });
                      selectClip(clip.id);
                    }}
                    onDragOver={(e) => {
                      if (!dragState || dragState.trackId !== track.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      // Find the sorted index for drop indicator
                      const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime);
                      const idx = sorted.findIndex(c => c.id === clip.id);
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      const midX = rect.left + rect.width / 2;
                      setDropTarget(e.clientX < midX ? idx : idx + 1);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!dragState || dropTarget === null) return;
                      const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime);
                      const fromIndex = sorted.findIndex(c => c.id === dragState.clipId);
                      let toIndex = dropTarget;
                      // Adjust index if dragging forward
                      if (fromIndex < toIndex) toIndex--;
                      if (fromIndex !== toIndex) {
                        reorderClip(track.id, dragState.clipId, toIndex);
                      }
                      setDragState(null);
                      setDropTarget(null);
                    }}
                    onDragEnd={() => {
                      setDragState(null);
                      setDropTarget(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectClip(clip.id);
                    }}
                    className={`absolute h-8 top-2 rounded flex items-center px-2 text-[10px] truncate border cursor-pointer transition-all ${
                      dragState?.clipId === clip.id
                      ? 'opacity-40 bg-purple-600/30 border-purple-500 z-20'
                      : selectedClipId === clip.id
                      ? 'bg-purple-600/40 border-purple-400 text-white shadow-[0_0_10px_rgba(168,85,247,0.3)] z-20'
                      : 'bg-neutral-800 border-neutral-700 text-neutral-400 hover:border-neutral-500'
                    } ${track.id === 'v1' ? 'cursor-grab active:cursor-grabbing' : ''}`}
                    style={{
                      left: `${clip.startTime * zoom}px`,
                      width: `${clip.duration * zoom}px`
                    }}
                  >
                    {/* Drop indicator line */}
                    {dragState && dragState.trackId === track.id && dropTarget === clipIndex && (
                      <div className="absolute -left-1 top-0 bottom-0 w-0.5 bg-purple-400 z-30 shadow-[0_0_6px_rgba(168,85,247,0.7)]" />
                    )}
                    {clip.assetId.substring(0, 8)}
                  </div>
                ))}
                {/* Drop indicator at end of track */}
                {dragState && dragState.trackId === track.id && dropTarget === track.clips.length && track.clips.length > 0 && (() => {
                  const sorted = [...track.clips].sort((a, b) => a.startTime - b.startTime);
                  const last = sorted[sorted.length - 1];
                  return (
                    <div
                      className="absolute h-8 top-2 w-0.5 bg-purple-400 z-30 shadow-[0_0_6px_rgba(168,85,247,0.7)]"
                      style={{ left: `${(last.startTime + last.duration) * zoom}px` }}
                    />
                  );
                })()}
              </div>
            ))}
          </div>

          {/* Playhead */}
          <div 
            className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-30 pointer-events-none shadow-[0_0_8px_rgba(239,68,68,0.5)]"
            style={{ left: `${currentTime * zoom}px` }}
          >
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3 h-3 bg-red-500 rotate-45" />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Timeline;
