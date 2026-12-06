"""Instagram / Meta Graph API: login, account lookup, Reels insights, Reels publishing."""
import time
import urllib.parse

import httpx

from . import config as C

G = f"https://graph.facebook.com/{C.GRAPH_VERSION}"
SCOPES = ["instagram_basic", "instagram_content_publish", "instagram_manage_insights",
          "pages_show_list", "pages_read_engagement", "business_management"]


class MetaError(Exception):
    pass


def redirect_uri():
    return f"{C.PUBLIC_URL}/auth/callback"


def login_url(state):
    q = urllib.parse.urlencode({"client_id": C.META_APP_ID, "redirect_uri": redirect_uri(), "state": state,
                                "scope": ",".join(SCOPES), "response_type": "code"})
    return f"https://www.facebook.com/{C.GRAPH_VERSION}/dialog/oauth?{q}"


def _check(r):
    try:
        data = r.json()
    except Exception:
        raise MetaError(f"Bad response {r.status_code}: {r.text[:200]}")
    if r.status_code >= 400 or "error" in data:
        raise MetaError(str(data.get("error", data)))
    return data


def _get(path, token, **params):
    return _check(httpx.get(f"{G}/{path}", params={**params, "access_token": token}, timeout=60))


def exchange_code(code):
    short = _check(httpx.get(f"{G}/oauth/access_token", params={
        "client_id": C.META_APP_ID, "client_secret": C.META_APP_SECRET,
        "redirect_uri": redirect_uri(), "code": code}, timeout=60))["access_token"]
    long = _check(httpx.get(f"{G}/oauth/access_token", params={
        "grant_type": "fb_exchange_token", "client_id": C.META_APP_ID,
        "client_secret": C.META_APP_SECRET, "fb_exchange_token": short}, timeout=60))
    return long["access_token"], int(time.time()) + int(long.get("expires_in", 5184000))


def find_instagram(token):
    pages = _get("me/accounts", token, fields="id,name,instagram_business_account{id,username}")["data"]
    for p in pages:
        ig = p.get("instagram_business_account")
        if ig:
            return ig["id"], ig.get("username", "")
    raise MetaError("No Instagram Business/Creator account is linked to a Facebook Page you manage.")


def fetch_reels(ig_id, token, limit=60):
    out = []
    url = f"{G}/{ig_id}/media"
    params = {"fields": "id,caption,media_product_type,permalink,timestamp,like_count,comments_count",
              "limit": 50, "access_token": token}
    while url and len(out) < limit:
        data = _check(httpx.get(url, params=params, timeout=60))
        out += [m for m in data.get("data", []) if m.get("media_product_type") == "REELS"]
        url, params = data.get("paging", {}).get("next"), None
    return out[:limit]


def _parse_insights(data):
    res = {}
    for m in data.get("data", []):
        v = m.get("values", [{}])[0].get("value") if m.get("values") else m.get("total_value", {}).get("value")
        res[m["name"]] = v
    return res


def insights(media_id, token):
    for metrics in ("views,reach,saved,shares,total_interactions,ig_reels_avg_watch_time",
                    "plays,reach,saved,shares,total_interactions,ig_reels_avg_watch_time",
                    "reach,saved,shares,total_interactions"):
        try:
            return _parse_insights(_get(f"{media_id}/insights", token, metric=metrics))
        except MetaError:
            continue
    return {}


def publish_reel(ig_id, token, file_path, caption):
    """Upload a local MP4 with Meta's resumable upload, wait for processing, publish. Returns media id."""
    import os
    size = os.path.getsize(file_path)
    c = _check(httpx.post(f"{G}/{ig_id}/media", data={
        "media_type": "REELS", "upload_type": "resumable", "caption": caption, "share_to_feed": "true",
        "access_token": token}, timeout=60))
    container, uri = c["id"], c["uri"]
    with open(file_path, "rb") as f:
        r = httpx.post(uri, headers={"Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size)},
                       content=f.read(), timeout=600)
    if r.status_code >= 400:
        raise MetaError(f"Upload failed: {r.text[:300]}")
    for _ in range(60):
        st = _get(container, token, fields="status_code,status")
        if st.get("status_code") == "FINISHED":
            break
        if st.get("status_code") in ("ERROR", "EXPIRED"):
            raise MetaError(f"Processing failed: {st}")
        time.sleep(5)
    else:
        raise MetaError("Timed out waiting for Instagram to process the video.")
    pub = _check(httpx.post(f"{G}/{ig_id}/media_publish", data={"creation_id": container, "access_token": token}, timeout=60))
    return pub["id"]


def permalink(media_id, token):
    try:
        return _get(media_id, token, fields="permalink").get("permalink", "")
    except MetaError:
        return ""
