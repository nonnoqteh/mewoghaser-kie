"""One panel request per restricted SSH channel. No external listener."""
import http.client
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import parse_qsl, urlencode

ROOT = Path('/var/lib/mewo-panel')


def target(method, route):
    path, _, query = route.partition('?')
    if method == 'GET':
        if path in ('overview', 'traffic') and not query:
            return path
        if path in ('support', 'reports', 'users', 'blocked', 'content', 'hidden', 'history'):
            params = {k: v for k, v in parse_qsl(query, max_num_fields=4)
                      if k in ('q', 'cursor') and (path not in ('reports', 'support') or k != 'q')}
            return path + '?' + urlencode(dict(params, limit='10'))
    if method == 'PUT' and not query and re.fullmatch(
            r'(support|reports|users|authors|content)/[a-fA-F0-9-]{36}', path):
        return path
    raise ValueError('Unsupported request')


def healthy(path):
    conn = http.client.HTTPConnection('127.0.0.1', 3100, timeout=3)
    try:
        conn.request('GET', path)
        response = conn.getresponse()
        return response.status == 200 and json.loads(response.read()).get('ok') is True
    except (OSError, http.client.HTTPException, ValueError):
        return False
    finally:
        conn.close()


def serve():
    request = json.loads(sys.stdin.buffer.read(8193))
    method = request['method']
    if method == 'GET' and request['route'] == 'monitor':
        data = json.loads((ROOT/'health.json').read_text())
        data.update(now=int(time.time()), api=healthy('/health/live'), ready=healthy('/health/ready'))
        print(json.dumps({'status': 200, 'body': data}))
        return
    path = target(method, request['route'])
    config = json.loads((ROOT / 'api.json').read_text())
    headers = {'Authorization': 'Bearer ' + config['key'], 'Origin': config['origin']}
    body = None
    if method == 'PUT':
        body = json.dumps(request['body']).encode()
        headers['Content-Type'] = 'application/json'
    conn = http.client.HTTPConnection('127.0.0.1', 3100, timeout=10)
    try:
        conn.request(method, '/api/admin/' + path, body, headers)
        res = conn.getresponse()
        print(json.dumps({'status': res.status, 'body': json.loads(res.read())},ensure_ascii=False))
    finally:
        conn.close()


if __name__ == '__main__':
    try:
        serve()
    except Exception:
        print('{"status":502,"body":{}}')
