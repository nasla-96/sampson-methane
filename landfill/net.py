"""HTTP range reads with retries."""
import time
import requests

_session = None

def get(url, start=None, stop=None, tries=6, timeout=60):
    """Bytes [start, stop) of url, or all of it. Returns None if the object does not exist."""
    global _session
    if _session is None:
        _session = requests.Session()
    headers = {} if start is None else {"Range": f"bytes={start}-{'' if stop is None else stop - 1}"}
    for k in range(tries):
        try:
            r = _session.get(url, headers=headers, timeout=timeout)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.content
        except requests.RequestException:
            if k == tries - 1:
                raise
            time.sleep(1.5 ** k)
