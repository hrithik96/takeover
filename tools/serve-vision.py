"""Serve only the Takeover AI player and model assets on a local port."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import webbrowser

ROOT = Path(__file__).resolve().parent
SITE = ROOT if (ROOT / 'index.html').is_file() else ROOT.parent / 'dist' / 'site'
ASSETS = ('bank.json', 'vision-worker.js', 'smol-worker.js', 'video-language.js',
          'ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm',
          'vision_model_quantized.onnx', 'smol-files.mjs', 'tokenizer.json',
          'onnx/vision_encoder_q4.onnx', 'onnx/embed_tokens_int8.onnx',
          'onnx/decoder_model_merged_q4.onnx')
ALLOWED = {'/vision/' + name for name in ASSETS} | {'/index.html'}
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
        '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json'}


class Player(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.headers.get_all('Host') != ['127.0.0.1:' + str(self.server.server_port)]:
            return self.send_error(403)
        name = '/index.html' if self.path == '/' else self.path
        if name not in ALLOWED:
            return self.send_error(404)
        file = SITE / name[1:]
        if file.resolve() != file or not file.is_file():
            return self.send_error(404)
        policy = "frame-ancestors 'none'"
        if name.startswith('/vision/'):
            policy += "; default-src 'none'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'"
        try:
            with file.open('rb') as src:
                self.send_response(200)
                self.send_header('Content-Type', MIME.get(file.suffix, 'application/octet-stream'))
                self.send_header('Content-Length', str(file.stat().st_size))
                self.send_header('Content-Security-Policy', policy)
                self.send_header('X-Content-Type-Options', 'nosniff')
                self.send_header('Referrer-Policy', 'no-referrer')
                self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                shutil.copyfileobj(src, self.wfile)
        except (ConnectionError, TimeoutError):
            pass  # Closing the tab or cancelling a download is normal.


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8080)
    parser.add_argument('--open', action='store_true')
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error('Choose a port from 1024 to 65535')
    for name in sorted(ALLOWED):
        if not (SITE / name[1:]).is_file():
            parser.error('Incomplete player. Extract the entire archive or run npm run build:vision.')
    with ThreadingHTTPServer(('127.0.0.1', args.port), Player) as server:
        url = f'http://127.0.0.1:{args.port}/#auto'
        print('Open ' + url + ' in Chrome. Press Ctrl+C to stop.', flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
