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


def wav_bytes(path: Path) -> bytes:
    return path.read_bytes()


def ensure_ffmpeg() -> None:
    try:
        subprocess.run(["ffmpeg", "-version"], check=True, capture_output=True)
    except Exception as exc:
        raise AppError("ffmpeg_missing", "ffmpeg is required to process recordings.", 500) from exc


def settings_data_dir() -> Path:
    return get_settings().data_dir
