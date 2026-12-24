from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import get_settings

_LOCK = threading.Lock()


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


class Database:
    def __init__(self) -> None:
        settings = get_settings()
        self.path = settings.data_dir / "adhoori.sqlite"
        self._init()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _init(self) -> None:
        with _LOCK:
            conn = self.connect()
            try:
                conn.executescript(
                    """
                    create table if not exists families (
                      id text primary key,
                      name text not null,
                      access_token_hash text not null unique,
                      created_at text not null
                    );
                    create table if not exists members (
                      id text primary key,
                      family_id text not null,
                      name text not null,
                      relation text not null default '',
                      language text not null default 'hi-IN',
                      voice_id text,
                      created_at text not null
                    );
                    create table if not exists photos (
                      id text primary key,
                      family_id text not null,
                      path text not null,
                      created_at text not null
                    );
                    create table if not exists tags (
                      id text primary key,
                      photo_id text not null,
                      member_id text not null,
                      x real not null,
                      y real not null,
                      created_at text not null
                    );
                    create table if not exists stories (
                      id text primary key,
                      family_id text not null,
                      photo_id text not null,
                      asker_id text not null,
                      teller_id text not null,
                      question text not null,
                      status text not null,
                      title text,
                      follow_up text,
                      cut_ms integer,
                      error text,
                      suspense integer,
                      transcript_original text,
                      transcript_translated text,
                      transcript_part1 text,
                      transcript_part2 text,
                      translated_part1 text,
                      translated_part2 text,
                      sentences_json text,
                      pipeline_json text,
                      created_at text not null
                    );
                    create table if not exists elder_links (
                      id text primary key,
                      story_id text not null,
                      token_hash text not null unique,
                      expires_at text not null,
                      revoked_at text,
                      created_at text not null
                    );
                    create table if not exists consents (
                      id text primary key,
                      member_id text not null,
                      story_id text not null,
                      granted integer not null,
                      audio_path text,
                      revoked_at text,
                      created_at text not null
                    );
                    create table if not exists audio (
                      id text primary key,
                      story_id text not null,
                      kind text not null,
                      language text,
                      path text not null,
                      created_at text not null
                    );
                    create table if not exists calls (
                      id text primary key,
                      story_id text not null,
                      room text not null,
                      overlap_seconds integer not null default 0,
                      completed_at text,
                      asker_joined_at text,
                      teller_joined_at text,
                      both_since text,
                      processed_events text not null default '[]',
                      created_at text not null
                    );
                    create table if not exists processing_artifacts (
                      story_id text primary key,
                      wav_path text,
                      transcript_json text,
                      sentences_json text,
                      cut_json text,
                      created_at text not null
                    );
                    """
                )
                conn.commit()
            finally:
                conn.close()

    def execute(self, sql: str, params: tuple = ()) -> None:
        with _LOCK:
            conn = self.connect()
            try:
                conn.execute(sql, params)
                conn.commit()
            finally:
                conn.close()

    def query(self, sql: str, params: tuple = ()) -> list[dict[str, Any]]:
        conn = self.connect()
        try:
            rows = conn.execute(sql, params).fetchall()
            return [dict(row) for row in rows]
        finally:
            conn.close()

    def one(self, sql: str, params: tuple = ()) -> dict[str, Any] | None:
        rows = self.query(sql, params)
        return rows[0] if rows else None


_DB: Database | None = None


def get_db() -> Database:
    global _DB
    if _DB is None:
        _DB = Database()
    return _DB


def reset_db() -> None:
    global _DB
    _DB = None


def dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def loads(value: str | None, default: Any = None) -> Any:
    if not value:
        return default
    return json.loads(value)
