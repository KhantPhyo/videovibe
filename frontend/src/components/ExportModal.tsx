import React, { useState, useEffect } from 'react';
import { useEditorStore } from '../store/useEditorStore';
import { renderApi } from '../api';
import type { RenderJob } from '../api';
import { X, Loader2, Download, AlertCircle, CheckCircle2, Film } from 'lucide-react';

interface ExportModalProps {
  onClose: () => void;
}

const ExportModal: React.FC<ExportModalProps> = ({ onClose }) => {
  const { tracks, aspectRatio, resolution } = useEditorStore();
  const [job, setJob] = useState<RenderJob | null>(null);
  const [loading, setLoading] = useState(false);

  const handleStartRender = async () => {
    setLoading(true);
    try {
      const timelineJson = { 
        tracks,
        aspectRatio,
        resolution
      };
      const newJob = await renderApi.start('default-project', timelineJson);
      setJob(newJob);
    } catch (err) {
      console.error('Export failed', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let interval: any;
    if (job && (job.status === 'pending' || job.status === 'processing')) {
      interval = setInterval(async () => {
        try {
          const updatedJob = await renderApi.getStatus(job.id);
          setJob(updatedJob);
        } catch (err) {
          console.error('Failed to poll status', err);
        }
      }, 2000);
    }
    return () => clearInterval(interval);
  }, [job]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl overflow-hidden">
        <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
          <h3 className="font-semibold text-neutral-200 flex items-center gap-2">
            <Film size={18} className="text-purple-400" /> Export Video
          </h3>
          <button onClick={onClose} className="text-neutral-500 hover:text-white transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-8">
          {!job ? (
            <div className="text-center space-y-6">
              <div className="w-16 h-16 bg-purple-500/10 rounded-full flex items-center justify-center mx-auto">
                <Film size={32} className="text-purple-500" />
              </div>
              <div className="space-y-2">
                <p className="text-sm text-neutral-300">Ready to render your project?</p>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Your video will be rendered at 1080p with all applied effects and burned-in subtitles.
                </p>
              </div>
              <button 
                onClick={handleStartRender}
                disabled={loading}
                className="w-full py-3 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-lg font-bold text-sm transition-all shadow-lg"
              >
                {loading ? <Loader2 size={18} className="animate-spin mx-auto" /> : 'Start Export'}
              </button>
            </div>
          ) : (
            <div className="space-y-6 text-center">
              {job.status === 'processing' || job.status === 'pending' ? (
                <>
                  <Loader2 size={48} className="animate-spin text-purple-500 mx-auto" />
                  <div className="space-y-3">
                    <p className="text-sm font-medium text-neutral-200 uppercase tracking-widest">Rendering...</p>
                    <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-purple-500 transition-all duration-500" 
                        style={{ width: `${job.progress * 100}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-neutral-500 font-mono">Job ID: {job.id.substring(0, 8)}</p>
                  </div>
                </>
              ) : job.status === 'completed' ? (
                <>
                  <CheckCircle2 size={48} className="text-emerald-500 mx-auto" />
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-neutral-200">Export Complete!</p>
                    <p className="text-xs text-neutral-500">Your video is ready for download.</p>
                  </div>
                  <a 
                    href={renderApi.getDownloadUrl(job.id)}
                    download
                    className="flex items-center justify-center gap-2 w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-sm transition-all"
                  >
                    <Download size={18} /> Download Video
                  </a>
                </>
              ) : (
                <>
                  <AlertCircle size={48} className="text-red-500 mx-auto" />
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-neutral-200">Export Failed</p>
                    <p className="text-xs text-red-400/80">{job.error_message}</p>
                  </div>
                  <button 
                    onClick={() => setJob(null)}
                    className="w-full py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg text-xs font-medium"
                  >
                    Try Again
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ExportModal;
