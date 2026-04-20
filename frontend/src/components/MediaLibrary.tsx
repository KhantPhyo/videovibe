import React, { useState, useEffect, useCallback } from 'react';
import { Upload, Film, Music, Loader2, Plus, RefreshCw, AlertCircle, Layers, Save, FolderOpen, Trash2, ChevronDown, ChevronRight, Check, MessageSquare } from 'lucide-react';
import { mediaApi, subtitleApi } from '../api';
import type { MediaAsset, SubtitleTrack } from '../api';
import { useEditorStore } from '../store/useEditorStore';
import { useProfileStore, DEFAULT_PROFILE_SETTINGS } from '../store/useProfileStore';
import type { EditorProfile } from '../store/useProfileStore';

const MediaLibrary: React.FC = () => {
  const { addAssetToTimeline, addOverlayToTimeline, applyProfile, aspectRatio, resolution, tracks, llmSettings, updateSubtitleStyle } = useEditorStore();
  const { profiles, activeProfileId, createProfile, deleteProfile, setActiveProfile, updateProfile } = useProfileStore();
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showProfiles, setShowProfiles] = useState(true);
  const [newProfileName, setNewProfileName] = useState('');
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [newProfileLang, setNewProfileLang] = useState<'en' | 'my' | 'none'>('en');

  // SRT generation prompt state
  const [srtPrompt, setSrtPrompt] = useState<{ show: boolean; assetId: string; profileLang: 'en' | 'my' | 'none'; profile: EditorProfile | null }>({
    show: false, assetId: '', profileLang: 'none', profile: null,
  });
  const [srtGenerating, setSrtGenerating] = useState(false);
  const [srtProgress, setSrtProgress] = useState('');

  const fetchAssets = useCallback(async () => {
    console.log("MediaLibrary: Fetching assets...");
    setLoading(true);
    setError(null);
    try {
      const data = await mediaApi.list();
      console.log(`MediaLibrary: Found ${data.length} assets`);
      setAssets(data);
    } catch (err: any) {
      console.error('MediaLibrary: Failed to fetch assets', err);
      setError("Failed to load media library. Check if backend is running.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  // Apply profile and check if SRT exists for V1 clips
  const handleApplyProfile = async (profile: EditorProfile) => {
    setActiveProfile(profile.id);
    applyProfile(profile);

    // If profile wants subtitles, check if V1 clip has SRT
    if (profile.subtitleLanguage === 'none') return;

    const v1Track = tracks.find((t) => t.id === 'v1');
    const v1Clip = v1Track?.clips[0];
    if (!v1Clip) return;

    const assetId = v1Clip.assetId;
    try {
      const subs = await subtitleApi.list(assetId);
      const targetLang = profile.subtitleLanguage; // 'en' or 'my'

      // Check if target language SRT exists
      const targetSub = subs.find((s: SubtitleTrack) => s.language === targetLang);
      if (targetSub) {
        // SRT exists — auto-apply it
        updateSubtitleStyle('sub1', { activeSubtitleTrackId: targetSub.id });
        return;
      }

      // For Myanmar, check if English exists (needed as source for translation)
      if (targetLang === 'my') {
        const enSub = subs.find((s: SubtitleTrack) => s.language === 'en');
        if (enSub) {
          // English exists but Myanmar doesn't — still need to prompt for translation
          setSrtPrompt({ show: true, assetId, profileLang: 'my', profile });
          return;
        }
      }

      // No SRT exists — prompt user to generate
      setSrtPrompt({ show: true, assetId, profileLang: targetLang, profile });
    } catch {
      // If subtitle fetch fails, just skip
    }
  };

  const handleSrtGenerate = async () => {
    if (!srtPrompt.assetId) return;
    setSrtGenerating(true);
    setSrtProgress('Generating English subtitles...');

    try {
      // Step 1: Generate English SRT
      await subtitleApi.generate(srtPrompt.assetId);

      // Poll until English SRT appears
      let enTrackId: string | null = null;
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const subs = await subtitleApi.list(srtPrompt.assetId);
        const enSub = subs.find((s: SubtitleTrack) => s.language === 'en');
        if (enSub) {
          enTrackId = enSub.id;
          break;
        }
        setSrtProgress(`Transcribing... (${i * 3}s)`);
      }

      if (!enTrackId) {
        setSrtProgress('Transcription timed out.');
        setSrtGenerating(false);
        return;
      }

      if (srtPrompt.profileLang === 'en') {
        // Done — apply English
        updateSubtitleStyle('sub1', { activeSubtitleTrackId: enTrackId });
        setSrtPrompt({ show: false, assetId: '', profileLang: 'none', profile: null });
        setSrtGenerating(false);
        setSrtProgress('');
        return;
      }

      // Step 2: Translate to Myanmar
      setSrtProgress('Translating to Myanmar...');
      await subtitleApi.translate(srtPrompt.assetId, llmSettings);

      // Poll until Myanmar SRT appears
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const subs = await subtitleApi.list(srtPrompt.assetId);
        const mySub = subs.find((s: SubtitleTrack) => s.language === 'my');
        if (mySub) {
          updateSubtitleStyle('sub1', { activeSubtitleTrackId: mySub.id });
          break;
        }
        setSrtProgress(`Translating... (${i * 3}s)`);
      }

      setSrtPrompt({ show: false, assetId: '', profileLang: 'none', profile: null });
    } catch (err) {
      setSrtProgress('Generation failed. Try manually from Subtitle panel.');
    } finally {
      setSrtGenerating(false);
    }
  };

  const saveNewProfile = () => {
    if (!newProfileName.trim()) return;
    const subTrack = tracks.find(t => t.type === 'subtitle');
    const subStyle = subTrack?.subtitleStyle || DEFAULT_PROFILE_SETTINGS.subtitleStyle;
    const v2Track = tracks.find(t => t.id === 'v2');
    const v2Clip = v2Track?.clips[0];
    const overlayDefaults = v2Clip ? {
      assetId: v2Clip.assetId,
      assetName: assets.find(a => a.id === v2Clip.assetId)?.name || null,
      scale: v2Clip.properties.scale,
      opacity: v2Clip.properties.opacity,
      x: v2Clip.properties.x,
      y: v2Clip.properties.y,
      chromaKey: v2Clip.properties.chromaKey || DEFAULT_PROFILE_SETTINGS.overlay.chromaKey,
    } : DEFAULT_PROFILE_SETTINGS.overlay;
    const v1Track = tracks.find(t => t.id === 'v1');
    const defaultEffects = v1Track?.clips[0]?.effects || [];

    createProfile(newProfileName.trim(), {
      aspectRatio,
      resolution,
      subtitleLanguage: newProfileLang,
      subtitleStyle: { ...subStyle },
      defaultEffects: [...defaultEffects],
      overlay: overlayDefaults,
      llmSettings: {
        provider: llmSettings.provider,
        baseUrl: llmSettings.baseUrl,
        apiKey: llmSettings.apiKey,
        model: llmSettings.model,
      },
    });
    setNewProfileName('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    console.log(`MediaLibrary: Uploading ${file.name}...`);
    setUploading(true);
    setError(null);
    try {
      const uploaded = await mediaApi.upload(file);
      console.log("MediaLibrary: Upload successful, refreshing list...");
      await fetchAssets();

      // Auto-add MP3/audio files to timeline as background audio
      if (uploaded.type === 'audio') {
        console.log("MediaLibrary: Auto-adding audio to A1 track");
        addAssetToTimeline(uploaded);
      }
    } catch (err: any) {
      console.error('MediaLibrary: Upload failed', err);
      setError("Upload failed. Check file size or backend connection.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-neutral-900 border-r border-neutral-800 w-80">
      <div className="p-4 border-b border-neutral-800 flex justify-between items-center bg-neutral-900/50">
        <h2 className="font-bold text-xs uppercase tracking-widest text-neutral-400">Media Library</h2>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => fetchAssets()}
            disabled={loading}
            className="p-1.5 hover:bg-neutral-800 rounded-md transition-colors text-neutral-500 hover:text-white disabled:opacity-30"
            title="Refresh Library"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <label className="cursor-pointer p-1.5 hover:bg-neutral-800 rounded-md transition-colors text-neutral-500 hover:text-white" title="Upload Media">
            <Upload size={16} />
            <input type="file" className="hidden" onChange={handleFileUpload} accept="video/*,audio/*,.mp3,.wav,.aac,.flac,.ogg,.m4a" />
          </label>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
        {/* Profile Section */}
        <div className="mb-4">
          <button
            onClick={() => setShowProfiles(!showProfiles)}
            className="flex items-center gap-2 w-full text-[10px] uppercase tracking-widest font-bold text-neutral-500 hover:text-neutral-300 transition-colors mb-2"
          >
            {showProfiles ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
            Profiles
          </button>

          {showProfiles && (
            <div className="space-y-2 bg-neutral-800/30 border border-neutral-800 rounded-lg p-3">
              {/* Create new profile */}
              <div className="space-y-1.5">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="New profile name..."
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    className="flex-1 bg-neutral-800 text-[11px] rounded px-2 py-1.5 border border-neutral-700 outline-none focus:border-purple-500 text-neutral-300"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveNewProfile();
                    }}
                  />
                  <button
                    onClick={saveNewProfile}
                    disabled={!newProfileName.trim()}
                    className="px-2 py-1.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white rounded transition-colors"
                    title="Save current settings as profile"
                  >
                    <Save size={12} />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[9px] text-neutral-600 uppercase font-bold shrink-0">Subtitle:</span>
                  {(['en', 'my', 'none'] as const).map((lang) => (
                    <button
                      key={lang}
                      onClick={() => setNewProfileLang(lang)}
                      className={`px-2 py-0.5 text-[9px] font-bold rounded transition-all ${
                        newProfileLang === lang
                          ? 'bg-purple-600 text-white'
                          : 'bg-neutral-800 text-neutral-500 hover:text-neutral-300'
                      }`}
                    >
                      {lang === 'en' ? 'English' : lang === 'my' ? 'Myanmar' : 'None'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Profile list */}
              {profiles.length === 0 ? (
                <p className="text-[9px] text-neutral-600 text-center py-2">
                  No profiles yet. Set up your editor, then save as a profile.
                </p>
              ) : (
                <div className="space-y-1">
                  {profiles.map((p) => (
                    <div
                      key={p.id}
                      className={`flex items-center gap-2 p-2 rounded border transition-all cursor-pointer ${
                        activeProfileId === p.id
                          ? 'bg-purple-600/20 border-purple-500/40 text-purple-300'
                          : 'bg-neutral-800/40 border-neutral-700/50 text-neutral-400 hover:border-neutral-600'
                      }`}
                      onClick={() => handleApplyProfile(p)}
                    >
                      {activeProfileId === p.id && <Check size={10} className="text-purple-400 shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] font-bold truncate">{p.name}</p>
                        <p className="text-[8px] text-neutral-600 font-mono">
                          {p.aspectRatio} | {p.resolution} | Sub: {p.subtitleLanguage || 'en'}
                          {p.overlay.assetId ? ' | OV' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {/* Update profile with current settings */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            const subTrack = tracks.find(t => t.type === 'subtitle');
                            const subStyle = subTrack?.subtitleStyle || DEFAULT_PROFILE_SETTINGS.subtitleStyle;
                            const v2Track = tracks.find(t => t.id === 'v2');
                            const v2Clip = v2Track?.clips[0];
                            const overlayDefaults = v2Clip ? {
                              assetId: v2Clip.assetId,
                              assetName: assets.find(a => a.id === v2Clip.assetId)?.name || null,
                              scale: v2Clip.properties.scale,
                              opacity: v2Clip.properties.opacity,
                              x: v2Clip.properties.x,
                              y: v2Clip.properties.y,
                              chromaKey: v2Clip.properties.chromaKey || DEFAULT_PROFILE_SETTINGS.overlay.chromaKey,
                            } : DEFAULT_PROFILE_SETTINGS.overlay;
                            const v1Track = tracks.find(t => t.id === 'v1');
                            const defaultEffects = v1Track?.clips[0]?.effects || [];

                            updateProfile(p.id, {
                              aspectRatio,
                              resolution,
                              subtitleLanguage: p.subtitleLanguage,
                              subtitleStyle: { ...subStyle },
                              defaultEffects: [...defaultEffects],
                              overlay: overlayDefaults,
                              llmSettings: {
                                provider: llmSettings.provider,
                                baseUrl: llmSettings.baseUrl,
                                apiKey: llmSettings.apiKey,
                                model: llmSettings.model,
                              },
                            });
                          }}
                          className="p-1 hover:text-yellow-400 text-neutral-600 transition-colors"
                          title="Update profile with current settings"
                        >
                          <Save size={10} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteProfile(p.id);
                          }}
                          className="p-1 hover:text-red-400 text-neutral-600 transition-colors"
                          title="Delete profile"
                        >
                          <Trash2 size={10} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-3 p-3 bg-red-500/10 border border-red-500/20 rounded-lg mb-4 text-[11px] text-red-400">
            <AlertCircle size={14} className="shrink-0 mt-0.5" />
            <div className="flex-1">
              {error}
              <button onClick={() => fetchAssets()} className="block mt-1 font-bold underline">Try again</button>
            </div>
          </div>
        )}

        {uploading && (
          <div className="flex items-center gap-3 p-3 bg-purple-500/10 border border-purple-500/20 rounded-lg mb-4 text-[11px] text-purple-300">
            <Loader2 size={14} className="animate-spin" />
            Uploading your media...
          </div>
        )}

        {loading && assets.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-neutral-600 gap-3">
            <Loader2 className="animate-spin" size={24} />
            <span className="text-[10px] uppercase font-bold tracking-widest">Loading Library</span>
          </div>
        ) : assets.length === 0 ? (
          <div className="text-center py-20 px-6 space-y-3">
            <div className="w-12 h-12 bg-neutral-800 rounded-full flex items-center justify-center mx-auto opacity-20">
              <Film size={24} />
            </div>
            <p className="text-[11px] text-neutral-500 leading-relaxed uppercase tracking-wider font-medium">
              Your media library is empty.
              <br />
              Upload a video to start editing.
            </p>
          </div>
        ) : (
          <div className="grid gap-2">
            {assets.map((asset) => (
              <div
                key={asset.id}
                className="group relative bg-neutral-800/30 border border-neutral-800/50 hover:border-purple-500/50 hover:bg-neutral-800/60 p-2 rounded-lg transition-all overflow-hidden"
              >
                <div className="flex items-center gap-3">
                  <div className="w-16 h-10 bg-black rounded flex items-center justify-center overflow-hidden relative shrink-0">
                    {asset.type === 'video' ? <Film size={16} className="text-neutral-600" /> : <Music size={16} className="text-neutral-600" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-bold text-neutral-300 truncate group-hover:text-white transition-colors">{asset.name}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[9px] px-1.5 py-px bg-neutral-800 text-neutral-500 rounded uppercase font-bold tracking-tighter border border-neutral-700/50">
                        {asset.type}
                      </span>
                      <span className="text-[9px] text-neutral-600 font-mono">
                        {asset.duration ? `${Math.floor(asset.duration)}s` : '--:--'}
                      </span>
                    </div>
                  </div>
                </div>
                {/* Action buttons */}
                <div className="flex gap-1.5 mt-2">
                  <button
                    onClick={() => addAssetToTimeline(asset)}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[9px] font-bold uppercase tracking-wider bg-neutral-800 hover:bg-purple-600 text-neutral-400 hover:text-white rounded border border-neutral-700 hover:border-purple-500 transition-all cursor-pointer"
                  >
                    <Plus size={10} /> Timeline
                  </button>
                  {asset.type === 'video' && (
                    <button
                      onClick={() => addOverlayToTimeline(asset)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-[9px] font-bold uppercase tracking-wider bg-neutral-800 hover:bg-green-600 text-neutral-400 hover:text-white rounded border border-neutral-700 hover:border-green-500 transition-all cursor-pointer"
                    >
                      <Layers size={10} /> Overlay
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SRT Generation Prompt Modal */}
      {srtPrompt.show && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-700 rounded-xl w-full max-w-sm shadow-2xl">
            <div className="p-4 border-b border-neutral-800">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-300 flex items-center gap-2">
                <MessageSquare size={14} /> Subtitle Required
              </h3>
            </div>
            <div className="p-4 space-y-3">
              {!srtGenerating ? (
                <>
                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    Main track video အတွက် <span className="text-purple-400 font-bold">{srtPrompt.profileLang === 'my' ? 'Myanmar' : 'English'}</span> SRT မရှိသေးပါ။
                    <br />
                    WhisperX နဲ့ generate လုပ်မလား?
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setSrtPrompt({ show: false, assetId: '', profileLang: 'none', profile: null })}
                      className="flex-1 py-2 text-[10px] font-bold uppercase tracking-wider bg-neutral-800 hover:bg-neutral-700 text-neutral-400 rounded border border-neutral-700 transition-colors"
                    >
                      Skip
                    </button>
                    <button
                      onClick={handleSrtGenerate}
                      className="flex-1 py-2 text-[10px] font-bold uppercase tracking-wider bg-purple-600 hover:bg-purple-500 text-white rounded transition-colors"
                    >
                      Yes, Generate
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-3 py-4">
                  <Loader2 size={24} className="animate-spin text-purple-400" />
                  <p className="text-[11px] text-neutral-400">{srtProgress}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MediaLibrary;
