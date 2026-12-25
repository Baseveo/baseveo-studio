import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { testClient } from '../test-support/client';
import { fakeFetch } from '../test-support/fakeFetch';
import { FunctionsPage } from './FunctionsPage';

const admin = '/functions/v1/admin';
const code = 'export default () => new Response("one")';
const hello = {
  name: 'hello',
  active_version: 2,
  enabled: true,
  settings: { access: 'user', schedules: [{ cron: '0 8 * * *', timezone: 'Europe/Paris' }] },
  updated_at: '2026-12-05T10:00:00Z',
};
const version = (number: number) => ({
  version: number,
  digest: '0123456789abcdef',
  size: 2048,
  settings: { access: 'user' },
  created_at: '2026-12-05T10:00:00Z',
});
const record = {
  id: 'e1',
  function: 'hello',
  trigger: 'request',
  status: 'failed',
  version: 2,
  error: 'function_error',
  response_status: null,
  user_id: 'u1',
  request_id: 'r1',
  cold: true,
  waited_ms: 1,
  duration_ms: 12.4,
  cpu_ms: 3,
  memory_bytes: 2 ** 25,
  created_at: '2026-12-05T10:00:00Z',
};

function Host({ client }: { readonly client: ReturnType<typeof testClient> }) {
  const [name, setName] = useState<string | null>('hello');
  return <FunctionsPage client={client.functions} selectedName={name} onSelect={setName} />;
}

async function show(routes: Parameters<typeof fakeFetch>[0] = {}) {
  const fake = fakeFetch({
    [`GET ${admin}/functions`]: { body: { functions: [hello] } },
    [`GET ${admin}/functions/hello/versions`]: { body: { versions: [version(2), version(1)] } },
    [`GET ${admin}/functions/hello/versions/2/source`]: {
      body: { settings: { access: 'user' }, sources: { 'hello/index.ts': code }, assets: {} },
    },
    [`GET ${admin}/functions/hello/secrets`]: { body: { secrets: [] } },
    ...routes,
  });
  render(<Host client={testClient(fake.fetch)} />);
  await screen.findByRole('button', { name: /^hello/ });
  return fake;
}

const click = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const type = (label: string | RegExp, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

describe('FunctionsPage', () => {
  it('shows the state, access and schedules of a function', async () => {
    await show();

    expect(screen.getByText('version 2')).toBeDefined();
    expect(screen.getByText(/signed-in users can call it/)).toBeDefined();
    expect(screen.getByText('0 8 * * *')).toBeDefined();
  });

  it('says how to turn functions on when the project runs none', async () => {
    const fake = fakeFetch({
      [`GET ${admin}/functions`]: {
        status: 404,
        body: { error: 'service_disabled', message: 'x' },
      },
    });
    render(<Host client={testClient(fake.fetch)} />);

    expect(await screen.findByText('This project does not run edge functions.')).toBeDefined();
  });

  it('invites to write a first function', async () => {
    const fake = fakeFetch({ [`GET ${admin}/functions`]: { body: { functions: [] } } });
    render(
      <FunctionsPage
        client={testClient(fake.fetch).functions}
        selectedName={null}
        onSelect={() => undefined}
      />,
    );

    expect(await screen.findByText(/No function yet/)).toBeDefined();
  });

  it('shows an error of the list', async () => {
    const fake = fakeFetch({
      [`GET ${admin}/functions`]: {
        status: 503,
        body: { error: 'functions_unavailable', message: 'try later' },
      },
    });
    render(<Host client={testClient(fake.fetch)} />);

    expect((await screen.findByRole('alert')).textContent).toBe('try later');
  });

  it('disables and deletes only after a confirmation', async () => {
    const fake = await show({
      [`POST ${admin}/functions/hello/disable`]: { status: 204 },
      [`DELETE ${admin}/functions/hello`]: { status: 204 },
    });

    click('Disable');
    click('Keep');
    click('Disable');
    expect(fake.calls.some((call) => call.method === 'POST')).toBe(false);
    click('Confirm: refuse its calls');
    await waitFor(() => {
      expect(fake.calls.some((call) => call.url.pathname.endsWith('/disable'))).toBe(true);
    });
    click('Delete');
    expect(fake.calls.some((call) => call.method === 'DELETE')).toBe(false);
    click(/Confirm: delete/);

    expect(await screen.findByText('Choose a function.')).toBeDefined();
  });
});

describe('the code', () => {
  it('is deployed over the version that was read, after a confirmation', async () => {
    const fake = await show({
      [`PUT ${admin}/functions/hello`]: { body: { name: 'hello', active_version: 3 } },
    });
    await screen.findByLabelText('hello/index.ts');

    type('hello/index.ts', 'export default () => new Response("two")');
    type(/Settings/, '{ "access": "public" }');
    click('Deploy');
    expect(screen.getByText(/Anyone will be able to call/)).toBeDefined();
    expect(fake.calls.some((call) => call.method === 'PUT')).toBe(false);
    click('Confirm: replace version 2');

    await waitFor(() => {
      expect(fake.calls.find((call) => call.method === 'PUT')).toMatchObject({
        headers: { 'If-Match': '"2"' },
        body: {
          settings: { access: 'public' },
          typescript: true,
          bundle: 'export default () => new Response("two")',
        },
      });
    });
  });

  it.each([
    ['version_conflict', 409, /Someone else deployed/],
    ['invalid_request', 400, /does not start: boom/],
  ])('stays on the screen after %s', async (error, status, expected) => {
    await show({
      [`PUT ${admin}/functions/hello`]: {
        status,
        body: { error, message: 'does not start: boom' },
      },
    });
    await screen.findByLabelText('hello/index.ts');

    type('hello/index.ts', 'mine');
    click('Deploy');
    click(/^Confirm/);

    expect((await screen.findByRole('alert')).textContent).toMatch(expected);
    expect(screen.getByLabelText<HTMLTextAreaElement>('hello/index.ts').value).toBe('mine');
    expect(screen.getByText('version 2')).toBeDefined();
  });

  it('is not deployed with an import or wrong settings', async () => {
    await show();
    await screen.findByLabelText('hello/index.ts');

    type('hello/index.ts', "import { z } from 'npm:zod'");
    expect(screen.getByRole('button', { name: 'Deploy' })).toHaveProperty('disabled', true);
    type('hello/index.ts', 'export default 1');
    type(/Settings/, '[]');

    expect(screen.getByRole('button', { name: 'Deploy' })).toHaveProperty('disabled', true);
  });

  it('is only shown, as text, when the CLI bundled it', async () => {
    const html = "import a from './a.ts' // <img src=x onerror=alert(1)>";
    await show({
      [`GET ${admin}/functions/hello/versions/2/source`]: {
        body: {
          settings: { access: 'user' },
          sources: { 'hello/index.ts': html, 'hello/a.ts': 'a' },
        },
      },
    });

    expect((await screen.findByText(html)).tagName).toBe('PRE');
    expect(document.querySelector('img')).toBeNull();
    fireEvent.change(screen.getByLabelText('File'), { target: { value: 'hello/a.ts' } });
    expect(screen.getByLabelText('hello/a.ts').textContent).toBe('a');
  });

  it('creates a function only if the name is free', async () => {
    const fake = await show({
      [`PUT ${admin}/functions/send-email`]: { body: { active_version: 1 } },
    });

    click('New function');
    type('Name', 'Send');
    expect(screen.queryByRole('button', { name: 'Deploy' })).toBeNull();
    type('Name', 'send-email');
    click('Deploy');
    click('Confirm: deploy');

    await waitFor(() => {
      expect(fake.calls.find((call) => call.method === 'PUT')?.headers).toMatchObject({
        'If-None-Match': '*',
      });
    });
  });
});

describe('the versions', () => {
  it('go back to an earlier one after a confirmation', async () => {
    const fake = await show({ [`POST ${admin}/functions/hello/activate`]: { body: {} } });
    click('Versions');
    await screen.findByText('active');

    click('Make active');
    expect(fake.calls.some((call) => call.method === 'POST')).toBe(false);
    click('Confirm: replace version 2');

    await waitFor(() => {
      expect(fake.calls.find((call) => call.method === 'POST')).toMatchObject({
        body: { version: 1 },
        headers: { 'If-Match': '"2"' },
      });
    });
  });

  it('keep the active one on the screen when the change fails', async () => {
    await show({
      [`POST ${admin}/functions/hello/activate`]: {
        status: 409,
        body: { error: 'version_conflict', message: 'x' },
      },
    });
    click('Versions');
    await screen.findByText('active');

    click('Make active');
    click(/^Confirm/);

    expect((await screen.findByRole('alert')).textContent).toMatch(/nothing was done/);
    expect(screen.getByText('version 2')).toBeDefined();
  });
});

describe('the secrets', () => {
  it('are written and never kept', async () => {
    const saved = { name: 'TOKEN', fingerprint: 'f1', updated_at: '2026-12-05T10:00:00Z' };
    const fake = await show({
      [`PATCH ${admin}/functions/hello/secrets`]: [
        { body: { secrets: [saved] } },
        { body: { secrets: [] } },
      ],
    });
    click('Secrets');
    await screen.findByText('This function has no secret.');

    type('Name', 'TOKEN');
    type('Value', 'line 1\nline 2');
    click('Save the secret');

    expect(screen.getByLabelText<HTMLTextAreaElement>('Value').value).toBe('');
    expect(await screen.findByText('f1')).toBeDefined();
    expect(document.body.textContent).not.toContain('line 1');
    const patches = () => fake.calls.filter((call) => call.method === 'PATCH');
    expect(patches()[0]?.body).toEqual({ secrets: { TOKEN: 'line 1\nline 2' } });

    click('Remove');
    expect(patches()).toHaveLength(1);
    click('Confirm removal');
    await screen.findByText('This function has no secret.');
    expect(patches()[1]?.body).toEqual({ secrets: { TOKEN: null } });
  });
});

describe('the logs', () => {
  it('show the output of a call as text, with the request to look for', async () => {
    const output = '<script>alert(1)</script>';
    const fake = await show({
      [`GET ${admin}/executions`]: { body: { executions: [record] } },
      [`GET ${admin}/executions/e1`]: { body: { ...record, output } },
    });
    click('Logs');
    await screen.findByText('failed (function_error)');

    type('Status', 'failed');
    await waitFor(() => {
      expect(fake.calls.at(-1)?.url.searchParams.get('status')).toBe('failed');
    });
    click('Output');

    const call = within(await screen.findByRole('figure', { name: 'Call e1' }));
    expect(call.getByText(output)).toBeDefined();
    expect(call.getByText(/request r1 · user u1 · cold start/)).toBeDefined();
    expect(document.querySelector('script')).toBeNull();
  });
});

it('finds the calls made while the logs are open', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await show({
      [`GET ${admin}/executions`]: [
        { body: { executions: [] } },
        { body: { executions: [record] } },
      ],
    });
    click('Logs');
    await screen.findByText('No recorded call.');

    await vi.advanceTimersByTimeAsync(3000);

    expect(await screen.findByText('failed (function_error)')).toBeDefined();
  } finally {
    vi.useRealTimers();
  }
});

describe('a try', () => {
  it('shows the answer as text, with its status', async () => {
    const fake = await show({
      'POST /functions/v1/hello/a': { status: 422, body: { error: 'no_title' } },
    });
    click('Try');

    type('Path and query', '/a?b=1');
    type('Body', '{"c":1}');
    click('Call');

    const answer = within(await screen.findByRole('figure', { name: 'Answer' }));
    expect(answer.getByText('{"error":"no_title"}')).toBeDefined();
    expect(answer.getByText(/HTTP 422/)).toBeDefined();
    expect(fake.calls.at(-1)).toMatchObject({ headers: { 'Content-Type': 'application/json' } });
    expect(fake.calls.at(-1)?.url.search).toBe('?b=1');
  });

  it.each(['/../admin/functions/hello', '/../hello-2', '/%2e%2e/admin'])(
    'refuses the path %s, which leaves the function',
    async (path) => {
      const fake = await show();
      click('Try');
      const before = fake.calls.length;

      type('Path and query', path);
      click('Call');

      expect((await screen.findByRole('alert')).textContent).toMatch(/leaves the function/);
      expect(fake.calls.slice(before).some((call) => call.method === 'POST')).toBe(false);
    },
  );
});
