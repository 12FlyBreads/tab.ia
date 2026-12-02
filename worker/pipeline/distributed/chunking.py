"""Audio chunk planning and materialization for distributed inference."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import librosa
import soundfile as sf


@dataclass(frozen=True)
class AudioChunk:
    index: int
    path: Path
    offset_seconds: float
    duration_seconds: float
    core_start_seconds: float
    core_end_seconds: float


def split_audio(audio: Path, output_dir: Path, chunk_count: int,
                overlap_seconds: float = 2.0) -> list[AudioChunk]:
    """Split audio into equally sized core ranges with context around each seam."""
    samples, sample_rate = librosa.load(str(audio), sr=22050, mono=True)
    duration = len(samples) / sample_rate
    if duration <= 0:
        raise ValueError("A faixa de guitarra está vazia.")
    count = min(max(1, chunk_count), len(samples))
    overlap_samples = max(0, int(overlap_seconds * sample_rate))
    chunks: list[AudioChunk] = []
    for index in range(count):
        core_start = round(index * len(samples) / count)
        core_end = round((index + 1) * len(samples) / count)
        start = max(0, core_start - overlap_samples // 2)
        end = min(len(samples), core_end + overlap_samples // 2)
        path = output_dir / f"inference-{index:04d}.wav"
        sf.write(path, samples[start:end], sample_rate, subtype="PCM_16")
        chunks.append(AudioChunk(index, path, start / sample_rate,
                                 (end - start) / sample_rate,
                                 (core_start - start) / sample_rate,
                                 (core_end - start) / sample_rate))
    return chunks
