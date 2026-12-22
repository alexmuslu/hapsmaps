variable "environment" {
  type = string

  validation {
    condition     = contains(["dev", "prod"], var.environment)
    error_message = "environment must be dev or prod"
  }
}

variable "location" {
  type    = string
  default = "newzealandnorth"
}

variable "resource_group_name" {
  type    = string
  default = "rg-hapsmaps"
}

variable "database_host" {
  type    = string
  default = "psql-hapsmaps.postgres.database.azure.com"
}

variable "maximum_instance_count" {
  type    = number
  default = 3
}

variable "daily_log_quota_gb" {
  type    = number
  default = 0.07
}
