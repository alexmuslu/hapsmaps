output "worker" {
  value = cloudflare_worker.site.name
}

output "url" {
  value = "https://${cloudflare_workers_custom_domain.site.hostname}"
}
