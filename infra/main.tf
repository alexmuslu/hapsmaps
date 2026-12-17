locals {
  sites = {
    dev = {
      worker   = "hapsmaps-dev"
      hostname = "dev.haps.co.nz"
    }
    prod = {
      worker   = "hapsmaps"
      hostname = "haps.co.nz"
    }
  }
  site = local.sites[var.environment]
}

resource "cloudflare_worker" "site" {
  account_id = var.account_id
  name       = local.site.worker

  subdomain = {
    enabled          = false
    previews_enabled = false
  }

  lifecycle {
    ignore_changes = [tags]
  }
}

resource "cloudflare_workers_custom_domain" "site" {
  account_id = var.account_id
  zone_id    = var.zone_id
  hostname   = local.site.hostname
  service    = cloudflare_worker.site.name
}
