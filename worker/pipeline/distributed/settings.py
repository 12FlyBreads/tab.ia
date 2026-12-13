"""Per-job controls for distributed inference."""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from typing import Any

from core.config import INFERENCE_WORKERS


@dataclass(frozen=True)
class InferenceSettings:
    workers: int = INFERENCE_WORKERS

    def to_dict(self) -> dict[str, int | float]:
        return asdict(self)


def parse_inference_settings(value: str | None) -> InferenceSettings:
    if value is None:
        return InferenceSettings()
    try:
        payload: Any = json.loads(value)
    except json.JSONDecodeError as exc:
        raise ValueError("As configurações de inferência estão em formato inválido.") from exc
    expected = {"inference_workers"}
    if not isinstance(payload, dict) or set(payload) != expected:
        raise ValueError("As configurações de inferência estão incompletas ou contêm campos desconhecidos.")

    workers = payload["inference_workers"]
    if isinstance(workers, bool) or not isinstance(workers, int) or not 1 <= workers <= 8:
        raise ValueError("A quantidade de processos deve estar entre 1 e 8.")
    return InferenceSettings(workers)
