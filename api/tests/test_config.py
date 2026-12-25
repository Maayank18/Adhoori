from pathlib import Path

from app.storage import SupabaseStorage


def test_health_reports_demo_mode_in_mock(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["demo_mode"] is True
    assert body["mock_ai"] is True
    assert body["mock_calls"] is True
    assert body["storage"] == "local"


def test_render_yaml_disables_mocks_and_has_persistent_disk():
    text = Path(__file__).resolve().parents[2].joinpath("render.yaml").read_text(encoding="utf-8")
    assert 'value: "false"' in text
    assert "MEDIA_SECRET" in text
    assert "mountPath: /var/data" in text
    assert 'value: "true"' not in text


def test_supabase_storage_adapter_roundtrip_with_fake_client(monkeypatch):
    saved: dict[str, bytes] = {}

    class FakeBucket:
        def upload(self, key, data, file_options=None):
            saved[key] = data

        def download(self, key):
            return saved[key]

        def list(self, folder):
            prefix = folder.rstrip("/") + "/"
            return [{"name": k[len(prefix) :]} for k in saved if k.startswith(prefix)]

        def remove(self, keys):
            for key in keys:
                saved.pop(key, None)

    class FakeStorage:
        def from_(self, _bucket):
            return FakeBucket()

    class FakeClient:
        storage = FakeStorage()

    import supabase

    monkeypatch.setattr(supabase, "create_client", lambda *_args, **_kwargs: FakeClient())
    adapter = SupabaseStorage()
    key = adapter.save("fam/story/part1.wav", b"RIFFfake")
    assert key == "fam/story/part1.wav"
    assert adapter.read(key) == b"RIFFfake"
    adapter.delete_prefix("fam/story")
    assert "fam/story/part1.wav" not in saved
