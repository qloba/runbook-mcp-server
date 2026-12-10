import {
  McpServer,
  ResourceNotFoundError,
  ResourceTemplate
} from '@modelcontextprotocol/server';
import Runbook from '@runbook-docs/client';
import { GetBooksQuery } from '@runbook-docs/client/dist/queries/types';
import { GetArticleQuery, GetBookQuery } from '../types';
import getArticleQuery from '../queries/getArticle';
import getBookQuery from '../queries/getBook';
import { McpState } from '../state';

const RESOURCE_PREFIX = 'runbook://';
const MIME_TYPE = 'application/json';

function variable(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

/** Register the runbook://books/* and runbook://articles/* resources. */
export function registerResources(mcp: McpServer, state: McpState) {
  const runbook = new Runbook({
    baseUrl: state.baseUrl,
    apiToken: state.accessToken
  });

  // Books are listed in resources/list; articles are only reachable through
  // their template.
  mcp.registerResource(
    'Book',
    new ResourceTemplate(`${RESOURCE_PREFIX}books/{bookUid}`, {
      list: async () => {
        const data: GetBooksQuery = await runbook.query('getBooks', {
          first: 100
        });
        return {
          resources: data.organization.books.nodes.map((book) => ({
            uri: `${RESOURCE_PREFIX}books/${book.uid}`,
            name: book.name,
            description: book.description || `Book: ${book.name}`,
            mimeType: MIME_TYPE
          }))
        };
      }
    }),
    { description: 'Retrieve a book by its UID', mimeType: MIME_TYPE },
    async (uri, variables) => {
      const bookUid = variable(variables.bookUid);
      const data: GetBookQuery = await runbook.graphql<
        any,
        GetBookQuery,
        { bookUid: string }
      >({
        query: getBookQuery,
        variables: { bookUid }
      });

      const book = data.node;
      if (!book) {
        throw new ResourceNotFoundError(uri.href, `Book not found: ${bookUid}`);
      }

      return json(uri.href, {
        application: 'Runbook',
        type: 'Book',
        ...book,
        url: `${state.baseUrl}/books/${bookUid}`
      });
    }
  );

  mcp.registerResource(
    'Article',
    new ResourceTemplate(`${RESOURCE_PREFIX}articles/{articleUid}`, {
      list: undefined
    }),
    { description: 'Retrieve an article by its UID', mimeType: MIME_TYPE },
    async (uri, variables) => {
      const articleUid = variable(variables.articleUid);
      const data: GetArticleQuery = await runbook.graphql<
        any,
        GetArticleQuery,
        { articleUid: string }
      >({
        query: getArticleQuery,
        variables: { articleUid }
      });

      return json(uri.href, {
        application: 'Runbook',
        type: 'Article',
        ...data.node,
        url: `${state.baseUrl}/articles/${articleUid}`
      });
    }
  );
}

function json(uri: string, value: unknown) {
  return {
    contents: [
      { uri, text: JSON.stringify(value, null, 2), mimeType: MIME_TYPE }
    ]
  };
}
