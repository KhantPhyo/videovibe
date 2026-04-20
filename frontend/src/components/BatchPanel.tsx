import React, { useState, useEffect, useRef } from 'react';
import { X, FolderOpen, Play, CheckCircle, AlertCircle, Loader2, FileVideo, FileText } from 'lucide-react';
import { batchApi } from '../api';
import type { VideoFileInfo } from '../api';
import { useProfileStore } from '../store/useProfileStore';

interface BatchPanelProps {
  onClose: () => void;
}

const BatchPanel: React.FC<BatchPanelProps> = ({ onClose }) => {
  const { profiles, activeProfileId } = useProfileStore();
  const [folderPath, setFolderPath] = useState('');
  const [videos, setVideos] = useState<VideoFileInfo[]>([]);
  const [selectedVideos, setSelectedVideos] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [batchJobId, setBatchJobId] = useState<string | null>(null);
  const [batchStatus, setBatchStatus] = useState<any>(null);
  const [selectedProfileId, setSelectedProfileId] = useState(activeProfileId || '');
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number>(0);

  const handleScanFolder = async () => {
    if (!folderPath.trim()) return;
    setScanning(true);
    setError(null);
    try {
      const results = await batchApi.scanFolder(folderPath.trim());
      setVideos(results);
      setSelectedVideos(new Set(results.map((v) => v.path)));
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to scan folder');
    } finally {
      setScanning(false);
    }
  };

  const toggleVideo = (path: string) => {
    setSelectedVideos((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleStartBatch = async () => {
    const profile = profiles.find((p) => p.id === selectedProfileId);
    if (!profile) {
      setError('Please select a profile first');
      return;
    }
    if (selectedVideos.size === 0) {
      setError('No videos selected');
      return;
    }

    setProcessing(true);
    setError(null);
    try {
      const res = await batchApi.start(folderPath, profile, Array.from(selectedVideos));
      setBatchJobId(res.job_id);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to start batch');
      setProcessing(false);
    }
  };

  // Poll batch status
  useEffect(() => {
    if (!batchJobId) return;

    const poll = async () => {
      try {
        const status = await batchApi.getStatus(batchJobId);
        setBatchStatus(status);
        if (status.status === 'completed' || status.status === 'completed_with_errors') {
          setProcessing(false);
          return;
        }
      } catch {
        // ignore poll errors
      }
      pollRef.current = window.setTimeout(poll, 3000);
    };
    poll();

    return () => clearTimeout(pollRef.current);
  }, [batchJobId]);

  const formatSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-8">
      <div className="bg-neutral-900 border border-neutral-700 rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-neutral-800">
          <h2 className="text-sm font-bold uppercase tracking-widest text-neutral-300">Batch Automation</h2>
          <button onClick={onClose} className="text-neutral-500 hover:text-white"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Folder Input */}
          <div className="space-y-2">
            <label className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold">Source Folder</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={folderPath}
                onChange={(e) => setFolderPath(e.target.value)}
                placeholder="/path/to/video/folder"
                className="flex-1 bg-neutral-800 text-xs rounded px-3 py-2 border border-neutral-700 outline-none focus:border-purple-500 text-neutral-300 font-mono"
              />
              <button
                onClick={handleScanFolder}
                disabled={scanning || !folderPath.trim()}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white text-[10px] font-bold uppercase tracking-wider rounded transition-colors flex items-center gap-2"
              >
                {scanning ? <Loader2 size={12} className="animate-spin" /> : <FolderOpen size={12} />}
                Scan
              </button>
            </div>
          </div>

          {/* Profile Selector */}
          <div className="space-y-2">
            <label className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold">Apply Profile</label>
            {profiles.length === 0 ? (
              <p className="text-[11px] text-neutral-600">No profiles saved. Go to Project tab to create one.</p>
            ) : (
              <select
                value={selectedProfileId}
                onChange={(e) => setSelectedProfileId(e.target.value)}
                className="w-full bg-neutral-800 text-xs rounded p-2 border border-neutral-700 outline-none focus:border-purple-500 text-neutral-300"
              >
                <option value="">Select a profile...</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded text-[11px] text-red-400">
              <AlertCircle size={14} /> {error}
            </div>
          )}

          {/* Video List */}
          {videos.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold">
                  Videos ({selectedVideos.size}/{videos.length} selected)
                </label>
                <button
                  onClick={() => {
                    if (selectedVideos.size === videos.length) setSelectedVideos(new Set());
                    else setSelectedVideos(new Set(videos.map((v) => v.path)));
                  }}
                  className="text-[9px] text-purple-400 hover:text-purple-300 font-bold uppercase"
                >
                  {selectedVideos.size === videos.length ? 'Deselect All' : 'Select All'}
                </button>
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1 custom-scrollbar">
                {videos.map((v) => (
                  <label
                    key={v.path}
                    className={`flex items-center gap-3 p-2 rounded border cursor-pointer transition-all ${
                      selectedVideos.has(v.path)
                        ? 'bg-purple-600/10 border-purple-500/30'
                        : 'bg-neutral-800/30 border-neutral-800 hover:border-neutral-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedVideos.has(v.path)}
                      onChange={() => toggleVideo(v.path)}
                      className="accent-purple-500"
                    />
                    <FileVideo size={14} className="text-neutral-500 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-bold text-neutral-300 truncate">{v.name}</p>
                      <p className="text-[9px] text-neutral-600 font-mono">{formatSize(v.size)}</p>
                    </div>
                    {v.has_srt && (
                      <span className="flex items-center gap-1 text-[9px] text-green-400 font-bold">
                        <FileText size={10} /> SRT
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Batch Progress */}
          {batchStatus && (
            <div className="space-y-2 border-t border-neutral-800 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-neutral-500 font-bold">Progress</span>
                <span className="text-[11px] text-neutral-400">
                  {batchStatus.completed + batchStatus.failed} / {batchStatus.total}
                </span>
              </div>
              <div className="w-full h-2 bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-purple-500 transition-all duration-500 rounded-full"
                  style={{ width: `${((batchStatus.completed + batchStatus.failed) / batchStatus.total) * 100}%` }}
                />
              </div>

              {batchStatus.results?.length > 0 && (
                <div className="max-h-32 overflow-y-auto space-y-1 custom-scrollbar mt-2">
                  {batchStatus.results.map((r: any, i: number) => (
                    <div key={i} className={`flex items-center gap-2 text-[10px] p-1.5 rounded ${r.status === 'success' ? 'text-green-400' : 'text-red-400'}`}>
                      {r.status === 'success' ? <CheckCircle size={10} /> : <AlertCircle size={10} />}
                      <span className="truncate">{r.video}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-neutral-800 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-neutral-400 hover:text-white transition-colors"
          >
            Close
          </button>
          <button
            onClick={handleStartBatch}
            disabled={processing || selectedVideos.size === 0 || !selectedProfileId}
            className="px-6 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white text-[10px] font-bold uppercase tracking-wider rounded transition-all flex items-center gap-2"
          >
            {processing ? (
              <><Loader2 size={12} className="animate-spin" /> Processing...</>
            ) : (
              <><Play size={12} /> Start Batch</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default BatchPanel;
