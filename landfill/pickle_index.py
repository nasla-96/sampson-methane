"""Swath positions of the blended TROPOMI+GOSAT soundings.

The blended files do not carry the across- and along-track index that destriping needs. The
data's author publishes them as one 11 GB pickled DataFrame (misc/indexes.pkl). We never unpickle it:
the three memory blocks (int16 swath indices, float32 lat/lon, int32 orbit) are located from the pickle opcodes
and read by byte range.
"""
import io
import pickletools
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from .config import TROPOMI_BUCKET
from .net import get

URL = f"{TROPOMI_BUCKET}/misc/indexes.pkl"


def _ops(start, nbytes=3000):
    """Opcodes of a fragment that starts on an opcode boundary."""
    out = []
    try:
        for op, arg, pos in pickletools.genops(io.BytesIO(get(URL, start, start + nbytes))):
            out.append((op.name, arg, start + (pos or 0)))
    except Exception:
        pass
    return out


def layout():
    """[(byte offset, byte length)] of the data blocks and every string/int seen in between."""
    blocks, notes, pos = [], [], 0
    for _ in range(12):
        raw = get(URL, pos, pos + 4000)
        k, found = 0, False
        # BYTEARRAY8 (0x96) or BINBYTES8 (0x8e) followed by a uint64 length
        for k in range(len(raw) - 9):
            if raw[k] in (0x96, 0x8E):
                n = int.from_bytes(raw[k + 1:k + 9], "little")
                if 10 ** 8 < n < 10 ** 11:
                    found = True
                    break
        notes.append(raw[: k if found else len(raw)])
        if not found:
            break
        blocks.append((pos + k + 9, n))
        pos = pos + k + 9 + n
    return blocks, notes


def read(offset, dtype, i0, i1, threads=48, chunk=2 ** 25):
    """Items i0..i1 of a block that starts at offset."""
    size = np.dtype(dtype).itemsize
    a, b = offset + i0 * size, offset + i1 * size
    edges = list(range(a, b, chunk)) + [b]
    if len(edges) == 2:
        return np.frombuffer(get(URL, a, b), dtype)
    with ThreadPoolExecutor(threads) as ex:
        parts = list(ex.map(lambda e: get(URL, *e), zip(edges[:-1], edges[1:])))
    return np.frombuffer(b"".join(parts), dtype)
