from app.models.schemas import CutDecision
from app.services.cliffhanger import fallback_cut_ms, looks_sensitive, validate_cut, words_to_sentences


def _words():
    words = []
    t = 0.0
    sentences = [
        "The house smelled of jasmine.",
        "I waited at the door in silk.",
        "Then the drums began.",
        "Everyone was laughing.",
        "Suddenly someone stood at the gate.",
        "They held a small box.",
        "Inside was a letter.",
    ]
    for sentence in sentences:
        tokens = sentence.split()
        for i, token in enumerate(tokens):
            text = token if i < len(tokens) - 1 else token.rstrip(".") + "."
            words.append({"text": text, "start": t, "end": t + 0.4})
            t += 0.5
    return words, int(t * 1000)


def test_cut_selection_inside_window():
    words, duration = _words()
    sentences = words_to_sentences(words)
    decision = CutDecision(cut_after=4, title="Door", follow_up="Who came?", suspense=True)
    cut_ms = validate_cut(decision, sentences, duration)
    assert cut_ms is not None
    ratio = cut_ms / duration
    assert 0.35 <= ratio <= 0.70


def test_fallback_when_cut_outside_window():
    words, duration = _words()
    sentences = words_to_sentences(words)
    decision = CutDecision(cut_after=1, title="Early", follow_up="And then?", suspense=True)
    assert validate_cut(decision, sentences, duration) is None
    fallback = fallback_cut_ms(words, duration)
    ratio = fallback / duration
    assert 0.35 <= ratio <= 0.70


def test_no_suspense_does_not_cut():
    words, duration = _words()
    sentences = words_to_sentences(words)
    decision = CutDecision(cut_after=5, title="Grief", follow_up="", suspense=False)
    assert validate_cut(decision, sentences, duration) is None
    assert looks_sensitive("उस दिन उनकी मृत्यु हो गई")
