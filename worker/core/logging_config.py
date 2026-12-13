"""Configure one session log shared by the Next.js app and Python worker."""
from __future__ import annotations

import logging
from pathlib import Path

LOG_DIR = Path(__file__).resolve().parents[2] / "log"
LOG_FILE = LOG_DIR / "application.txt"


def configure_logging() -> None:
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    # A fresh worker process starts a new local application session.
    LOG_FILE.write_text("", encoding="utf-8")
    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    file_handler = logging.FileHandler(LOG_FILE, encoding="utf-8")
    file_handler.setFormatter(formatter)
    console_handler = logging.StreamHandler()
    console_handler.setFormatter(formatter)

    root = logging.getLogger()
    root.setLevel(logging.INFO)
    root.handlers.clear()
    root.addHandler(file_handler)
    root.addHandler(console_handler)
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
