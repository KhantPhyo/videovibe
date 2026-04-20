import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SubtitleStyle, Effect, ChromaKeySettings, LLMSettings } from './useEditorStore';

export interface OverlayDefaults {
  assetId: string | null; // default overlay video asset ID
  assetName: string | null;
  scale: number;
  opacity: number;
  x: number;
  y: number;
  chromaKey: ChromaKeySettings;
}

export interface EditorProfile {
  id: string;
  name: string;
  createdAt: string;
  aspectRatio: '16:9' | '9:16';
  resolution: '720p' | '1080p';
  subtitleLanguage: 'en' | 'my' | 'none'; // which SRT to use: en=English, my=Myanmar, none=no subtitle
  subtitleStyle: SubtitleStyle;
  defaultEffects: Effect[];
  overlay: OverlayDefaults;
  llmSettings: Omit<LLMSettings, 'isConnected'>;
}

interface ProfileState {
  profiles: EditorProfile[];
  activeProfileId: string | null;

  createProfile: (name: string, settings: Omit<EditorProfile, 'id' | 'name' | 'createdAt'>) => EditorProfile;
  updateProfile: (id: string, updates: Partial<EditorProfile>) => void;
  deleteProfile: (id: string) => void;
  setActiveProfile: (id: string | null) => void;
  getActiveProfile: () => EditorProfile | null;
}

const DEFAULT_PROFILE_SETTINGS: Omit<EditorProfile, 'id' | 'name' | 'createdAt'> = {
  aspectRatio: '9:16',
  resolution: '1080p',
  subtitleLanguage: 'en',
  subtitleStyle: {
    fontSize: 24,
    color: '#FFFFFF',
    fontFamily: 'Padauk',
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
    version: 0,
  },
  defaultEffects: [],
  overlay: {
    assetId: null,
    assetName: null,
    scale: 1.0,
    opacity: 1,
    x: 0,
    y: 0,
    chromaKey: { enabled: true, color: '#00ff00', similarity: 0.3, blend: 0.1 },
  },
  llmSettings: {
    provider: 'local',
    baseUrl: 'http://localhost:1234/v1',
    apiKey: '',
    model: 'google/gemma-4-26b-a4b',
  },
};

export const useProfileStore = create<ProfileState>()(
  persist(
    (set, get) => ({
      profiles: [],
      activeProfileId: null,

      createProfile: (name, settings) => {
        const profile: EditorProfile = {
          id: Math.random().toString(36).substring(2, 10),
          name,
          createdAt: new Date().toISOString(),
          ...settings,
        };
        set((state) => ({
          profiles: [...state.profiles, profile],
          activeProfileId: profile.id,
        }));
        return profile;
      },

      updateProfile: (id, updates) =>
        set((state) => ({
          profiles: state.profiles.map((p) =>
            p.id === id ? { ...p, ...updates } : p
          ),
        })),

      deleteProfile: (id) =>
        set((state) => ({
          profiles: state.profiles.filter((p) => p.id !== id),
          activeProfileId: state.activeProfileId === id ? null : state.activeProfileId,
        })),

      setActiveProfile: (id) => set({ activeProfileId: id }),

      getActiveProfile: () => {
        const { profiles, activeProfileId } = get();
        return profiles.find((p) => p.id === activeProfileId) || null;
      },
    }),
    {
      name: 'videovibe-profiles',
    }
  )
);

export { DEFAULT_PROFILE_SETTINGS };
