"""Local SDXL Union inference for a Pose Studio ZIP. Requires upstream checkout and weights."""
import argparse
import io
import json
import sys
import zipfile
from pathlib import Path

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", required=True, help="Local ControlNetPlus checkout")
    parser.add_argument("--base", required=True, help="Local SDXL Diffusers directory")
    parser.add_argument("--union", required=True, help="Local xinsir ControlNet Union directory")
    parser.add_argument("--bundle", required=True)
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--steps", type=int, default=30)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--frame", type=int, choices=range(1, 9))
    args = parser.parse_args()
    for p in (args.repo, args.base, args.union):
        if not Path(p).is_dir():
            parser.error(f"Local directory not found: {p}")
    sys.path.insert(0, str(Path(args.repo).resolve()))
    import torch
    from PIL import Image
    from models.controlnet_union import ControlNetModel_Union
    from pipeline.pipeline_controlnet_union_sd_xl import StableDiffusionXLControlNetUnionPipeline
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA is required for this adapter.")
    with zipfile.ZipFile(args.bundle) as bundle:
        manifest = json.loads(bundle.read("manifest.json"))
        if manifest.get("preflight") != {"poseAndMaps": "passed", "referenceLoaded": True}:
            raise ValueError("Review pose, depth, lineart and source image in Pose Studio before image generation")
        types = manifest["controlTypes"]
        if types != {"openpose": 0, "depth": 1, "lineart": 3}:
            raise ValueError("Unsupported control types")
        frames = {}
        for i in ([args.frame] if args.frame else range(1, 9)):
            frames[i] = {kind: Image.open(io.BytesIO(bundle.read(f"frame-{i}/{kind}.png"))).convert("RGB")
                         for kind in types}
    control = ControlNetModel_Union.from_pretrained(args.union, torch_dtype=torch.float16,
                                                     local_files_only=True, use_safetensors=True)
    pipe = StableDiffusionXLControlNetUnionPipeline.from_pretrained(
        args.base, controlnet=control, torch_dtype=torch.float16, local_files_only=True)
    pipe.enable_model_cpu_offload()
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    count = getattr(control.config, "num_control_type", 6)
    if count < 4:
        raise ValueError("Incompatible Union model")
    for i, maps in frames.items():
        images, flags = [0] * count, [0] * count
        for kind, index in types.items():
            images[index] = maps[kind].resize((1024, 1024))
            flags[index] = 1
        result = pipe(prompt=args.prompt, image_list=images, union_control=True,
                      union_control_type=torch.tensor(flags), width=1024, height=1024,
                      num_inference_steps=args.steps,
                      generator=torch.Generator("cpu").manual_seed(args.seed)).images[0]
        result.save(output / f"frame-{i:02}.png")

if __name__ == "__main__":
    main()
