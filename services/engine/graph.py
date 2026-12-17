def build_prompt_graph(job):
    prompt = {
        "1": {
            "class_type": "UNETLoader",
            "inputs": {
                "unet_name": "krea2_turbo_fp8_scaled.safetensors",
                "weight_dtype": "default",
            },
        },
        "5": {
            "class_type": "CLIPLoader",
            "inputs": {
                "clip_name": "qwen3vl_4b_fp8_scaled.safetensors",
                "type": "krea2",
                "device": "default",
            },
        },
        "6": {
            "class_type": "VAELoader",
            "inputs": {
                "vae_name": "qwen_image_vae.safetensors",
            },
        },
        "20": {
            "class_type": "LoraLoader",
            "inputs": {
                "model": ["1", 0],
                "clip": ["5", 0],
                "lora_name": "BArtstyle-KREA2-V2-1024.safetensors",
                "strength_model": 0.72,
                "strength_clip": 1.0,
            },
        },
    }
    model_src = ["20", 0]
    clip_src = ["20", 1]
    if has_konya:
        prompt["21"] = {
            "class_type": "LoraLoader",
            "inputs": {
                "model": ["20", 0],
                "clip": ["20", 1],
                "lora_name": "konya_karasue.safetensors",
                "strength_model": 0.63,
                "strength_clip": 1.0,
            },
        }
        model_src = ["21", 0]
        clip_src = ["21", 1]

    prompt["7"] = {
        "class_type": "EmptyLatentImage",
        "inputs": {
            "width": job["width"],
            "height": job["height"],
            "batch_size": 1,
        },
    }

    prompt["8"] = {
        "class_type": "CLIPTextEncode",
        "inputs": {
            "text": job["prompt"],
            "clip": clip_src,
        },
    }
    prompt["9"] = {
        "class_type": "ConditioningZeroOut",
        "inputs": {
            "conditioning": ["8", 0],
        },
    }
    prompt["11"] = {
        "class_type": "KSampler",
        "inputs": {
            "seed": job["seed"],
            "steps": 10,
            "cfg": 1.0,
            "sampler_name": "er_sde",
            "scheduler": "simple",
            "denoise": 1.0,
            "model": model_src,
            "positive": ["8", 0],
            "negative": ["9", 0],
            "latent_image": ["7", 0],
        },
    }
    prompt["12"] = {
        "class_type": "VAEDecode",
        "inputs": {
            "samples": ["11", 0],
            "vae": ["6", 0],
        },
    }
    prompt["13"] = {
        "class_type": "SaveImage",
        "inputs": {
            "filename_prefix": f"gallery/{job['name']}",
            "images": ["12", 0],
        },
    }
    return prompt
