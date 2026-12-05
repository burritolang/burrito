"""Build check for the memory ceiling (src/runtime/worker.ts capWasmMemory).

The ceiling wraps the JavaScript `WebAssembly.Memory.grow`. That only bounds all growth while no WebAssembly code can grow
memory by itself, i.e. while the binaries contain no `memory.grow` instruction. This script decodes the code section of
every given WebAssembly binary and exits non-zero if it finds one, if it cannot decode a binary completely, or if a file
holds nothing it could scan (it fails closed). A wheel or zip is opened and each `.so` / `.wasm` member is scanned.

Usage: python3 -I scripts/scan_wasm_memory_grow.py [-q] <file.wasm | file.whl | file.so> ...
Run by `npm run build` (scripts/check-dist.mjs) on everything under dist/runtime; repeat after upgrading Pyodide or regex.
"""
import sys, zipfile


def scan(d):
    """Return (memories, function count, instruction counts, memory.grow sites) for one wasm binary. Raises ValueError."""
    if d[:4] != b"\0asm":
        raise ValueError("not a WebAssembly binary")
    pos = 8

    def leb(p, signed=False):
        r = s = 0
        while True:
            b = d[p]; p += 1
            r |= (b & 0x7f) << s; s += 7
            if not b & 0x80:
                if signed and b & 0x40: r -= 1 << s
                return r, p

    sections = {}
    while pos < len(d):
        sid = d[pos]; size, p = leb(pos + 1); sections.setdefault(sid, []).append((p, p + size)); pos = p + size
    memories = []
    for a, b in sections.get(5, []):
        n, p = leb(a)
        for _ in range(n):
            flags = d[p]; p += 1
            mn, p = leb(p); mx = None
            if flags & 1: mx, p = leb(p)
            memories.append((mn, mx))
    if 10 not in sections:
        raise ValueError("no code section")
    grow = []; counts = {}
    a, b = sections[10][0]
    n, p = leb(a)
    op_bytes = {0x40: "memory.grow", 0x3f: "memory.size"}
    for fi in range(n):
        sz, p = leb(p); end = p + sz
        nl, q = leb(p)
        for _ in range(nl):
            _, q = leb(q); q += 1
        while q < end:
            op = d[q]; start = q; q += 1
            if op in (0x02, 0x03, 0x04, 0x06): _, q = leb(q, True)
            elif op in (0x0c, 0x0d, 0x10, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x07, 0x08, 0x09, 0x18, 0xd2): _, q = leb(q)
            elif op == 0x0e:
                k, q = leb(q)
                for _ in range(k + 1): _, q = leb(q)
            elif op == 0x11: _, q = leb(q); _, q = leb(q)
            elif op == 0x1c:
                k, q = leb(q); q += k
            elif op == 0x1f:
                _, q = leb(q, True); k, q = leb(q)
                for _ in range(k):
                    kind = d[q]; q += 1
                    if kind in (0, 1): _, q = leb(q)
                    _, q = leb(q)
            elif 0x28 <= op <= 0x3e:
                al, q = leb(q)
                if al & 0x40: _, q = leb(q)
                _, q = leb(q)
            elif op in (0x3f, 0x40):
                q += 1; counts[op_bytes[op]] = counts.get(op_bytes[op], 0) + 1
                if op == 0x40: grow.append((fi, start))
            elif op == 0x41: _, q = leb(q, True)
            elif op == 0x42: _, q = leb(q, True)
            elif op == 0x43: q += 4
            elif op == 0x44: q += 8
            elif op == 0xd0: q += 1
            elif op == 0xfc:
                sub, q = leb(q)
                if sub in (8,): _, q = leb(q); q += 1
                elif sub == 9: _, q = leb(q)
                elif sub == 10: q += 2
                elif sub == 11: q += 1
                elif sub == 12: _, q = leb(q); _, q = leb(q)
                elif sub == 13: _, q = leb(q)
                elif sub == 14: _, q = leb(q); _, q = leb(q)
                elif sub in (15, 16, 17): _, q = leb(q)
            elif op == 0xfd:
                sub, q = leb(q)
                if sub <= 11 or sub in (92, 93):
                    al, q = leb(q)
                    if al & 0x40: _, q = leb(q)
                    _, q = leb(q)
                elif 84 <= sub <= 91:
                    al, q = leb(q)
                    if al & 0x40: _, q = leb(q)
                    _, q = leb(q); q += 1
                elif sub in (12, 13): q += 16
                elif 21 <= sub <= 34: q += 1
            elif op == 0xfe:
                sub, q = leb(q)
                if sub == 3: q += 1
                else:
                    al, q = leb(q)
                    if al & 0x40: _, q = leb(q)
                    _, q = leb(q)
        if q != end:
            raise ValueError(f"decode mismatch in function {fi} ({q - end} bytes); the scanner does not understand this binary")
        p = end
    return memories, n, counts, grow


def binaries(path):
    """Yield (label, bytes) for a wasm/.so file, or for each .so/.wasm member of a wheel or zip."""
    if path.endswith((".whl", ".zip")):
        with zipfile.ZipFile(path) as z:
            for name in z.namelist():
                if name.endswith((".so", ".wasm")):
                    yield f"{path}!{name}", z.read(name)
    else:
        with open(path, "rb") as f:
            yield path, f.read()


def main(argv):
    quiet = "-q" in argv
    paths = [a for a in argv if a != "-q"]
    if not paths:
        print(__doc__); return 2
    failures = 0; scanned = 0
    for path in paths:
        found = 0
        for label, data in binaries(path):
            found += 1; scanned += 1
            try:
                memories, n, counts, grow = scan(data)
            except (ValueError, IndexError) as error:
                print(f"FAIL  {label}: {error}"); failures += 1; continue
            if grow:
                print(f"FAIL  {label}: {len(grow)} memory.grow instruction(s) (first at function {grow[0][0]}); the JavaScript-side memory ceiling would no longer bound all growth"); failures += 1; continue
            if not quiet:
                mem = ", ".join(f"min {mn * 64 // 1024} MiB / max {'-' if mx is None else str(mx * 64 // 1024) + ' MiB'}" for mn, mx in memories) or "memory not declared here"
                print(f"ok    {label}: {n} functions, no memory.grow ({mem})")
        if not found:
            print(f"FAIL  {path}: nothing to scan"); failures += 1
    if not scanned and not failures:
        print("FAIL  no WebAssembly binary was scanned"); failures += 1
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
