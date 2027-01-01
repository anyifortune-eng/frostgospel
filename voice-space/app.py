"""FrostGospel My Voice: puts a person's own voice into a song made on frostgospel.com.

Copyright (C) 2026 Fortune Anyi. This program is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License version 3. It uses Seed-VC (GPL-3.0, github.com/Plachtaa/seed-vc) for the
voice, Demucs (MIT) to take the singer out of the song, RMVPE for the tune and BigVGAN (MIT) for the sound.

Steps: take the singer out, give that singing the person's voice, put it back on the band.
The recording is deleted as soon as it was used, and the songs within an hour.
"""
import io
import os
import subprocess
import sys
import tempfile
import types
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
if os.environ.get("SPACE_ID"):
    for name in ("http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"):
        os.environ.pop(name, None)

try:
    import spaces  # must come before torch

    gpu = spaces.GPU
except ImportError:
    def gpu(duration=None):
        return lambda work: work

import gradio as gr
import librosa
import numpy as np
import soundfile as sf
import torch
import yaml

# A fixed copy of Seed-VC, so a change there can never break this page.
VERSION = "51383efd921027683c89e5348211d93ff12ac2a8"
ENGINE = os.environ.get("SEEDVC_DIR") or os.path.join(HERE, f"seed-vc-{VERSION}")
if not os.path.isdir(ENGINE):
    with urllib.request.urlopen(f"https://codeload.github.com/Plachtaa/seed-vc/zip/{VERSION}", timeout=120) as got:
        zipfile.ZipFile(io.BytesIO(got.read())).extractall(HERE)
sys.path.insert(0, ENGINE)
os.chdir(os.environ.get("WORK_DIR", HERE))


class _NotUsed(torch.nn.Module):
    """Seed-VC imports this for training only. Its real package needs very old libraries."""

    def __init__(self, *_, **__):
        raise RuntimeError("not used for singing")


for part in ("dac", "dac.nn", "dac.nn.quantize"):
    sys.modules.setdefault(part, types.ModuleType(part))
sys.modules["dac.nn.quantize"].VectorQuantize = _NotUsed

from demucs.apply import apply_model  # noqa: E402
from demucs.pretrained import get_model  # noqa: E402
from hf_utils import load_custom_model_from_hf  # noqa: E402
from modules.audio import mel_spectrogram  # noqa: E402
from modules.bigvgan import bigvgan  # noqa: E402
from modules.campplus.DTDNN import CAMPPlus  # noqa: E402
from modules.commons import build_model, load_checkpoint, recursive_munch  # noqa: E402
from modules.rmvpe import RMVPE  # noqa: E402
from seed_vc_wrapper import SeedVCWrapper  # noqa: E402
from transformers import AutoFeatureExtractor, WhisperModel  # noqa: E402

RATE = 44100
STEPS = int(os.environ.get("VOICE_STEPS", "25"))
MAX_SONG = 245


class Singer(SeedVCWrapper):
    """Only the singing model of Seed-VC, so the page starts faster and needs less memory."""

    def __init__(self):
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.overlap_frame_len = 16
        self.bitrate = "320k"
        weights, settings = load_custom_model_from_hf(
            "Plachta/Seed-VC", "DiT_seed_v2_uvit_whisper_base_f0_44k_bigvgan_pruned_ft_ema_v2.pth", "config_dit_mel_seed_uvit_whisper_base_f0_44k.yml"
        )
        config = yaml.safe_load(open(settings))
        params = recursive_munch(config["model_params"])
        params.dit_type = "DiT"
        model = build_model(params, stage="DiT")
        self.model_f0, _, _, _ = load_checkpoint(model, None, weights, load_only_params=True, ignore_modules=[], is_distributed=False)
        for key in self.model_f0:
            self.model_f0[key].eval().to(self.device)
        self.model_f0.cfm.estimator.setup_caches(max_batch_size=1, max_seq_length=8192)
        shape = config["preprocess_params"]["spect_params"]
        mel = dict(n_fft=shape["n_fft"], win_size=shape["win_length"], hop_size=shape["hop_length"], num_mels=shape["n_mels"], sampling_rate=RATE, fmin=0, fmax=None, center=False)
        self.to_mel_f0 = lambda x: mel_spectrogram(x, **mel)
        ears = params.speech_tokenizer.name
        self.whisper_model = WhisperModel.from_pretrained(ears, torch_dtype=torch.float16 if self.device.type == "cuda" else torch.float32).to(self.device)
        del self.whisper_model.decoder
        self.whisper_feature_extractor = AutoFeatureExtractor.from_pretrained(ears)
        self.campplus_model = CAMPPlus(feat_dim=80, embedding_size=192)
        self.campplus_model.load_state_dict(torch.load(load_custom_model_from_hf("funasr/campplus", "campplus_cn_common.bin", config_filename=None), map_location="cpu"))
        self.campplus_model.eval().to(self.device)
        self.bigvgan_44k_model = bigvgan.BigVGAN.from_pretrained("nvidia/bigvgan_v2_44khz_128band_512x", use_cuda_kernel=False)
        self.bigvgan_44k_model.remove_weight_norm()
        self.bigvgan_44k_model.eval().to(self.device)
        self.rmvpe = RMVPE(load_custom_model_from_hf("lj1995/VoiceConversionWebUI", "rmvpe.pt", None), is_half=False, device=self.device)

    def sing_as(self, vocals_path, voice_path, shift):
        work = self.convert_voice(vocals_path, voice_path, diffusion_steps=STEPS, inference_cfg_rate=0.7, f0_condition=True, auto_f0_adjust=False, pitch_shift=shift, stream_output=False)
        while True:
            try:
                next(work)
            except StopIteration as end:
                return np.asarray(end.value, dtype=np.float32)


singer = Singer()
splitter = get_model("htdemucs").eval()
splitter.to(singer.device)
VOCALS = splitter.sources.index("vocals")


def best_voice_part(voice, seconds=20):
    """The 20 seconds with the most clear voice in them, loud enough, without long silences."""
    parts = librosa.effects.split(voice, top_db=32, frame_length=2048, hop_length=512)
    if len(parts):
        voice = np.concatenate([voice[max(0, a - 2000) : b + 2000] for a, b in parts])
    size = seconds * RATE
    if len(voice) > size:
        loud = np.convolve(np.abs(voice[::100]), np.ones(size // 100), "valid")
        at = int(np.argmax(loud)) * 100
        voice = voice[at : at + size]
    return voice / max(1e-4, float(np.abs(voice).max())) * 0.9


def octaves(vocals16, voice16):
    """Whole octaves only, so the song stays in its key: a man's song for a woman's voice goes up one, and back."""
    a, b = (singer.rmvpe.infer_from_audio(torch.from_numpy(x).float().to(singer.device), thred=0.03) for x in (vocals16, voice16))
    a, b = a[a > 1], b[b > 1]
    if len(a) < 20 or len(b) < 20:
        return 0
    apart = 12 * np.log2(np.median(b) / np.median(a))
    # People speak lower than they sing, so go down only when the song is far above the voice.
    return 12 if apart > 8 else -12 if apart < -14 else 0


def time_needed(song, voice, *_):
    try:
        return int(min(75, 22 + sf.info(song).duration * 0.16))
    except Exception:
        return 50


def take_apart(song_path):
    """The singing and the band."""
    # Each has both channels.
    song = librosa.load(song_path, sr=RATE, mono=False)[0]
    song = np.stack([song, song]) if song.ndim == 1 else song[:2]
    song = song[:, : MAX_SONG * RATE]
    wave = torch.from_numpy(song).float()
    middle, spread = wave.mean(), wave.std() + 1e-6
    parts = apply_model(splitter, ((wave - middle) / spread)[None], device=singer.device, split=True, overlap=0.15, shifts=0)[0]
    vocals = (parts[VOCALS] * spread + middle).cpu().numpy()
    return vocals, song - vocals


@gpu(duration=time_needed)
@torch.no_grad()
def make(song_path, voice_path, folder):
    vocals, band = take_apart(song_path)
    mono = vocals.mean(0)
    if float(np.sqrt((mono**2).mean())) < 0.004:
        raise gr.Error("No singing was found in this song.")
    voice = best_voice_part(librosa.load(voice_path, sr=RATE)[0])
    shift = octaves(librosa.resample(mono, orig_sr=RATE, target_sr=16000), librosa.resample(voice, orig_sr=RATE, target_sr=16000))
    a, b = os.path.join(folder, "vocals.wav"), os.path.join(folder, "voice.wav")
    sf.write(a, mono, RATE)
    sf.write(b, voice, RATE)
    return singer.sing_as(a, b, shift), vocals, band, shift


@gpu(duration=20)
@torch.no_grad()
def part(song_path):
    return take_apart(song_path)


def split(song):
    """For choir practice on frostgospel.com: the singer alone and the band alone."""
    if not song:
        raise gr.Error("Send the song.")
    if sf.info(song).duration > MAX_SONG + 5:
        raise gr.Error("The song is too long. Up to 4 minutes is fine.")
    folder, out = tempfile.mkdtemp(), []
    for name, sound in zip(("singer", "band"), part(song)):
        wav, mp3 = os.path.join(folder, name + ".wav"), os.path.join(folder, name + ".mp3")
        sf.write(wav, np.clip(sound, -1, 1).T, RATE)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-b:a", "128k", mp3], check=True)
        os.remove(wav)
        out.append(mp3)
    return out


def follow(new, old, hop=2205):
    """Keeps the new voice as loud as the first singer at every moment, so it sits in the band the same way."""
    size = len(old)
    new = np.pad(new, (0, max(0, size - len(new))))[:size]
    frames = size // hop + 1
    level = lambda x: np.sqrt(np.convolve(np.add.reduceat(np.pad(x, (0, frames * hop - size)) ** 2, np.arange(0, frames * hop, hop)) / hop, np.ones(5) / 5, "same"))
    was, now = level(old), level(new)
    gain = np.clip(was / (now + 1e-4), 0, 4) * (was > 0.002)
    return new * np.interp(np.arange(size), np.arange(frames) * hop + hop / 2, gain).astype(np.float32)


def use_my_voice(song, voice):
    if not song or not voice:
        raise gr.Error("Send the song and a recording of your voice.")
    if sf.info(song).duration > MAX_SONG + 5:
        raise gr.Error("The song is too long. Up to 4 minutes is fine.")
    if librosa.get_duration(path=voice) < 5:
        raise gr.Error("The recording is too short. Sing or speak for at least 10 seconds.")
    folder = tempfile.mkdtemp()
    try:
        new, vocals, band, shift = make(song, voice, folder)
    finally:
        for sent in (voice, os.path.join(folder, "voice.wav")):
            if os.environ.get("SPACE_ID") and os.path.exists(sent):
                os.remove(sent)
    print("Octave shift:", shift)
    lead = follow(new, vocals.mean(0))
    # The width of the first recording (its room and echo) stays, only the middle is replaced.
    side = (vocals[0] - vocals[1]) / 2 * 0.35
    out = band + np.stack([lead + side, lead - side])
    out *= min(1.0, 0.97 / float(np.abs(out).max() + 1e-6))
    wav, mp3 = os.path.join(folder, "out.wav"), os.path.join(folder, "my-voice.mp3")
    sf.write(wav, out.T, RATE)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-b:a", "256k", mp3], check=True)
    for name in ("vocals.wav", "voice.wav", "out.wav"):
        path = os.path.join(folder, name)
        if os.path.exists(path):
            os.remove(path)
    return mp3


with gr.Blocks(title="FrostGospel My Voice", delete_cache=(1800, 1800)) as page:
    gr.Markdown(
        "# FrostGospel My Voice\nSings a song with **your own voice**, for **[frostgospel.com](https://frostgospel.com)**. "
        "Use only your own voice, or a voice whose owner has said yes. Never use it to pretend to be someone else."
    )
    with gr.Row():
        with gr.Column():
            song = gr.Audio(label="The song", type="filepath")
            voice = gr.Audio(label="Your voice (10 to 30 seconds)", type="filepath")
            button = gr.Button("Sing it with my voice", variant="primary")
        result = gr.Audio(label="Your song", type="filepath", interactive=False)
    with gr.Accordion("Split a song into singer and band", open=False):
        whole = gr.Audio(label="The song", type="filepath")
        cut = gr.Button("Split it")
        singer_only = gr.Audio(label="Singer", type="filepath", interactive=False)
        band_only = gr.Audio(label="Band", type="filepath", interactive=False)
    cut.click(split, whole, [singer_only, band_only], api_name="split", concurrency_limit=1)
    button.click(use_my_voice, [song, voice], result, api_name="use_my_voice", concurrency_limit=1)

if __name__ == "__main__":
    page.queue(max_size=20).launch(show_error=True)
