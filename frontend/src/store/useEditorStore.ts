import { create } from 'zustand';
import type { MediaAsset } from '../api';
import type { EditorProfile } from './useProfileStore';

export interface Effect {
  type: string;
  params: Record<string, any>;
  enabled: boolean;
}

export interface Transition {
  type: string;
  duration: number;
}

export interface ChromaKeySettings {
  enabled: boolean;
  color: string;       // hex color to key out, e.g. '#00ff00'
  similarity: number;  // 0.01–1.0 (ffmpeg colorkey similarity)
  blend: number;       // 0.0–1.0  (ffmpeg colorkey blend)
}

export interface TimelineClip {
  id: string;
  assetId: string;
  type: 'video' | 'audio';
  startTime: number;
  duration: number;
  sourceStart: number;
  trackId: string;
  transitionIn?: Transition;
  transitionOut?: Transition;
  effects: Effect[];
  properties: {
    x: number;
    y: number;
    scale: number;
    opacity: number;
    volume: number;
    rotation: number;
    chromaKey?: ChromaKeySettings;
  };
}

export interface SubtitleStyle {
  fontSize: number;
  color: string;
  fontFamily: string;
  strokeColor: string;
  strokeWidth: number;
  shadowColor: string;
  shadowBlur: number;
  backgroundColor: string;
  backgroundOpacity: number;
  alignment: 'center' | 'left' | 'right';
  effect: string;
  x: number; 
  y: number; 
  width: number; 
  height: number;
  blurIntensity: number;
  activeSubtitleTrackId: string | null;
  version: number; // For forcing re-render/re-fetch
}

export interface TimelineTrack {
  id: string;
  type: 'video' | 'audio' | 'subtitle';
  name: string;
  clips: TimelineClip[];
  subtitleStyle?: SubtitleStyle;
}

export interface LLMSettings {
  provider: 'local' | 'gemini' | 'openrouter' | 'moonshot';
  baseUrl: string;
  apiKey: string;
  model: string;
  isConnected: boolean;
}

interface EditorState {
  currentTime: number;
  duration: number;
  tracks: TimelineTrack[];
  selectedClipId: string | null;
  isPlaying: boolean;
  zoom: number; 
  autoScroll: boolean;
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p';
  llmSettings: LLMSettings;

  setCurrentTime: (time: number) => void;
  setPlaying: (isPlaying: boolean) => void;
  addAssetToTimeline: (asset: MediaAsset) => void;
  addOverlayToTimeline: (asset: MediaAsset) => void;
  updateClip: (clipId: string, updates: Partial<TimelineClip>) => void;
  addEffectToClip: (clipId: string, effectType: string) => void;
  removeEffectFromClip: (clipId: string, index: number) => void;
  removeClip: (clipId: string) => void;
  splitClip: () => void;
  selectClip: (clipId: string | null) => void;
  setZoom: (zoom: number) => void;
  reorderClip: (trackId: string, clipId: string, newIndex: number) => void;
  updateSubtitleStyle: (trackId: string, updates: Partial<SubtitleStyle>) => void;
  setProjectSettings: (updates: Partial<{aspectRatio: '16:9' | '9:16', resolution: '720p' | '1080p'}>) => void;
  updateLLMSettings: (updates: Partial<LLMSettings>) => void;
  applyProfile: (profile: EditorProfile) => void;
}

export const useEditorStore = create<EditorState>((set, get) => ({
  currentTime: 0,
  duration: 60,
  tracks: [
    { id: 'v2', type: 'video', name: 'Video 2 (Overlay)', clips: [] },
    { id: 'v1', type: 'video', name: 'Video 1', clips: [] },
    { id: 'a1', type: 'audio', name: 'Audio 1', clips: [] },
    { 
      id: 'sub1', 
      type: 'subtitle', 
      name: 'Subtitles', 
      clips: [],
      subtitleStyle: {
        fontSize: 24,
        color: '#FFFFFF',
        fontFamily: 'Arial',
        strokeColor: '#000000',
        strokeWidth: 2,
        shadowColor: 'rgba(0,0,0,0.5)',
        shadowBlur: 4,
        backgroundColor: 'rgba(0,0,0,0.5)',
        backgroundOpacity: 0.5,
        alignment: 'center',
        effect: 'none',
        x: 50,
        y: 85,
        width: 90,
        height: 100,
        blurIntensity: 10,
        activeSubtitleTrackId: null,
        version: 0
      }
    },
  ],
  selectedClipId: null,
  isPlaying: false,
  zoom: 50,
  autoScroll: true,
  aspectRatio: '16:9',
  resolution: '1080p',
  llmSettings: {
    provider: 'local',
    baseUrl: 'http://localhost:1234/v1',
    apiKey: '',
    model: 'google/gemma-4-26b-a4b',
    isConnected: false,
  },

  setCurrentTime: (time) => set({ currentTime: Math.max(0, time) }),
  setPlaying: (isPlaying) => set({ isPlaying }),
  
  addAssetToTimeline: (asset) => {
    const { tracks } = get();
    const type = asset.type === 'video' ? 'video' : 'audio';
    const trackId = type === 'video' ? 'v1' : 'a1';

    const track = tracks.find(t => t.id === trackId);
    let startTime = 0;
    if (track && track.clips.length > 0) {
      // Use spread to avoid mutating state array (the old .sort().pop() was a mutation bug)
      const sorted = [...track.clips].sort((a, b) => (a.startTime + a.duration) - (b.startTime + b.duration));
      const lastClip = sorted[sorted.length - 1];
      if (lastClip) {
        startTime = lastClip.startTime + lastClip.duration;
      }
    }

    const newClip: TimelineClip = {
      id: Math.random().toString(36).substring(7),
      assetId: asset.id,
      type,
      startTime,
      duration: asset.duration || 5,
      sourceStart: 0,
      trackId,
      effects: [],
      properties: { x: 0, y: 0, scale: 1, opacity: 1, volume: 1, rotation: 0 },
    };

    set((state) => ({
      tracks: state.tracks.map((t) =>
        t.id === trackId ? { ...t, clips: [...t.clips, newClip] } : t
      ),
      duration: Math.max(state.duration, startTime + newClip.duration + 10)
    }));
  },

  addOverlayToTimeline: (asset) => {
    if (asset.type !== 'video') return;
    const { currentTime } = get();

    const newClip: TimelineClip = {
      id: Math.random().toString(36).substring(7),
      assetId: asset.id,
      type: 'video',
      startTime: currentTime,
      duration: asset.duration || 5,
      sourceStart: 0,
      trackId: 'v2',
      effects: [],
      properties: { x: 0, y: 0, scale: 1.0, opacity: 1, volume: 0, rotation: 0, chromaKey: { enabled: true, color: '#00ff00', similarity: 0.3, blend: 0.1 } },
    };

    set((state) => ({
      tracks: state.tracks.map((t) =>
        t.id === 'v2' ? { ...t, clips: [...t.clips, newClip] } : t
      ),
      selectedClipId: newClip.id,
      duration: Math.max(state.duration, currentTime + newClip.duration + 10)
    }));
  },

  updateClip: (clipId, updates) => set((state) => ({
    tracks: state.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => c.id === clipId ? { ...c, ...updates } : c)
    }))
  })),

  addEffectToClip: (clipId, effectType) => set((state) => ({
    tracks: state.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => {
        if (c.id === clipId) {
          const newEffect: Effect = { type: effectType, params: {}, enabled: true };
          return { ...c, effects: [...c.effects, newEffect] };
        }
        return c;
      })
    }))
  })),

  removeEffectFromClip: (clipId, index) => set((state) => ({
    tracks: state.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => {
        if (c.id === clipId) {
          const newEffects = [...c.effects];
          newEffects.splice(index, 1);
          return { ...c, effects: newEffects };
        }
        return c;
      })
    }))
  })),

  removeClip: (clipId) => set((state) => ({
    tracks: state.tracks.map((t) => ({
      ...t,
      clips: t.clips.filter((c) => c.id !== clipId)
    })),
    selectedClipId: state.selectedClipId === clipId ? null : state.selectedClipId
  })),

  splitClip: () => {
    const { currentTime, tracks, selectedClipId } = get();
    if (!selectedClipId) return;

    let targetClip: TimelineClip | null = null;
    let targetTrackId = '';

    for (const track of tracks) {
      const clip = track.clips.find(c => c.id === selectedClipId);
      if (clip) {
        targetClip = clip;
        targetTrackId = track.id;
        break;
      }
    }

    if (!targetClip || currentTime <= targetClip.startTime || currentTime >= targetClip.startTime + targetClip.duration) return;

    const splitPoint = currentTime - targetClip.startTime;
    const firstHalfDuration = splitPoint;
    const secondHalfDuration = targetClip.duration - splitPoint;

    const secondHalfClip: TimelineClip = {
      ...JSON.parse(JSON.stringify(targetClip)),
      id: Math.random().toString(36).substring(7),
      startTime: currentTime,
      duration: secondHalfDuration,
      sourceStart: targetClip.sourceStart + splitPoint,
    };

    set((state) => ({
      tracks: state.tracks.map(t => {
        if (t.id === targetTrackId) {
          return {
            ...t,
            clips: t.clips.flatMap(c => {
              if (c.id === selectedClipId) {
                return [
                  { ...c, duration: firstHalfDuration },
                  secondHalfClip
                ];
              }
              return [c];
            })
          };
        }
        return t;
      })
    }));
  },

  selectClip: (clipId) => set({ selectedClipId: clipId }),
  setZoom: (zoom) => set({ zoom: Math.max(2, Math.min(500, zoom)) }),

  reorderClip: (trackId, clipId, newIndex) => set((state) => {
    const track = state.tracks.find(t => t.id === trackId);
    if (!track) return state;

    const clips = [...track.clips];
    const oldIndex = clips.findIndex(c => c.id === clipId);
    if (oldIndex === -1 || oldIndex === newIndex) return state;

    // Move clip to new position in array
    const [moved] = clips.splice(oldIndex, 1);
    clips.splice(newIndex, 0, moved);

    // Recalculate startTimes sequentially so clips sit back-to-back
    let cursor = 0;
    const retimedClips = clips.map(c => {
      const updated = { ...c, startTime: cursor };
      cursor += c.duration;
      return updated;
    });

    return {
      tracks: state.tracks.map(t =>
        t.id === trackId ? { ...t, clips: retimedClips } : t
      ),
    };
  }),
  
  updateSubtitleStyle: (trackId, updates) => set((state) => ({
    tracks: state.tracks.map(t => t.id === trackId ? {
      ...t,
      subtitleStyle: { ...t.subtitleStyle!, ...updates }
    } : t)
  })),

  setProjectSettings: (updates) => set((state) => ({
    ...state,
    ...updates
  })),

  updateLLMSettings: (updates) => set((state) => ({
    llmSettings: { ...state.llmSettings, ...updates }
  })),

  applyProfile: (profile) => set((state) => {
    // Calculate total V1 duration for overlay clip sizing
    const v1Track = state.tracks.find((t) => t.id === 'v1');
    const v1Duration = v1Track
      ? v1Track.clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
      : 60;

    const newTracks = state.tracks.map((t) => {
      if (t.type === 'subtitle' && t.subtitleStyle) {
        // Apply subtitle style + blur frame settings from profile
        // Preserve activeSubtitleTrackId (don't overwrite loaded SRT)
        return {
          ...t,
          subtitleStyle: {
            ...profile.subtitleStyle,
            activeSubtitleTrackId: t.subtitleStyle.activeSubtitleTrackId,
            version: t.subtitleStyle.version,
          },
        };
      }

      // V2 overlay track: apply overlay from profile
      if (t.id === 'v2' && profile.overlay) {
        // If profile has an overlay assetId and V2 is empty, create the clip
        if (profile.overlay.assetId && t.clips.length === 0) {
          const overlayClip: TimelineClip = {
            id: Math.random().toString(36).substring(7),
            assetId: profile.overlay.assetId,
            type: 'video',
            startTime: 0,
            duration: v1Duration || 60,
            sourceStart: 0,
            trackId: 'v2',
            effects: [],
            properties: {
              x: profile.overlay.x,
              y: profile.overlay.y,
              scale: profile.overlay.scale,
              opacity: profile.overlay.opacity,
              volume: 0,
              rotation: 0,
              chromaKey: { ...profile.overlay.chromaKey },
            },
          };
          return { ...t, clips: [overlayClip] };
        }
        // If V2 already has clips, update their properties
        return {
          ...t,
          clips: t.clips.map((c) => ({
            ...c,
            properties: {
              ...c.properties,
              x: profile.overlay.x,
              y: profile.overlay.y,
              scale: profile.overlay.scale,
              opacity: profile.overlay.opacity,
              chromaKey: { ...profile.overlay.chromaKey },
            },
          })),
        };
      }

      // Apply default effects to V1 clips
      if (t.id === 'v1' && profile.defaultEffects.length > 0) {
        return {
          ...t,
          clips: t.clips.map((c) => ({
            ...c,
            effects: [...profile.defaultEffects],
          })),
        };
      }
      return t;
    });

    return {
      aspectRatio: profile.aspectRatio,
      resolution: profile.resolution,
      tracks: newTracks,
      llmSettings: {
        ...state.llmSettings,
        provider: profile.llmSettings.provider,
        baseUrl: profile.llmSettings.baseUrl,
        apiKey: profile.llmSettings.apiKey,
        model: profile.llmSettings.model,
      },
    };
  }),
}));
