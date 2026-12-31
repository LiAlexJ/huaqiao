#!/usr/bin/env bash
set -euxo pipefail
FILES=$1
ENGINE=/opt/hy-simulmt
RUNTIME=$ENGINE/runtime
export HOME=/root DEBIAN_FRONTEND=noninteractive PIP_NO_CACHE_DIR=1

apt-get -o DPkg::Lock::Timeout=300 update
apt-get -o DPkg::Lock::Timeout=300 install -y python3-venv
git clone https://github.com/Tencent-Hunyuan/Hy-SimulMT.git "$ENGINE"
git -C "$ENGINE" checkout 7efcb18c521a7025b37d4bc2230a1df8ade83950

mkdir "$RUNTIME"
for env in model-env app-env voice-env; do
  python3 -m venv "$RUNTIME/$env"
done
"$RUNTIME/model-env/bin/pip" install 'vllm[audio]==0.36.0' simulst==0.1.0
"$RUNTIME/model-env/bin/pip" install --no-deps "$ENGINE/SimulInfer"
"$RUNTIME/app-env/bin/pip" install torch --index-url https://download.pytorch.org/whl/cpu
"$RUNTIME/app-env/bin/pip" install "$ENGINE/SimulInfer[vad]"
"$RUNTIME/voice-env/bin/pip" install vllm==0.34.0 vllm-omni==0.34.0 soxr soundfile
"$RUNTIME/voice-env/bin/pip" install --no-deps "$ENGINE/SimulInfer"

cat >"$ENGINE/engine.toml" <<END
[deployment]
model = "tencent/Hy-SimulMT-30B-A3B-FP8"
runtime_dir = "$RUNTIME"
install_server = true
host = "127.0.0.1"
port = 8090
gpu_memory_utilization = 0.78

[tts]
tts_backend = "vllm_omni"
tts_url = "http://127.0.0.1:8091/v1"
tts_model = "Qwen/Qwen3-TTS-12Hz-0.6B-Base"
tts_task_type = "Base"
tts_sample_rate = 24000
tts_clone_source = true
tts_history_mode = "paired"
END

cat >/etc/systemd/system/voice.service <<END
[Unit]
Description=Qwen3-TTS, the translated voice

[Service]
Environment=HOME=/root
ExecStart=$RUNTIME/voice-env/bin/simulinfer-tts-omni --model Qwen/Qwen3-TTS-12Hz-0.6B-Base --port 8091 --gpu-memory-utilization 0.08
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
END

cat >/etc/systemd/system/engine.service <<END
[Unit]
Description=Hy-SimulMT, the translation engine
After=voice.service

[Service]
Environment=HOME=/root
ExecStartPre=/bin/rm -f $RUNTIME/deploy.lock
ExecStartPre=/bin/sh -c 'until curl -sf -o /dev/null http://127.0.0.1:8091/health; do sleep 2; done'
ExecStart=/usr/bin/python3 $ENGINE/SimulInfer/simulinfer/deploy.py --config $ENGINE/engine.toml --no-install
TimeoutStartSec=15min
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
END

cat >/etc/systemd/system/proxy.service <<END
[Unit]
Description=Translation proxy
Wants=network-online.target
After=network-online.target
StartLimitIntervalSec=1h
StartLimitBurst=3
StartLimitAction=poweroff
SuccessAction=poweroff

[Service]
DynamicUser=yes
ExecStartPre=+$(command -v aws) s3 cp --no-progress s3://$FILES/proxy /usr/local/bin/proxy
ExecStartPre=+/bin/chmod 755 /usr/local/bin/proxy
ExecStartPre=/bin/sh -c 'until curl -sf -o /dev/null http://127.0.0.1:8090/health; do sleep 2; done'
ExecStart=/usr/local/bin/proxy --listen 0.0.0.0:8080 --engine 127.0.0.1:8090 --idle-exit 30
TimeoutStartSec=15min
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
END

systemctl daemon-reload
systemctl enable voice engine proxy
systemctl start --no-block voice engine proxy
shutdown -c
