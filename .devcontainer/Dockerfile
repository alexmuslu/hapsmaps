FROM mcr.microsoft.com/devcontainers/python:3.12

# Node.js LTS (Astro, Wrangler)
RUN curl -fsSL https://deb.nodesource.com/setup_lts.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/*

# Python ETL dependencies (DuckDB, pandas, pandera)
COPY etl/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && rm /tmp/requirements.txt

WORKDIR /workspaces/hapsmaps
USER vscode
