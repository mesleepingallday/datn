// One step of the simulated Hải Vân scenario: the tree falls and SE1 stops.
const r = http.post('http://localhost:3107/ops/scenario/next', { headers: { 'content-type': 'application/json', 'x-ops-key': 'scratch-ops' }, body: '{}' });
if (!r.ok) throw new Error(`ops next: ${r.status}`);
