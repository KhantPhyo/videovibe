import { useState, useEffect } from 'react';
import { useEditorStore } from '../store/useEditorStore';
import { subtitleApi } from '../api';
import type { SubtitleTrack } from '../api';
import { Type, Languages, Wand2, Check, Loader2, Globe, Edit3, Save, Server, Key, Link2, CheckCircle2, AlertCircle, PlayCircle } from 'lucide-react';

const SubtitlePanel: React.FC = () => {
  const { tracks, selectedClipId, llmSettings, updateLLMSettings, updateSubtitleStyle } = useEditorStore();
  const [subtitles, setSubtitles] = useState<SubtitleTrack[]>([]);
  const [processing, setProcessing] = useState<string | null>(null);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [showConfig, setShowConfig] = useState(false);

  const selectedClip = tracks
    .flatMap(t => t.clips)
    .find(c => c.id === selectedClipId);
  
  const assetId = selectedClip?.assetId;
  const subtitleTrack = tracks.find(t => t.type === 'subtitle');
  const activeTrackId = subtitleTrack?.subtitleStyle?.activeSubtitleTrackId;

  const fetchSubtitles = async () => {
    if (!assetId) return;
    try {
      const data = await subtitleApi.list(assetId);
      setSubtitles(data);
      if (processing === 'generating' && data.some(s => s.language === 'en')) setProcessing(null);
      if (processing === 'translating' && data.some(s => s.language === 'my')) setProcessing(null);
    } catch (err) {
      console.error('Failed to fetch subtitles', err);
    }
  };

  useEffect(() => {
    fetchSubtitles();
    let interval: any;
    if (processing) {
      interval = setInterval(fetchSubtitles, 2000);
    }
    return () => clearInterval(interval);
  }, [assetId, processing]);

  const handleTestConnection = async () => {
    setTestingConnection(true);
    updateLLMSettings({ isConnected: false });
    try {
      const result = await subtitleApi.testConnection(llmSettings);
      if (result.status === 'ok') {
        updateLLMSettings({ isConnected: true });
      }
    } catch (err) {
      console.error("Connection test failed", err);
      updateLLMSettings({ isConnected: false });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleGenerate = async () => {
    if (!assetId) return;
    setProcessing('generating');
    try {
      await subtitleApi.generate(assetId);
    } catch (err) {
      setProcessing(null);
    }
  };

  const handleTranslate = async () => {
    if (!assetId) return;
    setProcessing('translating');
    try {
      await subtitleApi.translate(assetId, llmSettings);
    } catch (err) {
      setProcessing(null);
    }
  };

  const startEditing = async (track: SubtitleTrack) => {
    setEditingTrackId(track.id);
    try {
      const data = await subtitleApi.getContent(track.id);
      setEditContent(data.content);
    } catch (err) {
      console.error("Failed to load SRT content", err);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingTrackId) return;
    setSaving(true);
    try {
      await subtitleApi.updateContent(editingTrackId, editContent);
      // Increment version to force preview reload
      updateSubtitleStyle('sub1', { version: (subtitleTrack?.subtitleStyle?.version || 0) + 1 });
      setEditingTrackId(null);
    } catch (err) {
      console.error("Failed to save SRT content", err);
    } finally {
      setSaving(false);
    }
  };

  const setActiveTrack = (trackId: string) => {
    updateSubtitleStyle('sub1', { activeSubtitleTrackId: trackId });
  };

  if (!selectedClip) {
    return (
      <div className="p-8 text-center text-neutral-600 flex flex-col items-center gap-4 mt-10">
        <Type size={32} strokeWidth={1.5} />
        <p className="text-xs">Select a video clip to manage subtitles</p>
      </div>
    );
  }

  if (editingTrackId) {
    return (
      <div className="flex flex-col h-full bg-neutral-900">
        <div className="p-3 border-b border-neutral-800 flex items-center justify-between">
          <h4 className="text-xs font-bold text-neutral-400 uppercase">Edit SRT File</h4>
          <div className="flex gap-2">
            <button onClick={() => setEditingTrackId(null)} className="text-[10px] px-2 py-1 hover:bg-neutral-800 rounded text-neutral-500">Cancel</button>
            <button onClick={handleSaveEdit} disabled={saving} className="text-[10px] px-2 py-1 bg-emerald-600 hover:bg-emerald-500 rounded text-white flex items-center gap-1">
              {saving ? <Loader2 size={10} className="animate-spin" /> : <Save size={10} />} Save
            </button>
          </div>
        </div>
        <textarea 
          value={editContent}
          onChange={(e) => setEditContent(e.target.value)}
          className="flex-1 p-4 bg-black text-neutral-300 font-mono text-[11px] outline-none resize-none leading-relaxed"
          spellCheck={false}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 space-y-6">
        {/* LLM Configuration */}
        <div className="space-y-3">
          <button 
            onClick={() => setShowConfig(!showConfig)}
            className="w-full flex items-center justify-between text-[10px] uppercase tracking-wider text-neutral-500 font-bold hover:text-neutral-300 transition-colors"
          >
            <span className="flex items-center gap-2"><Server size={10} /> LLM Configuration</span>
            {llmSettings.isConnected ? <CheckCircle2 size={12} className="text-emerald-500" /> : <Link2 size={12} />}
          </button>

          {showConfig && (
            <div className="p-3 bg-black/40 rounded-lg border border-neutral-800 space-y-3">
              <div className="space-y-1">
                <label className="text-[9px] text-neutral-500 uppercase font-bold">Provider</label>
                <select 
                  value={llmSettings.provider}
                  onChange={(e) => updateLLMSettings({ provider: e.target.value as any })}
                  className="w-full bg-neutral-800 text-xs rounded p-1.5 border border-neutral-700 outline-none"
                >
                  <option value="local">Local (LM Studio / vLLM)</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="moonshot">Moonshot AI</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] text-neutral-500 uppercase font-bold">{llmSettings.provider === 'local' ? 'Host URL' : 'API Key'}</label>
                <div className="relative">
                  <input 
                    type={llmSettings.provider === 'local' ? 'text' : 'password'}
                    value={llmSettings.provider === 'local' ? llmSettings.baseUrl : llmSettings.apiKey}
                    onChange={(e) => updateLLMSettings(llmSettings.provider === 'local' ? { baseUrl: e.target.value } : { apiKey: e.target.value })}
                    placeholder={llmSettings.provider === 'local' ? 'http://localhost:1234/v1' : 'sk-...'}
                    className="w-full bg-neutral-800 text-xs rounded p-1.5 border border-neutral-700 outline-none font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[9px] text-neutral-500 uppercase font-bold">Model</label>
                <input 
                  type="text"
                  value={llmSettings.model}
                  onChange={(e) => updateLLMSettings({ model: e.target.value })}
                  placeholder="e.g. gemma-4-26b"
                  className="w-full bg-neutral-800 text-xs rounded p-1.5 border border-neutral-700 outline-none font-mono"
                />
              </div>

              <button 
                onClick={handleTestConnection}
                disabled={testingConnection}
                className={`w-full py-1.5 rounded text-[10px] font-bold uppercase transition-all flex items-center justify-center gap-2 ${
                  llmSettings.isConnected ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30' : 'bg-neutral-700 hover:bg-neutral-600 text-white'
                }`}
              >
                {testingConnection ? <Loader2 size={12} className="animate-spin" /> : llmSettings.isConnected ? <Check size={12} /> : 'Connect'}
                {llmSettings.isConnected ? 'Connected' : 'Test Connection'}
              </button>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold">Auto Subtitles</h4>
          <div className="grid gap-3">
            <button onClick={handleGenerate} disabled={!!processing} className={`flex items-center justify-between p-3 rounded-lg border text-xs transition-all bg-neutral-800 border-neutral-700 hover:border-purple-500 text-neutral-300`}>
              <div className="flex items-center gap-3">
                <div className="p-1.5 rounded bg-neutral-700"><Wand2 size={14} /></div>
                <div className="text-left">
                  <div className="font-medium">1. Transcribe (En)</div>
                  <div className="text-[10px] opacity-60">Local WhisperX</div>
                </div>
              </div>
              {processing === 'generating' && <Loader2 size={14} className="animate-spin" />}
            </button>

            <button 
              onClick={handleTranslate} 
              disabled={!!processing || !llmSettings.isConnected} 
              className={`flex items-center justify-between p-3 rounded-lg border text-xs transition-all ${!llmSettings.isConnected ? 'bg-neutral-900 border-neutral-800 text-neutral-600 cursor-not-allowed opacity-50' : 'bg-neutral-800 border-neutral-700 hover:border-purple-500 text-neutral-300'}`}
            >
              <div className="flex items-center gap-3">
                <div className="p-1.5 rounded bg-neutral-700"><Globe size={14} /></div>
                <div className="text-left">
                  <div className="font-medium">2. Translate (Myanmar)</div>
                  <div className="text-[10px] opacity-60">{llmSettings.provider.toUpperCase()} LLM</div>
                </div>
              </div>
              {processing === 'translating' && <Loader2 size={14} className="animate-spin" />}
            </button>
          </div>
        </div>

        {subtitles.length > 0 && (
          <div className="space-y-4 border-t border-neutral-800 pt-4">
            <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold">Available Tracks</h4>
            <div className="space-y-2">
              {subtitles.map(sub => (
                <div key={sub.id} className={`flex items-center justify-between p-2 rounded border group transition-all ${activeTrackId === sub.id ? 'bg-purple-600/20 border-purple-500/50' : 'bg-neutral-900/50 border-neutral-800'}`}>
                  <div className="flex items-center gap-2">
                    <Languages size={12} className="text-purple-400" />
                    <span className="text-[11px] font-medium uppercase">{sub.language}</span>
                    {activeTrackId === sub.id && <span className="text-[8px] bg-purple-500 text-white px-1 rounded">ACTIVE</span>}
                  </div>
                  <div className="flex items-center gap-1">
                    <button 
                      onClick={() => setActiveTrack(sub.id)}
                      className={`p-1 rounded transition-colors ${activeTrackId === sub.id ? 'text-emerald-400' : 'text-neutral-500 hover:text-emerald-400'}`}
                      title="Apply to Video"
                    >
                      <PlayCircle size={14} />
                    </button>
                    <button onClick={() => startEditing(sub)} className="p-1 hover:bg-neutral-800 rounded text-neutral-500" title="Edit text"><Edit3 size={12} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SubtitlePanel;
