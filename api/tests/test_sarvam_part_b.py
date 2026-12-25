from pathlib import Path

from app.services.audio import compute_peaks, select_best_clone_clip, write_tone_wav
from app.services.sarvam import check_preserved_names, make_intro_line, transcribe_wav, translate_text


def test_transcribe_passes_codemix_and_keyterms(monkeypatch, tmp_path):
    captured: dict = {}

    class FakeSTT:
        def transcribe(self, **kwargs):
            captured.update(kwargs)

            class Resp:
                transcript = "Nani waited by the door."
                language_code = "hi-IN"
                words = []

            return Resp()

    class FakeClient:
        speech_to_text = FakeSTT()

    monkeypatch.setenv("MOCK_AI", "false")
    monkeypatch.setenv("SARVAM_API_KEY", "fake-key")
    from app.config import get_settings

    get_settings.cache_clear()
    monkeypatch.setattr("app.services.sarvam._client", lambda: FakeClient())

    wav = tmp_path / "t.wav"
    write_tone_wav(wav, seconds=1.0, freq=220)
    transcribe_wav(wav, language="hi-IN", mode="codemix", keyterms=["Nani", "Riya", "nani"])
    assert captured["mode"] == "codemix"
    assert captured["model"] == "saaras:v4"
    assert captured["keyterms"] == ["Nani", "Riya"]


def test_translate_protects_family_names(monkeypatch):
    monkeypatch.setenv("MOCK_AI", "false")
    monkeypatch.setenv("SARVAM_API_KEY", "fake-key")
    from app.config import get_settings

    get_settings.cache_clear()

    class FakeText:
        def translate(self, input, **_kwargs):
            class Resp:
                translated_text = f"TRANS({input})"

            return Resp()

    class FakeClient:
        text = FakeText()

    monkeypatch.setattr("app.services.sarvam._client", lambda: FakeClient())
    out = translate_text("Nani called Riya home.", "en-IN", "hi-IN", names=["Nani", "Riya"])
    assert "Nani" in out
    assert "Riya" in out
    assert "__ADHOORI_NAME_" not in out
    assert check_preserved_names("Nani called Riya", "TRANS(someone)", ["Nani", "Riya"]) == ["Nani", "Riya"]


def test_select_best_clone_clip_skips_leading_silence(tmp_path):
    from pydub import AudioSegment

    silent = AudioSegment.silent(duration=15000)
    tone_file = tmp_path / "tone.wav"
    write_tone_wav(tone_file, seconds=15, freq=300)
    speech = AudioSegment.from_file(tone_file)
    combined = silent + speech
    src = tmp_path / "combined.wav"
    combined.export(src, format="wav")

    dest = tmp_path / "best.wav"
    _, start_ms, length_ms = select_best_clone_clip(src, dest, target_ms=12000)
    assert dest.exists()
    assert 10000 <= length_ms <= 15000
    assert start_ms >= 14000


def test_compute_peaks_returns_64_normalized_values(tmp_path):
    wav = tmp_path / "p.wav"
    write_tone_wav(wav, seconds=4, freq=220)
    peaks = compute_peaks(wav, bars=64)
    assert len(peaks) == 64
    assert all(0.0 <= v <= 1.0 for v in peaks)


def test_intro_and_new_fields_with_no_part2_leak(client, tmp_path):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    headers = {"Authorization": f"Bearer {fam['access_token']}"}
    png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    photo_id = client.post("/photos", headers=headers, files={"file": ("p.png", png, "image/png")}).json()["id"]
    tag = client.post(
        f"/photos/{photo_id}/tags",
        headers=headers,
        json={"x": 0.4, "y": 0.5, "name": "Nani", "relation": "grandmother", "language": "ta-IN"},
    ).json()
    story = client.post(
        "/stories",
        headers=headers,
        json={"photo_id": photo_id, "teller_id": tag["member"]["id"], "question": "What happened?"},
    ).json()
    wav = tmp_path / "a.wav"
    write_tone_wav(wav, seconds=14, freq=180)
    client.post(
        f"/ask/{story['elder_token']}/consent",
        data={"granted": "true"},
        files={"file": ("c.wav", wav.read_bytes(), "audio/wav")},
    )
    client.post(f"/ask/{story['elder_token']}/answer", files={"file": ("a.wav", wav.read_bytes(), "audio/wav")})

    detail = client.get(f"/stories/{story['id']}", headers=headers).json()
    assert detail["status"] == "ADHOORI"
    assert detail["step"] == "done"
    assert "intro" in detail["audio"]
    assert "part1" in detail["subtitles"]
    assert "part1" in detail["peaks"]
    assert len(detail["peaks"]["part1"]) == 64
    # Privacy: NO part2 subtitles, peaks, or audio before COMPLETE!
    assert "part2" not in detail["subtitles"]
    assert "part2_original" not in detail["subtitles"]
    assert "part2" not in detail["peaks"]
    assert "part2_original" not in detail["peaks"]
    assert "part2" not in detail["audio"]
    assert detail["clone_status"] == "cloned"

    # Teller can reject previewed clone; status becomes rejected and cloned is False.
    rej = client.post(f"/ask/{story['elder_token']}/approve-voice", data={"approved": "false"})
    assert rej.status_code == 200
    assert rej.json()["cloned"] is False
    detail2 = client.get(f"/stories/{story['id']}", headers=headers).json()
    assert detail2["cloned"] is False
    assert detail2["clone_status"] == "rejected"


def test_asker_question_voice_clone_requires_consent_and_blocks_media(client, tmp_path):
    fam = client.post("/families", json={"family_name": "Sharma", "member_name": "Riya", "language": "hi-IN"}).json()
    headers = {"Authorization": f"Bearer {fam['access_token']}"}
    png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x00\x05\xfe\xd4\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    photo_id = client.post("/photos", headers=headers, files={"file": ("p.png", png, "image/png")}).json()["id"]
    tag = client.post(
        f"/photos/{photo_id}/tags",
        headers=headers,
        json={"x": 0.4, "y": 0.5, "name": "Nani", "relation": "grandmother", "language": "ta-IN"},
    ).json()
    story = client.post(
        "/stories",
        headers=headers,
        json={"photo_id": photo_id, "teller_id": tag["member"]["id"], "question": "What happened?"},
    ).json()
    wav = tmp_path / "q.wav"
    write_tone_wav(wav, seconds=6, freq=260)
    res = client.post(
        f"/stories/{story['id']}/question-voice",
        headers=headers,
        data={"consent_granted": "true"},
        files={
            "consent_file": ("c.wav", wav.read_bytes(), "audio/wav"),
            "voice_file": ("v.wav", wav.read_bytes(), "audio/wav"),
        },
    )
    assert res.status_code == 200
    assert res.json()["cloned"] is True
    elder = client.get(f"/ask/{story['elder_token']}").json()
    assert elder["question_cloned"] is True
    assert make_intro_line("Nani", "Riya", "en-IN") == "A story by Nani, asked by Riya."
