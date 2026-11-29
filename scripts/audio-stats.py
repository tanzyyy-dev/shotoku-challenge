"""Decode shipped audio, report peaks and sizes, and simulate deterministic question mixes."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import random
import subprocess

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RATE = 24000
catalog = json.loads((ROOT / "src/catalog.json").read_text())


def decode(path):
    pcm = subprocess.check_output([
        "ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(path), "-ar", str(RATE),
        "-ac", "1", "-f", "f32le", "pipe:1",
    ])
    samples = np.frombuffer(pcm, dtype="<f4")
    if not len(samples) or not np.isfinite(samples).all() or np.max(np.abs(samples)) < .01:
        raise ValueError(f"Invalid or silent file: {path.name}")
    return path.stem, samples


def main():
    files = sorted((ROOT / "public/audio").glob("*.mp3"))
    with ThreadPoolExecutor(max_workers=6) as pool:
        clips = dict(pool.map(decode, files))
    rng = random.Random(42)
    bytes_per_run = []
    peaks = {}
    for mode, entries in catalog.items():
        mixes = []
        for _ in range(400):
            batch = rng.sample(entries, 4)
            variants = rng.sample(range(batch[0]["variants"]), 4)
            selected = [clips[f"{entry['id']}-{v}"] for entry, v in zip(batch, variants)]
            peak = 0
            for weights in [
                [1] * 4,
                [np.cos((angle + 1) * np.pi / 4) for angle in (-.47, .4, -.2, .21)],
                [np.sin((angle + 1) * np.pi / 4) for angle in (-.47, .4, -.2, .21)],
            ]:
                mix = np.zeros(max(map(len, selected)), dtype=np.float32)
                for clip, weight in zip(selected, weights):
                    mix[:len(clip)] += clip * (.24 * .87 * weight)
                peak = max(peak, float(np.max(np.abs(mix))))
            mixes.append(peak)
        peaks[mode] = round(max(mixes), 4)
    decoded_peak = max(float(np.max(np.abs(clip))) for clip in clips.values())
    assert decoded_peak * 4 * .24 * .87 < 1, "Worst-case channel sum can clip"
    intro = sum(path.stat().st_size for path in files if path.stem.startswith("intro-") or
                path.stem in ("opening", "turn"))
    clip_sizes = {path.stem: path.stat().st_size for path in files}
    for _ in range(400):
        round_size = intro
        for entries in catalog.values():
            batch = rng.sample(entries, 15)
            for question in range(3):
                heard = batch[question*5:question*5+4]
                variants = rng.sample(range(heard[0]["variants"]), 4)
                round_size += sum(clip_sizes[f"{entry['id']}-{v}"] for entry, v in zip(heard, variants))
        bytes_per_run.append(round_size)
    pcm_bytes = sum(44 + clip.size * 2 for clip in clips.values())
    mp3_bytes = sum(path.stat().st_size for path in files)
    print(json.dumps({
        "count": len(clips), "mp3Bytes": mp3_bytes, "pcm16BytesAt24khz": pcm_bytes,
        "decodedPeak": round(decoded_peak, 4), "sampleMixPeaks": peaks,
        "playAudioBytesP10P50P90": np.percentile(bytes_per_run, [10, 50, 90]).astype(int).tolist(),
        "durations": {mode: [round(fn(len(clip) / RATE for name, clip in clips.items()
                                     if name.startswith(mode + "-")), 3) for fn in (min, max)]
                      for mode in catalog},
    }, indent=2))


if __name__ == "__main__":
    main()
