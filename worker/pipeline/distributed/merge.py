"""Restore absolute timing and reconcile duplicate predictions at chunk seams."""
from __future__ import annotations

from pipeline.steps.tab_builder import TabNote
from pipeline.distributed.chunking import AudioChunk


def merge_predictions(chunks: list[AudioChunk],
                      predictions: list[list[tuple[float, int, int]]]) -> list[TabNote]:
    notes: list[TabNote] = []
    for chunk, chunk_notes in zip(chunks, predictions):
        for onset, string, fret in chunk_notes:
            # Keep the center of the overlap in exactly one chunk. The shared
            # context still lets both models see notes near a seam.
            if not chunk.core_start_seconds <= onset <= chunk.core_end_seconds:
                continue
            notes.append(TabNote(onset=chunk.offset_seconds + onset,
                                 string=string, fret=fret))

    notes.sort(key=lambda note: (note.onset, note.string, note.fret))
    merged: list[TabNote] = []
    for note in notes:
        duplicate = any(note.string == previous.string and note.fret == previous.fret
                        and note.onset - previous.onset <= 0.08
                        for previous in reversed(merged)
                        if note.onset - previous.onset >= 0)
        if duplicate:
            continue
        merged.append(note)
    return merged
