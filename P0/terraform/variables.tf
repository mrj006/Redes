variable "region" {
  description = "The AWS region to deploy resources in"
  type        = string
  default     = "us-east-1"
}

variable "az" {
  type = string
  default = "us-east-1a"
}
