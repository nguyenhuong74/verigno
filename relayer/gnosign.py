# pty signer for gnokey: gnokey reads its key passphrase from the
# terminal (not stdin), so this helper runs a command under a pty and
# answers the password prompt. The passphrase comes from the
# GNOSIGN_PASSPHRASE environment variable only — it is never printed
# and never appears on a command line.
# Usage: GNOSIGN_PASSPHRASE='<pass>' python3 gnosign.py <command...>
import os
import pty
import sys
import time

def main():
    password = os.environ.get("GNOSIGN_PASSPHRASE")
    if not password:
        print("GNOSIGN_PASSPHRASE is not set", file=sys.stderr)
        return 2
    if len(sys.argv) < 2:
        print("usage: gnosign.py <command...>", file=sys.stderr)
        return 2
    pid, fd = pty.fork()
    if pid == 0:
        os.execvp(sys.argv[1], sys.argv[1:])
    sent = False
    buf = b""
    deadline = time.time() + 120
    out_chunks = []
    while time.time() < deadline:
        try:
            chunk = os.read(fd, 4096)
        except OSError:
            break
        if not chunk:
            break
        out_chunks.append(chunk)
        buf += chunk
        if not sent and b"password" in buf.lower():
            os.write(fd, (password + "\r").encode())
            sent = True
            buf = b""
    try:
        sys.stdout.buffer.write(b"".join(out_chunks))
        sys.stdout.buffer.flush()
    except BrokenPipeError:
        pass
    _, status = os.waitpid(pid, 0)
    return os.waitstatus_to_exitcode(status)

if __name__ == "__main__":
    sys.exit(main())
