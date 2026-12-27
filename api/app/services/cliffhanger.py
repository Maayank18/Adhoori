from __future__ import annotations

import re
from typing import Any

from app.models.schemas import CutDecision

SENTENCE_SPLIT = re.compile(r"(?<=[।.!?؟])\s+")
GRIEF_MARKERS = (
    "death",
    "died",
    "passed away",
    "funeral",
    "illness",
    "hospital",
    "cancer",
    "violence",
    "accident",
    "मौत",
    "मृत्यु",
    "बीमार",
    "अस्पताल",
    "मरीज़",
    "இறந்து",
    "மரணம்",
)


def words_to_sentences(words: list[dict[str, Any]], pause_split_ms: int = 700) -> list[dict[str, Any]]:
    sentences: list[dict[str, Any]] = []
    buf: list[dict[str, Any]] = []
    for i, word in enumerate(words):
        if buf and word.get("start") is not None and buf[-1].get("end") is not None:
            gap_ms = (float(word["start"]) - float(buf[-1]["end"])) * 1000
            if gap_ms > pause_split_ms:
                sentences.append(_sentence_from_words(len(sentences) + 1, buf))
                buf = []
        buf.append(word)
        text = str(word.get("text") or "")
        if re.search(r"[।.!?؟]$", text):
            sentences.append(_sentence_from_words(len(sentences) + 1, buf))
            buf = []
    if buf:
        sentences.append(_sentence_from_words(len(sentences) + 1, buf))
    if not sentences and words:
        sentences.append(_sentence_from_words(1, words))
    return sentences


def _sentence_from_words(index: int, words: list[dict[str, Any]]) -> dict[str, Any]:
    timed = [w for w in words if w.get("start") is not None and w.get("end") is not None]
    start = float(timed[0]["start"]) if timed else 0.0
    end = float(timed[-1]["end"]) if timed else start
    text = " ".join(str(w.get("text") or "").strip() for w in words).strip()
    return {"n": index, "text": text, "start": start, "end": end}


def fallback_cut_ms(
    words: list[dict[str, Any]],
    duration_ms: int,
    sentences: list[dict[str, Any]] | None = None,
) -> int:
    sents = sentences if sentences is not None else words_to_sentences(words)
    target = duration_ms * 0.55
    low, high = int(duration_ms * 0.35), int(duration_ms * 0.70)
    if sents and len(sents) >= 2:
        # Exclude the very last sentence so part 2 is never empty.
        candidates = sents[:-1]
        in_window = [s for s in candidates if low <= int(float(s["end"]) * 1000) <= high]
        pool = in_window or candidates
        chosen = min(pool, key=lambda s: abs(int(float(s["end"]) * 1000) - target))
        return int(float(chosen["end"]) * 1000)
    if sents:
        return int(float(sents[0]["end"]) * 1000)
    return max(low, min(int(target), high if high > low else duration_ms // 2))


def validate_cut(decision: CutDecision, sentences: list[dict[str, Any]], duration_ms: int) -> int | None:
    if not decision.suspense:
        return None
    match = next((s for s in sentences if s["n"] == decision.cut_after), None)
    if not match:
        return None
    cut_ms = int(float(match["end"]) * 1000)
    ratio = cut_ms / max(duration_ms, 1)
    if 0.35 <= ratio <= 0.70:
        return cut_ms
    return None


def looks_sensitive(text: str) -> bool:
    lowered = text.lower()
    return any(marker in lowered for marker in GRIEF_MARKERS)


def numbered_sentences_prompt(sentences: list[dict[str, Any]]) -> str:
    lines = [f"{s['n']}. ({s['end']:.2f}s) {s['text']}" for s in sentences]
    return "\n".join(lines)


CUT_PROMPT = """You are editing a family story told aloud. Below are numbered sentences
with end times. Propose 3 candidate cut sentences after which a listener would
most want to know what happens next, each with a short reason. Pick the best
one as "cut_after". Do not reveal the outcome. Do not invent or change any
words. Stay between 35% and 70% of the duration.
If the story contains grief, illness or violence, set "suspense" to false.
Return only JSON:
{
  "cut_after": 7,
  "title": "...",
  "follow_up": "...",
  "suspense": true,
  "candidates": [
    {"cut_after": 7, "reason": "..."},
    {"cut_after": 5, "reason": "..."},
    {"cut_after": 6, "reason": "..."}
  ]
}
"""
