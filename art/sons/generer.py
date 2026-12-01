#!/usr/bin/env python3
"""Generate the raw takes of the map's sounds with ElevenLabs Sound Effects, through the Venice API.

    VENICE_API_KEY=... python3 generer.py [name ...]

Takes land in brut/. A take that already exists is kept: delete it to draw a new one.
Each draw differs, so listen before replacing a take that works.
"""
import json, os, sys, time, urllib.error, urllib.request
from pathlib import Path

HERE = Path(__file__).parent
API = 'https://api.venice.ai/api/v1/audio/'
MODEL = 'elevenlabs-sound-effects-v2'

def call(path, body, key):
    request = urllib.request.Request(API + path, data=json.dumps(body).encode(),
        headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return response.status, response.headers.get('Content-Type', ''), response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.headers.get('Content-Type', ''), error.read()

def generate(name, take, key):
    target = HERE / 'brut' / f'{name}.mp3'
    if target.exists():
        return 'kept'
    status, kind, data = call('queue', {'model': MODEL, 'prompt': take['prompt'], 'duration_seconds': take['seconds'], 'loop': take['loop']}, key)
    if status != 200:
        raise SystemExit(f'{name}: {status} {data[:200]!r}')
    queued = json.loads(data)['queue_id']
    for _ in range(60):
        time.sleep(3)
        status, kind, data = call('retrieve', {'model': MODEL, 'queue_id': queued}, key)
        if status != 200:
            raise SystemExit(f'{name}: {status} {data[:200]!r}')
        # The answer is JSON while the take is being made, then the MP3 itself.
        if 'json' not in kind:
            target.write_bytes(data)
            return 'generated'
    raise SystemExit(f'{name}: no answer after three minutes')

if __name__ == '__main__':
    key = os.environ.get('VENICE_API_KEY') or sys.exit('Set VENICE_API_KEY.')
    takes = json.loads((HERE / 'prompts.json').read_text())
    (HERE / 'brut').mkdir(exist_ok=True)
    for name in sys.argv[1:] or takes:
        print(name, generate(name, takes[name], key))
