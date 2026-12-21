variable "location" {
  type    = string
  default = "newzealandnorth"
}

variable "resource_group_name" {
  type    = string
  default = "rg-hapsmaps"
}

variable "server_name" {
  type    = string
  default = "psql-hapsmaps"
}

variable "ci_principal_name" {
  type    = string
  default = "github-hapsmaps"
}

variable "admin_object_id" {
  type = string
}

variable "admin_principal_name" {
  type = string
}
