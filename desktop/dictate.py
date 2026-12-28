"""Single utterance, 16 kHz mono PCM. Audio and transcript are not persisted."""
import json
import sys
from openskydive_bridge.local_words import model_dir, SherpaSpotter


def main():
    pcm = sys.stdin.buffer.read(960001)
    directory = model_dir()
    if not directory or len(pcm) > 960000 or len(pcm) < 3200 or len(pcm) % 2:
        return 2
    spotter = SherpaSpotter(directory, threads=2)
    spotter.begin()
    for i in range(0, len(pcm), 8192):
        spotter.accept(pcm[i:i+8192])
    print(json.dumps({'text':spotter.finish()}),flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
