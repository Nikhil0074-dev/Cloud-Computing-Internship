'use strict';
// Tiny dependency-free load test.
// Usage: node scripts/loadtest.js <url> [concurrency=20] [totalRequests=2000]
const url = process.argv[2] || 'http://localhost:8081/api/tasks';
const concurrency = Number(process.argv[3]) || 20;
const total = Number(process.argv[4]) || 2000;

const latencies = [];
const statuses = {};
let sent = 0;

async function worker() {
  while (sent < total) {
    sent += 1;
    const t0 = performance.now();
    try {
      const res = await fetch(url);
      await res.arrayBuffer();
      statuses[res.status] = (statuses[res.status] || 0) + 1;
    } catch {
      statuses.error = (statuses.error || 0) + 1;
    }
    latencies.push(performance.now() - t0);
  }
}

(async () => {
  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, worker));
  const seconds = (performance.now() - start) / 1000;
  latencies.sort((a, b) => a - b);
  const pct = (p) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))].toFixed(1);
  console.log(`URL: ${url}`);
  console.log(`Requests: ${total}  Concurrency: ${concurrency}  Duration: ${seconds.toFixed(2)}s`);
  console.log(`Throughput: ${(total / seconds).toFixed(0)} req/s`);
  console.log(`Latency ms  p50=${pct(50)}  p95=${pct(95)}  p99=${pct(99)}  max=${latencies[latencies.length - 1].toFixed(1)}`);
  console.log('Status codes:', JSON.stringify(statuses));
})();
