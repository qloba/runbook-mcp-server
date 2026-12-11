import getWorkspacesQuery from '../queries/getWorkspaces';
import createBookQuery from '../queries/createBook';
import updateBookQuery from '../queries/updateBook';
import createFolderQuery from '../queries/createFolder';
import orderArticlesQuery from '../queries/orderArticles';
import moveArticleQuery from '../queries/moveArticle';
import getBookPropertiesQuery from '../queries/getBookProperties';
import {
  callTool,
  connect,
  Connected,
  defaultState,
  Era,
  ERAS,
  mockRunbook,
  parseText,
  respondToGraphql,
  RunbookMock,
  variablesOf
} from './helpers';

jest.mock('@runbook-docs/client', () => ({
  __esModule: true,
  ...jest.requireActual('@runbook-docs/client'),
  default: jest.fn()
}));

const book = {
  uid: 'bk_1',
  name: '経費精算',
  pathname: 'expense',
  description: null,
  bookType: 'workflow',
  finishMessage: null,
  showConfirmation: false,
  hideFolders: false,
  isHidden: false,
  rootFolder: { uid: 'fo_root' },
  initialArticle: { uid: 'ar_init', name: '始めましょう' },
  workspace: { uid: 'ws_1', name: '総務' }
};

const validationErrors = [{ attribute: 'pathname', message: 'is taken' }];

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

  describe('list-workspaces', () => {
    it('passes manageable through and returns the workspaces', async () => {
      const nodes = [
        { uid: 'ws_1', name: '総務', description: null, canManage: true }
      ];
      respondToGraphql(runbook, {
        [getWorkspacesQuery]: { organization: { workspaces: { nodes } } }
      });

      const result = await callTool(conn.client, 'runbook-list-workspaces', {
        manageable: true
      });

      expect(variablesOf(runbook, getWorkspacesQuery)).toEqual([
        { manageable: true }
      ]);
      expect(parseText(result)).toEqual(nodes);
    });
  });

  describe('create-book', () => {
    it('creates the book and returns it with its URLs', async () => {
      respondToGraphql(runbook, {
        [createBookQuery]: {
          createBook: { book, success: true, errors: [] }
        }
      });

      const result = await callTool(conn.client, 'runbook-create-book', {
        workspaceUid: 'ws_1',
        name: '経費精算',
        bookType: 'workflow',
        pathname: 'expense',
        finishMessage: '申請しました'
      });

      expect(variablesOf(runbook, createBookQuery)).toEqual([
        {
          workspaceUid: 'ws_1',
          name: '経費精算',
          bookType: 'workflow',
          pathname: 'expense',
          description: undefined,
          finishMessage: '申請しました'
        }
      ]);
      expect(parseText(result)).toEqual({
        ...book,
        url: 'https://test.runbook.jp/books/bk_1',
        settingsUrl: 'https://test.runbook.jp/books/bk_1/settings'
      });
    });

    it('sends a blank pathname so that Runbook generates one', async () => {
      respondToGraphql(runbook, {
        [createBookQuery]: {
          createBook: { book, success: true, errors: [] }
        }
      });

      await callTool(conn.client, 'runbook-create-book', {
        workspaceUid: 'ws_1',
        name: '経費精算',
        bookType: 'workflow'
      });

      expect(variablesOf(runbook, createBookQuery)[0].pathname).toBe('');
    });

    it('returns validation errors as an error', async () => {
      respondToGraphql(runbook, {
        [createBookQuery]: {
          createBook: { book: null, success: false, errors: validationErrors }
        }
      });

      const result = await callTool(conn.client, 'runbook-create-book', {
        workspaceUid: 'ws_1',
        name: '経費精算',
        bookType: 'workflow',
        pathname: 'expense'
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe(
        `Error: ${JSON.stringify(validationErrors)}`
      );
    });

    it('asks for confirmation and mentions permissions in its description', async () => {
      const { tools } = await conn.client.listTools();
      const tool = tools.find((t) => t.name === 'runbook-create-book');

      expect(tool?.description).toContain('get their confirmation');
      expect(tool?.description).toContain('`runbook-list-workspaces`');
      expect(tool?.description).toContain('lack of permission');
    });
  });

  describe('update-book', () => {
    it('sends bookUid as uid and only the given settings', async () => {
      respondToGraphql(runbook, {
        [updateBookQuery]: {
          updateBook: {
            book: { ...book, showConfirmation: true },
            success: true,
            errors: []
          }
        }
      });

      const result = await callTool(conn.client, 'runbook-update-book', {
        bookUid: 'bk_1',
        showConfirmation: true
      });

      expect(variablesOf(runbook, updateBookQuery)).toEqual([
        { uid: 'bk_1', showConfirmation: true }
      ]);
      expect(parseText(result).showConfirmation).toBe(true);
    });

    it('returns validation errors as an error', async () => {
      respondToGraphql(runbook, {
        [updateBookQuery]: {
          updateBook: { book: null, success: false, errors: validationErrors }
        }
      });

      const result = await callTool(conn.client, 'runbook-update-book', {
        bookUid: 'bk_1',
        pathname: 'taken'
      });

      expect(result.isError).toBe(true);
    });
  });

  describe('update-book arguments', () => {
    it('drops undeclared keys before calling the mutation', async () => {
      respondToGraphql(runbook, {
        [updateBookQuery]: {
          updateBook: { book, success: true, errors: [] }
        }
      });

      await callTool(conn.client, 'runbook-update-book', {
        bookUid: 'bk_1',
        name: '経費精算',
        bookType: 'document'
      });

      expect(variablesOf(runbook, updateBookQuery)).toEqual([
        { uid: 'bk_1', name: '経費精算' }
      ]);
    });

    it('sends null to remove the description and the finish message', async () => {
      respondToGraphql(runbook, {
        [updateBookQuery]: {
          updateBook: { book, success: true, errors: [] }
        }
      });

      await callTool(conn.client, 'runbook-update-book', {
        bookUid: 'bk_1',
        description: null,
        finishMessage: null
      });

      expect(variablesOf(runbook, updateBookQuery)).toEqual([
        { uid: 'bk_1', description: null, finishMessage: null }
      ]);
    });

    it('declares in its schema which settings accept null', async () => {
      const { tools } = await conn.client.listTools();
      const tool = tools.find((t) => t.name === 'runbook-update-book');
      const properties = tool?.inputSchema.properties as Record<string, any>;

      // anyOf rather than a type array, which some clients reject
      const nullable = { anyOf: [{ type: 'string' }, { type: 'null' }] };
      expect(properties.description).toMatchObject(nullable);
      expect(properties.finishMessage).toMatchObject(nullable);
      for (const property of Object.values(properties)) {
        expect(Array.isArray(property.type)).toBe(false);
      }
      expect(properties.name.type).toBe('string');
    });
  });

  describe('create-folder', () => {
    it('creates the folder and returns it', async () => {
      const folder = { uid: 'fo_1', name: '承認', executionOrder: 'in_order' };
      respondToGraphql(runbook, {
        [createFolderQuery]: {
          createFolder: { folder, success: true, errors: [] }
        }
      });

      const result = await callTool(conn.client, 'runbook-create-folder', {
        bookUid: 'bk_1',
        name: '承認'
      });

      expect(variablesOf(runbook, createFolderQuery)).toEqual([
        { bookUid: 'bk_1', name: '承認' }
      ]);
      expect(parseText(result)).toEqual(folder);
    });
  });

  describe('order-articles', () => {
    it('moves the source before the target', async () => {
      respondToGraphql(runbook, {
        [orderArticlesQuery]: { orderArticles: { success: true, errors: [] } }
      });

      const result = await callTool(conn.client, 'runbook-order-articles', {
        folderUid: 'fo_root',
        sourceUid: 'ar_3',
        moveBefore: 'ar_2'
      });

      expect(variablesOf(runbook, orderArticlesQuery)).toEqual([
        { folderUid: 'fo_root', sourceUid: 'ar_3', moveBefore: 'ar_2' }
      ]);
      expect(Object.keys(variablesOf(runbook, orderArticlesQuery)[0])).toEqual([
        'folderUid',
        'sourceUid',
        'moveBefore'
      ]);
      expect(parseText(result)).toEqual({ success: true });
    });

    it('reports a failure as an error', async () => {
      respondToGraphql(runbook, {
        [orderArticlesQuery]: {
          orderArticles: { success: false, errors: validationErrors }
        }
      });

      const result = await callTool(conn.client, 'runbook-order-articles', {
        folderUid: 'fo_root',
        sourceUid: 'ar_3'
      });

      expect(result.isError).toBe(true);
    });
  });

  describe('move-article', () => {
    it('sends articleUid as uid', async () => {
      respondToGraphql(runbook, {
        [moveArticleQuery]: { moveArticle: { success: true, errors: [] } }
      });

      const result = await callTool(conn.client, 'runbook-move-article', {
        articleUid: 'ar_3',
        bookUid: 'bk_1',
        folderUid: 'fo_1'
      });

      expect(variablesOf(runbook, moveArticleQuery)).toEqual([
        { uid: 'ar_3', bookUid: 'bk_1', folderUid: 'fo_1' }
      ]);
      expect(parseText(result)).toEqual({ success: true });
    });
  });

  describe('list-workflow-properties', () => {
    const prop = (propId: string, propName: string, articleUid: string) => ({
      article: { uid: articleUid, name: articleUid },
      propId,
      propName,
      propType: 'text',
      required: false,
      readOnly: false,
      defaultSource: null,
      defaultValue: null,
      options: null
    });

    it('returns every field and the names used more than once', async () => {
      const properties = [
        prop('1:a', '申請者', 'ar_1'),
        prop('1:b', '金額', 'ar_1'),
        prop('2:c', '申請者', 'ar_2')
      ];
      respondToGraphql(runbook, {
        [getBookPropertiesQuery]: {
          node: {
            uid: 'bk_1',
            name: '経費精算',
            bookType: 'workflow',
            properties
          }
        }
      });

      const result = await callTool(
        conn.client,
        'runbook-list-workflow-properties',
        { bookUid: 'bk_1' }
      );

      expect(parseText(result)).toEqual({
        properties,
        duplicatedNames: ['申請者']
      });
    });

    it('rejects a document book', async () => {
      respondToGraphql(runbook, {
        [getBookPropertiesQuery]: {
          node: {
            uid: 'bk_1',
            name: 'Manual',
            bookType: 'document',
            properties: []
          }
        }
      });

      const result = await callTool(
        conn.client,
        'runbook-list-workflow-properties',
        { bookUid: 'bk_1' }
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/not a workflow book/);
    });

    it('reports a missing book', async () => {
      respondToGraphql(runbook, { [getBookPropertiesQuery]: { node: null } });

      const result = await callTool(
        conn.client,
        'runbook-list-workflow-properties',
        { bookUid: 'bk_none' }
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe('Error: Book not found: bk_none');
    });
  });
});
