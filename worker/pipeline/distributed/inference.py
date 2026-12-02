"""Process entry point: each worker owns one Guitab inference call."""
from __future__ import annotations

import os
from pathlib import Path
from time import time

from pipeline.steps.transcriber import DanmonSettings, transcribe


def infer_chunk(path: str, settings: DanmonSettings) -> tuple[list[tuple[float, int, int]], int, float, float]:
    """Run one chunk and return timing metadata for parent-process diagnostics."""
    started = time()
    pid = os.getpid()
    notes, _ = transcribe(Path(path), settings)
    finished = time()
    return ([(note.onset, note.string, note.fret) for note in notes], pid, started, finished)
