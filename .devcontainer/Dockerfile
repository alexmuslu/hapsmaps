FROM mcr.microsoft.com/devcontainers/python:3.12

ENV PYTHONUNBUFFERED=1
ENV ASTRO_TELEMETRY_DISABLED=1
ENV WRANGLER_SEND_METRICS=false
ENV CHECKPOINT_DISABLE=1
ARG TERRAFORM_VERSION=1.17.2

RUN curl -fsSL https://deb.nodesource.com/setup_lts.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/*

RUN arch="$(dpkg --print-architecture)" \
 && cd /tmp \
 && curl -fsSLO "https://releases.hashicorp.com/terraform/${TERRAFORM_VERSION}/terraform_${TERRAFORM_VERSION}_linux_${arch}.zip" \
 && curl -fsSLO "https://releases.hashicorp.com/terraform/${TERRAFORM_VERSION}/terraform_${TERRAFORM_VERSION}_SHA256SUMS" \
 && grep "_linux_${arch}.zip" "terraform_${TERRAFORM_VERSION}_SHA256SUMS" | sha256sum -c - \
 && python3 -m zipfile -e "terraform_${TERRAFORM_VERSION}_linux_${arch}.zip" /tmp/tf \
 && install -m 0755 /tmp/tf/terraform /usr/local/bin/terraform \
 && rm -rf /tmp/tf /tmp/terraform_*

COPY etl/requirements.txt /tmp/etl/
COPY api/requirements.txt api/requirements-dev.txt /tmp/api/
RUN pip install --no-cache-dir -r /tmp/etl/requirements.txt -r /tmp/api/requirements-dev.txt \
 && rm -r /tmp/etl /tmp/api

WORKDIR /workspaces/hapsmaps
USER vscode
