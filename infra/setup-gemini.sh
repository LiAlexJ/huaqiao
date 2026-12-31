#!/usr/bin/env bash
set -euxo pipefail
FILES=$1
KEY=/$2/gemini-key
REGION=$3

cat >/etc/systemd/system/gemini.service <<END
[Unit]
Description=Gemini, the translation engine
Wants=network-online.target
After=network-online.target

[Service]
DynamicUser=yes
ExecStartPre=+/usr/bin/aws s3 cp --no-progress s3://$FILES/gemini_backend /usr/local/bin/gemini_backend
ExecStartPre=+/bin/chmod 755 /usr/local/bin/gemini_backend
ExecStartPre=+/bin/sh -c 'umask 077; key=\$\$(aws ssm get-parameter --region $REGION --name $KEY --with-decryption --query Parameter.Value --output text) && echo "GEMINI_API_KEY=\$\$key" >/run/gemini.env'
EnvironmentFile=-/run/gemini.env
ExecStart=/usr/local/bin/gemini_backend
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
ExecStartPre=+/usr/bin/aws s3 cp --no-progress s3://$FILES/proxy /usr/local/bin/proxy
ExecStartPre=+/bin/chmod 755 /usr/local/bin/proxy
ExecStartPre=/bin/bash -c 'until (: </dev/tcp/127.0.0.1/7000) 2>/dev/null; do sleep 1; done'
ExecStart=/usr/local/bin/proxy --listen 0.0.0.0:8080 --backend ws://127.0.0.1:7000 --idle-exit 30
TimeoutStartSec=5min
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
END

systemctl daemon-reload
systemctl enable --now --no-block gemini proxy
shutdown -c
