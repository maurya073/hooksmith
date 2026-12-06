import json
import re

from . import config as C

_client = None


def available():
    return bool(C.ANTHROPIC_API_KEY)


def _c():
    global _client
    if _client is None:
        import anthropic
        _client = anthropic.Anthropic(api_key=C.ANTHROPIC_API_KEY)
    return _client


def ask_json(system, user, max_tokens=4000):
    """Ask Claude for a JSON object. Returns a dict, or None when no key is set or parsing fails."""
    if not available():
        return None
    msg = _c().messages.create(
        model=C.CLAUDE_MODEL, max_tokens=max_tokens, system=system,
        messages=[{"role": "user", "content": user}],
    )
    text = "".join(b.text for b in msg.content if getattr(b, "type", "") == "text")
    a, b = text.find("{"), text.rfind("}")
    if a < 0 or b < 0:
        return None
    try:
        return json.loads(text[a:b + 1])
    except json.JSONDecodeError:
        return json.loads(re.sub(r",\s*([}\]])", r"\1", text[a:b + 1]))
