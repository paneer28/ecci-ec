#!/usr/bin/env python3
"""Local preview server. Like `python3 -m http.server`, but with a longer
connection queue, so a page that loads many files at once never has one dropped.

Usage: python3 scripts/serve.py [port]   (default 8417)
"""
import functools, http.server, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # edits show on refresh
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8417
    print(f"http://127.0.0.1:{port}/", flush=True)
    Server(("127.0.0.1", port), functools.partial(Handler, directory=str(ROOT))).serve_forever()
