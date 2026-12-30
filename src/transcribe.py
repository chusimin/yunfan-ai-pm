"""Run the already-installed, offline MLX Whisper model on a local recording."""
from pathlib import Path
import subprocess
import sys
import numpy as np
import mlx_whisper

home = Path.home()
models = home / ".cache/huggingface/hub/models--mlx-community--whisper-large-v3-turbo-q4/snapshots"
model = next(folder for folder in models.iterdir() if (folder / "weights.npz").is_file())
ffmpeg = home / ".local/bin/ffmpeg"
audio = subprocess.run([str(ffmpeg), "-nostdin", "-v", "error", "-protocol_whitelist", "file",
                        "-format_whitelist", "wav,mp3,mov,mp4,m4a,3gp,3g2,mj2,aiff,flac,ogg,matroska,webm,aac",
                        "-i", sys.argv[1], "-t", "7201", "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
                       check=True, stdout=subprocess.PIPE, timeout=150).stdout
if len(audio) > 7200 * 32000:
    raise ValueError("too long")
samples = np.frombuffer(audio, dtype=np.int16).astype(np.float32) / 32768.0
result = mlx_whisper.transcribe(samples, path_or_hf_repo=str(model), verbose=None, temperature=0.0,
                                condition_on_previous_text=False)
for s in result["segments"]:
    start = int(s['start'])
    print(f"[{start//60:02d}:{start%60:02d}] {s['text'].strip()}")
