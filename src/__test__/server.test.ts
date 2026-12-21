import { ProtocolErrorCode } from '@modelcontextprotocol/client';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
import { RequestError } from '@runbook-docs/client';
import getArticleQuery from '../queries/getArticle';
import getBookQuery from '../queries/getBook';
import {
  callTool,
  connect,
  Connected,
  Era,
  ERAS,
  defaultState,
  mockRunbook,
  respondToGraphql,
  RunbookMock
} from './helpers';

jest.mock('@runbook-docs/client', () => ({
  __esModule: true,
  ...jest.requireActual('@runbook-docs/client'),
  default: jest.fn()
}));

describe.each(ERAS)('%s era', (era: Era) => {
  let runbook: RunbookMock;
  let conn: Connected;

  beforeEach(async () => {
    runbook = mockRunbook();
    conn = await connect(defaultState, era);
  });

  afterEach(async () => {
    await conn.close();
  });

  describe('initialize', () => {
    it('names the server after the prefix and mentions the tenant', async () => {
      await conn.close();
      conn = await connect({ ...defaultState, name: 'my-runbook' }, era);

      expect(conn.client.getServerVersion()?.name).toBe('MyRunbook');
      expect(conn.client.getInstructions()).toContain(
        'https://test.runbook.jp'
      );
      expect(conn.client.getInstructions()).toContain(
        'read the create-workflow skill'
      );
      expect(conn.client.getInstructions()).toContain(
        'call my-runbook-get-guide'
      );
    });

    it('negotiates the protocol revision of the era', async () => {
      expect(conn.client.getNegotiatedProtocolVersion()).toBe(
        era === 'modern' ? '2026-07-28' : '2025-11-25'
      );
      expect(conn.client.getProtocolEra()).toBe(era);
    });

    it('stamps server identity on results only in the modern era', async () => {
      const result: any = await conn.client.listTools();
      const serverInfo = result._meta?.['io.modelcontextprotocol/serverInfo'];

      if (era === 'modern') {
        expect(serverInfo).toEqual({ name: 'Runbook', version: '1.12.0' });
      } else {
        expect(serverInfo).toBeUndefined();
      }
    });
  });

  describe('tools/list', () => {
    it('prefixes every tool name with the server name', async () => {
      await conn.close();
      conn = await connect({ ...defaultState, name: 'other' }, era);

      const { tools } = await conn.client.listTools();

      expect(tools).toHaveLength(23);
      expect(tools.every((t) => t.name.startsWith('other-'))).toBe(true);
      // Cross references in descriptions follow the prefix too
      const search = tools.find((t) => t.name === 'other-search-articles');
      expect(search?.description).toContain('`other-get-article`');
    });

    it('points the article write tools to the workflow guide', async () => {
      const { tools } = await conn.client.listTools();

      for (const name of ['runbook-create-article', 'runbook-update-article']) {
        const tool = tools.find((t) => t.name === name);
        expect(tool?.description).toContain('create-workflow skill');
        expect(tool?.description).toContain('`runbook-get-guide`');
      }
    });

    it('declares the required arguments of create-article', async () => {
      const { tools } = await conn.client.listTools();
      const tool = tools.find((t) => t.name === 'runbook-create-article');

      expect(tool?.inputSchema.required).toEqual(['bookUid', 'name']);
    });

    it('marks only write tools as non read-only', async () => {
      const { tools } = await conn.client.listTools();
      const writable = tools
        .filter((t) => !t.annotations?.readOnlyHint)
        .map((t) => t.name)
        .sort();

      expect(writable).toEqual([
        'runbook-create-article',
        'runbook-create-book',
        'runbook-create-folder',
        'runbook-finish-process',
        'runbook-move-article',
        'runbook-order-articles',
        'runbook-reject-process',
        'runbook-run-process',
        'runbook-update-article',
        'runbook-update-book',
        'runbook-upload-run-state-file'
      ]);
    });
  });

  describe('tools/call errors', () => {
    it('rejects an unknown tool', async () => {
      await expect(
        callTool(conn.client, 'runbook-no-such-tool', {})
      ).rejects.toThrow(/Unknown tool: runbook-no-such-tool/);
    });

    it('returns RequestError attributes as JSON', async () => {
      runbook.graphql.mockRejectedValue(new RequestError('denied', 403));

      const result = await callTool(conn.client, 'runbook-get-article', {
        articleUid: 'ar_1'
      });

      expect(result.isError).toBe(true);
      expect(JSON.parse(result.content[0].text)).toEqual({
        base: [{ message: 'Forbidden.', error: 'forbidden' }]
      });
    });

    it('returns other errors as their message', async () => {
      runbook.query.mockRejectedValue(new Error('timeout'));

      const result = await callTool(conn.client, 'runbook-list-books', {});

      expect(result).toMatchObject({
        content: [{ type: 'text', text: 'timeout' }],
        isError: true
      });
    });
  });

  describe('tools/call argument validation', () => {
    it('names a missing required argument without calling the API', async () => {
      const result = await callTool(conn.client, 'runbook-get-folder', {});

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe(
        "Error: Invalid arguments for runbook-get-folder: data must have required property 'bookUid'"
      );
      expect(runbook.graphql).not.toHaveBeenCalled();
    });

    it('reports every problem at once', async () => {
      const result = await callTool(conn.client, 'runbook-get-process', {
        runStateUid: 1
      });

      expect(result.content[0].text).toContain(
        "must have required property 'bookUid'"
      );
      expect(result.content[0].text).toContain(
        'data/runStateUid must be string'
      );
    });

    it('names the allowed values of an enum', async () => {
      const result = await callTool(conn.client, 'runbook-list-articles', {
        bookUid: 'bk_1',
        orderBy: 'title'
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(
        'data/orderBy must be equal to one of the allowed values: updatedAt, createdAt, name, popularity'
      );
      expect(runbook.query).not.toHaveBeenCalled();
    });

    it('rejects null for a required argument', async () => {
      const result = await callTool(conn.client, 'runbook-get-folder', {
        bookUid: null
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('data/bookUid must be string');
    });

    it('passes null for an optional argument through to Runbook', async () => {
      runbook.query.mockResolvedValue({ searchResults: { nodes: [] } });

      const result = await callTool(conn.client, 'runbook-search-articles', {
        keywords: 'foo',
        scope: null,
        orderBy: null
      });

      expect(result.isError).toBeUndefined();
      expect(runbook.query).toHaveBeenCalledWith('search', {
        keywords: 'foo',
        scope: null,
        orderBy: null
      });
    });

    it('lets undeclared arguments through', async () => {
      runbook.query.mockResolvedValue({
        organization: { books: { nodes: [] } }
      });

      const result = await callTool(conn.client, 'runbook-list-books', {
        unknown: 1
      });

      expect(result.isError).toBeUndefined();
    });
  });

  describe('resources', () => {
    it('lists books as resources', async () => {
      runbook.query.mockResolvedValue({
        organization: {
          books: {
            nodes: [
              { uid: 'bk_1', name: 'Manual', description: 'How we work' },
              { uid: 'bk_2', name: 'Notes', description: null }
            ]
          }
        }
      });

      const { resources } = await conn.client.listResources();

      expect(runbook.query).toHaveBeenCalledWith('getBooks', { first: 100 });
      const books = resources.filter((r) => r.uri.startsWith('runbook://'));
      expect(books).toEqual([
        {
          uri: 'runbook://books/bk_1',
          name: 'Manual',
          description: 'How we work',
          mimeType: 'application/json'
        },
        {
          uri: 'runbook://books/bk_2',
          name: 'Notes',
          description: 'Book: Notes',
          mimeType: 'application/json'
        }
      ]);
    });

    it('lists the book, article and skill templates', async () => {
      const { resourceTemplates } = await conn.client.listResourceTemplates();

      expect(resourceTemplates.map((t) => t.uriTemplate)).toEqual([
        'runbook://books/{bookUid}',
        'runbook://articles/{articleUid}',
        'skill://{+path}'
      ]);
    });

    it('reads a book', async () => {
      respondToGraphql(runbook, {
        [getBookQuery]: { node: { uid: 'bk_1', name: 'Manual' } }
      });

      const { contents } = await conn.client.readResource({
        uri: 'runbook://books/bk_1'
      });

      expect(contents[0].uri).toBe('runbook://books/bk_1');
      expect(contents[0].mimeType).toBe('application/json');
      expect(JSON.parse((contents[0] as { text: string }).text)).toEqual({
        application: 'Runbook',
        type: 'Book',
        uid: 'bk_1',
        name: 'Manual',
        url: 'https://test.runbook.jp/books/bk_1'
      });
    });

    it('reads an article', async () => {
      respondToGraphql(runbook, {
        [getArticleQuery]: { node: { uid: 'ar_1', name: 'Intro' } }
      });

      const { contents } = await conn.client.readResource({
        uri: 'runbook://articles/ar_1'
      });

      expect(JSON.parse((contents[0] as { text: string }).text)).toEqual({
        application: 'Runbook',
        type: 'Article',
        uid: 'ar_1',
        name: 'Intro',
        url: 'https://test.runbook.jp/articles/ar_1'
      });
    });

    it('rejects an unknown URI as invalid params', async () => {
      await expect(
        conn.client.readResource({ uri: 'runbook://folders/fo_1' })
      ).rejects.toMatchObject({
        code: ProtocolErrorCode.InvalidParams,
        data: { uri: 'runbook://folders/fo_1' }
      });
    });

    // Per the 2026-07-28 spec, a missing resource is -32602 with the URI in
    // data, not the legacy -32002
    it('rejects a missing book as invalid params with the URI', async () => {
      respondToGraphql(runbook, { [getBookQuery]: { node: null } });

      await expect(
        conn.client.readResource({ uri: 'runbook://books/bk_none' })
      ).rejects.toMatchObject({
        code: ProtocolErrorCode.InvalidParams,
        message: expect.stringContaining('Book not found: bk_none'),
        data: { uri: 'runbook://books/bk_none' }
      });
    });

    it('rejects API failures when listing resources', async () => {
      runbook.query.mockRejectedValue(new Error('timeout'));

      await expect(conn.client.listResources()).rejects.toThrow(/timeout/);
    });
  });

  describe('skills', () => {
    const SKILL_URIS = [
      'skill://create-workflow/SKILL.md',
      'skill://run-workflow/SKILL.md',
      'skill://runbook/SKILL.md'
    ];

    it('declares the skills extension', async () => {
      expect(new SkillsClient(conn.client).supported).toBe(true);
    });

    it('lists the skills', async () => {
      const { skills, invalid } = await new SkillsClient(conn.client).list();

      expect(invalid).toEqual([]);
      expect(skills.map((s) => s.uri)).toEqual(SKILL_URIS);
      const createWorkflow = skills[0];
      expect(createWorkflow.frontmatter.name).toBe('create-workflow');
      expect(createWorkflow.frontmatter.description).toContain('workflow book');
      expect(
        (createWorkflow.resources as { uri: string }[]).map((r) => r.uri)
      ).toEqual([
        'skill://create-workflow/SKILL.md',
        'skill://create-workflow/references/input-fields.md'
      ]);
    });

    it('serves files that match their digests and frontmatter', async () => {
      const skillsClient = new SkillsClient(conn.client);
      const { skills } = await skillsClient.list();

      for (const skill of skills) {
        for (const { uri } of skill.resources as { uri: string }[]) {
          const file = await skillsClient.read(skill, uri);
          expect(file.verified).toBe(true);
        }
      }
    });

    it('lists the SKILL.md files as resources', async () => {
      runbook.query.mockResolvedValue({
        organization: { books: { nodes: [] } }
      });

      const { resources } = await conn.client.listResources();

      expect(resources.map((r) => r.uri)).toEqual(SKILL_URIS);
    });

    it('reads a skill with prefixed tool names', async () => {
      await conn.close();
      conn = await connect({ ...defaultState, name: 'other' }, era);

      const { contents } = await conn.client.readResource({
        uri: 'skill://create-workflow/SKILL.md'
      });

      const text = (contents[0] as { text: string }).text;
      expect(text).toMatch(/^---\nname: create-workflow\ndescription: "/);
      expect(text).toContain('`other-create-article`');
      expect(text).toContain('references/input-fields.md');
    });

    it('reads a supporting file', async () => {
      const { contents } = await conn.client.readResource({
        uri: 'skill://create-workflow/references/input-fields.md'
      });

      expect((contents[0] as { text: string }).text).toContain(
        ':::input select { uid="new1" required=true }'
      );
    });

    it('serves no prompts', async () => {
      expect(conn.client.getServerCapabilities()?.prompts).toBeUndefined();
    });
  });

  describe('get-guide', () => {
    it('returns the same text as the skill', async () => {
      const { contents } = await conn.client.readResource({
        uri: 'skill://run-workflow/SKILL.md'
      });

      const result = await callTool(conn.client, 'runbook-get-guide', {
        name: 'run-workflow'
      });

      expect(result.isError).toBeFalsy();
      expect(result.content[0].text).toBe(
        (contents[0] as { text: string }).text
      );
    });

    it('returns a supporting file', async () => {
      const result = await callTool(conn.client, 'runbook-get-guide', {
        name: 'create-workflow',
        file: 'references/input-fields.md'
      });

      expect(result.content[0].text).toMatch(/^# The `:::input` field/);
    });

    it('lists the files of a guide for an unknown file', async () => {
      const result = await callTool(conn.client, 'runbook-get-guide', {
        name: 'create-workflow',
        file: 'nope.md'
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(
        'SKILL.md, references/input-fields.md'
      );
    });

    it('lists the guides for an unknown name', async () => {
      const result = await callTool(conn.client, 'runbook-get-guide', {
        name: 'nope'
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(
        'runbook, run-workflow, create-workflow'
      );
    });
  });
});
