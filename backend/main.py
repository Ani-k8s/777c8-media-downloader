import mimetypes
import re
import shutil
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from fastapi import BackgroundTasks, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError


APP_NAME = "777c8 Media Downloader API"
SUPPORTED_PLATFORMS = {
    "youtube": ("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"),
    "instagram": ("instagram.com", "www.instagram.com"),
    "facebook": ("facebook.com", "www.facebook.com", "m.facebook.com", "fb.watch"),
    "other": (),
}
BEST_PROGRESSIVE_SELECTOR = "best[ext=mp4]/best"


class FetchRequest(BaseModel):
    url: str
    platform: str = "other"


class DownloadRequest(BaseModel):
    url: str
    platform: str = "other"
    format_id: str


def normalize_url(url: str) -> str:
    candidate = (url or "").strip()
    parsed = urlparse(candidate)

    if not candidate or parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid http or https URL.",
        )

    return candidate


def infer_platform(url: str) -> str:
    host = urlparse(url).netloc.lower()
    host = host[4:] if host.startswith("www.") else host

    if host in {"youtu.be", "youtube.com", "m.youtube.com"}:
        return "youtube"

    if host.endswith("instagram.com"):
        return "instagram"

    if host.endswith("facebook.com") or host == "fb.watch":
        return "facebook"

    return "other"


def validate_platform(url: str, requested_platform: str) -> str:
    platform = (requested_platform or "other").strip().lower()

    if platform not in SUPPORTED_PLATFORMS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported platform selection.",
        )

    inferred = infer_platform(url)
    if platform != "other" and inferred != platform:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The provided URL does not match the selected platform.",
        )

    return inferred


def human_file_size(size_in_bytes: int | None) -> str | None:
    if not size_in_bytes or size_in_bytes <= 0:
        return None

    value = float(size_in_bytes)
    units = ("B", "KB", "MB", "GB", "TB")
    unit_index = 0

    while value >= 1024 and unit_index < len(units) - 1:
        value /= 1024
        unit_index += 1

    precision = 0 if unit_index == 0 else 1
    return f"{value:.{precision}f} {units[unit_index]}"


def sanitize_filename(filename: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]+', "", filename).strip()
    return cleaned or "777c8-download"


def build_format_label(format_info: dict[str, Any]) -> str:
    pieces: list[str] = []

    if format_info.get("height"):
        pieces.append(f"{format_info['height']}p")
    elif format_info.get("resolution"):
        pieces.append(str(format_info["resolution"]))
    else:
        pieces.append("Standard")

    if format_info.get("ext"):
        pieces.append(str(format_info["ext"]).upper())

    if format_info.get("fps"):
        pieces.append(f"{format_info['fps']} FPS")

    file_size = human_file_size(
        format_info.get("filesize") or format_info.get("filesize_approx")
    )
    if file_size:
        pieces.append(file_size)

    return " • ".join(pieces)


def extract_available_formats(info: dict[str, Any]) -> list[dict[str, Any]]:
    formats: list[dict[str, Any]] = [
        {
            "id": BEST_PROGRESSIVE_SELECTOR,
            "label": "Best available • MP4 preferred",
            "ext": "mp4",
            "resolution": "Best",
            "filesize": None,
        }
    ]
    seen_format_ids = {BEST_PROGRESSIVE_SELECTOR}

    progressive_formats: list[dict[str, Any]] = []
    for format_info in info.get("formats") or []:
        format_id = format_info.get("format_id")

        if not format_id or format_id in seen_format_ids:
            continue

        if format_info.get("vcodec") in (None, "none"):
            continue

        if format_info.get("acodec") in (None, "none"):
            continue

        if format_info.get("ext") == "mhtml":
            continue

        progressive_formats.append(
            {
                "id": format_id,
                "label": build_format_label(format_info),
                "ext": format_info.get("ext"),
                "resolution": format_info.get("resolution")
                or (f"{format_info['height']}p" if format_info.get("height") else "Standard"),
                "filesize": format_info.get("filesize")
                or format_info.get("filesize_approx"),
                "height": format_info.get("height") or 0,
                "fps": format_info.get("fps") or 0,
            }
        )
        seen_format_ids.add(format_id)

    progressive_formats.sort(
        key=lambda item: (
            item.get("height", 0),
            item.get("fps", 0),
            item.get("filesize") or 0,
        ),
        reverse=True,
    )

    for item in progressive_formats:
        item.pop("height", None)
        item.pop("fps", None)
        formats.append(item)

    return formats


def build_ydl_options(*, download: bool, format_selector: str | None = None, output_dir: Path | None = None) -> dict[str, Any]:
    options: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 30,
        "retries": 3,
        "cachedir": False,
    }

    if download:
        if not output_dir:
            raise ValueError("output_dir is required when download=True")

        options.update(
            {
                "format": format_selector or BEST_PROGRESSIVE_SELECTOR,
                "outtmpl": str(output_dir / "%(title).120B [%(id)s].%(ext)s"),
                "nopart": True,
            }
        )

    return options


def cleanup_temp_dir(temp_dir: Path) -> None:
    shutil.rmtree(temp_dir, ignore_errors=True)


def ensure_single_video(info: dict[str, Any]) -> None:
    if info.get("_type") == "playlist":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Playlists are not supported. Please use a single video URL.",
        )

    if info.get("is_live"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Live streams are not supported for download.",
        )


def locate_downloaded_file(info: dict[str, Any], temp_dir: Path) -> Path | None:
    for requested in info.get("requested_downloads") or []:
        filepath = requested.get("filepath")
        if filepath and Path(filepath).is_file():
            return Path(filepath)

    fallback_filename = info.get("_filename")
    if fallback_filename and Path(fallback_filename).is_file():
        return Path(fallback_filename)

    files = [path for path in temp_dir.glob("*") if path.is_file() and path.suffix != ".part"]
    if files:
        files.sort(key=lambda path: path.stat().st_mtime, reverse=True)
        return files[0]

    return None


app = FastAPI(title=APP_NAME, version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root() -> dict[str, str]:
    return {"message": APP_NAME}


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/fetch")
def fetch_media(request: FetchRequest) -> dict[str, Any]:
    url = normalize_url(request.url)
    platform = validate_platform(url, request.platform)

    try:
        with YoutubeDL(build_ydl_options(download=False)) as ydl:
            info = ydl.extract_info(url, download=False)
    except DownloadError as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to fetch media details: {error}",
        ) from error
    except Exception as error:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unexpected server error while fetching media details.",
        ) from error

    if not info:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No media information was found for that URL.",
        )

    ensure_single_video(info)

    formats = extract_available_formats(info)
    if not formats:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No downloadable formats are available for this media.",
        )

    thumbnail = info.get("thumbnail")
    if not thumbnail and info.get("thumbnails"):
        thumbnails = [item.get("url") for item in info["thumbnails"] if item.get("url")]
        thumbnail = thumbnails[-1] if thumbnails else None

    return {
        "title": info.get("title") or "Untitled media",
        "thumbnail": thumbnail,
        "platform": platform,
        "available_formats": formats,
    }


@app.post("/download")
def download_media(
    request: DownloadRequest,
    background_tasks: BackgroundTasks,
) -> FileResponse:
    url = normalize_url(request.url)
    validate_platform(url, request.platform)

    format_id = (request.format_id or "").strip()
    if not format_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please select a format before downloading.",
        )

    temp_dir = Path(tempfile.mkdtemp(prefix="777c8-download-"))

    try:
        with YoutubeDL(
            build_ydl_options(
                download=True,
                format_selector=format_id,
                output_dir=temp_dir,
            )
        ) as ydl:
            info = ydl.extract_info(url, download=True)
    except DownloadError as error:
        cleanup_temp_dir(temp_dir)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to download media: {error}",
        ) from error
    except Exception as error:
        cleanup_temp_dir(temp_dir)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unexpected server error while downloading media.",
        ) from error

    if not info:
        cleanup_temp_dir(temp_dir)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The media could not be downloaded.",
        )

    ensure_single_video(info)

    file_path = locate_downloaded_file(info, temp_dir)
    if not file_path:
        cleanup_temp_dir(temp_dir)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The video file was not created successfully.",
        )

    mime_type = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
    safe_name = sanitize_filename(info.get("title") or file_path.stem) + file_path.suffix
    background_tasks.add_task(cleanup_temp_dir, temp_dir)

    return FileResponse(
        path=file_path,
        media_type=mime_type,
        filename=safe_name,
        background=background_tasks,
    )
