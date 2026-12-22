data "azurerm_resource_group" "main" {
  name = var.resource_group_name
}

locals {
  name = "hapsmaps-api-${var.environment}"
  tags = {
    project     = "hapsmaps"
    environment = var.environment
  }
}

resource "azurerm_user_assigned_identity" "api" {
  name                = "id-${local.name}"
  resource_group_name = data.azurerm_resource_group.main.name
  location            = var.location
  tags                = local.tags
}

resource "azurerm_storage_account" "api" {
  name                            = "sthapsmapsapi${var.environment}"
  resource_group_name             = data.azurerm_resource_group.main.name
  location                        = var.location
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  shared_access_key_enabled       = false
  allow_nested_items_to_be_public = false
  tags                            = local.tags
}

resource "azurerm_storage_container" "deployments" {
  name                  = "deployments"
  storage_account_id    = azurerm_storage_account.api.id
  container_access_type = "private"
}

resource "azurerm_log_analytics_workspace" "api" {
  name                = "log-${local.name}"
  resource_group_name = data.azurerm_resource_group.main.name
  location            = var.location
  sku                 = "PerGB2018"
  retention_in_days   = 30
  daily_quota_gb      = var.daily_log_quota_gb
  tags                = local.tags
}

resource "azurerm_application_insights" "api" {
  name                         = "appi-${local.name}"
  resource_group_name          = data.azurerm_resource_group.main.name
  location                     = var.location
  workspace_id                 = azurerm_log_analytics_workspace.api.id
  application_type             = "web"
  local_authentication_enabled = false
  tags                         = local.tags
}

resource "azurerm_role_assignment" "storage" {
  scope                = azurerm_storage_account.api.id
  role_definition_name = "Storage Blob Data Owner"
  principal_id         = azurerm_user_assigned_identity.api.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_role_assignment" "telemetry" {
  scope                = azurerm_application_insights.api.id
  role_definition_name = "Monitoring Metrics Publisher"
  principal_id         = azurerm_user_assigned_identity.api.principal_id
  principal_type       = "ServicePrincipal"
}

resource "azurerm_service_plan" "api" {
  name                = "asp-${local.name}"
  resource_group_name = data.azurerm_resource_group.main.name
  location            = var.location
  os_type             = "Linux"
  sku_name            = "FC1"
  tags                = local.tags
}

resource "azurerm_function_app_flex_consumption" "api" {
  name                = "func-${local.name}"
  resource_group_name = data.azurerm_resource_group.main.name
  location            = var.location
  service_plan_id     = azurerm_service_plan.api.id
  tags                = local.tags

  runtime_name           = "python"
  runtime_version        = "3.12"
  instance_memory_in_mb  = 512
  maximum_instance_count = var.maximum_instance_count

  storage_container_type            = "blobContainer"
  storage_container_endpoint        = "${azurerm_storage_account.api.primary_blob_endpoint}${azurerm_storage_container.deployments.name}"
  storage_authentication_type       = "UserAssignedIdentity"
  storage_user_assigned_identity_id = azurerm_user_assigned_identity.api.id

  https_only                                     = true
  webdeploy_publish_basic_authentication_enabled = false

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.api.id]
  }

  site_config {
    application_insights_connection_string = azurerm_application_insights.api.connection_string
    http2_enabled                          = true
    minimum_tls_version                    = "1.2"
  }

  app_settings = {
    APPLICATIONINSIGHTS_AUTHENTICATION_STRING = "Authorization=AAD;ClientId=${azurerm_user_assigned_identity.api.client_id}"
    AZURE_CLIENT_ID                           = azurerm_user_assigned_identity.api.client_id
    AzureWebJobsStorage__accountName          = azurerm_storage_account.api.name
    AzureWebJobsStorage__clientId             = azurerm_user_assigned_identity.api.client_id
    AzureWebJobsStorage__credential           = "managedidentity"
    HAPSMAPS_DATABASE_AUTH                    = "entra"
    HAPSMAPS_DATABASE_URL                     = "host=${var.database_host} port=5432 dbname=hapsmaps_${var.environment} user=${azurerm_user_assigned_identity.api.name} sslmode=require"
  }

  depends_on = [
    azurerm_role_assignment.storage,
    azurerm_role_assignment.telemetry,
  ]
}
