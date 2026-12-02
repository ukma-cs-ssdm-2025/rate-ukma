# State lives in Hetzner Object Storage, in the same bucket as the VM's state, under its own key.
# CI fills AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY from TF_STATE_ACCESS_KEY and TF_STATE_SECRET_KEY.
# State is encrypted with SSE-C, and CI fills AWS_SSE_CUSTOMER_KEY from TF_STATE_SSE_CUSTOMER_KEY.
# Every plan and apply needs the same key: losing it makes the state unreadable.
terraform {
  backend "s3" {
    bucket = "rate-ukma-parser-tfstate"
    key    = "grafana/terraform.tfstate"
    region = "hel1"

    endpoints = {
      s3 = "https://hel1.your-objectstorage.com"
    }

    use_lockfile = true
    encrypt      = true

    # Not AWS: skip the AWS-only account, region and checksum checks.
    skip_credentials_validation = true
    skip_region_validation      = true
    skip_requesting_account_id  = true
    skip_metadata_api_check     = true
    skip_s3_checksum            = true
  }
}
