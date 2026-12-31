/** A stand-in for the OpenAI API, so browser tests cost nothing and give the same answer every time. */
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

export function reply(names) {
  const why = 'Stand-in reply.';
  const domain = (name) => ({ name, why });
  const finding = (point) => ({ point, evidence: [{ entity: 'Nobody Real', attribute: 'Invented' }] });
  return {
    best: { name: `Stub best for ${names.length}`, why, evidence: [{ entity: names[0], attribute: 'general knowledge' }, { entity: 'Nobody Real', attribute: 'Invented' }] },
    runnersUp: [domain('Second'), domain('Third')],
    worst: { name: 'Worst', why: `${names.at(-1)} would rather not.` },
    strengths: [finding('Strength one'), finding('Strength two')],
    weaknesses: [finding('Weakness one'), finding('Weakness two')],
    improvements: ['First', 'Second'],
    missing: domain('A spare'),
    roles: names.map((entity) => ({ entity, role: 'Helps' })),
  };
}

function resume(input) {
  const none = { isResume: false, name: '', attributes: [], jobs: [] };
  // Proves the text really was read from the file, with contact details taken out first.
  if (!input.includes('Northwind Logistics') || input.includes('@example.com')) return none;
  return {
    isResume: true,
    name: 'Jordan Okafor',
    attributes: [
      { name: 'Current role', type: 'text', value: 'Integration Engineer', unit: '', quote: 'Integration Engineer' },
      { name: 'Top skills', type: 'text', value: 'SQL, Python', unit: '', quote: 'Skills: SQL, Python' },
    ],
    jobs: [{ title: 'Integration Engineer', start: '2021-03', end: null }],
  };
}

const server = createServer((request, response) => {
  let body = '';
  request.on('data', (chunk) => (body += chunk));
  request.on('end', () => {
    if (request.method !== 'POST') return response.end('ok');
    const { input, text } = JSON.parse(body);
    const value = text.format.name === 'resume' ? resume(input) : reply(JSON.parse(input.slice(input.indexOf('[')).split('\n')[0]).map((m) => m.name));
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        id: 'resp_stub',
        object: 'response',
        model: 'stub-model',
        status: 'completed',
        output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(value), annotations: [] }] }],
        usage: { input_tokens: 1000, output_tokens: 1000 },
      }),
    );
  });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(3199);
