#!/usr/bin/env python3
"""Turn the raw takes of brut/ into the sounds shipped in dist/sons: mono, trimmed, levelled,
with loops made seamless. Needs ffmpeg, numpy and scipy.

    python3 preparer.py

Prints the loop length of every ambience: copy any that changed into the `beds` table of dist/sons.js.
"""
import subprocess, tempfile
from pathlib import Path
import numpy as np
from scipy.io import wavfile

HERE = Path(__file__).parent
OUT = HERE.parent.parent / 'dist' / 'sons'
RATE = 44100
GUARD = .25      # seconds of the loop repeated before and after it, so that MP3 padding cannot open a gap
FADE = 1.2       # seconds over which the end of a loop melts into its beginning
# Ambiences: loop length in seconds and where the loop starts in the take.
# None marks a rhythmic take, whose length is chosen so that the beat carries over the seam.
BEDS = {
    'vent': (16, 1.0), 'ville': (20.5, 0), 'eau': (18, .5), 'oiseaux': (20.5, 0), 'nuit': (14, 1.0), 'marche': (20.5, 0),
    'stade': (None, 0), 'cortege': (None, 0), 'tambours': (None, 0), 'metro': (16, 1.0), 'avion': (10, .3),
}
# Sounds played once: seconds of fade at the end.
SHOTS = {'cloche-cathedrale': 1.5, 'cloche-mairie': 1.2, 'voiture-1': .6, 'voiture-2': .6, 'sifflet': .25, 'but': 2.2, 'carillon': .4}
BED_RMS, PEAK, SHOT_PEAK = -22, -1.5, -2      # dBFS

def raw(name, scratch):
    wav = scratch / f'{name}.wav'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(HERE / 'brut' / f'{name}.mp3'), '-ac', '1', '-ar', str(RATE), str(wav)], check=True)
    samples = wavfile.read(wav)[1].astype(np.float64) / 32768
    edge = int(.06 * RATE)             # MP3 padding sits at the two ends
    return samples[edge:-edge]

def save(name, samples, scratch):
    wav = scratch / f'{name}-out.wav'
    wavfile.write(wav, RATE, np.clip(samples * 32767, -32767, 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), '-codec:a', 'libmp3lame', '-b:a', '64k', '-ac', '1',
        '-map_metadata', '-1', str(OUT / f'{name}.mp3')], check=True)

def beat_length(samples, fade):
    """Loop length, between 15 and 19 seconds, after which the take sounds most like its own beginning."""
    step = .005
    hop = int(step * RATE)
    level = np.sqrt(np.mean(samples[: len(samples) // hop * hop].reshape(-1, hop) ** 2, axis=1))
    onsets = np.diff(level, prepend=level[0]).clip(0)
    window, first = int(2.5 / step), int(fade / step)
    head = onsets[first:first + window] - onsets[first:first + window].mean()
    best = (-2, 0)
    for lag in range(int(15 / step), int(19 / step)):
        tail = onsets[first + lag:first + lag + window]
        if len(tail) < window:
            break
        tail = tail - tail.mean()
        best = max(best, (float(head @ tail / (np.linalg.norm(head) * np.linalg.norm(tail) + 1e-12)), lag))
    return best[1] * step

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        scratch = Path(folder)
        for name, (length, start) in BEDS.items():
            take, fade = raw(name, scratch), FADE
            if length is None:
                fade = .35
                length = beat_length(take, fade)
            n, f, s = int(round(length * RATE)), int(fade * RATE), int(start * RATE)
            lead, body = take[s:s + f], take[s + f:s + f + n].copy()
            # Equal-power crossfade: the end of the loop becomes what came just before its first sample.
            t = np.linspace(0, np.pi / 2, f)
            body[-f:] = body[-f:] * np.cos(t) + lead * np.sin(t)
            body *= min(10 ** (BED_RMS / 20) / np.sqrt((body ** 2).mean()), 10 ** (PEAK / 20) / np.abs(body).max())
            guard = int(GUARD * RATE)
            save(name, np.concatenate([body[-guard:], body, body[:guard]]), scratch)
            print(f'{name}: loop {n / RATE:.3f}')
        for name, fade in SHOTS.items():
            take = raw(name, scratch)
            loud = np.flatnonzero(np.abs(take) > .004 * np.abs(take).max() + .001)
            take = take[max(0, loud[0] - int(.01 * RATE)):loud[-1] + int(.05 * RATE)]
            f, rise = min(int(fade * RATE), len(take)), int(.005 * RATE)
            take[-f:] *= np.linspace(1, 0, f) ** 2
            take[:rise] *= np.linspace(0, 1, rise)
            save(name, take * 10 ** (SHOT_PEAK / 20) / np.abs(take).max(), scratch)
            print(f'{name}: {len(take) / RATE:.2f} s')
