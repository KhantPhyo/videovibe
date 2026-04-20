import { useState } from 'react';
import { useEditorStore } from '../store/useEditorStore';
import { Sparkles, Replace, Type, Music, Plus, Check } from 'lucide-react';

const EFFECT_CATEGORIES = [
  { id: 'video', name: 'Video Effects', icon: Sparkles, color: 'text-purple-400' },
  { id: 'transition', name: 'Transitions', icon: Replace, color: 'text-blue-400' },
  { id: 'text', name: 'Text Effects', icon: Type, color: 'text-pink-400' },
  { id: 'audio', name: 'Audio Filters', icon: Music, color: 'text-emerald-400' },
];

const EFFECTS_DB = {
  video: [
    'Brightness', 'Contrast', 'Saturation', 'Grayscale', 'Sepia', 
    'Vignette', 'Box Blur', 'Gaussian Blur', 'Sharpen', 'Edge Detect', 
    'Pixelate', 'Invert', 'Hue Rotate', 'Mirror Horizontal', 'Mirror Vertical', 'Old Film'
  ],
  transition: [
    'Crossfade', 'Dissolve', 'Fade to Black', 'Fade to White', 'Wipe Left', 
    'Wipe Right', 'Wipe Up', 'Wipe Down', 'Slide Left', 'Slide Right', 
    'Zoom In', 'Zoom Out', 'Rotate Wipe', 'Glitch Wipe', 'Pixelate Wipe'
  ],
  text: [
    'Outline', 'Drop Shadow', 'Glow', 'Background Box', 'Typewriter', 
    'Fade In Out', 'Bounce', 'Zoom Entry', 'Wave', 'Gradient', 
    'Bold/Italic', 'Underline', 'Kerning', 'Line Height', 'Scale Animation'
  ],
  audio: [
    'Volume Gain', 'Fade In', 'Fade Out', 'Reverb', 'Echo', 
    'Bass Boost', 'Treble Boost', 'Pitch Higher', 'Pitch Lower', 'Denoise', 
    'Limiter', 'Compressor', 'Flanger', 'Wah-wah', 'High-pass'
  ]
};

const EffectsPanel: React.FC = () => {
  const { selectedClipId, addEffectToClip, tracks } = useEditorStore();
  const [activeCat, setActiveCat] = useState('video');

  const selectedClip = tracks
    .flatMap(t => t.clips)
    .find(c => c.id === selectedClipId);

  const handleApplyEffect = (effect: string) => {
    if (!selectedClipId) return;
    addEffectToClip(selectedClipId, effect);
  };

  return (
    <div className="flex flex-col h-full bg-neutral-900 border-r border-neutral-800 w-72">
      <div className="flex border-b border-neutral-800">
        {EFFECT_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setActiveCat(cat.id)}
            className={`flex-1 py-3 flex flex-col items-center gap-1 transition-all ${
              activeCat === cat.id ? 'bg-neutral-800/50 border-b-2 border-purple-500' : 'opacity-40 hover:opacity-100'
            }`}
          >
            <cat.icon size={16} className={cat.color} />
            <span className="text-[9px] uppercase font-bold tracking-tighter">{(cat.id === 'transition' ? 'Trans' : cat.id)}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
        {!selectedClipId && activeCat !== 'text' ? (
          <div className="text-center py-20 text-neutral-600 space-y-2">
            <Sparkles size={24} className="mx-auto opacity-20" />
            <p className="text-[10px] leading-relaxed px-4 uppercase tracking-widest font-medium">
              Select a clip on the timeline to apply effects
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {(EFFECTS_DB as any)[activeCat].map((effect: string) => {
              const isApplied = selectedClip?.effects.some(e => e.type === effect);
              
              return (
                <button
                  key={effect}
                  onClick={() => handleApplyEffect(effect)}
                  className={`group relative h-20 rounded-lg border text-left p-2 transition-all overflow-hidden ${
                    isApplied 
                    ? 'bg-purple-600/20 border-purple-500/50 ring-1 ring-purple-500/30' 
                    : 'bg-neutral-800/40 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="text-[10px] font-bold text-neutral-300 group-hover:text-white leading-tight uppercase">
                    {effect}
                  </div>
                  
                  {isApplied && (
                    <div className="absolute bottom-1 right-1 bg-purple-500 rounded-full p-0.5">
                      <Check size={8} className="text-white" />
                    </div>
                  )}
                  
                  <div className="absolute -bottom-2 -right-2 opacity-10 group-hover:opacity-20 transition-opacity">
                    <Plus size={40} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default EffectsPanel;
