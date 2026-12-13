"""Parallel audio inference pipeline."""

from pipeline.distributed.transcriber import transcribe_distributed

__all__ = ["transcribe_distributed"]
