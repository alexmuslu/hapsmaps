output "function_app_name" {
  value = azurerm_function_app_flex_consumption.api.name
}

output "hostname" {
  value = azurerm_function_app_flex_consumption.api.default_hostname
}

output "identity_name" {
  value = azurerm_user_assigned_identity.api.name
}

output "identity_principal_id" {
  value = azurerm_user_assigned_identity.api.principal_id
}
