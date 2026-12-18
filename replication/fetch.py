"""Reconstruct silent media from manifest.json. Python 3.9+, curl, FFmpeg/libx264, ffprobe."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def verify(path, row):
    details = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)
    ]))
    video, = details["streams"]
    if (video["codec_name"], video["width"], video["height"], video["r_frame_rate"],
        int(video["nb_frames"]), float(video["duration"])) != (
            "h264", 960, 540, "16/1", row["duration"] * 16, row["duration"]):
        raise ValueError(f"Unexpected media properties for {path}")


def create(row, src, out):
    if digest(src) != row["sha256_source"]:
        raise ValueError(f"Source hash mismatch for {row['id']}")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", str(row["start"]),
                    "-i", str(src), "-t", str(row["duration"]), "-an", "-map_metadata", "-1",
                    "-vf", "fps=16,scale=960:540:flags=lanczos,setsar=1", "-c:v", "libx264",
                    "-pix_fmt", "yuv420p", "-threads", "4", "-preset", "fast", "-crf", "22",
                    "-movflags", "+faststart", str(out)], check=True)
    verify(out, row)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check existing copies only")
    parser.add_argument("--allow-reencode", action="store_true",
                        help="Permit different encoder output for verified sources")
    parser.add_argument("ids", nargs="*", help="Optional clip IDs")
    args = parser.parse_args()
    rows = {r["id"]: r for r in json.loads((ROOT / "manifest.json").read_text())}
    for key in args.ids or rows:
        row = rows[key]
        dest = ROOT / row["file"]
        if dest.is_file() or args.check:
            verify(dest, row)
            current = digest(dest)
        else:
            dest.parent.mkdir(exist_ok=True)
            with tempfile.TemporaryDirectory(dir=ROOT) as folder:
                source, out = Path(folder) / "original", Path(folder) / "new.mp4"
                subprocess.run(["curl", "-fsSL", "--retry", "2", "--max-time", "180",
                                "-o", str(source), row["url"]], check=True)
                create(row, source, out)
                current = digest(out)
                if current == row["sha256"] or args.allow_reencode:
                    out.replace(dest)
        if current != row["sha256"] and not args.allow_reencode:
            raise ValueError(f"{key} differs from reference encode. See README.md")
        print(key, current, "exact" if current == row["sha256"] else "different encode")


if __name__ == "__main__":
    main()
