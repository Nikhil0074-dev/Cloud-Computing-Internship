'use strict';

// Minimal Prometheus-compatible metrics (no extra dependency).
const BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000];

class Metrics {
  constructor() {
    this.requests = new Map(); // "METHOD|route|status" -> count
    this.bucketCounts = BUCKETS_MS.map(() => 0);
    this.durationSum = 0;
    this.durationCount = 0;
  }

  observe(method, route, status, ms) {
    const key = `${method}|${route}|${status}`;
    this.requests.set(key, (this.requests.get(key) || 0) + 1);
    this.durationSum += ms;
    this.durationCount += 1;
    BUCKETS_MS.forEach((b, i) => {
      if (ms <= b) this.bucketCounts[i] += 1;
    });
  }

  render({ version, environment }) {
    const out = [];
    out.push('# HELP http_requests_total Total HTTP requests');
    out.push('# TYPE http_requests_total counter');
    for (const [key, count] of this.requests) {
      const [method, route, status] = key.split('|');
      out.push(`http_requests_total{method="${method}",route="${route}",status="${status}"} ${count}`);
    }
    out.push('# HELP http_request_duration_ms Request latency in milliseconds');
    out.push('# TYPE http_request_duration_ms histogram');
    BUCKETS_MS.forEach((b, i) => out.push(`http_request_duration_ms_bucket{le="${b}"} ${this.bucketCounts[i]}`));
    out.push(`http_request_duration_ms_bucket{le="+Inf"} ${this.durationCount}`);
    out.push(`http_request_duration_ms_sum ${this.durationSum.toFixed(2)}`);
    out.push(`http_request_duration_ms_count ${this.durationCount}`);
    out.push('# TYPE process_resident_memory_bytes gauge');
    out.push(`process_resident_memory_bytes ${process.memoryUsage().rss}`);
    out.push('# TYPE process_uptime_seconds gauge');
    out.push(`process_uptime_seconds ${Math.round(process.uptime())}`);
    out.push('# TYPE app_info gauge');
    out.push(`app_info{version="${version}",environment="${environment}"} 1`);
    return out.join('\n') + '\n';
  }
}

module.exports = { Metrics };
