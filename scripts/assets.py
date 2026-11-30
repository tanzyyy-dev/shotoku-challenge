"""Generate metadata and local audio. Requires ffmpeg and Python 3.12."""
import argparse
import json
import math
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public/audio"
RATE = 24000
VOICES = [
    "低く太い壮年男性。胸に響く落ち着いた声",
    "高めで鈴のように明るい若い女性",
    "中高域で歯切れのよい若い男性",
    "低めで柔らかく落ち着いた中年女性",
    "少しかすれた穏やかな年配の男性",
    "軽やかで弾むような明瞭な女性",
]
TIMBRES = [
    (0.98, 0.09, 0.025, 0.01),
    (0.74, 0.49, 0.17, 0.06),
    (0.83, 0.03, 0.26, 0.09),
    (0.68, 0.12, 0.06, 0.35),
]
INTRO_SPEECH = {1: "しょうとくたいしは、じゅうにんのはなしをどうじにききわけたとつたえられています。"}
INTRO = [
    "今からおよそ千四百年前。",
    "聖徳太子は、十人の話を同時に聞き分けたと伝えられています。",
    "では、あなたはいくつの音を聞き分けられるでしょうか。",
]
MODEL = "mlx-community/Irodori-TTS-v4.1-Small-MF-fp16"
MODEL_REVISION = "db0263236d010d4beb6ca67c529f410a6f71d755"
SPEECH_MODELS = {
    "meanflow": (MODEL, MODEL_REVISION),
    "standard": ("mlx-community/Irodori-TTS-v4.1-Small-fp16", "8be8d91091380115f1ac77aeb6604ed588d05372"),
}
PITCH = dict(zip("CDEFGAB", [0, 2, 4, 5, 7, 9, 11]))


def catalog():
    entries = {}
    for mode in ("words", "people"):
        data = []
        for row in (ROOT / f"content/{mode}.txt").read_text().splitlines():
            category, terms = row.split("|")
            for term in terms.split():
                label, _, reading = term.partition(":")
                data.append(dict(id=f"{mode}-{len(data)+1:03}", label=label, reading=reading or label,
                                 category=category, variants=len(VOICES)))
        entries[mode] = data
    entries["music"] = []
    for row in (ROOT / "content/music.txt").read_text().splitlines():
        if not row or row.startswith("#"):
            continue
        label, credit, source, score = row.split("|")
        notes = []
        for token in score.split():
            pitch, _, length = token.partition(":")
            beat = float(length or 1)
            if pitch == "R":
                notes.append([None, beat])
                continue
            name, accidental, octave = re.fullmatch(r"([A-G])([#b]?)(\d)", pitch).groups()
            midi = (int(octave) + 1) * 12 + PITCH[name] + {"": 0, "#": 1, "b": -1}[accidental]
            notes.append([midi, beat])
        entries["music"].append(dict(id=f"music-{len(entries['music'])+1:03}", label=label,
                                     credit=credit, source=source, notes=notes, variants=len(TIMBRES)))
    return entries


def single_utterance(audio, rate):
    # MeanFlow can repeat a very short input near the tail after a long gap.
    frame = max(1, rate // 100)
    blocks = np.abs(audio[:len(audio)//frame*frame]).reshape(-1, frame)
    energy = np.sqrt(np.mean(blocks**2, axis=1))
    if not len(energy):
        return audio
    active = np.flatnonzero(energy > max(.007, float(np.max(energy)) * .09))
    split = np.split(active, np.flatnonzero(np.diff(active) > 47) + 1)
    phrases = [chunk for chunk in split if len(chunk) >= 12]
    if len(phrases) < 2:
        return audio
    powers = [float(np.sum(energy[chunk]**2)) for chunk in phrases]
    strongest = max(powers)
    first_clear = next(i for i, power in enumerate(powers) if power >= strongest*.46)
    phrase = phrases[first_clear]
    start = max(0, (phrase[0] - 8) * frame)
    end = min(len(audio), (phrase[-1] + 12) * frame)
    return audio[start:end]


def encode(path, audio, rate=RATE):
    audio = np.asarray(audio, dtype=np.float32)
    audible = np.flatnonzero(np.abs(audio) > max(.002, np.max(np.abs(audio)) * .026))
    if not len(audible) or not np.isfinite(audio).all():
        raise ValueError(f"Silent or invalid audio: {path}")
    audio = audio[max(0, audible[0] - int(rate*.014)):audible[-1] + int(rate*.055)]
    fade = min(int(rate*.012), len(audio)//2)
    audio[:fade] *= np.linspace(0, 1, fade)
    audio[-fade:] *= np.linspace(1, 0, fade)
    peak = np.max(np.abs(audio))
    rms = np.sqrt(np.mean(audio**2))
    audio *= min(.83/peak, .165/rms)
    with tempfile.TemporaryDirectory(prefix="encode-", dir=ROOT / ".artifacts") as folder:
        temp = Path(folder) / path.name
        subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "f32le",
                        "-ar", str(rate), "-ac", "1", "-i", "pipe:0", "-map_metadata", "-1",
                        "-ar", str(RATE), "-b:a", "40k", str(temp)], input=audio.tobytes(), check=True)
        temp.replace(path)


def tone(midi, seconds, variant):
    t = np.arange(round(RATE*seconds))/RATE
    freq = 440 * (2 ** ((midi-69)/12))
    harmonics = TIMBRES[variant]
    wave = sum(level * np.sin(2*np.pi*freq*(i+1)*t)
               for i, level in enumerate(harmonics))
    curve = np.minimum(t/.019, 1) * np.minimum((seconds-t)/.055, 1)
    curve *= (0.64 + .36*np.exp(-t*(8 if variant % 2 else 2)))
    return wave * curve


def render_music(entries):
    # Center each melody in a comfortable range, then give each timbre its own register.
    for entry in entries["music"]:
        pitches = [midi for midi, beat in entry["notes"] if midi is not None]
        center = sum(pitches)/len(pitches)
        beat_seconds = 6.25/sum(beat for _, beat in entry["notes"])
        for variant in range(len(TIMBRES)):
            shift = [-5, 1, 5, 10][variant] + round((65-center)/12)*12
            chunks = [np.zeros(round(beat*beat_seconds*RATE)) if midi is None else
                      tone(midi+shift, beat*beat_seconds, variant) for midi, beat in entry["notes"]]
            encode(OUTPUT / f"{entry['id']}-{variant}.mp3", np.concatenate(chunks))
    chime = np.concatenate([tone(midi, .15, 0) for midi in (62, 69, 74)])
    encode(OUTPUT / "turn.mp3", chime)
    t = np.arange(RATE*4)/RATE
    bed = (np.sin(2*np.pi*98*t) + .16*np.sin(2*np.pi*196*t)) * .5
    encode(OUTPUT / "opening.mp3", bed * np.sin(np.pi*t/4)**2)


def render_verdicts():
    # Bright plucked strings for a correct answer, low drum strikes for a miss.
    positive = np.zeros(round(.86 * RATE))
    t = np.arange(round(.52 * RATE))/RATE
    for offset, midi in ((0, 69), (.12, 74), (.25, 81)):
        freq = 440 * 2**((midi - 69)/12)
        pluck = np.sin(2*np.pi*freq*t) + .34*np.sin(4*np.pi*freq*t) + .15*np.sin(6*np.pi*freq*t)
        start = round(offset * RATE)
        positive[start:start+len(t)] += pluck * np.minimum(t/.003, 1) * np.exp(-11*t)
    encode(OUTPUT / "answer-correct.mp3", positive)

    negative = np.zeros(round(.86 * RATE))
    t = np.arange(round(.56 * RATE))/RATE
    rng = np.random.default_rng(79)
    for offset, freq, level in ((0, 104, .7), (.20, 77, 1)):
        phase = 2*np.pi*(freq*t + 2*(1 - np.exp(-18*t)))
        drum = np.sin(phase) + .28*np.sin(2.43*phase) + .13*np.sin(3.47*phase)
        drum += .14*rng.uniform(-1, 1, len(t)) * np.exp(-64*t)
        start = round(offset * RATE)
        negative[start:start+len(t)] += level * drum * np.minimum(t/.004, 1) * np.exp(-9*t)
    encode(OUTPUT / "answer-wrong.mp3", negative)


def render_speech(entries, force, part, start, limit):
    from mlx_audio.tts.utils import load_model

    jobs = []
    if part in ("all", "intro"):
        for index, sentence in enumerate(INTRO):
            jobs.append((f"intro-{index}", INTRO_SPEECH.get(index, sentence), "落ち着いた女性のナレーター。静かに語りかける。"))
    for mode in ("words", "people"):
        if part not in ("all", mode):
            continue
        for entry in entries[mode]:
            for variant, voice in enumerate(VOICES):
                jobs.append((f"{entry['id']}-{variant}", entry["reading"] + "。",
                             f"{voice}。標準語で、書かれた語だけを自然な速度で明瞭に読む。"))
    jobs = jobs[start:start+limit if limit else None]
    override_path = ROOT / "content/speech-overrides.json"
    overrides = json.loads(override_path.read_text()) if override_path.exists() else {}
    models = {}
    for index, (name, line, prompt) in enumerate(jobs, start=start):
        target = OUTPUT / f"{name}.mp3"
        if target.exists() and not force:
            continue
        seed = 20261129 + sum((i+1)*ord(c) for i, c in enumerate(name))
        override = overrides.get(name, {})
        kind = override.get("model", "meanflow")
        if kind not in models:
            model_id, revision = SPEECH_MODELS[kind]
            models[kind] = load_model(model_id, revision=revision)
        model = models[kind]
        seconds = override.get("seconds")
        max_seconds = 12 if name.startswith("intro") else max(3.5, seconds or 0)
        result = next(model.generate(text=override.get("line", line), instruct=prompt,
                                     seed=override.get("seed", seed), seconds=seconds,
                                     verbose=False, max_seconds=max_seconds))
        samples = np.array(result.audio)
        if "samples" in override:
            first, last = override["samples"]
            samples = samples[first:last]
        elif not name.startswith("intro"):
            samples = single_utterance(samples, result.sample_rate)
        encode(target, samples, result.sample_rate)
        if index % 20 == 0 or name.startswith("intro"):
            print(index, name, line, flush=True)


def clean_existing_speech():
    # Keep the first production render locally for A/B checks and repeatable cleanup.
    backup = ROOT / ".artifacts" / "speech-uncut"
    backup.mkdir(exist_ok=True)
    files = sorted([*OUTPUT.glob("words-*.mp3"), *OUTPUT.glob("people-*.mp3")])

    def clean(path):
        original = backup / path.name
        if original.exists():
            return False
        pcm = subprocess.check_output([
            "ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(path),
            "-f", "f32le", "pipe:1",
        ])
        audio = np.frombuffer(pcm, dtype="<f4")
        cropped = single_utterance(audio, RATE)
        if len(cropped) == len(audio):
            return False
        original.write_bytes(path.read_bytes())
        encode(path, cropped.copy())
        return True

    with ThreadPoolExecutor(max_workers=6) as pool:
        print(f"{sum(pool.map(clean, files))} clips trimmed from {len(files)} speech clips", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=["catalog", "music", "verdicts", "speech", "check", "clean-speech"])
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--part", default="all", choices=["all", "intro", "words", "people"])
    parser.add_argument("--start", type=int, default=0)
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (ROOT / ".artifacts").mkdir(exist_ok=True)
    entries = catalog()
    if args.task == "catalog":
        (ROOT / "src/catalog.json").write_text(json.dumps(entries, ensure_ascii=False, indent=2)+"\n")
        (ROOT / "src/intro.json").write_text(json.dumps(INTRO, ensure_ascii=False, indent=2)+"\n")
    elif args.task == "music":
        render_music(entries)
    elif args.task == "verdicts":
        render_verdicts()
    elif args.task == "speech":
        render_speech(entries, args.force, args.part, args.start, args.limit)
    elif args.task == "clean-speech":
        clean_existing_speech()
    else:
        targets = [f"{e['id']}-{v}" for group in entries.values() for e in group for v in range(e["variants"])]
        targets.extend([f"intro-{i}" for i in range(len(INTRO))] + ["turn", "opening", "answer-correct", "answer-wrong"])
        missing = [name for name in targets if not (OUTPUT / f"{name}.mp3").is_file()]
        if missing:
            raise SystemExit(f"{len(missing)} missing audio files, first: {', '.join(missing[:8])}")
        print(f"{len(targets)} audio assets present")


if __name__ == "__main__":
    main()
