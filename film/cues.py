"""Create both sets of cues and the bilingual voice-over sheet."""

from pathlib import Path
import json

root = Path(__file__).resolve().parents[1]
chapters = json.loads((root / "film/script.json").read_text())


def tc(sec):
    return f"{sec//60:02d}:{sec%60:02d}"


rows = [
    "# Google Colab · 按需开工的画室",
    "",
    "总长 1 分 36 秒，八段，每段 12 秒。可选中文或英文录一遍。每格从标记时间起读，留一点空拍再接下一句。L4 可以念「艾尔四」，英文念 “L four”。",
    "",
    "开场像给朋友看新画，中段放慢讲操作，最后一段回到日常说话的语气。第七段是一次真实记录，收尾由临时监控完成。",
    "",
]
srt = [[], []]
for i, (title, lines) in enumerate(chapters):
    rows += [
        "## " + tc(12 * i) + "　" + title,
        "",
        "| 起点 | 中文口播 | English |",
        "|---|---|---|",
    ]
    for j, pair in enumerate(lines):
        a = i * 12 + j * 4
        rows.append(f"| {tc(a)} | {pair[0]} | {pair[1]} |")
        for k, text in enumerate(pair):
            srt[k].append(f"{1+i*3+j}\n00:{tc(a)},000 --> 00:{tc(a+3)},960\n{text}\n")
    rows.append("")
(root / "media/narration.md").write_text("\n".join(rows))
for name, cues in zip(["zh", "en"], srt):
    (root / f"media/atelier.{name}.srt").write_text("\n".join(cues))
