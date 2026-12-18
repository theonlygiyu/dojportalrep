"""Object storage supporting Cloudflare R2 (S3-compatible) with automatic local disk fallback."""

import asyncio
import os
from pathlib import Path

import boto3
from botocore.config import Config

R2_ACCOUNT_ID = (os.environ.get("R2_ACCOUNT_ID") or "").strip()
R2_ACCESS_KEY_ID = (os.environ.get("R2_ACCESS_KEY_ID") or "").strip()
R2_SECRET_ACCESS_KEY = (os.environ.get("R2_SECRET_ACCESS_KEY") or "").strip()
R2_BUCKET_NAME = (os.environ.get("R2_BUCKET_NAME") or "empire-rp-doj").strip()

USE_R2 = bool(R2_ACCOUNT_ID and R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY)
LOCAL_UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads"

_s3_client = None


def _get_client():
    global _s3_client
    if _s3_client is None:
        _s3_client = boto3.client(
            service_name="s3",
            endpoint_url=f"https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com",
            aws_access_key_id=R2_ACCESS_KEY_ID,
            aws_secret_access_key=R2_SECRET_ACCESS_KEY,
            region_name="auto",
            config=Config(signature_version="s3v4"),
        )
    return _s3_client


def _safe_local_path(path: str) -> Path:
    target = (LOCAL_UPLOAD_DIR / path.lstrip("/")).resolve()
    if not str(target).startswith(str(LOCAL_UPLOAD_DIR.resolve())):
        raise ValueError("Invalid storage path")
    return target


def _put(path: str, data: bytes, content_type: str) -> dict:
    if USE_R2:
        _get_client().put_object(
            Bucket=R2_BUCKET_NAME,
            Key=path,
            Body=data,
            ContentType=content_type,
        )
        return {"path": path, "storage": "r2"}

    target = _safe_local_path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    target.with_suffix(target.suffix + ".ctype").write_text(content_type, encoding="utf-8")
    return {"path": path, "storage": "local"}


def _get(path: str) -> tuple[bytes, str]:
    if USE_R2:
        resp = _get_client().get_object(Bucket=R2_BUCKET_NAME, Key=path)
        data = resp["Body"].read()
        content_type = resp.get("ContentType") or "application/octet-stream"
        return data, content_type

    target = _safe_local_path(path)
    if not target.exists():
        raise FileNotFoundError(path)
    ctype_file = target.with_suffix(target.suffix + ".ctype")
    content_type = ctype_file.read_text(encoding="utf-8") if ctype_file.exists() else "application/octet-stream"
    return target.read_bytes(), content_type


async def put_object(path: str, data: bytes, content_type: str) -> dict:
    return await asyncio.to_thread(_put, path, data, content_type)


async def get_object(path: str) -> tuple[bytes, str]:
    return await asyncio.to_thread(_get, path)