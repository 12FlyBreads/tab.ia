"""FastAPI application entry point (``uvicorn api:app`` from worker/)."""
from contextlib import asynccontextmanager
import logging
from time import perf_counter

from fastapi import FastAPI, Request

from api.routes.jobs import router as jobs_router
from utils.file_manager import clear_temp_root, reset_temp_root
from core.logging_config import configure_logging

LOG = logging.getLogger("tab-ia-api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    configure_logging()
    reset_temp_root()
    LOG.info("Aplicação iniciada; pasta temporária limpa. Log da sessão: %s", "log/application.txt")
    try:
        yield
    finally:
        LOG.info("Encerrando aplicação; limpando arquivos temporários.")
        clear_temp_root()
        LOG.info("Aplicação encerrada.")


app = FastAPI(title="Tab IA API", version="1.0.0", lifespan=lifespan)


@app.middleware("http")
async def log_http_requests(request: Request, call_next):
    started = perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        LOG.exception("Requisição %s %s terminou com erro", request.method, request.url.path)
        raise
    LOG.info("HTTP %s %s -> %d (%.3fs)", request.method, request.url.path,
             response.status_code, perf_counter() - started)
    return response


app.include_router(jobs_router)

__all__ = ["app"]
