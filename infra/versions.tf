terraform {
  required_version = "~> 1.17.0"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30"
    }
  }

  backend "azurerm" {
    resource_group_name  = "rg-hapsmaps-tfstate"
    storage_account_name = "sthapsmapstfstate"
    container_name       = "tfstate"
    use_azuread_auth     = true
    use_oidc             = true
  }
}

provider "cloudflare" {}
