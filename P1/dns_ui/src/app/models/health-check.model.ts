export interface TCPHealthCheck {
  name: string;
  ip: string;
  timeout: number;
  retries: number;
  interval: number;
  port: number;
}

export interface HTTPHealthCheck extends TCPHealthCheck {
  url: string;
  status: number;
  auth: boolean;
  user: string;
  pass: string;
}

export interface HealthCheckResult {
  country: string;
  up: boolean;
  rtt_ms: number;
}

export interface HealthCheckResponse {
  name: string;
  ip: string;
  up: boolean;
  results: HealthCheckResult[];
}
