terraform {
  required_version = "~> 1.17.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.16"
    }
  }

  backend "azurerm" {
    resource_group_name  = "rg-hapsmaps-tfstate"
    storage_account_name = "sthapsmapstfstate"
    container_name       = "tfstate"
    key                  = "database.tfstate"
    use_azuread_auth     = true
    use_oidc             = true
  }
}

provider "azurerm" {
  features {}
  resource_provider_registrations = "none"
}
