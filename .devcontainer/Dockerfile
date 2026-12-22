FROM mcr.microsoft.com/devcontainers/python:3.12

ENV PYTHONUNBUFFERED=1
ENV ASTRO_TELEMETRY_DISABLED=1
ENV WRANGLER_SEND_METRICS=false
ENV CHECKPOINT_DISABLE=1
ENV FUNCTIONS_CORE_TOOLS_TELEMETRY_OPTOUT=1
ENV DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1
ARG TERRAFORM_VERSION=1.17.2
ARG FUNC_VERSION=4.17.0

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

RUN arch="$(dpkg --print-architecture | sed 's/amd64/x64/')" \
 && file="Azure.Functions.Cli.linux-${arch}.${FUNC_VERSION}.zip" \
 && url="https://github.com/Azure/azure-functions-core-tools/releases/download/${FUNC_VERSION}/${file}" \
 && curl -fsSL -o /tmp/func.zip "$url" \
 && echo "$(curl -fsSL "$url.sha2")  /tmp/func.zip" | sha256sum -c - \
 && python3 -m zipfile -e /tmp/func.zip /opt/func \
 && cd /opt/func \
 && rm -r /tmp/func.zip in-proc6 in-proc8 workers/java workers/node workers/powershell workers/native \
 && find workers/python -mindepth 1 -maxdepth 1 -type d ! -name 3.12 -exec rm -r {} + \
 && chmod 755 func \
 && ln -s /opt/func/func /usr/local/bin/func

COPY etl/requirements.txt /tmp/etl/
COPY api/requirements.txt api/requirements-dev.txt /tmp/api/
RUN pip install --no-cache-dir -r /tmp/etl/requirements.txt -r /tmp/api/requirements-dev.txt \
 && rm -r /tmp/etl /tmp/api

WORKDIR /workspaces/hapsmaps
USER vscode
