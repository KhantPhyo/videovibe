import os
# --- ULTIMATE PyTorch 2.6+ FIX ---
os.environ["TORCH_FORCE_WEIGHTS_ONLY_LOAD"] = "0"

import torch
import omegaconf
import typing
import collections
import whisperx
import gc
import librosa
import numpy as np
import srt
import yaml
from datetime import timedelta
from ..core.config import settings
from ..utils.myanmar_text import normalize_myanmar_unicode
from openai import OpenAI
from pyannote.audio import Pipeline

# 1. Monkeypatch torch.load globally
_original_load = torch.load
def _patched_load(*args, **kwargs):
    kwargs['weights_only'] = False
    return _original_load(*args, **kwargs)
torch.load = _patched_load

# 2. Add safe globals
safe_types = [
    omegaconf.listconfig.ListConfig,
    omegaconf.dictconfig.DictConfig,
    omegaconf.nodes.AnyNode,
    omegaconf.nodes.StringNode,
    omegaconf.nodes.IntegerNode,
    omegaconf.nodes.FloatNode,
    omegaconf.nodes.BooleanNode,
    omegaconf.nodes.Node,
    omegaconf.base.ContainerMetadata,
    omegaconf.base.Metadata,
    typing.Any,
    collections.OrderedDict,
]
try:
    import pyannote.audio
    safe_types.append(pyannote.audio.core.model.Model)
except: pass

torch.serialization.add_safe_globals(safe_types)

class SubtitleService:
    def __init__(self):
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        if os.uname().sysname == 'Darwin':
            self.device = "cpu"
            
        self.compute_type = "int8"
        self.hf_token = os.getenv("HF_TOKEN")
        self.models_dir = os.path.join(os.getcwd(), "srt_generatorTranslator", "models")

    def _setup_offline_config(self):
        diarize_config = os.path.join(self.models_dir, "speaker-diarization-3.1", "config.yaml")
        if not os.path.exists(diarize_config):
            return None

        try:
            with open(diarize_config, "r") as f:
                config = yaml.safe_load(f)

            local_segment_folder = os.path.join(self.models_dir, "segmentation-3.0")
            local_embedding_folder = os.path.join(self.models_dir, "wespeaker-voxceleb-resnet34-LM")

            if "pipeline" in config and "params" in config["pipeline"]:
                if "segmentation" in config["pipeline"]["params"]:
                    config["pipeline"]["params"]["segmentation"] = local_segment_folder
                if "embedding" in config["pipeline"]["params"]:
                    config["pipeline"]["params"]["embedding"] = local_embedding_folder

            local_config_path = os.path.join(settings.TEMP_DIR, "local_config.yaml")
            with open(local_config_path, "w") as f:
                yaml.dump(config, f)

            return local_config_path
        except Exception as e:
            print(f"Error setting up offline config: {e}")
            return None

    def transcribe(self, audio_path: str, asset_id: str, language: str = "en"):
        """Generate SRT using WhisperX with Speaker Diarization"""
        output_srt = str(settings.SUBTITLE_DIR / f"{asset_id}_{language}.srt")

        try:
            # Validate audio file exists and has content
            if not os.path.exists(audio_path):
                raise FileNotFoundError(f"Audio file not found: {audio_path}")
            if os.path.getsize(audio_path) < 1000:
                raise ValueError(f"Audio file is too small or empty ({os.path.getsize(audio_path)} bytes) — the source video may not have an audio track")

            # 1. Transcribe with WhisperX
            print(f"--- Loading WhisperX large-v3 ({self.device}) ---")
            model = whisperx.load_model("large-v3", self.device, compute_type=self.compute_type)

            audio_data, _ = librosa.load(audio_path, sr=16000)
            audio_np = audio_data.astype(np.float32)
            
            result = model.transcribe(audio_np, batch_size=1)
            
            # 2. Align
            model_a, metadata = whisperx.load_align_model(language_code=result["language"], device=self.device)
            result = whisperx.align(result["segments"], model_a, metadata, audio_np, self.device, return_char_alignments=False)
            
            gc.collect(); torch.cuda.empty_cache() if torch.cuda.is_available() else None; del model

            # Prepare audio for pyannote
            audio_tensor = torch.from_numpy(audio_np).unsqueeze(0)
            pyannote_audio = {"waveform": audio_tensor, "sample_rate": 16000}

            # 3. Speaker Diarization
            diarize_segments = None
            local_config = self._setup_offline_config()

            if local_config:
                print("--- Using Local/Offline Diarization Models ---")
                try:
                    pipeline = Pipeline.from_pretrained(local_config).to(torch.device(self.device))
                    diarize_segments = pipeline(pyannote_audio)
                    result = whisperx.assign_word_speakers(diarize_segments, result)
                except Exception as e:
                    print(f"Failed to use local diarization: {e}")

            if diarize_segments is None and self.hf_token:
                print("--- Running Speaker Diarization (via HF Token) ---")
                try:
                    diarize_model = whisperx.DiarizationPipeline(use_auth_token=self.hf_token, device=self.device)
                    diarize_segments = diarize_model(pyannote_audio)
                    result = whisperx.assign_word_speakers(diarize_segments, result)
                except Exception as e:
                    print(f"Failed diarization via token: {e}")

            # 4. Format to SRT
            subs = []
            for i, segment in enumerate(result["segments"]):
                speaker = segment.get("speaker", "Unknown")
                start = timedelta(seconds=segment["start"])
                end = timedelta(seconds=segment["end"])
                content = normalize_myanmar_unicode(f"[{speaker}] {segment['text'].strip()}")
                sub = srt.Subtitle(index=i+1, start=start, end=end, content=content)
                subs.append(sub)

            with open(output_srt, "w", encoding="utf-8") as f:
                f.write(srt.compose(subs))

            return output_srt
        except Exception as e:
            import traceback
            print(f"Transcription Error: {str(e) or repr(e)}")
            traceback.print_exc()
            raise

    def translate_to_myanmar(self, source_srt: str, asset_id: str, llm_settings: dict = None):
        """Translate SRT to Myanmar using user's professional prompt with batching for context"""
        output_srt = str(settings.SUBTITLE_DIR / f"{asset_id}_my.srt")
        
        base_url = llm_settings.get('baseUrl', 'http://localhost:1234/v1') if llm_settings else 'http://localhost:1234/v1'
        api_key = llm_settings.get('apiKey', 'lm-studio') if llm_settings else 'lm-studio'
        model_name = llm_settings.get('model', 'google/gemma-4-26b-a4b') if llm_settings else 'google/gemma-4-26b-a4b'

        provider = llm_settings.get('provider', 'local') if llm_settings else 'local'
        if provider == 'gemini':
            base_url = "https://generativelanguage.googleapis.com/v1beta/openai/"
        elif provider == 'openrouter':
            base_url = "https://openrouter.ai/api/v1"
        elif provider == 'moonshot':
            base_url = "https://api.moonshot.cn/v1"

        client = OpenAI(base_url=base_url, api_key=api_key)
        
        with open(source_srt, "r", encoding="utf-8") as f:
            content = f.read()
        
        all_subs = list(srt.parse(content))
        batch_size = 20
        translated_subs = []

        print(f"--- Starting Batch Translation: {len(all_subs)} blocks, batch size {batch_size} ---")

        for i in range(0, len(all_subs), batch_size):
            batch = all_subs[i : i + batch_size]
            batch_text = "\n\n".join([f"ID: {s.index}\n{s.content}" for s in batch])
            
            prompt = f"""
You are a professional subtitle translator and formatter.
Translate the following subtitle blocks into natural, fluent Myanmar.

Rules:
- Translate each block accurately while maintaining context between them.
- Use natural, conversational Myanmar suitable for video subtitles.
- Preserve speaker labels (e.g., [Speaker 0]) if present.
- Keep the translation concise (max 2 lines per block).
- Return the translations in the EXACT same format as input, preserving the "ID: X" markers.
- DO NOT add any explanations or extra text.

Input Blocks:
{batch_text}
""".strip()

            try:
                response = client.chat.completions.create(
                    model=model_name,
                    messages=[
                        {"role": "system", "content": "You are a professional translator and subtitle specialist."},
                        {"role": "user", "content": prompt}
                    ],
                    temperature=0.3
                )
                
                result_text = response.choices[0].message.content.strip()
                # Simple parsing of ID: X format
                blocks = result_text.split("ID: ")
                for block in blocks:
                    if not block.strip(): continue
                    parts = block.strip().split("\n", 1)
                    if len(parts) >= 2:
                        idx = int(parts[0].strip())
                        content = normalize_myanmar_unicode(parts[1].strip())
                        
                        # Find original sub to keep timing
                        original_sub = next((s for s in batch if s.index == idx), None)
                        if original_sub:
                            new_sub = srt.Subtitle(
                                index=original_sub.index,
                                start=original_sub.start,
                                end=original_sub.end,
                                content=content
                            )
                            translated_subs.append(new_sub)

                print(f"Processed batch {i//batch_size + 1}/{(len(all_subs)-1)//batch_size + 1}")

            except Exception as e:
                print(f"Error translating batch starting at {i}: {e}")
                # Fallback: add original subs for this batch so we don't lose data
                translated_subs.extend(batch)

        # Sort by index just in case LLM reordered them
        translated_subs.sort(key=lambda x: x.index)

        with open(output_srt, "w", encoding="utf-8") as f:
            f.write(srt.compose(translated_subs))
            
        return output_srt

subtitle_service = SubtitleService()
