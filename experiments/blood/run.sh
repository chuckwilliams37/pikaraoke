#!/usr/bin/env bash
# Run inside a separate development checkout. No setup or changes to the app.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PYTHONPATH="$PWD"
lab="$PWD/experiments/blood"
python_bin="${PYTHON_BIN:-$PWD/.venv/bin/python}"
if [[ ! -x "$python_bin" ]] || ! "$python_bin" -c 'import sys; assert sys.version_info >= (3,11) and __debug__'; then
    echo "Use a Python 3.11+ development environment with assertions enabled." >&2
    exit 1
fi
if [[ "$(blood --version)" != "blood 0.0.30 "* ]]; then
    echo "This experiment was written for Blood 0.0.30." >&2
    exit 1
fi
for tool in ffmpeg ffprobe; do command -v "$tool" >/dev/null; done
out=$(mktemp -d "${TMPDIR:-/tmp}/club-blood.XXXXXXXX")
echo "Results directory is $out" >&2
(
    cd "$lab/native"
    blood test
    blood build --release -o "$out/booth"
)
run_experiment() {
    local name="$1"
    shift
    "$python_bin" "$lab/$name.py" "$out/booth" "$@" | tee "$out/$name.json"
}
run_experiment library
run_experiment memory
run_experiment phones
case "${GPU:-cpu}" in
    cpu) modes=(cpu) ;;
    apple) modes=(cpu apple) ;;
    nvidia) modes=(cpu nvenc cuda) ;;
    *) echo "GPU must be cpu, apple, or nvidia" >&2; exit 1 ;;
esac
run_experiment media --modes "${modes[@]}"
if [[ "${LONG_CLIP:-0}" == 1 ]]; then
    "$python_bin" "$lab/media.py" "$out/booth" --video-only --frames 1800 \
        --modes "${modes[@]}" | tee "$out/long.json"
fi
if [[ -n "${CHROME:-}" ]]; then
    (
        cd "$lab/stage"
        blood build --release --target wasm32-unknown-unknown --emit cdylib -o "$out/stage.wasm"
    )
    node "$lab/screen.mjs" "$out/stage.wasm" "$out/stage.mp4" | tee "$out/screen.json"
else
    echo "Skipping browser trial. See README for CHROME and puppeteer-core setup." >&2
fi
echo "Finished. Results and disposable builds are in $out" >&2
