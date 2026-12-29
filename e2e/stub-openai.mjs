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
    worst: domain('Worst'),
    strengths: [finding('Strength one'), finding('Strength two')],
    weaknesses: [finding('Weakness one'), finding('Weakness two')],
    improvements: ['First', 'Second'],
    missing: domain('A spare'),
    roles: names.map((entity) => ({ entity, role: 'Helps' })),
  };
}

const server = createServer((request, response) => {
  let body = '';
  request.on('data', (chunk) => (body += chunk));
  request.on('end', () => {
    if (request.method !== 'POST') return response.end('ok');
    const { input } = JSON.parse(body);
    const names = JSON.parse(input.slice(input.indexOf('['))).map((m) => m.name);
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        id: 'resp_stub',
        object: 'response',
        model: 'stub-model',
        status: 'completed',
        output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(reply(names)), annotations: [] }] }],
        usage: { input_tokens: 1000, output_tokens: 1000 },
      }),
    );
  });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) server.listen(3199);
