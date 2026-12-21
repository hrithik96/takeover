"""Loopback integration checks. No model or external service required."""

import base64
from contextlib import redirect_stderr, redirect_stdout
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import runpy
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
app = runpy.run_path(str(ROOT / 'tools/local-vision.py'))
IMAGE = base64.b64encode((ROOT / 'examples/thumbs/example.jpg').read_bytes()).decode()
VALID = json.dumps({'images': [IMAGE] * 3})


class LocalVision(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ROOT / 'dist/index.html').read_bytes()
        cls.server = app['Server'](0, app['local_page'](cls.html))
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.headers = {'Origin': 'http://' + cls.server.authority, 'Content-Type': 'application/json'}

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, body=VALID, path='/describe', method='POST', **headers):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        try:
            connection.request(method, path, body, {**self.headers, **headers})
            response = connection.getresponse()
            self.assertIsNone(response.getheader('Access-Control-Allow-Origin'))
            self.assertEqual(response.getheader('Cache-Control'), 'no-store')
            return response.status, response.read()
        finally:
            connection.close()

    def test_page(self):
        self.assertEqual(self.server.server_address[0], '127.0.0.1')
        status, html = self.request(None, '/', 'GET')
        self.assertEqual(status, 200)
        self.assertIn(b'<body data-vision="ollama">', html)
        self.assertIn(b"connect-src 'self'", html)
        self.assertEqual(html.split(b'<script>')[1], self.html.split(b'<script>')[1])
        with self.assertRaises(ValueError):
            app['local_page'](html)
        self.assertEqual(self.request(None, '/tools/local-vision.py', 'GET')[0], 404)
        self.assertEqual(self.request(None, '/', 'GET', Host='example.org')[0], 403)

    def test_boundary(self):
        for headers, status in [
            ({'Origin': 'null'}, 403), ({'Origin': 'http://127.0.0.1:99999'}, 403),
            ({'Host': 'example.org'}, 403), ({'Content-Type': 'text/plain'}, 415),
            ({'Content-Length': str(app['MAX_BODY'] + 1)}, 413),
            ({'Content-Encoding': 'gzip'}, 415), ({'Content-Length': '-1'}, 400),
        ]:
            self.assertEqual(self.request('', **headers)[0], status)
        self.assertEqual(self.request('', '/describe?url=anything')[0], 404)
        self.assertEqual(self.request('', method='OPTIONS')[0], 501)

    def test_payload(self):
        for body in [b'not json', b'[]', b'{"images":[]}',
                     json.dumps({'images': [IMAGE] * 3, 'model': 'another'}),
                     json.dumps({'images': [IMAGE] * 4}),
                     json.dumps({'images': [IMAGE] * 2 + [None]}),
                     json.dumps({'images': ['data:image/jpeg;base64,' + IMAGE] * 3}),
                     json.dumps({'images': ['dGVzdA=='] * 3})]:
            self.assertEqual(self.request(body)[0], 400)
        raw = bytearray(base64.b64decode(IMAGE))
        i = raw.index(b'\xff\xc0')
        raw[i+5:i+7] = (1025).to_bytes(2, 'big')
        with self.assertRaises(ValueError):
            app['check_frame'](base64.b64encode(raw).decode())

    def test_no_model_error_leaks(self):
        with patch.dict(app['describe'].__globals__, {'describe': lambda _: json.loads('private')}):
            self.assertEqual(self.request(), (502, b''))
        with self.server.busy:
            self.assertEqual(self.request()[0], 429)

    def test_success(self):
        def describe(images):
            self.assertEqual(images, [IMAGE] * 3)
            return 'A ball rolls.'
        with patch.dict(app['describe'].__globals__, {'describe': describe}):
            status, body = self.request()
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {'observation': 'A ball rolls.'})

    def test_fixed_ollama_endpoint(self):
        with patch('http.client.HTTPConnection') as connection:
            client = connection.return_value
            response = client.getresponse.return_value
            response.status = 200
            response.read.return_value = b'{"done":true,"message":{"content":"A ball rolls."}}'
            self.assertEqual(app['describe']([IMAGE] * 3), 'A ball rolls.')
            connection.assert_called_once_with('127.0.0.1', 11434, timeout=60)
            method, path, body, _ = client.request.call_args.args
            self.assertEqual((method, path), ('POST', '/api/chat'))
            self.assertEqual(json.loads(body)['model'], 'gemma4:e4b')
            client.close.assert_called_once()
            for invalid in [b'{}', b'{"done":true,"message":{"content":""}}',
                            b'{"done":true,"done_reason":"length","message":{"content":"partial"}}',
                            b'{"done":true,"message":{"content":"test"}}' + b' ' * 16384]:
                response.read.return_value = invalid
                with self.assertRaises(ValueError):
                    app['describe']([IMAGE] * 3)
            response.status = 307
            with self.assertRaises(ValueError):
                app['describe']([IMAGE] * 3)


class FakeOpenAI(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.server.requests.append((self.path, self.headers.get('Authorization'), body))
        status, headers, response, wait = self.server.reply_spec
        if wait:
            self.server.unblock.wait(3)
        try:
            self.send_response(status)
            for key, value in headers.items():
                self.send_header(key, value)
            self.send_header('Content-Length', str(len(response)))
            self.end_headers()
            self.wfile.write(response)
        except OSError:
            # The launcher has already timed out and disconnected.
            pass


class OpenAIBackend(unittest.TestCase):
    token = 'fake-test-bearer-token'

    @staticmethod
    def completion(content='The paper curves.', reason='stop', **extra):
        return json.dumps({'choices': [{'finish_reason': reason,
                          'message': {'role': 'assistant', 'content': content, **extra}}]}).encode()

    def setUp(self):
        self.upstream = ThreadingHTTPServer(('127.0.0.1', 0), FakeOpenAI)
        self.upstream.requests = []
        self.upstream.unblock = threading.Event()
        self.upstream.reply_spec = (200, {}, self.completion(), False)
        self.backend = app['openai_backend'](self.upstream.server_port, self.token)
        # Tiny static page for boundary tests. No browser or model dependencies.
        self.launcher = app['Server'](0, b'<body data-vision="ollama">', self.backend)
        self.servers = [(service, threading.Thread(target=service.serve_forever, kwargs={'poll_interval': .02},
                                                   daemon=True)) for service in (self.launcher, self.upstream)]
        for _, thread in self.servers:
            thread.start()
        self.addCleanup(self.stop_servers)

    def stop_servers(self):
        self.upstream.unblock.set()
        for service, thread in self.servers:
            service.shutdown()
            service.server_close()
            thread.join()

    def request(self, body=VALID, path='/describe', method='POST', **headers):
        client = http.client.HTTPConnection(*self.launcher.server_address, timeout=4)
        headers = {'Origin': 'http://' + self.launcher.authority, 'Content-Type': 'application/json', **headers}
        try:
            client.request(method, path, body, headers)
            response = client.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            client.close()

    def test_fixed_endpoint_and_vision_parts(self):
        status, headers, body = self.request(Authorization='Bearer ignored-browser-value')
        self.assertEqual((status, json.loads(body)), (200, {'observation': 'The paper curves.'}))
        self.assertNotIn('Authorization', headers)
        self.assertEqual(len(self.upstream.requests), 1)
        path, auth, payload = self.upstream.requests[0]
        self.assertEqual((path, auth), ('/v1/chat/completions', 'Bearer ' + self.token))
        self.assertNotIn(self.token, json.dumps(payload))
        self.assertEqual(payload['model'], 'gemma4:e4b')
        self.assertIs(payload['stream'], False)
        self.assertEqual(payload['reasoning_effort'], 'none')
        self.assertEqual(payload['messages'], [{'role': 'user', 'content': [
            {'type': 'text', 'text': app['PROMPT']},
            *[{'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + IMAGE}}] * 3,
        ]}])

    def test_only_explicit_local_configuration(self):
        for port in ('http://example.invalid', '11434', True, -1, 80, 65536):
            with self.subTest(port=port), self.assertRaises(ValueError):
                app['openai_backend'](port)
        for key in ('', 'x\ny', 'bad key', 'µ', 'x' * 513):
            with self.assertRaisesRegex(ValueError, '^Invalid server-side bearer token$'):
                app['openai_backend'](11434, key)
        for args, code in [(dict(Origin='https://example.invalid'), 403),
                           (dict(Host='example.invalid'), 403),
                           (dict(path='/describe?url=http://example.invalid'), 404),
                           (dict(body=json.dumps({'images': [IMAGE] * 3, 'port': 1234})), 400)]:
            self.assertEqual(self.request(**args)[0], code)
        self.assertEqual(self.upstream.requests, [])
        app['openai_backend'](self.upstream.server_port)([IMAGE] * 3)
        self.assertIsNone(self.upstream.requests[0][1])

    def test_redirects_are_never_followed(self):
        self.upstream.reply_spec = (307, {'Location': '/should-not-be-contacted'}, b'', False)
        status, headers, body = self.request()
        self.assertEqual((status, body), (502, b''))
        self.assertNotIn('Location', headers)
        self.assertEqual([row[0] for row in self.upstream.requests], ['/v1/chat/completions'])

    def test_timeout_fails_closed_and_releases_slot(self):
        self.upstream.reply_spec = (200, {}, self.completion(), True)
        namespace = app['request_model'].__globals__
        with patch.dict(namespace, {'UPSTREAM_TIMEOUT': .15}):
            status, _, body = self.request()
        self.assertEqual((status, body), (502, b''))
        self.assertEqual(len(self.upstream.requests), 1)
        self.upstream.unblock.set()
        self.upstream.reply_spec = (200, {}, self.completion(), False)
        self.assertEqual(self.request()[0], 200)

    def test_malformed_incomplete_and_refused_responses(self):
        for response in [b'', b'not JSON', b'[]', b'{"choices":[null]}', b'{"choices":[]}',
                         self.completion() + b' ' * app['MAX_REPLY'],
                         self.completion(None), self.completion(' '), self.completion('x' * 481),
                         self.completion([{'text': 'array'}]), self.completion(reason='length'),
                         self.completion(tool_calls=[{'id': 'not-for-the-player'}]),
                         self.completion(function_call={'name': 'not-for-the-player'}),
                         self.completion(refusal='not an observation')]:
            with self.subTest(response=response[:100]):
                self.upstream.reply_spec = (200, {}, response, False)
                status, _, body = self.request()
                self.assertEqual((status, body), (502, b''))

    def test_token_not_in_player_response_or_logs_even_if_echoed(self):
        output, errors = io.StringIO(), io.StringIO()
        with redirect_stdout(output), redirect_stderr(errors):
            self.assertEqual(self.request(None, '/', 'GET')[0], 200)
            for status, upstream_body in [(401, ('rejected: ' + self.token).encode()),
                                          (200, self.completion('echo: ' + self.token))]:
                self.upstream.reply_spec = (status, {'X-Echo-Token': self.token}, upstream_body, False)
                result, headers, body = self.request()
                self.assertEqual((result, body), (502, b''))
                self.assertNotIn(self.token, str(headers))
        self.assertNotIn(self.token, self.launcher.page.decode())
        self.assertEqual(output.getvalue() + errors.getvalue(), '')


if __name__ == '__main__':
    unittest.main()
