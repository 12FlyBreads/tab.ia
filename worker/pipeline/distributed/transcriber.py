"""Coordinate chunking, concurrent model calls, and prediction merging."""
from __future__ import annotations

import logging
import os
import tempfile
from concurrent.futures import ProcessPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path

from pipeline.distributed.chunking import split_audio
from pipeline.distributed.inference import infer_chunk
from pipeline.distributed.merge import merge_predictions
from pipeline.distributed.settings import InferenceSettings
from pipeline.steps.tab_builder import TabNote
from pipeline.steps.transcriber import DanmonSettings

LOG = logging.getLogger("tab-ia-api")


def _clock(timestamp: float) -> str:
    return datetime.fromtimestamp(timestamp).astimezone().isoformat(timespec="milliseconds")


def transcribe_distributed(audio: Path, settings: DanmonSettings | None = None,
                           inference_settings: InferenceSettings | None = None) -> tuple[list[TabNote], float]:
    """Infer equal audio chunks concurrently and return merged notes and duration."""
    inference_settings = inference_settings or InferenceSettings()
    with tempfile.TemporaryDirectory(prefix="guitab-chunks-") as temporary:
        chunks = split_audio(audio, Path(temporary), inference_settings.workers)
        worker_count = min(inference_settings.workers, len(chunks))
        LOG.info("Inferência distribuída: %d trechos iguais em até %d processos",
                 len(chunks), worker_count)
        for chunk in chunks:
            audio_start = chunk.offset_seconds
            audio_end = audio_start + chunk.duration_seconds
            core_start = audio_start + chunk.core_start_seconds
            core_end = audio_start + chunk.core_end_seconds
            LOG.info("Trecho %d/%d: áudio com contexto %.2f-%.2fs; notas consideradas %.2f-%.2fs",
                     chunk.index + 1, len(chunks), audio_start, audio_end, core_start, core_end)

        # Avoid each CPU worker spawning a full BLAS thread pool.
        os.environ.setdefault("OMP_NUM_THREADS", "1")
        ordered_results: list[tuple[list[tuple[float, int, int]], int, float, float] | None] = [None] * len(chunks)
        with ProcessPoolExecutor(max_workers=worker_count) as executor:
            futures = {
                executor.submit(infer_chunk, str(chunk.path), settings or DanmonSettings()): chunk
                for chunk in chunks
            }
            for future in as_completed(futures):
                chunk = futures[future]
                audio_start = chunk.offset_seconds
                audio_end = audio_start + chunk.duration_seconds
                core_start = audio_start + chunk.core_start_seconds
                core_end = audio_start + chunk.core_end_seconds
                try:
                    result = future.result()
                except Exception as exc:
                    LOG.exception("Inferência falhou no trecho %d/%d, áudio %.2f-%.2fs",
                                  chunk.index + 1, len(chunks), audio_start, audio_end)
                    raise RuntimeError(
                        f"A inferência falhou no trecho {chunk.index + 1}/{len(chunks)} "
                        f"(áudio {audio_start:.2f}-{audio_end:.2f}s): {exc}"
                    ) from exc
                ordered_results[chunk.index] = result
                _, pid, started, finished = result
                LOG.info(
                    "Inferência OK: trecho %d/%d, áudio %.2f-%.2fs (núcleo %.2f-%.2fs), "
                    "pid=%d, início=%s, fim=%s, duração=%.1fs, notas=%d",
                    chunk.index + 1, len(chunks), audio_start, audio_end, core_start, core_end,
                    pid, _clock(started), _clock(finished), finished - started, len(result[0]),
                )

        results = [result for result in ordered_results if result is not None]
        if len(results) != len(chunks):
            raise RuntimeError("Uma ou mais inferências terminaram sem retornar resultados.")
        if len(results) > 1:
            overlap = any(
                first[2] < second[3] and second[2] < first[3]
                for index, first in enumerate(results)
                for second in results[index + 1:]
            )
            LOG.info("Verificação de concorrência: %s; PIDs=%s",
                     "SIM, houve sobreposição" if overlap else "NÃO houve sobreposição",
                     sorted({result[1] for result in results}))

        predictions = [result[0] for result in results]
        notes = merge_predictions(chunks, predictions)
        LOG.info("Inferência distribuída concluída sem falhas: %d/%d trechos, %d notas após juntar",
                 len(results), len(chunks), len(notes))
        duration = max(chunk.offset_seconds + chunk.duration_seconds for chunk in chunks)
        return notes, duration
