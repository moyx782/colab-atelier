# Colab Atelier · 按需开工的画室

在平板写下一幅画的描述，确认后就能合上电脑。小服务器保留队列，Google Colab 的 L4 负责一批画。每张原图单独回传，队列清空就请求释放显卡。作者最后决定哪张进入画廊。

[![云海领航员，点击查看短片](media/cover.jpg)](media/atelier.mp4)

**[下载 96 秒短片](https://raw.githubusercontent.com/moyx782/colab-atelier/main/media/atelier.mp4)**　·　[中英口播稿](media/narration.md)　·　[部署](docs/setup.md)　·　[工作流与接口](docs/modules.md)　·　[验收与回退](docs/operations.md)

## 一条任务怎么走

```mermaid
flowchart LR
  V[访客评价与构想] --> A[作者审核]
  A -->|明确确认| Q
  P[平板 PWA] -->|描述或参考图| Q[SQLite 队列]
  D[小服务器定时器] -->|本机检查| Q
  D -->|仅有任务时| C[Google Colab MCP]
  C -->|创建独立会话| G[L4 + ComfyUI]
  G -->|单张上传与摘要核对| S[原图与待审预览]
  S --> A
  A -->|通过并展示| W[画廊]
  D -->|队列结束| R[删除实例并复查]
```

**账号授权可以延续，计算资源按批分配。** 空队列只做本机查询。默认每批 8 张，逐张绘制。准备模型时加入的新任务也可以在同一运行时处理。没有额外留机等待新任务的时间。素材和图片不会进入 Git 仓库，短片中的两张公开样图除外。

## 一次真实冷启动

| 从申请开始 | 事件 |
| --- | --- |
| 00:00 | 服务器申请标准 L4，Mac 上的绘画调度已禁用 |
| 03:06 | 第 1 张 1344 × 768 PNG 入库 |
| 03:29 | 第 2 张入库，与首图相隔 23 秒 |
| 03:34 | 删除请求完成，复查未发现活动 GPU |

| [样图 A](media/pilot-1.png) | [样图 B](media/pilot-2.png) |
| --- | --- |
| ![云海领航员 A](media/pilot-1.png) | ![云海领航员 B](media/pilot-2.png) |

两张图都经过 SHA-256 校验，先进入待审区，再由作者通过。首次联调遇到执行回包解析和删除参数冲突，临时监控接手收尾。仓库已修正参数并按本地租约跟踪完成，恢复分支经过离线测试。表中是一次记录，不能当作稳定性能或 GPU 计费时长。具体限制见[验收记录](docs/operations.md)。

## 模块

| 想改的部分 | 从这里开始 |
| --- | --- |
| 触屏工作室、身份、权限、原图、评论 | [独立画廊服务](services/gallery) |
| 定时器、授权、Google MCP、故障回收 | [调度器](services/dispatcher) · [systemd](deploy/systemd) |
| 模型、采样、输出校验、运行时自释放 | [七个绘画模块](services/engine) · [打包器](tools/build_runner.py) |
| 人工复核与可选本地文字建议 | [初审协议](services/gallery/moderation.cjs) · [Mac 端](services/moderation) |
| 访客登记和作者配对 | [可选 B 站 Toy 示例](integrations) |
| 备份、升级、恢复 | [备份脚本](deploy/backup.sh) · [操作手册](docs/operations.md) |
| 动画、字幕与配乐合成 | [短片源码](film) · [重建短片](film/README.md) |

## 先离线验证

使用 Node.js 24 或更新版本和 Python 3.11 以上。在仓库根目录运行以下命令。安装依赖需要网络，测试没有 Google 调用、GPU 分配或生产凭据依赖。

```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install requests
npm ci --prefix services/gallery
./tools/test.sh
```

运行环境还需要自己的 [Artifact Site](https://github.com/lexmount/artifact-site/blob/main/SELFHOST.md) 登录服务、HTTPS 域名、已获授权的 Google 账号、可用配额与 L4 资格。查看 [Colab 官方 MCP 参考](https://developers.google.com/colab/api/reference/mcp)。本项目调用现有 MCP 接口。仓库不含第三方模型、平台凭据、用户投稿、生产数据库或可直接登录的链接。部署前需单独核对模型与平台使用条件。
