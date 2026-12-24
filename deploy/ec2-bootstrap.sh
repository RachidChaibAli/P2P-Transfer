#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 EC2 instance for the RialtoSend stack.
# Paste it as the instance's user data: it runs once, as root, on the first boot.
# Output: /var/log/cloud-init-output.log
set -euo pipefail

REGISTRY="239539420822.dkr.ecr.eu-north-1.amazonaws.com"

# Docker Engine and the Compose plugin from Docker's official repository
apt-get update
apt-get install -y ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin \
  amazon-ecr-credential-helper
systemctl enable --now docker

# Pull from ECR with the instance role: no stored registry password.
# Deployments run through SSM as root, so the root Docker config is the one used.
install -m 0700 -d /root/.docker
cat > /root/.docker/config.json <<EOF
{ "credHelpers": { "$REGISTRY": "ecr-login" } }
EOF

# 1 GiB swap: the t3.micro has 1 GiB of RAM
if [ ! -f /swapfile ]; then
  fallocate -l 1G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

install -m 0750 -d /opt/rialtosend
echo "RialtoSend bootstrap finished"
