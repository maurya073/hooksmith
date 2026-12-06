"""ffmpeg: turn an uploaded clip into a 1080x1920 Reel with hook text, optional captions and optional music."""
import json
import subprocess
import tempfile
import textwrap
from pathlib import Path

from . import config as C


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)],
                         capture_output=True, text=True, check=True).stdout
    j = json.loads(out)
    has_audio = any(s["codec_type"] == "audio" for s in j["streams"])
    return float(j["format"]["duration"]), has_audio


def _esc(p):
    return str(p).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")


def _srt(video, tmp):
    """Auto-captions with faster-whisper if it is installed. Returns an .srt path or None."""
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        return None
    model = WhisperModel("small", compute_type="int8")
    segs, _ = model.transcribe(str(video), vad_filter=True)

    def ts(t):
        h, r = divmod(t, 3600)
        m, s = divmod(r, 60)
        return f"{int(h):02}:{int(m):02}:{int(s):02},{int((s % 1) * 1000):03}"
    lines, i = [], 1
    for s in segs:
        text = textwrap.fill(s.text.strip(), 24)
        if text:
            lines.append(f"{i}\n{ts(s.start)} --> {ts(s.end)}\n{text}\n")
            i += 1
    if not lines:
        return None
    p = Path(tmp) / "cap.srt"
    p.write_text("\n".join(lines))
    return p


def render(video, hook_text, out, audio=None, captions=True, max_seconds=90, hook_seconds=3.0):
    video, out = Path(video), Path(out)
    dur, has_audio = probe(video)
    dur = min(dur, max_seconds)
    with tempfile.TemporaryDirectory() as tmp:
        hook_file = Path(tmp) / "hook.txt"
        hook_file.write_text(textwrap.fill(hook_text.strip(), 18))
        vf = ("scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,"
              f"drawtext=fontfile='{_esc(C.FONT)}':textfile='{_esc(hook_file)}':fontsize=78:fontcolor=white:"
              "line_spacing=12:box=1:boxcolor=black@0.55:boxborderw=28:x=(w-text_w)/2:y=h*0.17:"
              f"enable='between(t,0,{hook_seconds})'")
        srt = _srt(video, tmp) if captions else None
        if srt:
            vf += (f",subtitles='{_esc(srt)}':force_style='FontName=DejaVu Sans,FontSize=14,Bold=1,"
                   "Outline=2,Alignment=2,MarginV=260'")
        cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(video)]
        if audio:
            cmd += ["-stream_loop", "-1", "-i", str(audio)]
            if has_audio:
                af = "[0:a]volume=1.0[a0];[1:a]volume=0.22[a1];[a0][a1]amix=inputs=2:duration=first:normalize=0[aout]"
            else:
                af = "[1:a]volume=1.0[aout]"
            cmd += ["-filter_complex", f"[0:v]{vf}[vout];{af}", "-map", "[vout]", "-map", "[aout]"]
        else:
            cmd += ["-vf", vf, "-map", "0:v:0"] + (["-map", "0:a:0"] if has_audio else [])
        cmd += ["-t", f"{dur:.2f}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)]
        subprocess.run(cmd, check=True, capture_output=True, text=True)
    return out


def thumbnail(video, out):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", "1", "-i", str(video), "-frames:v", "1", "-vf", "scale=360:-1", str(out)],
                   check=True)
