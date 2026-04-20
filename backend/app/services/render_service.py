import os
import json
import srt
import subprocess
from ..core.config import settings
from ..core.db import SessionLocal
from ..models.media import MediaAsset
from ..models.subtitles import SubtitleTrack
from sqlalchemy import select

# Map UI fontFamily names to bundled font files. Padauk is always used for
# Myanmar content because it is the only font we ship that has proper
# Myanmar OpenType tables (GSUB/GPOS) for complex shaping.
BUNDLED_FONTS = {
    "Padauk": "Padauk-Regular.ttf",
    "Padauk Bold": "Padauk-Bold.ttf",
}

class RenderService:
    def _resolve_font_path(self, font_family: str, bold: bool = False) -> str:
        """Resolve a font family name to an actual .ttf path on disk.

        We always prefer the bundled Padauk because the system-installed
        fonts on the render host may not contain Myanmar shaping tables.
        """
        fonts_dir = str(settings.STORAGE_DIR / "fonts")
        filename = BUNDLED_FONTS.get(font_family)
        if filename:
            candidate = os.path.join(fonts_dir, filename)
            if os.path.exists(candidate):
                return candidate
        # Fallback: Padauk Regular (safe default for Myanmar + Latin)
        return os.path.join(fonts_dir, "Padauk-Regular.ttf")

    def _render_subtitle_video(self, subtitles, style, target_w, target_h, out_dir, job_id):
        """Pre-render all subtitle cues into a single transparent MOV video
        using Pillow + libraqm for text shaping, then ffmpeg concat demuxer
        to assemble. Returns the path to the subtitle overlay video, or None.

        Each subtitle cue is rendered onto a FULL-FRAME transparent canvas
        (target_w x target_h) with the text already positioned. A transparent
        blank frame fills gaps between cues. This lets ffmpeg overlay the
        entire subtitle track with a single overlay filter instead of N.
        """
        from PIL import Image, ImageDraw, ImageFont
        from ..utils.myanmar_text import is_myanmar_text, normalize_myanmar_unicode

        if not subtitles:
            return None

        # Scaling: UI uses a reference preview box; scale font to target video.
        is_portrait = target_w < target_h
        ref_h = 800 if is_portrait else 450
        scale = target_h / ref_h

        ui_font_size = style.get('fontSize', 24)
        font_size = max(12, int(ui_font_size * scale))

        stroke_width_ui = int(style.get('strokeWidth', 0) or 0)
        stroke_width = max(0, int(stroke_width_ui * scale))
        shadow_blur_ui = int(style.get('shadowBlur', 0) or 0)
        shadow_offset = max(0, int(shadow_blur_ui * scale))

        def parse_hex(hex_color, default_rgb=(255, 255, 255)):
            if not hex_color:
                return default_rgb + (255,)
            hex_color = hex_color.lstrip('#')
            if len(hex_color) == 6:
                r = int(hex_color[0:2], 16)
                g = int(hex_color[2:4], 16)
                b = int(hex_color[4:6], 16)
                return (r, g, b, 255)
            return default_rgb + (255,)

        fill_color = parse_hex(style.get('color', '#FFFFFF'))
        stroke_color = parse_hex(style.get('strokeColor', '#000000'), (0, 0, 0))
        shadow_color = parse_hex(style.get('shadowColor', '#000000'), (0, 0, 0))

        default_font_path = self._resolve_font_path(style.get('fontFamily', 'Padauk'))
        myanmar_font_path = self._resolve_font_path('Padauk')
        default_font = ImageFont.truetype(default_font_path, font_size)
        myanmar_font = ImageFont.truetype(myanmar_font_path, font_size)

        center_x = int(target_w * (style.get('x', 50) / 100))
        center_y = int(target_h * (style.get('y', 85) / 100))

        max_width_px = int(target_w * (style.get('width', 90) / 100)) - 20
        if max_width_px < 100:
            max_width_px = target_w - 40

        os.makedirs(out_dir, exist_ok=True)

        def line_bbox(draw, text, font):
            bbox = draw.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
            return bbox[2] - bbox[0], bbox[3] - bbox[1], bbox[0], bbox[1]

        _measure_img = Image.new("RGBA", (4, 4), (0, 0, 0, 0))
        _mdraw = ImageDraw.Draw(_measure_img)

        # Create one blank transparent PNG for gaps
        blank_path = os.path.join(out_dir, f"{job_id}_blank.png")
        Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0)).save(blank_path)

        # Build concat entries: list of (png_path, duration_seconds)
        concat_entries = []
        last_end = 0.0

        for idx, sub in enumerate(subtitles):
            start = sub.start.total_seconds()
            end = sub.end.total_seconds()
            if end <= start:
                continue

            raw_text = sub.content or ""
            raw_text = normalize_myanmar_unicode(raw_text)
            has_mm = is_myanmar_text(raw_text)
            font = myanmar_font if has_mm else default_font

            # Word wrap
            manual_lines = raw_text.split("\n")
            wrapped_lines = []
            for ml in manual_lines:
                if not ml.strip():
                    wrapped_lines.append("")
                    continue
                words = ml.split(" ")
                current = ""
                for word in words:
                    candidate = word if not current else current + " " + word
                    cw, _, _, _ = line_bbox(_mdraw, candidate, font)
                    if cw <= max_width_px or not current:
                        current = candidate
                    else:
                        wrapped_lines.append(current)
                        current = word
                if current:
                    wrapped_lines.append(current)

            if not wrapped_lines:
                continue

            # Measure text block
            line_metrics = []
            max_line_w = 0
            for line in wrapped_lines:
                if line == "":
                    line_metrics.append((0, int(font_size * 0.6), 0, 0))
                    continue
                w, h, ox, oy = line_bbox(_mdraw, line, font)
                line_metrics.append((w, h, ox, oy))
                if w > max_line_w:
                    max_line_w = w

            line_gap = int(font_size * 0.25)
            total_h = sum(m[1] for m in line_metrics) + line_gap * (len(line_metrics) - 1)

            pad = stroke_width + shadow_offset + 6
            text_w = max_line_w + pad * 2
            text_h = total_h + pad * 2
            if text_w <= 0 or text_h <= 0:
                continue

            # Overlay position (top-left), clamped
            ox_px = max(0, min(center_x - text_w // 2, target_w - text_w))
            oy_px = max(0, min(center_y - text_h // 2, target_h - text_h))

            # Render on full-frame canvas
            img = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
            draw = ImageDraw.Draw(img)

            y_cursor = oy_px + pad
            for line, (lw, lh, lox, loy) in zip(wrapped_lines, line_metrics):
                if line == "":
                    y_cursor += lh + line_gap
                    continue
                lx = ox_px + (text_w - lw) // 2 - lox
                ly = y_cursor - loy

                if shadow_offset > 0:
                    draw.text((lx + shadow_offset, ly + shadow_offset), line, font=font, fill=shadow_color)

                draw.text(
                    (lx, ly), line, font=font, fill=fill_color,
                    stroke_width=stroke_width if stroke_width > 0 else 0,
                    stroke_fill=stroke_color,
                )
                y_cursor += lh + line_gap

            png_path = os.path.join(out_dir, f"{job_id}_sub_{idx:05d}.png")
            img.save(png_path)

            # Insert blank gap if needed
            gap = start - last_end
            if gap > 0.01:
                concat_entries.append((blank_path, gap))

            concat_entries.append((png_path, end - start))
            last_end = end

        if not concat_entries:
            return None

        # Write ffmpeg concat demuxer file
        concat_file = os.path.join(out_dir, f"{job_id}_concat.txt")
        with open(concat_file, "w") as f:
            for path, dur in concat_entries:
                # ffmpeg concat demuxer format
                f.write(f"file '{os.path.abspath(path)}'\n")
                f.write(f"duration {dur:.4f}\n")
            # Repeat last entry to avoid ffmpeg concat duration bug
            if concat_entries:
                f.write(f"file '{os.path.abspath(concat_entries[-1][0])}'\n")

        # Encode subtitle overlay as a single transparent MOV (qtrle supports RGBA)
        sub_video_path = os.path.join(out_dir, f"{job_id}_subs.mov")
        encode_cmd = [
            "ffmpeg", "-y",
            "-f", "concat", "-safe", "0", "-i", concat_file,
            "-vf", f"fps=30,format=rgba",
            "-c:v", "qtrle",
            "-an",
            sub_video_path,
        ]
        print(f"Encoding subtitle video: {' '.join(encode_cmd)}")
        result = subprocess.run(encode_cmd, capture_output=True, text=True)
        if result.returncode != 0:
            print(f"Subtitle video encode failed:\n{result.stderr}")
            return None

        return sub_video_path

    async def render_timeline(self, job_id: str, timeline_json: dict):
        print(f"--- RENDER START: {job_id[:8]} ---")
        output_file = os.path.abspath(str(settings.EXPORT_DIR / f"{job_id}.mp4"))
        cwd = os.getcwd()
        
        # 1. Collect all tracks
        tracks = timeline_json.get('tracks', [])
        v1_track = next((t for t in tracks if t['id'] == 'v1'), None)
        v2_track = next((t for t in tracks if t['id'] == 'v2'), None)
        a1_track = next((t for t in tracks if t['id'] == 'a1'), None)
        sub_track = next((t for t in tracks if t['type'] == 'subtitle'), None)

        if not v1_track or not v1_track['clips']:
            raise Exception("No video clips on V1 track")

        # 2. Prepare Subtitles - pre-render all cues into a single transparent
        # overlay video using Pillow + libraqm + ffmpeg concat. This replaces
        # the old per-cue overlay chain (N inputs + N overlay filters) with a
        # single input + single overlay filter, dramatically faster for ffmpeg.
        subtitle_video_path = None
        if sub_track and sub_track.get('subtitleStyle'):
            style = sub_track['subtitleStyle']
            active_id = style.get('activeSubtitleTrackId')
            if active_id:
                async with SessionLocal() as session:
                    res = await session.execute(select(SubtitleTrack).where(SubtitleTrack.id == active_id))
                    sub_rec = res.scalars().first()
                    if sub_rec:
                        with open(sub_rec.file_path, "r", encoding="utf-8") as f:
                            sub_data = list(srt.parse(f.read()))

                        is_portrait = timeline_json.get('aspectRatio') == '9:16'
                        target_w = 1080 if is_portrait else 1920
                        target_h = 1920 if is_portrait else 1080

                        sub_tmp_dir = os.path.abspath(str(settings.TEMP_DIR / f"{job_id}_subs"))
                        subtitle_video_path = self._render_subtitle_video(
                            sub_data, style, target_w, target_h, sub_tmp_dir, job_id,
                        )

        # 3. Build FFmpeg Filter Graph
        inputs = []
        filter_complex = []
        
        # Resolution already calculated if subtitles were present, but ensure it's here
        is_portrait = timeline_json.get('aspectRatio') == '9:16'
        target_w = 1080 if is_portrait else 1920
        target_h = 1920 if is_portrait else 1080
        
        asset_map = {} # Map assetId to input index

        def get_input_idx(asset_id):
            if asset_id in asset_map: return asset_map[asset_id]
            return None

        # Gather all unique assets
        all_clips = []
        if v1_track: all_clips.extend(v1_track['clips'])
        if v2_track: all_clips.extend(v2_track['clips'])
        if a1_track: all_clips.extend(a1_track['clips'])

        unique_asset_ids = list(set(c['assetId'] for c in all_clips))
        
        async with SessionLocal() as session:
            for aid in unique_asset_ids:
                res = await session.execute(select(MediaAsset).where(MediaAsset.id == aid))
                asset = res.scalars().first()
                if asset:
                    # len(inputs)//2 gives the ffmpeg input index (each input = "-i" + path pair)
                    asset_map[aid] = len(inputs) // 2
                    inputs.append("-i")
                    inputs.append(os.path.relpath(asset.original_path, cwd))

        # Build V1 Base Track
        v1_v_outputs = []
        v1_a_outputs = []
        for i, clip in enumerate(v1_track['clips']):
            in_idx = get_input_idx(clip['assetId'])
            v_out = f"v1_{i}"
            a_out = f"a1_{i}"
            filter_complex.append(
                f"[{in_idx}:v]trim=start={clip['sourceStart']}:duration={clip['duration']},"
                f"setpts=PTS-STARTPTS,scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,"
                f"pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:black[{v_out}]"
            )
            filter_complex.append(
                f"[{in_idx}:a]atrim=start={clip['sourceStart']}:duration={clip['duration']},"
                f"asetpts=PTS-STARTPTS[{a_out}]"
            )
            v1_v_outputs.append(v_out)
            v1_a_outputs.append(a_out)

        # Concat V1
        if len(v1_v_outputs) > 1:
            concat_v = "".join(f"[{v}]" for v in v1_v_outputs)
            concat_a = "".join(f"[{a}]" for a in v1_a_outputs)
            filter_complex.append(f"{concat_v}{concat_a}concat=n={len(v1_v_outputs)}:v=1:a=1[v1_base][a1_base]")
        else:
            filter_complex.append(f"[{v1_v_outputs[0]}]copy[v1_base]")
            filter_complex.append(f"[{v1_a_outputs[0]}]acopy[a1_base]")

        current_v = "v1_base"
        current_a = "a1_base"

        # V2 Overlay Track (with optional chroma key)
        if v2_track and v2_track['clips']:
            for i, clip in enumerate(v2_track['clips']):
                in_idx = get_input_idx(clip['assetId'])
                v2_out = f"v2_{i}"
                props = clip.get('properties', {})
                scale = props.get('scale', 1.0)
                v2_w = int(target_w * scale)
                v2_h = int(target_h * scale)

                # Build V2 filter chain: trim -> scale -> (optional colorkey)
                v2_chain = (
                    f"[{in_idx}:v]trim=start={clip['sourceStart']}:duration={clip['duration']},"
                    f"setpts=PTS-STARTPTS+{clip['startTime']}/TB,"
                    f"scale={v2_w}:{v2_h}"
                )

                # Chroma key: apply ffmpeg colorkey filter to remove
                # green/blue screen backgrounds from the overlay clip.
                ck = props.get('chromaKey', {})
                if ck.get('enabled'):
                    ck_color = ck.get('color', '#00ff00').lstrip('#')
                    # Ensure 6-char hex
                    if len(ck_color) != 6:
                        ck_color = '00ff00'
                    similarity = max(0.01, min(1.0, float(ck.get('similarity', 0.3))))
                    blend_val = max(0.0, min(1.0, float(ck.get('blend', 0.1))))
                    v2_chain += (
                        f",colorkey=color=0x{ck_color}:similarity={similarity:.2f}:blend={blend_val:.2f},"
                        f"format=rgba"
                    )

                v2_chain += f"[{v2_out}]"
                filter_complex.append(v2_chain)

                next_v = f"v_ov_{i}"
                # Position: use clip properties x/y (percentage-based) or center
                ox = props.get('x', 0)
                oy = props.get('y', 0)
                x = int(target_w * (ox / 100)) if ox else int((target_w - v2_w) / 2)
                y = int(target_h * (oy / 100)) if oy else int((target_h - v2_h) / 2)

                filter_complex.append(
                    f"[{current_v}][{v2_out}]overlay=x={x}:y={y}:"
                    f"enable='between(t,{clip['startTime']},{clip['startTime']+clip['duration']})':"
                    f"format=auto[{next_v}]"
                )
                current_v = next_v

        # A1 Extra Audio Track
        if a1_track and a1_track['clips']:
            a1_mixed_inputs = [current_a]
            for i, clip in enumerate(a1_track['clips']):
                in_idx = get_input_idx(clip['assetId'])
                a_out = f"a_ext_{i}"
                filter_complex.append(
                    f"[{in_idx}:a]atrim=start={clip['sourceStart']}:duration={clip['duration']},"
                    f"asetpts=PTS-STARTPTS+{clip['startTime']}/TB[{a_out}]"
                )
                a1_mixed_inputs.append(a_out)
            
            # Mix all audio
            mix_str = "".join(f"[{a}]" for a in a1_mixed_inputs)
            filter_complex.append(f"{mix_str}amix=inputs={len(a1_mixed_inputs)}[a_final]")
            current_a = "a_final"

        # 4. Blur Frame (Masking original subtitles)
        if sub_track and sub_track.get('subtitleStyle'):
            s = sub_track['subtitleStyle']
            blur_intensity = s.get('blurIntensity', 10)
            
            if blur_intensity > 0:
                # SCALING LOGIC: Match UI exactly
                is_portrait = target_w < target_h
                ref_h = 800 if is_portrait else 450
                scale_y = target_h / ref_h
                
                box_h = int(s.get('height', 100) * scale_y)
                box_w = int(target_w * (s.get('width', 90) / 100))
                
                center_x = int(target_w * (s.get('x', 50) / 100))
                center_y = int(target_h * (s.get('y', 85) / 100))
                
                box_x = center_x - (box_w // 2)
                box_y = center_y - (box_h // 2)
                
                # FFmpeg boxblur limit: chroma_radius must be <= 25 in some builds
                safe_blur = min(blur_intensity, 25)
                opacity = s.get('backgroundOpacity', 0.5)
                
                # High quality blur and dark tint logic:
                blur_filter = f"boxblur=luma_radius={safe_blur}:luma_power=2:chroma_radius={safe_blur}:chroma_power=2"
                
                filter_complex.append(
                    f"[{current_v}]split[v_orig][v_to_blur];"
                    f"[v_to_blur]crop={box_w}:{box_h}:{box_x}:{box_y},{blur_filter}[v_blurred_patch];"
                    f"[v_orig]drawbox=x={box_x}:y={box_y}:w={box_w}:h={box_h}:color=black@{opacity}:t=fill[v_tinted];"
                    f"[v_tinted][v_blurred_patch]overlay={box_x}:{box_y}:enable='between(t,0,99999)'[v_masked]"
                )
                current_v = "v_masked"

        # 5. Burn-in Subtitles via a single transparent overlay video.
        # All subtitle cues were pre-composited into one MOV (RGBA qtrle)
        # by _render_subtitle_video(). This replaces the old N-input
        # N-overlay chain with a single input + single overlay, which is
        # dramatically faster for ffmpeg (seconds vs minutes for 30+ cues).
        if subtitle_video_path:
            sub_in_idx = sum(1 for x in inputs if x == "-i")
            inputs.extend(["-i", subtitle_video_path])

            next_v = "v_subtitled"
            filter_complex.append(
                f"[{current_v}][{sub_in_idx}:v]overlay=0:0:shortest=1:format=auto[{next_v}]"
            )
            current_v = next_v

        cmd = [
            "ffmpeg", "-y"
        ] + inputs + [
            "-filter_complex", ";".join(filter_complex),
            "-map", f"[{current_v}]",
            "-map", f"[{current_a}]",
            "-vcodec", "libx264",
            "-acodec", "aac",
            "-pix_fmt", "yuv420p",
            "-r", "30",
            "-shortest",
            output_file
        ]

        print(f"Executing Complex FFmpeg: {' '.join(cmd)}")
        
        process = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        stdout, stderr = process.communicate()

        if process.returncode != 0:
            print(f"--- FFMPEG FAILURE ---\n{stderr}")
            raise Exception(f"FFmpeg failed with return code {process.returncode}")

        print(f"--- RENDER SUCCESS: {output_file} ---")
        return output_file

render_service = RenderService()
