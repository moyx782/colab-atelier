# 重建 96 秒短片

[成片](../media/atelier.mp4) 使用原始样图、程序绘制的动画、中文硬字幕及原创器乐配乐，未合成人声。按[中英稿](../media/narration.md)选择一种语言录音。每段 12 秒，每句 4 秒。[中文字幕](../media/atelier.zh.srt)和[英文字幕](../media/atelier.en.srt)可独立导入。片中的平板为流程示意图。

在本目录安装 Node.js 依赖，另需 Python 3、FFmpeg、Hiragino Sans GB、Avenir Next 和 Menlo。缺少字体时请在 render.cjs 选择本机相应中西文字体，复核换行。脚本在 macOS 上制作。

```bash
npm ci
python3 cues.py
POSTER=1 node render.cjs
mkdir -p ../dist
node render.cjs | ffmpeg -y -v error -f rawvideo -pix_fmt rgba -s 1920x1080 -framerate 24 -i - \
  -vf 'scale=out_color_matrix=bt709,format=yuv420p' -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:v libx264 -threads 5 -preset veryfast -crf 17 -maxrate 3900k -bufsize 7800k ../dist/video.mp4
node music.cjs | ffmpeg -y -v error -f s16le -ar 48000 -ac 2 -i - -af 'loudnorm=I=-24:TP=-3:LRA=8' \
  -ar 48000 -c:a aac -b:a 160k ../dist/score.m4a
ffmpeg -y -v error -i ../dist/video.mp4 -i ../dist/score.m4a -i ../media/atelier.en.srt \
  -map 0:v -map 1:a -map 2:s -metadata:s:s:0 language=eng -disposition:s:0 0 \
  -c:v copy -c:a copy -c:s mov_text -movflags +faststart ../dist/atelier.mp4
```

制作配音底片时把视频步骤改成 `CLEAN=1 node render.cjs`，直接取无声的 `video.mp4`。底片保留分镜内的图表和标题，口播字幕可在剪辑时自由替换。
