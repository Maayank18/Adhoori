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
        conn = sqlite3.connect(self.path, timeout=20.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 20000")
        return conn

    def _init(self) -> None:
        with _LOCK:
            conn = self.connect()
            try:
                # WAL lets background scan/story writers and polling readers run without lock timeouts.
                conn.execute("PRAGMA journal_mode = WAL")
                conn.execute("PRAGMA synchronous = NORMAL")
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
                    create table if not exists usage_events (
                      day text not null,
                      kind text not null,
                      scope text not null default 'global',
                      calls integer not null default 0,
                      units integer not null default 0,
                      primary key (day, kind, scope)
                    );
                    create table if not exists member_sessions (
                      id text primary key,
                      family_id text not null,
                      member_id text not null,
                      token_hash text not null unique,
                      device_label text not null default '',
                      expires_at text,
                      revoked_at text,
                      created_at text not null
                    );
                    create table if not exists device_pairings (
                      id text primary key,
                      member_id text not null,
                      code_hash text not null unique,
                      expires_at text not null,
                      used_at text,
                      created_at text not null
                    );
                    create table if not exists relationships (
                      id text primary key,
                      family_id text not null,
                      from_member_id text not null,
                      to_member_id text not null,
                      circle text not null default 'family',
                      relation_label text not null default '',
                      created_at text not null,
                      unique(from_member_id, to_member_id)
                    );
                    create table if not exists invites (
                      id text primary key,
                      family_id text not null,
                      inviter_id text not null,
                      token_hash text not null unique,
                      circle text not null default 'family',
                      relation_label text not null default '',
                      target_member_id text,
                      expires_at text not null,
                      accepted_by_id text,
                      revoked_at text,
                      created_at text not null
                    );
                    create table if not exists memories (
                      id text primary key,
                      family_id text not null,
                      author_id text not null,
                      photo_id text not null,
                      title text not null default '',
                      kind text not null default 'open',
                      visibility text not null default 'private',
                      allowed_circles_json text not null default '[]',
                      story_id text,
                      transcript_original text,
                      transcript_translated text,
                      language text not null default 'hi-IN',
                      status text not null default 'READY',
                      cloned integer not null default 0,
                      pipeline_json text,
                      created_at text not null
                    );
                    create table if not exists memory_visibility (
                      memory_id text not null,
                      member_id text not null,
                      heard_at text,
                      primary key (memory_id, member_id)
                    );
                    create table if not exists replies (
                      id text primary key,
                      family_id text not null,
                      target_type text not null,
                      target_id text not null,
                      author_id text not null,
                      kind text not null,
                      text_content text,
                      reaction text,
                      audio_path text,
                      language text,
                      created_at text not null
                    );
                    create table if not exists share_links (
                      id text primary key,
                      family_id text not null,
                      memory_id text not null,
                      created_by_id text not null,
                      token_hash text not null unique,
                      expires_at text not null,
                      revoked_at text,
                      created_at text not null
                    );
                    create table if not exists notifications (
                      id text primary key,
                      family_id text not null,
                      member_id text not null,
                      kind text not null,
                      title text not null,
                      body text not null default '',
                      target_route text not null,
                      actor_id text,
                      read_at text,
                      created_at text not null
                    );
                    create table if not exists reply_meta (
                      reply_id text primary key,
                      peaks_json text not null default '[]',
                      duration_ms integer not null default 0,
                      transcript text,
                      created_at text not null
                    );
                    create table if not exists reply_translations (
                      reply_id text not null,
                      language text not null,
                      translated_text text not null,
                      audio_path text,
                      peaks_json text not null default '[]',
                      cloned integer not null default 0,
                      note text,
                      created_at text not null,
                      primary key (reply_id, language)
                    );
                    create table if not exists family_join_codes (
                      family_id text primary key,
                      code text not null unique,
                      created_at text not null,
                      rotated_at text
                    );
                    create table if not exists memory_translations (
                      memory_id text not null,
                      language text not null,
                      translated_text text not null,
                      audio_path text,
                      peaks_json text not null default '[]',
                      cloned integer not null default 0,
                      note text,
                      created_at text not null,
                      primary key (memory_id, language)
                    );
                    create table if not exists heirlooms (
                      id text primary key,
                      family_id text not null,
                      author_id text not null,
                      photo_path text not null,
                      title text not null default '',
                      doc_kind text not null default 'letter',
                      source_language text not null default 'hi-IN',
                      year_label text not null default '',
                      status text not null default 'PROCESSING',
                      job_id text,
                      extracted_text text,
                      translations_json text not null default '{}',
                      narrations_json text not null default '{}',
                      prism_json text not null default '{}',
                      error text,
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
