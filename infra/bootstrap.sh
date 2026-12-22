#!/usr/bin/env bash
REPO="alexmuslu/hapsmaps"
OIDC_SUBJECT="repo:alexmuslu@114982817/hapsmaps@1499540296"
LOCATION="newzealandnorth"
RG="rg-hapsmaps-tfstate"
DB_RG="rg-hapsmaps"
DB_SKU="Standard_B1ms"
ACCOUNT="sthapsmapstfstate"
CONTAINER="tfstate"
APP="github-hapsmaps"
RBAC_ROLE="Role Based Access Control Administrator"
BLOB_OWNER_ROLE_ID="b7e6dc6d-f1e8-4753-8033-0f276bb0955b"
METRICS_PUBLISHER_ROLE_ID="3913510d-42f4-4e42-8a64-420c390055eb"
IMAGE="mcr.microsoft.com/azure-cli:2.92.0"
PHASE="${1:-}"
STEP=0

if ! command -v az >/dev/null 2>&1; then
  az() { docker run --rm -v hapsmaps-azure:/root/.azure "$IMAGE" az "$@"; }
fi
fail() { printf '\033[31m✗ bootstrap failed: %s\033[0m\n' "$1" >&2; exit 1; }
step() {
  STEP=$((STEP + 1))
  pct=$((STEP * 100 / TOTAL))
  filled=$((pct / 5))
  bar=$(printf '%*s' "$filled" '' | tr ' ' '#')$(printf '%*s' "$((20 - filled))" '' | tr ' ' '.')
  printf '[%s] %3d%% %s\n' "$bar" "$pct" "$1"
}

azure_phase() {
  TOTAL=9
  step "azure account"
  SUBSCRIPTION=$(az account show --query id -o tsv) || fail "not logged in"
  TENANT=$(az account show --query tenantId -o tsv) || fail "tenant"
  az account show --query "{subscription:name, id:id}" -o table

  step "location $LOCATION"
  az account list-locations --query "[?name=='$LOCATION'].name" -o tsv | grep -qx "$LOCATION" || fail "location $LOCATION not available"

  step "storage provider"
  az provider register -n Microsoft.Storage --wait || fail "provider"

  step "resource group $RG"
  az group create -n "$RG" -l "$LOCATION" --tags project=hapsmaps -o none || fail "resource group"

  step "storage account $ACCOUNT"
  az storage account create -n "$ACCOUNT" -g "$RG" -l "$LOCATION" --sku Standard_LRS --kind StorageV2 \
    --min-tls-version TLS1_2 --https-only true --allow-blob-public-access false --allow-shared-key-access false \
    --tags project=hapsmaps -o none || fail "storage account"
  az storage account blob-service-properties update -n "$ACCOUNT" -g "$RG" --enable-versioning true \
    --enable-delete-retention true --delete-retention-days 30 -o none || fail "blob versioning"

  step "container $CONTAINER"
  exists=$(az storage container-rm exists --storage-account "$ACCOUNT" -g "$RG" -n "$CONTAINER" --query exists -o tsv) || fail "container check"
  if [ "$exists" != "true" ]; then
    az storage container-rm create --storage-account "$ACCOUNT" -g "$RG" -n "$CONTAINER" --public-access off -o none || fail "container"
  fi

  step "app registration $APP"
  APP_ID=$(az ad app list --display-name "$APP" --query "[0].appId" -o tsv) || fail "app lookup"
  if [ -z "$APP_ID" ]; then
    APP_ID=$(az ad app create --display-name "$APP" --query appId -o tsv) || fail "app"
  fi
  az ad sp show --id "$APP_ID" -o none 2>/dev/null || az ad sp create --id "$APP_ID" -o none || fail "service principal"
  SP_ID=$(az ad sp show --id "$APP_ID" --query id -o tsv) || fail "service principal id"

  step "federated credentials dev, prod"
  for env in dev prod; do
    name="github-$env"
    subject="$OIDC_SUBJECT:environment:$env"
    params="{\"name\":\"$name\",\"issuer\":\"https://token.actions.githubusercontent.com\",\"subject\":\"$subject\",\"audiences\":[\"api://AzureADTokenExchange\"]}"
    current=$(az ad app federated-credential list --id "$APP_ID" --query "[?name=='$name'].subject" -o tsv) || fail "credential lookup"
    if [ -z "$current" ]; then
      az ad app federated-credential create --id "$APP_ID" -o none --parameters "$params" || fail "federated credential $env"
    elif [ "$current" != "$subject" ]; then
      az ad app federated-credential update --id "$APP_ID" --federated-credential-id "$name" --parameters "$params" || fail "federated credential update $env"
    fi
  done

  step "state access role"
  SCOPE=$(az storage account show -n "$ACCOUNT" -g "$RG" --query id -o tsv) || fail "scope"
  has=$(az role assignment list --assignee "$SP_ID" --scope "$SCOPE" --role "Storage Blob Data Contributor" --query "length(@)" -o tsv) || fail "role lookup"
  if [ "$has" = "0" ]; then
    az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal \
      --role "Storage Blob Data Contributor" --scope "$SCOPE" -o none || fail "role"
  fi

  printf '\033[32m✓ azure done: %s/%s/%s in %s\033[0m\n' "$RG" "$ACCOUNT" "$CONTAINER" "$LOCATION"
  printf 'next, in WSL:\nbash infra/bootstrap.sh github %s %s %s\n' "$APP_ID" "$TENANT" "$SUBSCRIPTION"
}

github_phase() {
  TOTAL=3
  [ $# -eq 3 ] || fail "usage: bootstrap.sh github <client-id> <tenant-id> <subscription-id>"
  step "environments dev, prod"
  for env in dev prod; do
    gh api -X PUT "repos/$REPO/environments/$env" -F "deployment_branch_policy[protected_branches]=false" \
      -F "deployment_branch_policy[custom_branch_policies]=true" --silent || fail "environment $env"
  done

  step "branch policies"
  gh api "repos/$REPO/environments/dev/deployment-branch-policies" --jq '.branch_policies[] | select(.type == "tag") | .name' | grep -qxF 'v*.*.*.0' \
    || gh api -X POST "repos/$REPO/environments/dev/deployment-branch-policies" -f name='v*.*.*.0' -f type=tag --silent || fail "dev tag policy"
  for id in $(gh api "repos/$REPO/environments/dev/deployment-branch-policies" --jq '.branch_policies[] | select(.type == "branch") | .id'); do
    gh api -X DELETE "repos/$REPO/environments/dev/deployment-branch-policies/$id" --silent || fail "dev branch policy cleanup"
  done
  gh api "repos/$REPO/environments/prod/deployment-branch-policies" --jq '.branch_policies[].name' | grep -qxF 'main' \
    || gh api -X POST "repos/$REPO/environments/prod/deployment-branch-policies" -f name=main -f type=branch --silent || fail "prod branch policy"

  step "secrets"
  gh secret set AZURE_CLIENT_ID -R "$REPO" -b "$1" || fail "secret client id"
  gh secret set AZURE_TENANT_ID -R "$REPO" -b "$2" || fail "secret tenant id"
  gh secret set AZURE_SUBSCRIPTION_ID -R "$REPO" -b "$3" || fail "secret subscription id"

  printf '\033[32m✓ github done\033[0m\n'
}

database_phase() {
  TOTAL=6
  step "azure account"
  az account show --query "{subscription:name, id:id}" -o table || fail "not logged in"
  step "postgresql provider"
  az provider register -n Microsoft.DBforPostgreSQL --wait || fail "provider"
  step "$DB_SKU in $LOCATION"
  az postgres flexible-server list-skus -l "$LOCATION" -o json 2>/dev/null | grep -q "\"$DB_SKU\"" || fail "$DB_SKU not offered in $LOCATION"
  step "resource group $DB_RG"
  az group create -n "$DB_RG" -l "$LOCATION" --tags project=hapsmaps -o none || fail "resource group"
  step "federated credential database"
  APP_ID=$(az ad app list --display-name "$APP" --query "[0].appId" -o tsv) || fail "app lookup"
  [ -n "$APP_ID" ] || fail "app $APP not found, run bootstrap.sh azure first"
  SP_ID=$(az ad sp show --id "$APP_ID" --query id -o tsv) || fail "service principal id"
  name="github-database"
  subject="$OIDC_SUBJECT:environment:database"
  params="{\"name\":\"$name\",\"issuer\":\"https://token.actions.githubusercontent.com\",\"subject\":\"$subject\",\"audiences\":[\"api://AzureADTokenExchange\"]}"
  current=$(az ad app federated-credential list --id "$APP_ID" --query "[?name=='$name'].subject" -o tsv) || fail "credential lookup"
  if [ -z "$current" ]; then
    az ad app federated-credential create --id "$APP_ID" -o none --parameters "$params" || fail "federated credential database"
  fi
  step "contributor on $DB_RG"
  SCOPE=$(az group show -n "$DB_RG" --query id -o tsv) || fail "scope"
  has=$(az role assignment list --assignee "$SP_ID" --scope "$SCOPE" --role "Contributor" --query "length(@)" -o tsv) || fail "role lookup"
  if [ "$has" = "0" ]; then
    az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal \
      --role "Contributor" --scope "$SCOPE" -o none || fail "role"
  fi
  ADMIN_ID=$(az ad signed-in-user show --query id -o tsv) || fail "signed-in user"
  ADMIN_NAME=$(az ad signed-in-user show --query userPrincipalName -o tsv) || fail "signed-in user name"
  printf '\033[32m✓ database azure done: %s in %s\033[0m\n' "$DB_RG" "$LOCATION"
  printf 'next, in WSL:\nbash infra/bootstrap.sh database-github %s %s\n' "$ADMIN_ID" "$ADMIN_NAME"
}

database_github_phase() {
  TOTAL=3
  [ $# -eq 2 ] || fail "usage: bootstrap.sh database-github <admin-object-id> <admin-principal-name>"
  step "environment database"
  gh api -X PUT "repos/$REPO/environments/database" -F "deployment_branch_policy[protected_branches]=false" \
    -F "deployment_branch_policy[custom_branch_policies]=true" --silent || fail "environment database"
  step "branch policies"
  for policy in branch:main 'branch:v*' 'tag:v*.*.*.0'; do
    kind="${policy%%:*}"
    pattern="${policy#*:}"
    gh api "repos/$REPO/environments/database/deployment-branch-policies" --jq ".branch_policies[] | select(.type == \"$kind\") | .name" | grep -qxF "$pattern" \
      || gh api -X POST "repos/$REPO/environments/database/deployment-branch-policies" -f name="$pattern" -f type="$kind" --silent || fail "$kind policy $pattern"
  done
  step "variables"
  gh variable set PG_ADMIN_OBJECT_ID -R "$REPO" -e database -b "$1" || fail "variable admin object id"
  gh variable set PG_ADMIN_NAME -R "$REPO" -e database -b "$2" || fail "variable admin name"
  printf '\033[32m✓ database github done\033[0m\n'
}

api_phase() {
  TOTAL=7
  step "azure account"
  az account show --query "{subscription:name, id:id}" -o table || fail "not logged in"
  for provider in Microsoft.Web Microsoft.ManagedIdentity Microsoft.OperationalInsights Microsoft.Insights; do
    step "provider $provider"
    az provider register -n "$provider" --wait || fail "provider $provider"
  done
  step "app $APP"
  APP_ID=$(az ad app list --display-name "$APP" --query "[0].appId" -o tsv) || fail "app lookup"
  [ -n "$APP_ID" ] || fail "app $APP not found, run bootstrap.sh azure first"
  SP_ID=$(az ad sp show --id "$APP_ID" --query id -o tsv) || fail "service principal id"
  SCOPE=$(az group show -n "$DB_RG" --query id -o tsv) || fail "scope"
  step "limited role assignment right on $DB_RG"
  has=$(az role assignment list --assignee "$SP_ID" --scope "$SCOPE" --role "$RBAC_ROLE" --query "length(@)" -o tsv) || fail "role lookup"
  if [ "$has" = "0" ]; then
    allowed="{$BLOB_OWNER_ROLE_ID, $METRICS_PUBLISHER_ROLE_ID}"
    attribute="Microsoft.Authorization/roleAssignments"
    condition="((!(ActionMatches{'$attribute/write'})) OR (@Request[$attribute:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals $allowed AND @Request[$attribute:PrincipalType] ForAnyOfAnyValues:StringEqualsIgnoreCase {'ServicePrincipal'}))"
    condition="$condition AND ((!(ActionMatches{'$attribute/delete'})) OR (@Resource[$attribute:RoleDefinitionId] ForAnyOfAnyValues:GuidEquals $allowed AND @Resource[$attribute:PrincipalType] ForAnyOfAnyValues:StringEqualsIgnoreCase {'ServicePrincipal'}))"
    az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal \
      --role "$RBAC_ROLE" --scope "$SCOPE" --condition "$condition" --condition-version "2.0" -o none || fail "role"
  fi
  limited=$(az role assignment list --assignee "$SP_ID" --scope "$SCOPE" --role "$RBAC_ROLE" --query "length([?condition!=null])" -o tsv) || fail "role check"
  [ "$limited" = "1" ] || fail "the $RBAC_ROLE role has no condition, remove it and run again"
  printf '\033[32m✓ api azure done: %s\033[0m\n' "$DB_RG"
}

case "$PHASE" in
  azure) azure_phase ;;
  github) shift; github_phase "$@" ;;
  database) database_phase ;;
  database-github) shift; database_github_phase "$@" ;;
  api) api_phase ;;
  *) fail "usage: bootstrap.sh azure | github <client-id> <tenant-id> <subscription-id> | database | database-github <admin-object-id> <admin-principal-name> | api" ;;
esac
