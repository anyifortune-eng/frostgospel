"""FrostGospel Singer: a small ZeroGPU page that sings songs for frostgospel.com.

Built on ACE-Step 1.5 (MIT). Differences from the official page:
- it asks for less free time, so a visitor without an account (120 seconds a day) can use the planning step too;
- the planner may not rewrite the style, so a Nigerian highlife song stays Nigerian highlife;
- it has one clear entry, /sing, for the FrostGospel app.
Set the Space variable VOICE_REPO (a Hugging Face model repo with a LoRA) to sing with our own trained voice.
"""
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
for name in ("http_proxy", "https_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"):
    if os.environ.get("SPACE_ID"):
        os.environ.pop(name, None)

try:
    import spaces  # must come before torch

    gpu = spaces.GPU
except ImportError:
    def gpu(duration=None):
        return lambda work: work

import gradio as gr
from huggingface_hub import snapshot_download

# A fixed copy of the official engine, so a change there can never break or change this page.
ENGINE = os.environ.get("ENGINE_DIR") or snapshot_download(
    "ACE-Music/Ace-Step-v1.5", repo_type="space", revision="7403460e9b34972f760317b56048f6cb9d4a3a11", allow_patterns=["acestep/**"]
)
sys.path.insert(0, ENGINE)

from acestep.handler import AceStepHandler  # noqa: E402
from acestep.inference import GenerationConfig, GenerationParams, generate_music  # noqa: E402
from acestep.llm_inference import LLMHandler  # noqa: E402

STORE = os.environ.get("CHECKPOINT_DIR") or ("/data" if os.access("/data", os.W_OK) else os.path.join(HERE, "data"))
os.makedirs(STORE, exist_ok=True)
LANGUAGES = {"en", "fr", "es", "pt", "sw", "ar", "de", "it", "unknown"}

# "sft" is the high quality model: more careful steps and it follows the words more closely. "turbo" is the quick one.
MODEL = os.environ.get("SINGER_MODEL", "acestep-v15-xl-sft")
QUICK = "turbo" in MODEL
singer = AceStepHandler(persistent_storage_path=STORE)
planner = LLMHandler(persistent_storage_path=STORE)
status, ready = singer.initialize_service(
    project_root=HERE,
    config_path=MODEL,
    device="auto",
    use_flash_attention=False,
    compile_model=False,
    offload_to_cpu=False,
    offload_dit_to_cpu=False,
)
if not ready:
    raise RuntimeError(f"The singer did not start: {status}")
plan_status, plans = planner.initialize(
    checkpoint_dir=singer._get_checkpoint_dir(), lm_model_path="acestep-5Hz-lm-1.7B", backend="pt", device="auto", offload_to_cpu=False, dtype=singer.dtype
)
print("Planner:", plan_status)

if os.environ.get("VOICE_REPO"):
    print("Our own voice:", singer.load_lora(snapshot_download(os.environ["VOICE_REPO"])))


def time_needed(caption, lyrics, seconds=90, *_):
    """Free time to ask for: under a visitor's 120 seconds a day. A 60 second song took 18 (31 Dec 2026, 32 steps)."""
    return int(min(110, 20 + float(seconds or 90) * 0.4))


@gpu(duration=time_needed)
def make(caption, lyrics, seconds, bpm, key, language, seed):
    params = GenerationParams(
        caption=caption,
        lyrics=lyrics,
        instrumental=lyrics.strip().lower() == "[instrumental]",
        duration=seconds,
        bpm=bpm or None,
        keyscale=key,
        timesignature="4",
        vocal_language=language,
        inference_steps=8 if QUICK else 40,
        guidance_scale=1.0 if QUICK else 7.0,
        shift=3.0,
        thinking=plans,
        use_cot_metas=True,
        use_cot_caption=False,
        use_cot_language=language == "unknown",
    )
    config = GenerationConfig(batch_size=1, use_random_seed=seed < 0, seeds=None if seed < 0 else [seed], audio_format="mp3")
    result = generate_music(singer, planner, params, config, save_dir=tempfile.mkdtemp())
    if not result.success or not result.audios or not result.audios[0]["path"]:
        print("Failed:", result.error or result.status_message)
        raise gr.Error("The song could not be made this time. Please try again.")
    print("Times:", result.extra_outputs.get("time_costs"))
    return result.audios[0]["path"]


def sing(caption, lyrics, seconds=90, bpm=0, key="", language="en", seed=-1):
    caption, lyrics = (caption or "").strip()[:510], (lyrics or "").strip()[:4000]
    if not caption or not lyrics:
        raise gr.Error("Write the style and the words first.")
    bpm = int(bpm or 0)
    return make(
        caption,
        lyrics,
        max(15, min(240, int(seconds or 90))),
        bpm if 40 <= bpm <= 220 else 0,
        (key or "").strip()[:12],
        language if language in LANGUAGES else "unknown",
        int(seed if seed is not None else -1),
    )


with gr.Blocks(title="FrostGospel Singer") as page:
    gr.Markdown("# FrostGospel Singer\nThis engine sings the songs you make on **[frostgospel.com](https://frostgospel.com)**. You can also try it here.")
    with gr.Row():
        with gr.Column():
            style = gr.Textbox(label="Style", lines=2, value="male lead singer, Nigerian highlife gospel praise, talking drum, bright guitars, bass, joyful, melodic sung vocals")
            words = gr.Textbox(label="Words", lines=12, value="[Verse 1]\nYou woke me up this morning\nYou put a song in me\n\n[Chorus]\nNa You run am, Jesus\nNa You set me free")
            length = gr.Slider(15, 240, value=60, step=5, label="Length in seconds")
            speed = gr.Number(value=108, precision=0, label="Speed (BPM, 0 = choose for me)")
            tone = gr.Textbox(value="G Major", label="Key (empty = choose for me)")
            tongue = gr.Dropdown(sorted(LANGUAGES), value="en", label="Language (Yoruba, Igbo and Hausa: unknown)")
            chance = gr.Number(value=-1, precision=0, label="Seed (-1 = new each time)")
            button = gr.Button("Sing it", variant="primary")
        song = gr.Audio(label="Your song", type="filepath", interactive=False)
    button.click(sing, [style, words, length, speed, tone, tongue, chance], song, api_name="sing", concurrency_limit=1)

if __name__ == "__main__":
    page.queue(max_size=20).launch(show_error=True)
