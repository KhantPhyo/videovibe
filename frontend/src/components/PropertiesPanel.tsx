import { useState } from 'react';
import { useEditorStore } from '../store/useEditorStore';
import type { ChromaKeySettings } from '../store/useEditorStore';
import { Sliders, Trash2, Maximize, Sun, Volume2, Type, Sparkles, X, Settings, Layout, Pipette } from 'lucide-react';
import SubtitlePanel from './SubtitlePanel';

const PropertiesPanel: React.FC = () => {
  const { 
    tracks, 
    selectedClipId, 
    updateClip, 
    removeClip, 
    removeEffectFromClip, 
    updateSubtitleStyle,
    aspectRatio,
    resolution,
    setProjectSettings
  } = useEditorStore();
  
  const [activeTab, setActiveTab] = useState<'props' | 'subs' | 'project'>('props');

  const selectedClipInfo = (() => {
    for (const t of tracks) {
      const clip = t.clips.find(c => c.id === selectedClipId);
      if (clip) return { clip, trackId: t.id };
    }
    return null;
  })();
  const selectedClip = selectedClipInfo?.clip ?? null;
  const selectedTrackId = selectedClipInfo?.trackId ?? '';

  const subtitleTrack = tracks.find(t => t.type === 'subtitle');
  const subtitleStyle = subtitleTrack?.subtitleStyle;

  const handlePropertyChange = (key: string, value: number) => {
    if (!selectedClip) return;
    updateClip(selectedClip.id, {
      properties: { ...selectedClip.properties, [key]: value }
    });
  };

  return (
    <div className="w-64 border-l border-neutral-800 bg-neutral-900/50 flex flex-col overflow-y-auto custom-scrollbar">
      {/* Tab Header */}
      <div className="flex border-b border-neutral-800">
        <button 
          onClick={() => setActiveTab('props')}
          className={`flex-1 py-3 text-[10px] font-bold uppercase tracking-wider flex flex-col items-center gap-1 transition-colors ${
            activeTab === 'props' ? 'text-purple-400 bg-purple-400/5 border-b-2 border-purple-400' : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <Sliders size={14} /> Props
        </button>
        <button 
          onClick={() => setActiveTab('subs')}
          className={`flex-1 py-3 text-[10px] font-bold uppercase tracking-wider flex flex-col items-center gap-1 transition-colors ${
            activeTab === 'subs' ? 'text-purple-400 bg-purple-400/5 border-b-2 border-purple-400' : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <Type size={14} /> Subtitles
        </button>
        <button 
          onClick={() => setActiveTab('project')}
          className={`flex-1 py-3 text-[10px] font-bold uppercase tracking-wider flex flex-col items-center gap-1 transition-colors ${
            activeTab === 'project' ? 'text-purple-400 bg-purple-400/5 border-b-2 border-purple-400' : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          <Settings size={14} /> Project
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {activeTab === 'project' && (
          <div className="p-4 space-y-6">
            <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold flex items-center gap-2">
              <Layout size={10} /> Project Settings
            </h4>
            
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[11px] text-neutral-400">Aspect Ratio</label>
                <div className="grid grid-cols-2 gap-2">
                  {['16:9', '9:16'].map((r) => (
                    <button 
                      key={r}
                      onClick={() => setProjectSettings({ aspectRatio: r as any })}
                      className={`py-2 text-[10px] rounded border transition-all ${aspectRatio === r ? 'bg-purple-600 border-purple-500 text-white' : 'bg-neutral-800 border-neutral-700 text-neutral-400'}`}
                    >
                      {r} {r === '16:9' ? '(Landscape)' : '(Portrait)'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] text-neutral-400">Resolution</label>
                <div className="grid grid-cols-2 gap-2">
                  {['720p', '1080p'].map((res) => (
                    <button
                      key={res}
                      onClick={() => setProjectSettings({ resolution: res as any })}
                      className={`py-2 text-[10px] rounded border transition-all ${resolution === res ? 'bg-purple-600 border-purple-500 text-white' : 'bg-neutral-800 border-neutral-700 text-neutral-400'}`}
                    >
                      {res}
                    </button>
                  ))}
                </div>
              </div>
            </div>

          </div>
        )}

        {activeTab === 'props' && (
          !selectedClip ? (
            <div className="p-8 text-center text-neutral-600 flex flex-col items-center gap-4 mt-20">
              <Sliders size={20} />
              <p className="text-xs uppercase tracking-widest font-medium opacity-50">Select a clip to edit</p>
            </div>
          ) : (
            <div className="p-4 space-y-6 pb-20">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono text-neutral-500 uppercase">ID: {selectedClip.id.substring(0, 6)}</span>
                <button onClick={() => removeClip(selectedClip.id)} className="p-1 hover:text-red-500 text-neutral-600 transition-colors"><Trash2 size={14} /></button>
              </div>

              <div className="space-y-4">
                <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold">Transform</h4>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Scale</span><span>{Math.round(selectedClip.properties.scale * 100)}%</span></div>
                    <input type="range" min="0.1" max="3" step="0.01" value={selectedClip.properties.scale} onChange={(e) => handlePropertyChange('scale', parseFloat(e.target.value))} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Opacity</span><span>{Math.round(selectedClip.properties.opacity * 100)}%</span></div>
                    <input type="range" min="0" max="1" step="0.01" value={selectedClip.properties.opacity} onChange={(e) => handlePropertyChange('opacity', parseFloat(e.target.value))} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Volume</span><span>{Math.round(selectedClip.properties.volume * 100)}%</span></div>
                    <input type="range" min="0" max="2" step="0.01" value={selectedClip.properties.volume} onChange={(e) => handlePropertyChange('volume', parseFloat(e.target.value))} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>
                </div>
              </div>

              <div className="space-y-4 border-t border-neutral-800 pt-4">
                <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold">Effects</h4>
                <div className="space-y-2">
                  {selectedClip.effects.map((effect, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2 bg-neutral-800/50 rounded border border-neutral-800 text-[10px] group">
                      <span className="text-purple-300 uppercase font-bold">{effect.type}</span>
                      <button onClick={() => removeEffectFromClip(selectedClip.id, idx)} className="text-neutral-600 hover:text-red-400 opacity-0 group-hover:opacity-100"><X size={12} /></button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Chroma Key — only for V2 overlay clips */}
              {selectedTrackId === 'v2' && (() => {
                const ck: ChromaKeySettings = selectedClip.properties.chromaKey || {
                  enabled: false,
                  color: '#00ff00',
                  similarity: 0.3,
                  blend: 0.1,
                };
                const updateCK = (updates: Partial<ChromaKeySettings>) => {
                  updateClip(selectedClip.id, {
                    properties: {
                      ...selectedClip.properties,
                      chromaKey: { ...ck, ...updates },
                    },
                  });
                };
                return (
                  <div className="space-y-4 border-t border-neutral-800 pt-4">
                    <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold flex items-center gap-2">
                      <Pipette size={10} /> Chroma Key (Green Screen)
                    </h4>

                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-neutral-400">Enable</span>
                      <button
                        onClick={() => updateCK({ enabled: !ck.enabled })}
                        className={`w-9 h-5 rounded-full transition-colors relative ${ck.enabled ? 'bg-green-500' : 'bg-neutral-700'}`}
                      >
                        <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${ck.enabled ? 'left-[18px]' : 'left-0.5'}`} />
                      </button>
                    </div>

                    {ck.enabled && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-neutral-400">Key Color</span>
                          <div className="flex items-center gap-2">
                            <input
                              type="color"
                              value={ck.color}
                              onChange={(e) => updateCK({ color: e.target.value })}
                              className="w-6 h-6 rounded bg-transparent border-none cursor-pointer p-0"
                            />
                            <span className="text-[9px] font-mono text-neutral-500">{ck.color}</span>
                          </div>
                        </div>

                        <div className="flex gap-1">
                          {['#00ff00', '#0000ff', '#ff00ff'].map((c) => (
                            <button
                              key={c}
                              onClick={() => updateCK({ color: c })}
                              className={`w-6 h-6 rounded border-2 transition-all ${ck.color === c ? 'border-white scale-110' : 'border-neutral-600'}`}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between text-[11px] text-neutral-400">
                            <span>Similarity</span>
                            <span>{Math.round(ck.similarity * 100)}%</span>
                          </div>
                          <input
                            type="range" min="0.01" max="1" step="0.01"
                            value={ck.similarity}
                            onChange={(e) => updateCK({ similarity: parseFloat(e.target.value) })}
                            className="w-full h-1 bg-neutral-800 rounded appearance-none accent-green-500"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between text-[11px] text-neutral-400">
                            <span>Blend</span>
                            <span>{Math.round(ck.blend * 100)}%</span>
                          </div>
                          <input
                            type="range" min="0" max="1" step="0.01"
                            value={ck.blend}
                            onChange={(e) => updateCK({ blend: parseFloat(e.target.value) })}
                            className="w-full h-1 bg-neutral-800 rounded appearance-none accent-green-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )
        )}

        {activeTab === 'subs' && (
          <div className="flex flex-col h-full">
            <SubtitlePanel />
            
            {subtitleStyle && (
              <div className="p-4 border-t border-neutral-800 space-y-6 bg-black/20 pb-20">
                <h4 className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold flex items-center gap-2">
                  <Sparkles size={10} /> Blur Frame Styling
                </h4>
                
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] text-neutral-400">Font Family</label>
                    <select 
                      value={subtitleStyle.fontFamily} 
                      onChange={(e) => updateSubtitleStyle('sub1', { fontFamily: e.target.value })}
                      className="w-full bg-neutral-800 text-xs rounded p-1.5 border border-neutral-700 outline-none"
                    >
                      <option value="Arial">Arial</option>
                      <option value="Myanmar Text">Myanmar Text</option>
                      <option value="Pyidaungsu">Pyidaungsu</option>
                      <option value="Padauk">Padauk</option>
                      <option value="Noto Sans Myanmar">Noto Sans Myanmar</option>
                      <option value="Courier New">monospace</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Font Size</span><span>{subtitleStyle.fontSize}px</span></div>
                    <input type="range" min="12" max="120" value={subtitleStyle.fontSize} onChange={(e) => updateSubtitleStyle('sub1', { fontSize: parseInt(e.target.value) })} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Position X</span><span>{subtitleStyle.x}%</span></div>
                    <input type="range" min="0" max="100" value={subtitleStyle.x} onChange={(e) => updateSubtitleStyle('sub1', { x: parseInt(e.target.value) })} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Position Y</span><span>{subtitleStyle.y}%</span></div>
                    <input type="range" min="0" max="100" value={subtitleStyle.y} onChange={(e) => updateSubtitleStyle('sub1', { y: parseInt(e.target.value) })} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Frame Width</span><span>{subtitleStyle.width}%</span></div>
                    <input type="range" min="10" max="100" value={subtitleStyle.width} onChange={(e) => updateSubtitleStyle('sub1', { width: parseInt(e.target.value) })} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Frame Height</span><span>{subtitleStyle.height}px</span></div>
                    <input type="range" min="20" max="500" value={subtitleStyle.height} onChange={(e) => updateSubtitleStyle('sub1', { height: parseInt(e.target.value) })} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Blur Intensity</span><span>{subtitleStyle.blurIntensity}</span></div>
                    <input type="range" min="0" max="50" value={subtitleStyle.blurIntensity} onChange={(e) => updateSubtitleStyle('sub1', { blurIntensity: parseInt(e.target.value) })} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] text-neutral-400"><span>Blur Opacity</span><span>{Math.round(subtitleStyle.backgroundOpacity * 100)}%</span></div>
                    <input type="range" min="0" max="1" step="0.1" value={subtitleStyle.backgroundOpacity} onChange={(e) => updateSubtitleStyle('sub1', { backgroundOpacity: parseFloat(e.target.value) })} className="w-full h-1 bg-neutral-800 rounded appearance-none accent-purple-500" />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">Text Color</span>
                    <input type="color" value={subtitleStyle.color} onChange={(e) => updateSubtitleStyle('sub1', { color: e.target.value })} className="w-6 h-6 rounded bg-transparent border-none cursor-pointer p-0" />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default PropertiesPanel;
