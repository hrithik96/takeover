# Local human motion regeneration on Apple silicon

**Decision, December 18, 2026.** Prototype Wan2.1 VACE 1.3B on a short, single-person crop. Keep regeneration unavailable until a local worker passes a real inference and visual acceptance test. There is no evidence yet that this Mac can reliably synthesize photorealistic motion for arbitrary footage. Pose tracking and interpolation alone cannot generate newly exposed faces, limbs, clothing or scenery.

## Verified host capabilities

The M3 Pro has 11 CPU cores, 14 GPU cores, 18 GiB unified memory and Metal 4. Metal returned a recommended working set of 13.32 GiB. This is guidance, not a guaranteed allocation. macOS 27.3 and Swift 6.1.2 are present. Runtime class lookup succeeded for `AVAssetReader`, `AVAssetWriter`, `VNDetectHumanBodyPoseRequest`, `VNDetectHumanHandPoseRequest`, `VNGeneratePersonInstanceMaskRequest`, `VNGenerateOpticalFlowRequest` and `MLModel`. This verifies API presence only. The default Miniconda Python lacked Torch, MLX, Diffusers, Transformers, Core ML Tools, ONNX Runtime and OpenCV. Other environments were outside this check.

FFmpeg 8.1 lists H.264, HEVC and ProRes VideoToolbox encoders. The installed build enables GPL, x264 and x265. Use system AVFoundation for shipping media I/O and review any separate binary before redistribution.

## Checkpoint comparison

The publisher marks both repositories Apache-2.0. Sizes below come from summing actual file metadata, excluding ancillary files. Disk sizes do not predict peak memory.

| Publisher snapshot | Stored tensors | Decision |
| --- | --- | --- |
| [Wan2.1 VACE 1.3B Diffusers](https://huggingface.co/Wan-AI/Wan2.1-VACE-1.3B-diffusers/tree/ec4d2cb062b548996b179d493fdd05340de702a1) | Transformer 6.66 GiB, text encoder 10.58 GiB, VAE 0.47 GiB | Stage components separately. The model card's 8.19 GB figure describes base text-to-video. It does not establish VACE memory use on Metal. |
| [Wan2.2 Animate 14B](https://huggingface.co/Wan-AI/Wan2.2-Animate-14B/tree/cb93a225fbaf1ca100f54e79da8f994995b689b3) | Diffusion shards alone total 32.18 GiB | Purpose-built for animation and replacement. Full resident weights exceed physical memory before encoders and activations. Defer pending a validated smaller conversion. |

## First offline experiment

1. Use AVFoundation to decode in presentation order and apply display orientation. Preserve source timestamps and audio. Split at cuts. Associate Vision instance masks with tracked joints and ask for subject selection when ambiguous. Reject unreliable tracking or prolonged occlusion with a precise reason.
2. Create a stable crop encompassing both old and intended poses. Start with 17 frames at 384 × 256, batch one, a fixed seed and one clear source reference. These are smoke-test settings. Preserve aspect ratio with padding. For each frame, paint the target skeleton on black inside the dilated union of old and desired silhouettes. Retain original color outside. Supply that composite as `video`, white inside the edit region and black elsewhere as `mask`, plus `reference_images`. Validate joint colors and topology against the [VACE examples](https://github.com/ali-vilab/VACE). Combined pose and mask fidelity remains experimental.
3. Use a separate offline worker loading only pinned local files with `local_files_only=True`, `HF_HUB_OFFLINE=1` and outbound networking denied. Precompute fixed positive and negative prompt embeddings in a separate process, then exit it. Load [WanVACEPipeline](https://github.com/huggingface/diffusers/blob/main/src/diffusers/pipelines/wan/pipeline_wan_vace.py) without its text encoder or tokenizer and supply both embeddings. Start with half-precision transformer weights on PyTorch MPS and VAE tiling. Verify operator support, memory pressure, swap, elapsed time and finite outputs. CPU offload shares this Mac's physical memory. If this fails, reduce crop size and frame count to 9 before considering quantization. Never route a failed job to a remote service.
4. Composite generated pixels only inside the tracked edit region, feather inward and restore original pixels elsewhere before encoding. Preserve timing and audio. Check decoded output for identity drift, double limbs, contact errors, disappearing objects, flicker and seams. Compare tracked output joints to requested positions and an unchanged-source baseline. Test camera movement, crossing people, occlusion, rapid turns and failed tracking. Reject poor output. Label any fallback preview accurately.

## Distribution boundary

Before bundling, pin and hash every shipped file. Check separate terms for tokenizers, encoders, preprocessing models, runtime dependencies and codecs. Include the [Apache 2.0 license](https://www.apache.org/licenses/LICENSE-2.0), retain applicable notices, carry forward relevant NOTICE content and mark modified files. Repository metadata alone cannot clear the full product or rights to a person's likeness.

This review used public metadata, documentation, source and local system probes. No weights were downloaded, no dependencies were installed and no media was processed. No throughput, quality or redistribution clearance is claimed.
