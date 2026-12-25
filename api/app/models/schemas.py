from typing import Literal

from pydantic import BaseModel, Field


StoryStatus = Literal["ASKED", "RECORDED", "PROCESSING", "ADHOORI", "CALLING", "COMPLETE", "FAILED"]


class FamilyCreate(BaseModel):
    family_name: str = Field(min_length=1, max_length=80)
    member_name: str = Field(min_length=1, max_length=80)
    language: str = "hi-IN"
    relation: str = "self"


class TagCreate(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    name: str | None = Field(default=None, max_length=80)
    relation: str = Field(default="", max_length=80)
    language: str = "ta-IN"
    member_id: str | None = None


class StoryCreate(BaseModel):
    photo_id: str
    teller_id: str
    question: str = Field(min_length=1, max_length=500)
    asker_id: str | None = None


class ConsentIn(BaseModel):
    granted: bool


class VoiceCommandResult(BaseModel):
    action: Literal["play_story", "ask_question", "call_person", "open_courtyard"]
    person: str | None = None
    topic: str | None = None


class CutCandidate(BaseModel):
    cut_after: int
    reason: str = ""


class CutDecision(BaseModel):
    cut_after: int
    title: str
    follow_up: str
    suspense: bool
    candidates: list[CutCandidate] = Field(default_factory=list)
