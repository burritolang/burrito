"""The memory-growth scan (scripts/scan_wasm_memory_grow.py) must pass a clean module and fail closed on a growth instruction,
on code it cannot decode, and on an input with nothing to scan. Uses tiny hand-built modules; no runtime files needed."""
import importlib.util, os, subprocess, sys, tempfile, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "..", "scripts", "scan_wasm_memory_grow.py")


def section(sid, payload):
    return bytes([sid, len(payload)]) + payload


def module(body):
    """One function () -> () with the given instruction bytes, one memory (1 page), exported nothing."""
    code = bytes([0]) + body + bytes([0x0b])                       # no locals, body, end
    return (b"\0asm\x01\0\0\0"
            + section(1, bytes([1, 0x60, 0, 0]))                   # type () -> ()
            + section(3, bytes([1, 0]))                            # one function of type 0
            + section(5, bytes([1, 0, 1]))                         # one memory, min 1 page
            + section(10, bytes([1, len(code)]) + code))


CLEAN = module(bytes([0x41, 0x01, 0x3f, 0x00, 0x1a, 0x1a]))        # i32.const 1; memory.size; drop; drop   (size is harmless)
GROWS = module(bytes([0x41, 0x01, 0x40, 0x00, 0x1a]))              # i32.const 1; memory.grow; drop
BROKEN = module(bytes([0x43]))                                     # f32.const whose 4-byte immediate runs past the function -> decoder mismatch


def run(*paths):
    r = subprocess.run([sys.executable, "-I", SCRIPT, "-q", *paths], capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr


def main():
    failures = []
    with tempfile.TemporaryDirectory() as tmp:
        def write(name, data):
            p = os.path.join(tmp, name); open(p, "wb").write(data); return p
        clean, grows, broken = write("clean.wasm", CLEAN), write("grows.wasm", GROWS), write("broken.wasm", BROKEN)
        wheel = os.path.join(tmp, "grows.whl")
        with zipfile.ZipFile(wheel, "w") as z:
            z.writestr("pkg/ext.so", GROWS)
        empty_wheel = os.path.join(tmp, "empty.whl")
        with zipfile.ZipFile(empty_wheel, "w") as z:
            z.writestr("pkg/__init__.py", "")
        cases = [
            ("a clean module passes", run(clean), lambda c, o: c == 0),
            ("memory.grow fails", run(grows), lambda c, o: c == 1 and "memory.grow" in o),
            ("memory.grow inside a wheel's extension fails", run(wheel), lambda c, o: c == 1 and "ext.so" in o),
            ("undecodable code fails closed", run(broken), lambda c, o: c == 1 and "decode mismatch" in o),
            ("not a wasm file fails closed", run(write("x.wasm", b"hello world")), lambda c, o: c == 1),
            ("a wheel with no binary fails closed", run(empty_wheel), lambda c, o: c == 1 and "nothing to scan" in o),
            ("one bad file among good ones fails the run", run(clean, grows), lambda c, o: c == 1),
        ]
        for name, (code, out), ok in cases:
            print(("PASS  " if ok(code, out) else "FAIL  ") + name)
            if not ok(code, out): failures.append(name); print("      exit", code, out.strip())
    return 1 if failures else 0


sys.exit(main())
