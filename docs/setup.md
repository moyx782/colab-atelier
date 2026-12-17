# 部署参考

适用于已部署 Artifact Site 的 Debian + systemd 主机。画廊与发布站同源，独立进程和数据目录。示例假定有 root 运维权限、Python 3.11+、Node.js 24+、npm、venv、rsync、openssl、systemd-creds。先在隔离目录运行[离线测试](../README.md)。以下命令适用于首次安装，不要覆盖已运行的服务或凭据。

## 1　准备账户与程序

在仓库根目录操作。示例服务单元使用发布站随附的 Node。如果本机路径不同，用 systemd 覆写 ExecStart，指向兼容的 Node。示例回环端口 14320 给画廊，4300 为既有身份服务，先检查端口。系统只需对外提供 HTTPS。

```bash
umask 077
useradd --system --user-group --no-create-home --shell /usr/sbin/nologin artifact-gallery
useradd --system --user-group --no-create-home --shell /usr/sbin/nologin gallery-colab
install -d -m 700 /etc/gallery-colab /var/backups/artifact-gallery
install -d -m 700 -o artifact-gallery -g artifact-gallery /var/lib/artifact-gallery /var/lib/artifact-gallery/assets
install -d -m 750 -g artifact-gallery /opt/artifact-gallery
install -d -m 750 -g gallery-colab /opt/gallery-colab /opt/gallery-colab/dispatcher
(
  umask 022
  cp -R services/gallery/. /opt/artifact-gallery/
  npm ci --prefix /opt/artifact-gallery --omit=dev
  python3 -m venv /opt/gallery-colab/cli
  /opt/gallery-colab/cli/bin/python -m pip install -r services/dispatcher/requirements.txt
)
install -m 640 -g gallery-colab services/dispatcher/*.py /opt/gallery-colab/dispatcher/
install -m 755 deploy/backup.sh /opt/artifact-gallery/
install -m 644 deploy/systemd/* /etc/systemd/system/
systemctl daemon-reload
```

## 2　设置地址与独立凭据

换成你的 HTTPS 路径，末尾保留斜线。作者 ID 取自自己的 Artifact Site 登录态下 `/api/auth/me` 返回的 `user.id`。只保存其 UTF-8 字节的 SHA-256，勿把 Cookie、私钥或完整响应放入配置。使用 Bash 执行，`read` 时分别输入作者 ID 与已有 Google Cloud 项目 ID。

```bash
set -euo pipefail
umask 077
test ! -e /etc/artifact-gallery.env
test ! -e /etc/gallery-colab/sync.cred
base='https://example.org/gallery/demo/'
read -rsp 'Artifact Site owner ID > ' owner
read -rp 'Google Cloud quota project > ' project
digest(){ printf %s "$1" | sha256sum | cut -d' ' -f1; }
sync_key=$(openssl rand -hex 32)
worker_key=$(openssl rand -hex 32)
printf %s "$sync_key" | systemd-creds encrypt --with-key=host --name=sync.key - /etc/gallery-colab/sync.cred
printf 'GALLERY_URL=%s\nOWNER_SHA=%s\nSYNC_SHA=%s\nWORKER_SHA=%s\n' "$base" "$(digest "$owner")" "$(digest "$sync_key")" "$(digest "$worker_key")" > /etc/artifact-gallery.env
pin=$(python3 tools/build_runner.py "$base" --out /opt/artifact-gallery/runner.py)
chmod 644 /opt/artifact-gallery/runner.py
printf 'GALLERY_URL=%s\nQUEUE_URL=http://127.0.0.1:14320/%s\nGOOGLE_CLOUD_QUOTA_PROJECT=%s\nRUNNER_SHA256=%s\n' "$base" "$(printf %s "$base" | cut -d/ -f4-)" "$project" "$pin" > /etc/gallery-colab/service.env
unset owner sync_key worker_key
```

上述例子默认人工审核。若启用文字初审，在 unset 前将 `worker_key` 通过安全通道单独送到初审机器的 `worker.key`，不要打印在终端。可随时轮换该密钥和对应摘要。画廊调用默认的 `http://127.0.0.1:4300/api/auth/me`。只有同机可信身份服务可接收该 Cookie，如需改动请检查 `identity.cjs` 和 `ARTIFACT_AUTH_URL`。

在现有站点的 HTTPS 虚拟主机内添加对应路径。保留其他路由与证书。若在 CDN 后，先配置可信源地址再使用实际客户 IP。不要接受访客自行传入的 IP 标头。以下片段用于 Nginx，代理地址结尾不带斜线。

```nginx
location ^~ /gallery/demo/ {
    client_max_body_size 9m;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_pass http://127.0.0.1:14320;
    proxy_read_timeout 60s;
}
```

运行配置检查后重载该站点代理，禁止 CDN 缓存该路径。启动 `systemctl enable --now artifact-gallery.service artifact-gallery-backup.timer`。验证 `manage` 会要求登录，匿名访问原图返回 401。确认外部取到的 `runner.py` 摘要与本地一致。

## 3　只授权 Colab

使用启用了 Colab API 的 Google Cloud 项目，账号有对应项目的配额使用权限。查看 [Google 项目配额设置](https://docs.cloud.google.com/docs/quotas/set-quota-project) 以及 [Colab MCP](https://developers.google.com/colab/api/reference/mcp)。代码从安装的 Colab CLI 包读取桌面 OAuth 配置，包结构变化后需复核。脚本限制到 Colab 单一 scope，使用 PKCE 和 SSH 回环转发。

先在个人电脑打开 `ssh -N -L 18880:127.0.0.1:18880 your-server`，再在服务器上运行下面这段。看到 ready 后在个人电脑访问 `http://127.0.0.1:18880/start`，本人选账号核对权限。用内存盘暂存授权文件，退出时清除。不要把授权回调 URL 发给别人。

```bash
set -eu
umask 077
test ! -f /etc/gallery-colab/colab.cred
tmp=$(mktemp -d /run/atelier.XXXXXX)
trap 'rm -f "$tmp/grant"; rmdir "$tmp"' EXIT
/opt/gallery-colab/cli/bin/python /opt/gallery-colab/dispatcher/authorize.py 18880 "$tmp/grant"
systemd-creds encrypt --with-key=host --name=colab.json "$tmp/grant" /etc/gallery-colab/colab.cred
```

使用主机密钥加密无法防御主机 root 被攻破。换机请重新授权。授权撤销或过期时，暂停调度，在临时路径生成新凭据，测试后替换。Google 登录无法保证永久有效。

## 4　检查后启用

```bash
systemd-run --wait --collect --pipe -p User=gallery-colab \
  -p StateDirectory=gallery-colab -p StateDirectoryMode=0700 \
  -p EnvironmentFile=/etc/gallery-colab/service.env \
  -p LoadCredentialEncrypted=colab.json:/etc/gallery-colab/colab.cred \
  -p LoadCredentialEncrypted=sync.key:/etc/gallery-colab/sync.cred \
  /opt/gallery-colab/cli/bin/python -B /opt/gallery-colab/dispatcher/main.py --check
systemctl enable --now gallery-colab.timer
systemctl list-timers gallery-colab.timer
```

`--check` 校验授权、订阅、资格与队列，未申请 GPU。移交调度时，先确保没有活动任务，再停旧调度。真实出图会消耗现有 Colab 额度。首次可从 1 到 2 张开始。
