import logging
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from time import time

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import get_settings
from app.errors import AppError, app_error_handler, error_body, http_error_handler, validation_error_handler
from app.routes import aangan, ask, calls, companion, extra, families, heirlooms, home, identity, memories, photos, stories, universe

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("adhoori")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_settings().validate_startup()
    yield


app = FastAPI(title="Adhoori API", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_exception_handler(AppError, app_error_handler)
app.add_exception_handler(StarletteHTTPException, http_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    log.exception("unhandled error on %s %s: %s", request.method, request.url.path, exc)
    response = JSONResponse(
        status_code=500,
        content=error_body("server_error", "Something went wrong on the server. Please try again in a moment."),
    )
    origin = request.headers.get("origin")
    if origin and origin in get_settings().cors_origins:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Credentials"] = "true"
    return response

_HITS: dict[str, deque] = defaultdict(deque)
_EXPENSIVE_HITS: dict[str, deque] = defaultdict(deque)


def _is_expensive_path(path: str, method: str) -> bool:
    if method != "POST":
        return False
    if path in {"/transcribe", "/voice-command", "/families/join", "/auth/pair", "/heirlooms", "/memories", "/companion/turn", "/demo/translate-speak", "/demo/translate-speak-audio"}:
        return True
    if path.endswith(("/answer", "/retry", "/question-voice", "/consent", "/cut", "/call", "/translate", "/read-aloud")):
        return True
    return False


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    return response


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    path = request.url.path
    if path in {"/health", "/media"} or path.startswith("/media/"):
        return await call_next(request)
    ip = request.client.host if request.client else "unknown"
    now = time()

    if _is_expensive_path(path, request.method):
        exp_bucket = _EXPENSIVE_HITS[ip]
        while exp_bucket and now - exp_bucket[0] > 60:
            exp_bucket.popleft()
        if len(exp_bucket) >= 10:
            return JSONResponse(
                status_code=429,
                content=error_body("rate_limited", "Too many audio/AI requests right now. Please wait a minute."),
            )
        exp_bucket.append(now)

    bucket = _HITS[ip]
    while bucket and now - bucket[0] > 60:
        bucket.popleft()
    if len(bucket) > 120:
        return JSONResponse(status_code=429, content=error_body("rate_limited", "Please wait a moment and try again."))
    bucket.append(now)
    response = await call_next(request)
    log.info("%s %s %s", request.method, path, response.status_code)
    return response


app.include_router(families.router)
app.include_router(identity.router)
app.include_router(home.router)
app.include_router(aangan.router)
app.include_router(memories.router)
app.include_router(companion.router)
app.include_router(heirlooms.router)
app.include_router(universe.router)
app.include_router(photos.router)
app.include_router(stories.router)
app.include_router(ask.router)
app.include_router(calls.router)
app.include_router(extra.router)
