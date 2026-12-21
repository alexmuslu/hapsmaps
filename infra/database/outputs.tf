output "host" {
  value = azurerm_postgresql_flexible_server.main.fqdn
}

output "databases" {
  value = sort([for database in azurerm_postgresql_flexible_server_database.main : database.name])
}
