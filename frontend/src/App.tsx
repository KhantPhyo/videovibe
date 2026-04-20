import { useState } from 'react'
import MediaLibrary from './components/MediaLibrary'
import Timeline from './components/Timeline'
import PreviewPlayer from './components/PreviewPlayer'
import PropertiesPanel from './components/PropertiesPanel'
import ExportModal from './components/ExportModal'
import EffectsPanel from './components/EffectsPanel'
import BatchPanel from './components/BatchPanel'

function App() {
  const [showExport, setShowExport] = useState(false);
  const [showBatch, setShowBatch] = useState(false);

  return (
    <div className="flex flex-col h-screen bg-black text-white overflow-hidden font-sans">
      {/* Header */}
      <header className="h-12 border-b border-neutral-800 flex items-center justify-between px-4 bg-neutral-900/50 relative z-20">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-purple-600 rounded flex items-center justify-center font-bold text-xs shadow-lg shadow-purple-500/20">V</div>
          <span className="font-bold text-sm tracking-tight italic bg-gradient-to-r from-white to-neutral-400 bg-clip-text text-transparent">VideoVibe</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowBatch(true)}
            className="text-[11px] bg-neutral-800 hover:bg-neutral-700 active:scale-95 px-4 py-1.5 rounded font-bold transition-all border border-neutral-700 hover:border-purple-500 uppercase tracking-wider text-neutral-300"
          >
            Batch
          </button>
          <button
            onClick={() => setShowExport(true)}
            className="text-[11px] bg-purple-600 hover:bg-purple-500 active:scale-95 px-4 py-1.5 rounded font-bold transition-all shadow-[0_0_15px_rgba(168,85,247,0.2)] uppercase tracking-wider"
          >
            Export Video
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebars Container */}
        <div className="flex h-full">
          <MediaLibrary />
          <EffectsPanel />
        </div>

        {/* Center - Preview and Editor */}
        <div className="flex-1 flex flex-col bg-neutral-950 overflow-hidden relative">
          <PreviewPlayer />
          <Timeline />
        </div>

        {/* Right Sidebar - Properties */}
        <PropertiesPanel />
      </div>

      {showExport && <ExportModal onClose={() => setShowExport(false)} />}
      {showBatch && <BatchPanel onClose={() => setShowBatch(false)} />}
    </div>
  )
}

export default App
