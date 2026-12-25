from __future__ import annotations

import io
import math
import struct
import subprocess
import wave
from pathlib import Path

from pydub import AudioSegment
from pydub.silence import detect_silence

from app.config import get_settings
from app.errors import AppError


def write_tone_wav(path: Path, seconds: float = 2.0, freq: float = 220.0) -> None:
    rate = 16000
    n = int(rate * seconds)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "w") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        frames = bytearray()
        for i in range(n):
            sample = int(8000 * math.sin(2 * math.pi * freq * (i / rate)))
            frames += struct.pack("<h", sample)
        wav.writeframes(frames)


def convert_to_wav(src: Path, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(src),
        "-ac",
        "1",
        "-ar",
        "16000",
        "-sample_fmt",
        "s16",
        str(dest),
    ]
    try:
        subprocess.run(cmd, check=True, capture_output=True)
    except (subprocess.CalledProcessError, FileNotFoundError) as exc:
        raise AppError("audio_convert_failed", "Could not convert the recording to WAV.") from exc
    return dest


def load_segment(path: Path) -> AudioSegment:
    return AudioSegment.from_file(path)


def duration_ms(path: Path) -> int:
    return len(load_segment(path))


def split_on_silence(path: Path, max_ms: int = 29000) -> list[tuple[int, Path]]:
    audio = load_segment(path)
    if len(audio) <= max_ms:
        return [(0, path)]
    silences = detect_silence(audio, min_silence_len=400, silence_thresh=audio.dBFS - 16)
    cuts = [0]
    last = 0
    for start, end in silences:
        mid = (start + end) // 2
        if mid - last >= 8000:
            cuts.append(mid)
            last = mid
    cuts.append(len(audio))
    chunks: list[tuple[int, Path]] = []
    out_dir = path.parent / f"{path.stem}_chunks"
    out_dir.mkdir(parents=True, exist_ok=True)
    for i in range(len(cuts) - 1):
        start, end = cuts[i], cuts[i + 1]
        piece = audio[start:end]
        offset = start
        while len(piece) > max_ms:
            head = piece[:max_ms]
            chunk_path = out_dir / f"chunk_{offset}.wav"
            head.export(chunk_path, format="wav")
            chunks.append((offset, chunk_path))
            offset += max_ms
            piece = piece[max_ms:]
        chunk_path = out_dir / f"chunk_{offset}.wav"
        piece.export(chunk_path, format="wav")
        chunks.append((offset, chunk_path))
    return chunks


def cut_wav(src: Path, cut_ms: int, part1: Path, part2: Path) -> None:
    audio = load_segment(src)
    cut_ms = max(500, min(cut_ms, len(audio) - 500))
    part1.parent.mkdir(parents=True, exist_ok=True)
    audio[:cut_ms].export(part1, format="wav")
    audio[cut_ms:].export(part2, format="wav")


def concat_wavs(paths: list[Path], dest: Path) -> Path:
    if not paths:
        raise AppError("audio_join_failed", "No audio chunks to join.")
    combined = load_segment(paths[0])
    for path in paths[1:]:
        combined += load_segment(path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    combined.export(dest, format="wav")
    return dest


def extract_clip(src: Path, dest: Path, start_ms: int, length_ms: int = 12000) -> Path:
    audio = load_segment(src)
    start = max(0, start_ms)
    clip = audio[start : start + length_ms]
    if len(clip) < 5000:
        clip = audio[: min(len(audio), 15000)]
    dest.parent.mkdir(parents=True, exist_ok=True)
    clip.export(dest, format="wav")
    return dest


def select_best_clone_clip(
    src: Path,
    dest: Path,
    target_ms: int = 12000,
    min_ms: int = 10000,
    max_ms: int = 15000,
) -> tuple[Path, int, int]:
    """Select the 10-15s window with the most speech energy and least background noise."""
    audio = load_segment(src)
    total_ms = len(audio)
    if total_ms <= max_ms:
        dest.parent.mkdir(parents=True, exist_ok=True)
        audio.export(dest, format="wav")
        return dest, 0, total_ms

    window_ms = max(min_ms, min(target_ms, max_ms))
    frame_ms = 1000
    rms_values: list[float] = []
    for pos in range(0, total_ms, frame_ms):
        chunk = audio[pos : pos + frame_ms]
        rms_values.append(float(chunk.rms or 0))
    if not rms_values:
        return extract_clip(src, dest, 0, window_ms), 0, min(total_ms, window_ms)

    # Estimate noise floor from the quietest 20% of 1-second frames.
    sorted_rms = sorted(rms_values)
    noise_idx = max(0, int(len(sorted_rms) * 0.2) - 1)
    noise_floor = sorted_rms[noise_idx]
    speech_thresh = max(noise_floor * 1.8, 120.0)
    win_frames = max(1, window_ms // frame_ms)

    best_score = -1.0
    best_frame = 0
    for start_f in range(0, max(1, len(rms_values) - win_frames + 1)):
        sl = rms_values[start_f : start_f + win_frames]
        active = sum(1 for v in sl if v >= speech_thresh)
        active_ratio = active / len(sl)
        avg_energy = sum(sl) / len(sl)
        quiet_avg = sum(v for v in sl if v < speech_thresh) / max(1, len(sl) - active)
        snr_bonus = (avg_energy + 1.0) / (quiet_avg + 20.0)
        # Penalize clipping / silence-heavy windows.
        score = active_ratio * 2.0 + min(snr_bonus, 4.0) * 0.5
        if score > best_score:
            best_score = score
            best_frame = start_f

    best_start_ms = best_frame * frame_ms
    extract_clip(src, dest, best_start_ms, window_ms)
    return dest, best_start_ms, min(total_ms - best_start_ms, window_ms)


def compute_peaks(path: Path, bars: int = 64) -> list[float]:
    """Compute normalized loudness peaks (0..1) for waveform rendering."""
    try:
        audio = load_segment(path)
    except Exception:
        return [0.2] * bars
    total = len(audio)
    if total <= 0 or bars <= 0:
        return [0.2] * max(bars, 0)
    step = max(1, total / bars)
    raw: list[float] = []
    for i in range(bars):
        start = int(i * step)
        end = int(min(total, (i + 1) * step))
        raw.append(float(audio[start:end].rms or 0))
    peak = max(raw) or 1.0
    return [round(max(0.08, min(1.0, val / peak)), 3) for val in raw]


def wav_bytes(path: Path) -> bytes:
    return path.read_bytes()


def ensure_ffmpeg() -> None:
    try:
        subprocess.run(["ffmpeg", "-version"], check=True, capture_output=True)
    except Exception as exc:
        raise AppError("ffmpeg_missing", "ffmpeg is required to process recordings.", 500) from exc


def settings_data_dir() -> Path:
    return get_settings().data_dir
