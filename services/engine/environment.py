"""Private gallery worker for a new, dedicated Colab runtime. Never use on a shared runtime."""
import os, sys, json, subprocess, base64, hashlib, time, threading
from pathlib import Path
import requests

API = None
LOCAL = 'http://127.0.0.1:8188'
ROOT = Path('/content/ComfyUI')
base = str(ROOT / 'models')
COMMIT = 'de699d5f3fe0152b516a6542982941bd95267da8'
REVS = ['588feaf955b08b9ac4723eeb751752ab045dba71'] * 3 + ['37b9d8892e42e9085a4dc14ffa0f55b2c2fb12a2']
has_konya = False
_local = threading.local()
def http():
    if not hasattr(_local,'session'):
        _local.session=requests.Session()
    return _local.session

downloads = [
    ("Comfy-Org/Krea-2", "diffusion_models/krea2_turbo_fp8_scaled.safetensors", f"{base}/diffusion_models/krea2_turbo_fp8_scaled.safetensors"),
    ("Comfy-Org/Krea-2", "text_encoders/qwen3vl_4b_fp8_scaled.safetensors", f"{base}/text_encoders/qwen3vl_4b_fp8_scaled.safetensors"),
    ("Comfy-Org/Krea-2", "vae/qwen_image_vae.safetensors", f"{base}/vae/qwen_image_vae.safetensors"),
    ("4BEraser/BArtstyle-Blue-Archive-Artstyle-LoRA-for-Krea2", "BArtstyle-KREA2-V2-1024.safetensors", f"{base}/loras/BArtstyle-KREA2-V2-1024.safetensors"),
]
