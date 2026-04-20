# VideoVibe Core Specification

This document serves as the master reference for all implemented and planned features, effects, and parameters in the VideoVibe application.

## 1. Core Features
- [x] **Media Import**: Drag-and-drop video/audio upload. Non-destructive storage.
- [x] **Audio Extraction**: Automatic MP3 extraction from uploaded videos.
- [x] **Multi-Track Timeline**: V1 (Base), V2 (Overlay), A1 (Audio), Subtitles.
- [x] **Interactive Editing**: Split, Trim, Delete, Move clips.
- [x] **AI Subtitle Generator**: Local WhisperX integration with word-level alignment.
- [x] **AI Subtitle Translator**: Local Qwen 3.5 35B integration for English to Myanmar translation.
- [x] **Manual Subtitle Editor**: Direct text correction for generated SRT files.
- [x] **Render Engine**: FFmpeg-powered export with complex filter chaining.

## 2. Properties & Parameters

### Video Clip Parameters (Properties Panel)
| Parameter | Default | Range | Description |
|-----------|---------|-------|-------------|
| Scale | 1.0 | 0.1 - 3.0 | Resizes the video clip. |
| Opacity | 1.0 | 0.0 - 1.0 | Transparency level. |
| Rotation | 0 | 0 - 360 | Degree rotation. |
| Volume | 1.0 | 0.0 - 2.0 | Audio gain for the clip. |
| X / Y Position | 0, 0 | - | Coordinates for Overlay (V2) clips. |

### Subtitle Styling (Properties Panel)
| Parameter | Default | Range | Description |
|-----------|---------|-------|-------------|
| Font Size | 24 | 12 - 120 | Size of rendered text. |
| Text Color | #FFFFFF | Hex | Color of the font. |
| Blur Frame Height | 100 | 50 - 300 | Height of the blurred masking box. |
| Blur Frame Width | 100% | 50 - 100% | Width of the blurred masking box. |
| Blur Intensity | 10 | 0 - 50 | FFmpeg boxblur power. |
| Frame Opacity | 0.5 | 0.0 - 1.0 | Transparency of the blurred box. |

### Project Export Parameters
| Parameter | Options | Description |
|-----------|---------|-------------|
| Aspect Ratio | 16:9, 9:16 | Portrait or Landscape output. |
| Resolution | 720p, 1080p | Final output quality. |

## 3. Effects Library (60+ Total)

### Video Effects (15+)
- Brightness, Contrast, Saturation, Grayscale, Sepia, Vignette, Box Blur, Gaussian Blur, Sharpen, Edge Detect, Pixelate, Invert, Hue Rotate, Mirror (H/V), Old Film.

### Transitions (15+)
- Crossfade, Dissolve, Fade to Black, Fade to White, Wipes (Left, Right, Up, Down), Slide (Left, Right), Zoom (In, Out), Rotate Wipe, Glitch Wipe, Pixelate Wipe.

### Text Effects (15+)
- Outline (Stroke), Drop Shadow, Glow, Background Box (Blurred), Typewriter, Fade In/Out, Bounce, Zoom Entry, Wave, Gradient, Bold/Italic, Underline, Kerning, Line Height, Scale Animation.

### Audio Filters (15+)
- Volume Gain, Fade In, Fade Out, Reverb, Echo, Bass Boost, Treble Boost, Pitch Higher, Pitch Lower, Denoise, Limiter, Compressor, Flanger, Wah-wah, High-pass.

## 4. Local AI Integration Flow
1. **WhisperX**: Extract audio -> Load `large-v2` -> Transcribe -> Format to SRT.
2. **Qwen 3.5**: Parse SRT -> Batch text -> Local LLM Completion -> Reconstruct Myanmar SRT.
