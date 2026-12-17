# Google Colab · 按需开工的画室

总长 1 分 36 秒，八段，每段 12 秒。可选中文或英文录一遍。每格从标记时间起读，留一点空拍再接下一句。L4 可以念「艾尔四」，英文念 “L four”。

开场像给朋友看新画，中段放慢讲操作，最后一段回到日常说话的语气。第七段是一次真实记录，收尾由临时监控完成。

## 00:00　电脑关机，画还在继续

| 起点 | 中文口播 | English |
|---|---|---|
| 00:00 | 这两张领航员插画，用的是同一块显卡。 | One GPU drew both of these skyship pilots. |
| 00:04 | 画完第二张，它就被释放了。 | After the second image, we released it. |
| 00:08 | 我用 Google Colab，搭了一间按需开工的画室。 | Here's my on-demand studio, built with Google Colab. |

## 00:12　三个地方，各做一件事

| 起点 | 中文口播 | English |
|---|---|---|
| 00:12 | 我在平板上写下想画的内容。 | I describe the picture on my tablet. |
| 00:16 | 一台小服务器保存任务，也负责调度。 | A small server saves the job and runs the queue. |
| 00:20 | 真正画图的是云端的 L4，电脑可以关机。 | An L4 in the cloud draws it. My laptop can stay off. |

## 00:24　先选画面，再确认开工

| 起点 | 中文口播 | English |
|---|---|---|
| 00:24 | 这次，我想画一位穿飞行夹克的领航员。 | This time I want a pilot in a flight jacket. |
| 00:28 | 选横构图，画两张，看看围巾怎么飘。 | Two wide shots. Let's see how the scarf moves. |
| 00:32 | 访客可以提创意，只有我确认后才会入队。 | Visitors can suggest ideas. I choose which ones to run. |

## 00:36　每分钟检查本地队列

| 起点 | 中文口播 | English |
|---|---|---|
| 00:36 | 服务器大约每分钟检查一次本地队列。 | About once a minute, the server checks its local queue. |
| 00:40 | 队列为空，就不联系 Google，也不申请显卡。 | An empty queue means no Google calls and no GPU. |
| 00:44 | 有任务才检查授权、订阅和 L4 是否可用。 | New job? Check access, subscription and L4 eligibility. |

## 00:48　一次启动，连续出图

| 起点 | 中文口播 | English |
|---|---|---|
| 00:48 | 首次启动，要准备绘画环境和模型。 | The first run has to set up the tools and download the model. |
| 00:52 | 同一批里，下一张可以直接换个随机种子。 | In the same batch, we can simply change the seed. |
| 00:56 | 平时默认八张，今天只画两张做实测。 | The default is eight images. Today's test uses two. |

## 01:00　回传一张，核对一张

| 起点 | 中文口播 | English |
|---|---|---|
| 01:00 | 每张原图都会单独传回服务器。 | Each original comes back to the server separately. |
| 01:04 | 两端比对文件指纹，确认内容一致。 | Both ends compare hashes to verify the file. |
| 01:08 | 看这两张，围巾和远处的飞船都有变化。 | Notice how the scarf and the airship change between shots. |

## 01:12　实测记录，按时间复盘

| 起点 | 中文口播 | English |
|---|---|---|
| 01:12 | 从申请到第一张入库，用了三分零六秒。 | The first image took three minutes and six seconds. |
| 01:16 | 二十三秒后，第二张也画好了。 | The second arrived twenty-three seconds later. |
| 01:20 | 临时监控接手收尾，五秒后确认释放。 | A fallback monitor confirmed release five seconds later. |

## 01:24　把最后的选择留给人

| 起点 | 中文口播 | English |
|---|---|---|
| 01:24 | 新图先进入待审核，由我决定是否展示。 | New images wait for my review before they go on display. |
| 01:28 | 遇到额度或资源不足，任务会等待重试。 | If quota or capacity runs low, the queue can wait and retry. |
| 01:32 | 整个流程和代码，都放在了 Colab Atelier 仓库。 | The code and walkthrough are in the Colab Atelier repository. |
