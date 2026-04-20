import axios from 'axios';

const API_BASE_URL = 'http://localhost:8000/api/v1';

export interface MediaAsset {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'image';
  original_path: string;
  extracted_audio_path?: string;
  duration?: number;
  metadata_json: any;
  created_at: string;
}

export const mediaApi = {
  upload: async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await axios.post<MediaAsset>(`${API_BASE_URL}/media/upload`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  },
  list: async () => {
    const response = await axios.get<MediaAsset[]>(`${API_BASE_URL}/media/`);
    return response.data;
  },
};

export interface SubtitleTrack {
  id: string;
  asset_id: string;
  language: string;
  is_generated: boolean;
  file_path: string;
  style_json: any;
  created_at: string;
}

export const subtitleApi = {
  testConnection: async (llmSettings: any) => {
    const response = await axios.post(`${API_BASE_URL}/subtitles/test-connection`, llmSettings);
    return response.data;
  },
  generate: async (assetId: string) => {
    const response = await axios.post(`${API_BASE_URL}/subtitles/generate/${assetId}`);
    return response.data;
  },
  translate: async (assetId: string, llmSettings: any) => {
    const response = await axios.post(`${API_BASE_URL}/subtitles/translate/${assetId}`, {
      ...llmSettings
    });
    return response.data;
  },
  list: async (assetId: string) => {
    const response = await axios.get<SubtitleTrack[]>(`${API_BASE_URL}/subtitles/${assetId}`);
    return response.data;
  },
  getContent: async (trackId: string) => {
    const response = await axios.get<{content: string}>(`${API_BASE_URL}/subtitles/content/${trackId}`);
    return response.data;
  },
  updateContent: async (trackId: string, content: string) => {
    const response = await axios.put(`${API_BASE_URL}/subtitles/content/${trackId}`, { content });
    return response.data;
  },
};

export interface RenderJob {
  id: string;
  project_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  output_path?: string;
  error_message?: string;
  created_at: string;
}

export interface VideoFileInfo {
  path: string;
  name: string;
  size: number;
  has_srt: boolean;
  srt_path?: string;
}

export const batchApi = {
  scanFolder: async (folderPath: string) => {
    const response = await axios.post<VideoFileInfo[]>(`${API_BASE_URL}/batch/scan-folder`, {
      folder_path: folderPath,
    });
    return response.data;
  },
  start: async (folderPath: string, profile: any, videos: string[]) => {
    const response = await axios.post(`${API_BASE_URL}/batch/start`, {
      folder_path: folderPath,
      profile,
      videos,
    });
    return response.data;
  },
  getStatus: async (jobId: string) => {
    const response = await axios.get(`${API_BASE_URL}/batch/status/${jobId}`);
    return response.data;
  },
};

export const renderApi = {
  start: async (projectId: string, timelineJson: any) => {
    const response = await axios.post<RenderJob>(`${API_BASE_URL}/render/`, {
      project_id: projectId,
      timeline_json: timelineJson,
    });
    return response.data;
  },
  getStatus: async (jobId: string) => {
    const response = await axios.get<RenderJob>(`${API_BASE_URL}/render/${jobId}`);
    return response.data;
  },
  getDownloadUrl: (jobId: string) => {
    return `${API_BASE_URL}/render/download/${jobId}`;
  },
};
