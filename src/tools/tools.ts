import Runbook from '@runbook-docs/client';
import {
  GetArticlesQuery,
  GetBooksQuery,
  GetCategoriesQuery,
  searchQuery
} from '@runbook-docs/client/dist/queries/types';
import getArticleQuery from '../queries/getArticle';
import getArticleByPathQuery from '../queries/getArticleByPath';
import getBookByPathQuery from '../queries/getBookByPath';
import createArticleQuery from '../queries/createArticle';
import updateArticleQuery from '../queries/updateArticle';
import getRunStateQuery from '../queries/getRunState';
import getArticleWithPropertiesQuery from '../queries/getArticleWithProperties';
import runProcessQuery from '../queries/runProcess';
import getBookQuery from '../queries/getBook';
import getFolderQuery from '../queries/getFolder';
import updateRunStateQuery from '../queries/updateRunState';
import finishProcessQuery from '../queries/finishProcess';
import getAssignedRunStatesQuery from '../queries/getAssignedRunStates';
import getMyRunStatesQuery from '../queries/getMyRunStates';
import rejectRunStateQuery from '../queries/rejectRunState';
import getWorkspacesQuery from '../queries/getWorkspaces';
import createBookQuery from '../queries/createBook';
import updateBookQuery from '../queries/updateBook';
import createFolderQuery from '../queries/createFolder';
import orderArticlesQuery from '../queries/orderArticles';
import moveArticleQuery from '../queries/moveArticle';
import getBookPropertiesQuery from '../queries/getBookProperties';
import {
  Book,
  GetBookQuery,
  GetBookByPathQuery,
  GetArticleQuery,
  GetArticleByPathQuery,
  GetArticleWithPropertiesQuery,
  GetRunStateQuery,
  GetAssignedRunStatesQuery,
  GetMyRunStatesQuery,
  RejectRunStateMutation,
  RejectRunStateMutationVariables,
  GetFolderQuery,
  UpdateRunStateMutation,
  UpdateRunStateMutationVariables,
  ArticleWithProperties,
  RunProcessMutation,
  RunProcessMutationVariables,
  FinishProcessMutation,
  FinishProcessMutationVariables,
  UpdateArticleMutation,
  UpdateArticleMutationVariables,
  CreateArticleMutation,
  CreateArticleMutationVariables,
  ArticleProperty,
  MutationErrors,
  GetWorkspacesQuery,
  BookSettings,
  CreateBookMutation,
  CreateBookMutationVariables,
  UpdateBookMutation,
  UpdateBookMutationVariables,
  CreateFolderMutation,
  CreateFolderMutationVariables,
  OrderArticlesMutation,
  OrderArticlesMutationVariables,
  MoveArticleMutation,
  MoveArticleMutationVariables,
  GetBookPropertiesQuery
} from '../types';
import { McpState } from '../state';
import { SKILL_NAMES, skillFilePaths, skillFiles } from '../skills';
import {
  CallToolResult,
  Tool,
  ToolAnnotations
} from '@modelcontextprotocol/server';

export interface ToolHandler {
  description: string;
  inputSchema: Tool['inputSchema'];
  annotations: ToolAnnotations;
  handler: (params: any) => Promise<CallToolResult>;
}

function getMarkdownDescription() {
  return `
Markdown format supports:
- Headers: ## H2, ### H3, #### H4. Don't use # H1 as it is reserved for the article title.
- Bold: **bold text**
- Italic: _italic text_
- Lists: - item or 1. numbered item
- Links: [text](url)
- Code blocks: \`\`\`\\ncode\\n\`\`\`
- Tables: | col1 | col2 |\\n| --- | --- |\\n| data | data |
- Blockquotes: > quoted text
- Callouts: :::callout info\\ntext\\n::: or :::callout warning\\ntext\\n:::
- Diagrams: \`\`\`mermaid\\ngraph TD;\\n\`\`\``;
}

function getWorkflowGuideNotice(withPrefix: (str: string) => string) {
  return `If the book is a workflow book (\`bookType: workflow\`), read the create-workflow skill first (or call \`${withPrefix('get-guide')}\` with \`name: "create-workflow"\`): each article is a step of the process, and form fields need the \`:::input\` syntax it describes.`;
}

/**
 * Whether the user who started a process has to act next on it: it waits for
 * their confirmation, or its current step has no assignees (such a step is
 * processed by the user who started the process). A step with assignees is
 * found with list-assigned-processes, even when the user is one of them.
 */
function isMyTurn(
  runState: GetMyRunStatesQuery['loginUser']['runStates']['nodes'][number]
): boolean {
  if (runState.status === 'completed') return false;
  if (runState.readyToFinish) return true;
  const article = runState.currentArticle;
  if (!article) return false;
  return !article.hasAssignees;
}

function jsonResult(value: unknown): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(value, null, 2) }]
  };
}

function mutationErrorResult(
  errors: MutationErrors | undefined
): CallToolResult {
  return {
    content: [
      {
        type: 'text',
        text: `Error: ${JSON.stringify(errors ?? [])}`
      }
    ],
    isError: true
  };
}

/** Count the `:::input` lines of `markdown` that are outside code fences. */
function countInputBlocks(markdown: string): number {
  let fence: string | null = null;
  let count = 0;
  for (const line of markdown.split('\n')) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (fence) {
      // A closing fence uses the same character, at least as many times,
      // and nothing else on the line
      if (
        marker &&
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        /^ {0,3}(`+|~+)[ \t]*$/.test(line)
      ) {
        fence = null;
      }
    } else if (marker) {
      fence = marker;
    } else if (/^:::input\b/.test(line)) {
      count++;
    }
  }
  return count;
}

/**
 * Warn when fewer form fields were saved than `:::input` blocks were sent:
 * a block without `uid` or with a malformed closing line is dropped silently.
 */
function droppedFieldsWarning(
  bodyMarkdown: string | undefined,
  article: { properties: ArticleProperty[]; book: { bookType: string } }
): string | undefined {
  // Only workflow books turn :::input blocks into form fields
  if (!bodyMarkdown || article.book.bookType !== 'workflow') return undefined;
  const properties = article.properties;
  // Blocks shown as examples inside code fences are not form fields
  const sent = countInputBlocks(bodyMarkdown);
  if (sent <= properties.length) return undefined;
  return `${sent} :::input blocks were sent, but only ${properties.length} form fields were saved. Some blocks were dropped, most often because \`uid\` is missing or the closing line is not exactly \`:::\`. Compare \`properties\` with what you sent and fix the article.`;
}

function bookResult(baseUrl: string, book: BookSettings) {
  return {
    ...book,
    url: `${baseUrl}/books/${book.uid}`,
    settingsUrl: `${baseUrl}/books/${book.uid}/settings`
  };
}

const PERMISSION_NOTICE =
  'If it fails for lack of permission, do not look for a way around it: tell the user and ask someone with the permission to do it in the Runbook web UI.';

export const toolHandlers = function (
  state: McpState
): Record<string, ToolHandler> {
  const runbook = new Runbook({
    baseUrl: state.baseUrl,
    apiToken: state.accessToken
  });
  const withPrefix = function (str: string) {
    return `${state.name}-${str}`;
  };
  return {
    [withPrefix('search-articles')]: {
      description: `Search for articles using keywords from Runbook.
The result does not include full article bodies as they are truncated to 200 characters.
You will need to retrieve the full content by calling \`${withPrefix('get-article')}\``,
      inputSchema: {
        type: 'object',
        properties: {
          scope: {
            type: 'string',
            description: `ID of the book or workspace. If provided, the result will be filtered by them.
- Book IDs start with \`bk_\`
- Workspace IDs start with \`ws_\`
- Workspace IDs can be obtained from the workspace URL (e.g. \`/workspaces/<WORKSPACE_ID>\`)`,
            default: 'all'
          },
          keywords: {
            type: 'string',
            description:
              'Space-separated keywords to filter articles. If multiple keywords are provided, the articles that match all of them will be returned. Use current language for keywords'
          },
          limit: {
            type: 'number',
            description: 'Number of articles to retrieve'
          },
          offset: {
            type: 'number',
            description: 'Offset of the search result'
          },
          orderBy: {
            type: 'string',
            enum: ['updatedAt', 'createdAt', 'score'],
            description: 'Sort the articles by the specified field',
            default: 'score'
          }
        },
        required: ['keywords']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'Search Articles'
      },
      handler: async (params: any) => {
        const data: searchQuery = await runbook.query('search', params);
        const searchResults = data.searchResults.nodes.map((article) => ({
          ...article,
          url: `${state.baseUrl}${article.url}`
        }));
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(searchResults, null, 2)
            }
          ]
        };
      }
    },

    [withPrefix('get-article')]: {
      description:
        'Retrieve a Runbook article, including its full Markdown body, by its ID or URL.',
      inputSchema: {
        type: 'object',
        properties: {
          articleUid: {
            type: 'string',
            description:
              'ID or URL of the article to retrieve. ID always starts with `ar_`. URL example: https://example.runbook.jp/docs/movies/2/starwars'
          }
        },
        required: ['articleUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'Get Article'
      },
      handler: async ({ articleUid }: { articleUid: string }) => {
        let article: GetArticleQuery['node'] | null;

        // Check if the input is a URL or an article UID
        const isUrl = articleUid.startsWith('https://');

        if (isUrl) {
          const match = articleUid.match(
            new RegExp('https?://[^/]+/[^/]+/([^/]+)/(\\d+)')
          );
          if (!match) {
            return {
              content: [
                {
                  type: 'text',
                  text: 'Error: Invalid URL format. Expected format: https://example.runbook.jp/docs/{pathname}/{id}/...'
                }
              ]
            };
          }
          const pathname = match[1];
          const articleId = match[2];
          const data: GetArticleByPathQuery = await runbook.graphql({
            query: getArticleByPathQuery,
            variables: {
              pathname,
              articleId
            }
          });
          article = data?.book?.article as GetArticleQuery['node'];
        } else {
          const data: GetArticleQuery = await runbook.graphql({
            query: getArticleQuery,
            variables: {
              articleUid
            }
          });
          article = data.node;
        }

        if (!article) {
          return {
            content: [
              {
                type: 'text',
                text: 'Error: Article not found.'
              }
            ]
          };
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ...article,
                  url: `${state.baseUrl}/articles/${article.uid}`
                },
                null,
                2
              )
            }
          ]
        };
      }
    },

    [withPrefix('list-articles')]: {
      description: `List the top 100 articles in a Runbook book, specified by its ID.
The result does not include full article bodies as they are truncated to 200 characters.
You will need to retrieve the full content by calling \`${withPrefix('get-article')}\`.`,
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description: `ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`${withPrefix('list-books')}\``
          },
          articleName: {
            type: 'string',
            description:
              'If provided, the result will be filtered by article name.'
          },
          categoryUid: {
            type: 'string',
            description: `ID of the category. It always starts with 'ca_'. You can retrieve a list of categories with \`${withPrefix('list-categories')}\``
          },
          orderBy: {
            type: 'string',
            enum: ['updatedAt', 'createdAt', 'name', 'popularity'],
            description: 'Sort the articles by the specified field'
          }
        },
        required: ['bookUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'List Articles'
      },
      handler: async (props: any) => {
        const data: GetArticlesQuery = await runbook.query('getArticles', {
          bookUid: props.bookUid,
          q: props.articleName,
          categoryUid: props.categoryUid,
          orderBy: props.orderBy,
          first: 100
        });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(data.node.articles.nodes, null, 2)
            }
          ]
        };
      }
    },

    [withPrefix('create-article')]: {
      description: `Create a new article in a Runbook book, specified by its ID.
The article body is in Markdown format. The article is added to the end of the folder given by \`folderUid\`, or of the book's root folder if it is omitted. To place it elsewhere afterwards, use \`${withPrefix('order-articles')}\`.
The result includes the form fields (\`properties\`) saved from \`:::input\` blocks, with their real IDs.
You can specify categories for the article by their IDs, which always start with 'ca_'
You can retrieve a list of books with \`${withPrefix('list-books')}\` and categories with \`${withPrefix('list-categories')}\`.
${getWorkflowGuideNotice(withPrefix)}${getMarkdownDescription()}`,
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description: `ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`${withPrefix('list-books')}\``
          },
          folderUid: {
            type: 'string',
            description: `ID of the folder to create the article in. It always starts with 'fo_'. You can retrieve the folders of a book with \`${withPrefix('get-folder')}\`. If omitted, the article is created in the root folder of the book.`
          },
          name: {
            type: 'string',
            description: 'Name of the article to create.'
          },
          bodyMarkdown: {
            type: 'string',
            description:
              'Body of the article in Markdown format. If not provided, an empty article will be created.'
          },
          categoryUids: {
            type: 'array',
            items: {
              type: 'string'
            },
            description: `IDs of the categories to assign to the article. Each ID starts with 'ca_'. You can retrieve a list of categories with \`${withPrefix('list-categories')}\`.`
          }
        },
        required: ['bookUid', 'name']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Create Article'
      },
      handler: async ({
        bookUid,
        folderUid,
        name,
        bodyMarkdown,
        categoryUids
      }: {
        bookUid: string;
        folderUid?: string;
        name: string;
        bodyMarkdown?: string;
        categoryUids?: string[];
      }) => {
        const data = await runbook.graphql<
          any,
          CreateArticleMutation,
          CreateArticleMutationVariables
        >({
          query: createArticleQuery,
          variables: {
            bookUid,
            folderUid,
            name,
            bodyMarkdown,
            categoryUids
          }
        });
        const article = data.createArticle.article;
        if (!article) {
          return mutationErrorResult(data.createArticle.errors);
        }
        return jsonResult({
          uid: article.uid,
          url: `${state.baseUrl}/articles/${article.uid}`,
          properties: article.properties,
          warning: droppedFieldsWarning(bodyMarkdown, article)
        });
      }
    },

    [withPrefix('update-article')]: {
      description: `Update an existing Runbook article by its ID.
The article body is in Markdown format.
The result includes the form fields (\`properties\`) saved from \`:::input\` blocks, with their real IDs.
You can specify categories for the article by their IDs, which always start with 'ca_'.
${getWorkflowGuideNotice(withPrefix)}${getMarkdownDescription()}`,
      inputSchema: {
        type: 'object',
        properties: {
          articleUid: {
            type: 'string',
            description: `ID of the article to update. It always starts with \`ar_\`. You can retrieve a list of articles with \`${withPrefix('list-articles')}\``
          },
          name: {
            type: 'string',
            description: 'Name of the article to update.'
          },
          bodyMarkdown: {
            type: 'string',
            description:
              'Body of the article in Markdown format. If not provided, the body will not be updated.'
          },
          categoryUids: {
            type: 'array',
            items: {
              type: 'string'
            },
            description: `IDs of the categories to assign to the article. Each ID starts with 'ca_'. You can retrieve a list of categories with \`${withPrefix('list-categories')}\`.`
          }
        },
        required: ['articleUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Update Article'
      },
      handler: async ({
        articleUid,
        name,
        bodyMarkdown,
        categoryUids
      }: {
        articleUid: string;
        name?: string;
        bodyMarkdown?: string;
        categoryUids?: string[];
      }) => {
        const data = await runbook.graphql<
          any,
          UpdateArticleMutation,
          UpdateArticleMutationVariables
        >({
          query: updateArticleQuery,
          variables: {
            uid: articleUid,
            name,
            bodyMarkdown,
            categoryUids
          }
        });
        const article = data.updateArticle.article;
        if (!article) {
          return mutationErrorResult(data.updateArticle.errors);
        }
        return jsonResult({
          uid: article.uid,
          url: `${state.baseUrl}/articles/${article.uid}`,
          properties: article.properties,
          warning: droppedFieldsWarning(bodyMarkdown, article)
        });
      }
    },

    [withPrefix('get-guide')]: {
      description: `Get one of the guides for working with Runbook. They are the same as the skills this server publishes; use this tool when the skills are not available to you.
- \`runbook\`: finding, reading, creating and updating articles
- \`run-workflow\`: starting and continuing a workflow process
- \`create-workflow\`: writing the steps and \`:::input\` form fields of a workflow book. Read it before creating or updating any article in a workflow book with \`${withPrefix('create-article')}\` or \`${withPrefix('update-article')}\`.
A guide may refer to other files of it by relative path, such as \`references/input-fields.md\`. Read them by passing that path as \`file\`.`,
      inputSchema: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            enum: SKILL_NAMES,
            description: 'Name of the guide'
          },
          file: {
            type: 'string',
            description:
              'Path of a file of the guide, relative to the guide. Defaults to `SKILL.md`, the guide itself.',
            default: 'SKILL.md'
          }
        },
        required: ['name']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'Get Guide'
      },
      handler: async ({ name, file }: { name: string; file?: string }) => {
        const path = file || 'SKILL.md';
        const text = skillFiles(withPrefix)[`${name}/${path}`];
        if (text === undefined) {
          const known = SKILL_NAMES.includes(name);
          return {
            content: [
              {
                type: 'text',
                text: known
                  ? `No file ${path} in guide ${name}. Its files are: ${skillFilePaths(name).join(', ')}`
                  : `Unknown guide: ${name}. Guides are: ${SKILL_NAMES.join(', ')}`
              }
            ],
            isError: true
          };
        }
        return { content: [{ type: 'text', text }] };
      }
    },

    [withPrefix('list-books')]: {
      description:
        'List the top 100 books (manuals and workflows) in the Runbook organization',
      inputSchema: {
        type: 'object',
        properties: {
          bookName: {
            type: 'string',
            description:
              'If provided, the result will be filtered by book name.'
          }
        }
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'List Books'
      },
      handler: async ({ bookName }: { bookName?: string }) => {
        const data: GetBooksQuery = await runbook.query('getBooks', {
          q: bookName,
          first: 100
        });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(data.organization.books.nodes, null, 2)
            }
          ]
        };
      }
    },

    [withPrefix('list-categories')]: {
      description:
        'List the top 100 categories in a Runbook book, specified by its ID',
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description: `ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`${withPrefix('list-books')}\`.`
          }
        },
        required: ['bookUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'List Categories'
      },
      handler: async ({ bookUid }: { bookUid: string }) => {
        const data: GetCategoriesQuery = await runbook.query('getCategories', {
          bookUid,
          first: 100
        });
        const categories = data.node.categories.nodes;
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(categories, null, 2)
            }
          ]
        };
      }
    },

    [withPrefix('get-folder')]: {
      description: `Retrieve a folder in a Runbook book with its ancestors and children (subfolders and articles).
If \`folderUid\` is not provided, the root folder of the book will be retrieved.
The articles in the result include only a name and UID. To get the full article body, call \`${withPrefix('get-article')}\`.`,
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description: `ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`${withPrefix('list-books')}\``
          },
          folderUid: {
            type: 'string',
            description:
              "ID of the folder. It always starts with 'fo_'. If not provided, the root folder of the book will be used."
          }
        },
        required: ['bookUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'Get Folder'
      },
      handler: async ({
        bookUid,
        folderUid
      }: {
        bookUid: string;
        folderUid?: string;
      }) => {
        let targetFolderUid = folderUid;
        if (!targetFolderUid) {
          const data = await runbook.graphql<
            any,
            GetBookQuery,
            { bookUid: string }
          >({
            query: getBookQuery,
            variables: {
              bookUid
            }
          });
          if (!data.node) {
            return {
              content: [
                {
                  type: 'text',
                  text: `Error: Book not found: ${bookUid}`
                }
              ]
            };
          }
          targetFolderUid = data.node.rootFolder.uid;
        }

        const data: GetFolderQuery = await runbook.graphql<
          any,
          GetFolderQuery,
          { folderUid: string }
        >({
          query: getFolderQuery,
          variables: {
            folderUid: targetFolderUid
          }
        });

        if (!data.node) {
          return {
            content: [
              {
                type: 'text',
                text: `Error: Folder not found: ${targetFolderUid}`
              }
            ]
          };
        }

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(data.node, null, 2)
            }
          ]
        };
      }
    },

    [withPrefix('list-workspaces')]: {
      description: `List the workspaces of the Runbook organization that the user can see. A workspace groups books; a new book is created in one with \`${withPrefix('create-book')}\`.
Pass \`manageable: true\` to list only the workspaces where the user can create books (\`canManage: true\`).`,
      inputSchema: {
        type: 'object',
        properties: {
          manageable: {
            type: 'boolean',
            description:
              'If true, only the workspaces the user can manage, that is, create books in, are returned.'
          }
        }
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'List Workspaces'
      },
      handler: async ({ manageable }: { manageable?: boolean }) => {
        const data = await runbook.graphql<
          any,
          GetWorkspacesQuery,
          { manageable?: boolean }
        >({
          query: getWorkspacesQuery,
          variables: { manageable }
        });
        return jsonResult(data.organization.workspaces.nodes);
      }
    },

    [withPrefix('create-book')]: {
      description: `Create a new Runbook book in a workspace: a workflow book (\`bookType: workflow\`, the template of a business process, whose articles are its steps) or a document book (\`bookType: document\`, a manual).
Creating a book is visible to the other members of the workspace. Before calling this tool, tell the user the workspace, name, pathname and book type you are going to use and get their confirmation. Never create a book on your own initiative.
Requires the permission to manage the workspace; \`${withPrefix('list-workspaces')}\` with \`manageable: true\` lists the workspaces where the user has it. ${PERMISSION_NOTICE}
The book type cannot be changed later. A new workflow book starts with one initial article, its first step.
${getWorkflowGuideNotice(withPrefix)}`,
      inputSchema: {
        type: 'object',
        properties: {
          workspaceUid: {
            type: 'string',
            description: `ID of the workspace to create the book in. It always starts with 'ws_'. You can retrieve a list of workspaces with \`${withPrefix('list-workspaces')}\`.`
          },
          name: {
            type: 'string',
            description: 'Name of the book, up to 100 characters.'
          },
          bookType: {
            type: 'string',
            enum: ['workflow', 'document'],
            description:
              '`workflow` for a business process, `document` for a manual. It cannot be changed later.'
          },
          pathname: {
            type: 'string',
            description:
              'Path of the book in its URL (`/procs/<pathname>` or `/docs/<pathname>`), unique in the organization: 3 to 32 characters of letters, digits, `-`, `_` and `.`, starting and ending with a letter or digit. If omitted, a random one such as `quiet-harbor` is generated.'
          },
          description: {
            type: 'string',
            description: 'Description of the book, up to 200 characters.'
          },
          finishMessage: {
            type: 'string',
            description:
              'Workflow books only: the message shown when a process is completed, up to 2000 characters.'
          }
        },
        required: ['workspaceUid', 'name', 'bookType']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Create Book'
      },
      handler: async ({
        workspaceUid,
        name,
        bookType,
        pathname,
        description,
        finishMessage
      }: {
        workspaceUid: string;
        name: string;
        bookType: string;
        pathname?: string;
        description?: string;
        finishMessage?: string;
      }) => {
        const data = await runbook.graphql<
          any,
          CreateBookMutation,
          CreateBookMutationVariables
        >({
          query: createBookQuery,
          variables: {
            workspaceUid,
            name,
            bookType,
            // A blank pathname makes Runbook generate one
            pathname: pathname ?? '',
            description,
            finishMessage
          }
        });
        const book = data.createBook.book;
        if (!book) {
          return mutationErrorResult(data.createBook.errors);
        }
        return jsonResult(bookResult(state.baseUrl, book));
      }
    },

    [withPrefix('update-book')]: {
      description: `Change the settings of a Runbook book by its ID. Only the fields given are changed; pass \`null\` as \`description\` or \`finishMessage\` to remove it.
Requires the permission to edit the book, and changing \`isHidden\` requires the permission to manage it. ${PERMISSION_NOTICE}
Changing \`pathname\` changes the URLs of the book and its articles; ask the user before doing it.`,
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description: `ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`${withPrefix('list-books')}\``
          },
          name: {
            type: 'string',
            description: 'Name of the book, up to 100 characters.'
          },
          pathname: {
            type: 'string',
            description:
              'Path of the book in its URL: 3 to 32 characters of letters, digits, `-`, `_` and `.`, starting and ending with a letter or digit.'
          },
          description: {
            anyOf: [{ type: 'string' }, { type: 'null' }],
            description:
              'Description of the book, up to 200 characters. `null` removes it.'
          },
          finishMessage: {
            anyOf: [{ type: 'string' }, { type: 'null' }],
            description:
              'Workflow books only: the message shown when a process is completed, up to 2000 characters. `null` removes it, and the default message is shown.'
          },
          showConfirmation: {
            type: 'boolean',
            description:
              'Workflow books only: whether to show a confirmation screen with the values entered before a process is completed.'
          },
          hideFolders: {
            type: 'boolean',
            description:
              'Whether to hide the folders in the sidebar of the book (its table of contents).'
          },
          isHidden: {
            type: 'boolean',
            description:
              'Whether to hide the book from the members of the workspace. Requires the permission to manage the book.'
          }
        },
        required: ['bookUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Update Book'
      },
      handler: async ({
        bookUid,
        name,
        pathname,
        description,
        finishMessage,
        showConfirmation,
        hideFolders,
        isHidden
      }: {
        bookUid: string;
        name?: string;
        pathname?: string;
        description?: string | null;
        finishMessage?: string | null;
        showConfirmation?: boolean;
        hideFolders?: boolean;
        isHidden?: boolean;
      }) => {
        const data = await runbook.graphql<
          any,
          UpdateBookMutation,
          UpdateBookMutationVariables
        >({
          query: updateBookQuery,
          variables: {
            uid: bookUid,
            name,
            pathname,
            description,
            finishMessage,
            showConfirmation,
            hideFolders,
            isHidden
          }
        });
        const book = data.updateBook.book;
        if (!book) {
          return mutationErrorResult(data.updateBook.errors);
        }
        return jsonResult(bookResult(state.baseUrl, book));
      }
    },

    [withPrefix('create-folder')]: {
      description: `Create a folder in a Runbook book. It is added to the end of its parent folder; use \`${withPrefix('order-articles')}\` to place it elsewhere.
In a workflow book, folders group related steps, such as "申請" (application) and "承認" (approval). Folders can be nested up to two levels below the root folder.`,
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description: `ID of the book. It always starts with 'bk_'. You can retrieve a list of books with \`${withPrefix('list-books')}\``
          },
          name: {
            type: 'string',
            description: 'Name of the folder, up to 100 characters.'
          },
          parentUid: {
            type: 'string',
            description: `ID of the parent folder. It always starts with 'fo_'. If omitted, the folder is created in the root folder of the book. You can retrieve the folders of a book with \`${withPrefix('get-folder')}\`.`
          },
          executionOrder: {
            type: 'string',
            enum: ['in_order', 'any_order'],
            description:
              'Workflow books only: `in_order` (default) runs the steps of the folder one after another; `any_order` lets the person do them in any order.'
          }
        },
        required: ['bookUid', 'name']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Create Folder'
      },
      handler: async ({
        bookUid,
        parentUid,
        name,
        executionOrder
      }: {
        bookUid: string;
        parentUid?: string;
        name: string;
        executionOrder?: string;
      }) => {
        const data = await runbook.graphql<
          any,
          CreateFolderMutation,
          CreateFolderMutationVariables
        >({
          query: createFolderQuery,
          variables: { bookUid, parentUid, name, executionOrder }
        });
        const folder = data.createFolder.folder;
        if (!folder) {
          return mutationErrorResult(data.createFolder.errors);
        }
        return jsonResult(folder);
      }
    },

    [withPrefix('order-articles')]: {
      description: `Reorder the articles and subfolders inside one folder of a Runbook book. In a workflow book this changes the order of the steps.
Moves \`sourceUid\` (an article or subfolder directly in \`folderUid\`) just before \`moveBefore\`, or to the end of the folder if \`moveBefore\` is omitted. Check the current order with \`${withPrefix('get-folder')}\` first.
The initial article of a workflow book is always first and cannot be moved. To move an article to another folder, use \`${withPrefix('move-article')}\`.`,
      inputSchema: {
        type: 'object',
        properties: {
          folderUid: {
            type: 'string',
            description: `ID of the folder whose contents are reordered. It always starts with 'fo_'. The root folder's ID is the \`uid\` that \`${withPrefix('get-folder')}\` returns without \`folderUid\`.`
          },
          sourceUid: {
            type: 'string',
            description:
              "ID of the article ('ar_') or subfolder ('fo_') to move. It must be directly in `folderUid`."
          },
          moveBefore: {
            type: 'string',
            description:
              "ID of the article ('ar_') or subfolder ('fo_') to place `sourceUid` before. It must be directly in `folderUid`. If omitted, `sourceUid` is moved to the end of the folder."
          }
        },
        required: ['folderUid', 'sourceUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Order Articles'
      },
      handler: async ({
        folderUid,
        sourceUid,
        moveBefore
      }: {
        folderUid: string;
        sourceUid: string;
        moveBefore?: string;
      }) => {
        const data = await runbook.graphql<
          any,
          OrderArticlesMutation,
          OrderArticlesMutationVariables
        >({
          query: orderArticlesQuery,
          variables: { folderUid, sourceUid, moveBefore }
        });
        if (!data.orderArticles.success) {
          return mutationErrorResult(data.orderArticles.errors);
        }
        return jsonResult({ success: true });
      }
    },

    [withPrefix('move-article')]: {
      description: `Move a Runbook article to another folder of its book. It is added to the end of that folder; use \`${withPrefix('order-articles')}\` afterwards to place it. The initial article of a workflow book cannot be moved.`,
      inputSchema: {
        type: 'object',
        properties: {
          articleUid: {
            type: 'string',
            description:
              "ID of the article to move. It always starts with 'ar_'."
          },
          bookUid: {
            type: 'string',
            description:
              "ID of the book the article is in. It always starts with 'bk_'."
          },
          folderUid: {
            type: 'string',
            description: `ID of the folder to move the article to. It always starts with 'fo_'. You can retrieve the folders of a book, including the root folder, with \`${withPrefix('get-folder')}\`.`
          }
        },
        required: ['articleUid', 'bookUid', 'folderUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Move Article'
      },
      handler: async ({
        articleUid,
        bookUid,
        folderUid
      }: {
        articleUid: string;
        bookUid: string;
        folderUid: string;
      }) => {
        const data = await runbook.graphql<
          any,
          MoveArticleMutation,
          MoveArticleMutationVariables
        >({
          query: moveArticleQuery,
          variables: { uid: articleUid, bookUid, folderUid }
        });
        if (!data.moveArticle.success) {
          return mutationErrorResult(data.moveArticle.errors);
        }
        return jsonResult({ success: true });
      }
    },

    [withPrefix('list-workflow-properties')]: {
      description: `List every form field (\`:::input\` block) of every step of a Runbook workflow book, with the step it belongs to, including unpublished steps.
Use it to check that field names are unique in the workflow, that no step asks again for what an earlier step collected, and to name the fields when handing branching and notifications over to a human. Requires the permission to edit the book.`,
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description: `ID of the workflow book. It always starts with 'bk_'. You can retrieve a list of books with \`${withPrefix('list-books')}\``
          }
        },
        required: ['bookUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'List Workflow Properties'
      },
      handler: async ({ bookUid }: { bookUid: string }) => {
        const data = await runbook.graphql<
          any,
          GetBookPropertiesQuery,
          { bookUid: string }
        >({
          query: getBookPropertiesQuery,
          variables: { bookUid }
        });
        const book = data.node;
        if (!book) {
          return {
            content: [
              { type: 'text', text: `Error: Book not found: ${bookUid}` }
            ],
            isError: true
          };
        }
        if (book.bookType !== 'workflow') {
          return {
            content: [
              {
                type: 'text',
                text: `Error: Book ${bookUid} is not a workflow book.`
              }
            ],
            isError: true
          };
        }
        const counts = new Map<string, number>();
        for (const prop of book.properties) {
          counts.set(prop.propName, (counts.get(prop.propName) ?? 0) + 1);
        }
        const duplicatedNames = [...counts]
          .filter(([, count]) => count > 1)
          .map(([name]) => name);
        return jsonResult({
          properties: book.properties,
          duplicatedNames
        });
      }
    },

    [withPrefix('list-assigned-processes')]: {
      description:
        'List the Runbook workflow processes in progress that are assigned to the current user',
      inputSchema: {
        type: 'object',
        properties: {}
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'List Assigned Processes'
      },
      handler: async () => {
        const data: GetAssignedRunStatesQuery = await runbook.graphql({
          query: getAssignedRunStatesQuery,
          variables: {
            status: 'in_progress',
            processed: false
          }
        });
        const runStates = data.loginUser.assignedRunStates.nodes.map(
          (runState) => ({
            uid: runState.uid,
            status: runState.status,
            createdAt: runState.createdAt,
            user: {
              uid: runState.user.uid,
              name: runState.user.name
            },
            book: {
              uid: runState.book.uid,
              name: runState.book.name
            }
          })
        );

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(runStates, null, 2)
            }
          ]
        };
      }
    },

    [withPrefix('list-my-processes')]: {
      description: `List the Runbook workflow processes that the current user started, newest first. By default it returns those still in progress, including those rejected back to an earlier step (\`rejectedAt\` is set) and those whose steps are all done and that wait for the user to confirm and complete them (\`readyToFinish\` is true; complete them with \`${withPrefix('finish-process')}\`). \`isMyTurn\` is true when the user has to act next as the one who started it: the current step has no assignees, or the process waits for their confirmation. When it is false, the process waits for the assignees of its current step, such as an approver. To list the processes assigned to the user, use \`${withPrefix('list-assigned-processes')}\` instead.`,
      inputSchema: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['in_progress', 'completed'],
            description: 'Status of the processes to list',
            default: 'in_progress'
          },
          limit: {
            type: 'number',
            description: 'Number of processes to retrieve',
            default: 20
          },
          offset: {
            type: 'number',
            description: 'Number of processes to skip'
          }
        }
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'List My Processes'
      },
      handler: async ({
        status,
        limit,
        offset
      }: {
        status?: string | null;
        limit?: number | null;
        offset?: number | null;
      }) => {
        const data: GetMyRunStatesQuery = await runbook.graphql({
          query: getMyRunStatesQuery,
          variables: {
            status: status ?? 'in_progress',
            first: limit ?? 20,
            offset: offset ?? null
          }
        });
        return jsonResult(
          data.loginUser.runStates.nodes.map((runState) => ({
            uid: runState.uid,
            status: runState.status,
            createdAt: runState.createdAt,
            completedAt: runState.completedAt,
            rejectedAt: runState.rejectedAt,
            readyToFinish: runState.readyToFinish,
            isMyTurn: isMyTurn(runState),
            currentArticle: runState.currentArticle
              ? {
                  uid: runState.currentArticle.uid,
                  name: runState.currentArticle.name
                }
              : null,
            book: { uid: runState.book.uid, name: runState.book.name }
          }))
        );
      }
    },

    [withPrefix('get-process')]: {
      description:
        'Get the current step of a Runbook workflow process, with its form fields, by the book UID. Call this before run-process',
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description:
              "ID or URL of the book to retrieve. ID always starts with 'bk_'. The book type must be 'workflow'. URL example: https://example.runbook.jp/procs/onboarding/... If the URL has a `run_state` query parameter (e.g. ?run_state=rs_xxxx), that run state is used unless runStateUid is given."
          },
          runStateUid: {
            type: 'string',
            description:
              "ID of the run state. It always starts with 'rs_'. If provided, the process will be retrieved and the current article will be returned. It can also be omitted when the bookUid URL contains a `run_state` query parameter."
          }
        },
        required: ['bookUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        readOnlyHint: true,
        title: 'Get Process'
      },
      handler: async ({
        bookUid,
        runStateUid
      }: {
        bookUid: string;
        runStateUid?: string;
      }) => {
        let book: Book | null;
        let articleUid: string | null;
        let runState: GetRunStateQuery['node'] | null = null;

        // Check if the input is a URL or a book UID
        const isUrl = bookUid.startsWith('https://');
        let bookPathname: string | null = null;
        let targetRunStateUid = runStateUid;

        if (isUrl) {
          const match = bookUid.match(
            new RegExp('https?://[^/]+/procs/([^/?#]+)')
          );
          if (!match) {
            return {
              content: [
                {
                  type: 'text',
                  text: 'Error: Invalid URL format. Expected format: https://example.runbook.jp/procs/{pathname}/...'
                }
              ]
            };
          }
          bookPathname = match[1];
          if (!targetRunStateUid) {
            // The run state may be specified as a `run_state` query parameter
            const runStateMatch = bookUid.match(
              new RegExp('[?&]run_state=([^&#]+)')
            );
            if (runStateMatch) {
              targetRunStateUid = decodeURIComponent(runStateMatch[1]);
            }
          }
        }

        if (targetRunStateUid) {
          const data: GetRunStateQuery = await runbook.graphql({
            query: getRunStateQuery,
            variables: {
              runStateUid: targetRunStateUid
            }
          });
          runState = data.node;
          book = data.node.book;
          const belongsToBook = isUrl
            ? book.pathname === bookPathname
            : book.uid === bookUid;
          if (!belongsToBook) {
            const err = `Run state with UID ${targetRunStateUid} does not belong to the book specified by ${bookUid}.`;
            return {
              content: [{ type: 'text', text: `Error: ${err}` }]
            };
          }
          if (data.node.assignedArticle?.processed === false) {
            articleUid = data.node.assignedArticle.uid;
          } else {
            if (data.node.currentArticle) {
              articleUid = data.node.currentArticle.uid;
            } else if (
              data.node.readyToFinish &&
              data.node.status !== 'completed'
            ) {
              return jsonResult({
                uid: book.uid,
                name: book.name,
                workspace: {
                  uid: book.workspace.uid,
                  name: book.workspace.name
                },
                runState: {
                  uid: runState.uid,
                  status: runState.status,
                  readyToFinish: true,
                  processedArticles: runState.processedArticles,
                  rejectedAt: runState.rejectedAt,
                  comments: runState.comments
                },
                currentArticle: null,
                message: `All the steps of this process are done, and it is waiting for confirmation before it is completed. Show the user the entered values in processedArticles, and once they confirm, complete it with \`${withPrefix('finish-process')}\`. Only the user who started the process can complete it.`
              });
            } else {
              const text = `Run state with UID ${targetRunStateUid} may have been completed. No current article found.`;
              return {
                content: [{ type: 'text', text }]
              };
            }
          }
        } else {
          if (isUrl) {
            const bookData: GetBookByPathQuery = await runbook.graphql({
              query: getBookByPathQuery,
              variables: {
                pathname: bookPathname
              }
            });
            book = bookData?.book;
          } else {
            const data: GetBookQuery = await runbook.graphql({
              query: getBookQuery,
              variables: {
                bookUid
              }
            });
            book = data?.node;
          }

          if (!book || book.bookType !== 'workflow') {
            const err = `Book with UID ${bookUid} is not a workflow.`;
            return {
              content: [{ type: 'text', text: `Error: ${err}` }]
            };
          }

          articleUid = book.initialArticle.uid;
        }

        const data: GetArticleWithPropertiesQuery = await runbook.graphql({
          query: getArticleWithPropertiesQuery,
          variables: {
            articleUid
          }
        });
        const article: ArticleWithProperties = data.node;

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  uid: book.uid,
                  name: book.name,
                  workspace: {
                    uid: book.workspace.uid,
                    name: book.workspace.name
                  },
                  runState: runState
                    ? {
                        uid: runState.uid,
                        status: runState.status,
                        processedArticles: runState.processedArticles,
                        rejectedAt: runState.rejectedAt,
                        comments: runState.comments,
                        // canReject is computed for the process's current
                        // step, which may differ from the step returned here.
                        canReject:
                          runState.canReject &&
                          runState.currentArticle?.uid === article.uid
                      }
                    : null,
                  currentArticle: {
                    uid: article.uid,
                    name: article.name,
                    bodyMarkdown: article.bodyMarkdown,
                    properties: article.properties
                  }
                },
                null,
                2
              )
            }
          ]
        };
      }
    },

    [withPrefix('run-process')]: {
      description:
        'Start a new Runbook workflow process or continue an existing one, submitting the values of the current step. If the run state UID is not provided, a new process will be created. Before executing run-process, you must call get-process and follow its instructions.',
      inputSchema: {
        type: 'object',
        properties: {
          bookUid: {
            type: 'string',
            description:
              "ID of the book. It always starts with 'bk_'. The book type must be 'workflow'."
          },
          articleUid: {
            type: 'string',
            description: `ID of the article. It always starts with 'ar_'. The article UID is included in the return value of \`${withPrefix('get-process')}\` and \`${withPrefix('run-process')}\`.`
          },
          runStateUid: {
            type: 'string',
            description:
              "ID of the run state. It always starts with 'rs_'. If not provided, a new process will be created."
          },
          propertyValues: {
            type: 'object',
            description: `Property values to pass to the process. This is an object whose keys are strings and values are string or string[]. Properties correspond to \`:::input\` elements in the article body.
Only input elements with type="checkbox" or type="file" take string[]; for a file field, pass the uids returned by \`${withPrefix('upload-run-state-file')}\`.
# Example:

## article body

:::input text
<input type="text" name="3:dhks024mk2yhv7bkrskrp91myr" />
:::

:::input checkbox
<label><input type="checkbox" name="3:p8z0zknnpjjm70sahrbec8k440" value="SNS" checked />SNS</label>
<label><input type="checkbox" name="3:p8z0zknnpjjm70sahrbec8k440" value="YouTube" />YouTube</label>
:::

## property values

{
  "3:dhks024mk2yhv7bkrskrp91myr" : "text value",
  "3:p8z0zknnpjjm70sahrbec8k440" : ["SNS", "YouTube"]
}
`,
            default: {}
          }
        },
        required: ['bookUid', 'articleUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Run Process'
      },
      handler: async ({
        bookUid,
        articleUid,
        runStateUid,
        propertyValues
      }: {
        bookUid: string;
        articleUid: string;
        runStateUid?: string;
        propertyValues?: Record<string, string | string[]>;
      }) => {
        let article: ArticleWithProperties | null;
        let runState: RunProcessMutation['runProcess']['runState'] | null;
        const values = Object.entries(propertyValues || {}).map(
          ([propId, value]) => ({
            propId,
            value: Array.isArray(value) ? JSON.stringify(value) : value
          })
        );
        const data = await runbook.graphql<
          any,
          GetBookQuery,
          { bookUid: string }
        >({
          query: getBookQuery,
          variables: {
            bookUid
          }
        });
        const book = data.node;
        if (!book || book.bookType !== 'workflow') {
          const err = `Book with UID ${bookUid} is not a workflow.`;
          return {
            content: [{ type: 'text', text: `Error: ${err}` }]
          };
        }
        if (runStateUid) {
          const data: UpdateRunStateMutation = await runbook.graphql<
            any,
            UpdateRunStateMutation,
            UpdateRunStateMutationVariables
          >({
            query: updateRunStateQuery,
            variables: {
              uid: runStateUid,
              articleUid: articleUid,
              propertyValues: values
            }
          });
          article = data.updateRunState.nextArticle;
          runState = data.updateRunState.runState;
          if (data.updateRunState.isAssignee) {
            const text = runState?.readyToFinish
              ? `The step was submitted. All the steps are done, and the process now waits for the user who started it to confirm and complete it with \`${withPrefix('finish-process')}\`. It is not completed yet.`
              : 'The assigned process has been completed.';
            return {
              content: [{ type: 'text', text }]
            };
          }
        } else {
          if (articleUid && book.initialArticle.uid !== articleUid) {
            const err = `Invalid article UID. To create a new process, please specify the UID of the initial article in the book with UID ${bookUid} using \`${withPrefix('get-process')}\`.`;
            return {
              content: [{ type: 'text', text: `Error: ${err}` }]
            };
          }
          const data: RunProcessMutation = await runbook.graphql<
            any,
            RunProcessMutation,
            RunProcessMutationVariables
          >({
            query: runProcessQuery,
            variables: {
              bookUid,
              propertyValues: values
            }
          });
          article = data.runProcess.nextArticle;
          runState = data.runProcess.runState;
        }
        let message = null;
        if (article && article.hasAssignees && !article.isAssigned) {
          message = `The step was submitted. The next step "${article.name}" (UID ${article.uid}) is assigned to someone else, so the process now waits for its assignee to act. You cannot continue it.`;
          article = null;
        }
        if (runState.readyToFinish) {
          // If the run state is ready to finish, we can call finishProcess
          const data: FinishProcessMutation = await runbook.graphql<
            any,
            FinishProcessMutation,
            FinishProcessMutationVariables
          >({
            query: finishProcessQuery,
            variables: {
              uid: runState.uid
            }
          });
          runState = data.finishProcess.runState;
          message = data.finishProcess.finishMessage;
          article = null;
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  runState: runState
                    ? {
                        uid: runState.uid,
                        status: runState.status
                      }
                    : null,
                  nextArticle: article
                    ? {
                        uid: article.uid,
                        name: article.name,
                        bodyMarkdown: article.bodyMarkdown,
                        properties: article.properties
                      }
                    : null,
                  message
                },
                null,
                2
              )
            }
          ]
        };
      }
    },

    [withPrefix('reject-process')]: {
      description: `Reject a Runbook workflow process from its current step back to an earlier step, with a comment that tells the person why. The process goes back to the step where the previous handler took over. Only an assignee of the current step can reject it: check \`canReject\` in the \`runState\` that \`${withPrefix('get-process')}\` returns first. The steps from the one it goes back to onward become unprocessed again and have to be submitted again in order. Their values stay in \`processedArticles\` until then, but submitting a step replaces all its values, so each of them must be submitted with all its fields, not only the corrected ones. Confirm the reason with the user before calling it.`,
      inputSchema: {
        type: 'object',
        properties: {
          runStateUid: {
            type: 'string',
            description: "ID of the run state. It always starts with 'rs_'."
          },
          articleUid: {
            type: 'string',
            description: `ID of the current step of the process, the \`currentArticle.uid\` that \`${withPrefix('get-process')}\` returns. It always starts with 'ar_'.`
          },
          comment: {
            type: 'string',
            description:
              'Why the process is rejected, shown to the person who has to redo the step. Up to 5000 characters.'
          }
        },
        required: ['runStateUid', 'articleUid', 'comment']
      },
      annotations: {
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Reject Process'
      },
      handler: async ({
        runStateUid,
        articleUid,
        comment
      }: {
        runStateUid: string;
        articleUid: string;
        comment: string;
      }) => {
        const variables: RejectRunStateMutationVariables = {
          uid: runStateUid,
          articleUid,
          comment
        };
        const data: RejectRunStateMutation = await runbook.graphql<
          any,
          RejectRunStateMutation,
          RejectRunStateMutationVariables
        >({
          query: rejectRunStateQuery,
          variables
        });
        const result = data.rejectRunState;
        if (!result.success) {
          return {
            content: [
              {
                type: 'text',
                text: `Error: ${JSON.stringify(result.errors ?? [])}\nThe process may have moved on since it was read. Call \`${withPrefix('get-process')}\` again to read its current state before retrying.`
              }
            ],
            isError: true
          };
        }
        return jsonResult({
          runState: result.runState,
          comment: result.comment
        });
      }
    },

    [withPrefix('finish-process')]: {
      description: `Complete a Runbook workflow process whose steps are all done and that is waiting for confirmation (\`readyToFinish\` is true in \`${withPrefix('get-process')}\` or \`${withPrefix('list-my-processes')}\`). Only the user who started the process can complete it. Show the user the entered values and confirm with them before calling it. It returns the finish message of the workflow.`,
      inputSchema: {
        type: 'object',
        properties: {
          runStateUid: {
            type: 'string',
            description: "ID of the run state. It always starts with 'rs_'."
          }
        },
        required: ['runStateUid']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Finish Process'
      },
      handler: async ({ runStateUid }: { runStateUid: string }) => {
        const data: FinishProcessMutation = await runbook.graphql<
          any,
          FinishProcessMutation,
          FinishProcessMutationVariables
        >({
          query: finishProcessQuery,
          variables: { uid: runStateUid }
        });
        const result = data.finishProcess;
        if (!result.success) {
          return {
            content: [
              {
                type: 'text',
                text: `Error: ${JSON.stringify(result.errors ?? [])}\nSome steps may not be done yet. Call \`${withPrefix('get-process')}\` to read the current step.`
              }
            ],
            isError: true
          };
        }
        return jsonResult({
          runState: result.runState
            ? { uid: result.runState.uid, status: result.runState.status }
            : null,
          message: result.finishMessage
        });
      }
    },

    [withPrefix('upload-run-state-file')]: {
      description: `Get a presigned URL to upload an attachment file for a running Runbook workflow process.
This tool does NOT upload the file itself. It returns an \`upload_url\` that you must use to upload the file contents via HTTP PUT (e.g., \`curl -X PUT --upload-file <path> "<upload_url>"\` or \`fetch(upload_url, { method: 'PUT', body: <content> })\`). Set the \`Content-Type\` header to match the \`content_type\` if provided.
After uploading, pass the returned \`uid\` to run-process propertyValues as an array of UIDs.
# Example:

## article body
:::input file { uid="1:mgkxg1t4jq1sehs47s40xs70wr" required=true readOnly=false }
Attachment files
<input type="file" name="1:mgkxg1t4jq1sehs47s40xs70wr" />
:::

## property values
{
  "1:mgkxg1t4jq1sehs47s40xs70wr" : ["<FILE_UID>"]
}`,
      inputSchema: {
        type: 'object',
        properties: {
          filename: {
            type: 'string',
            description: 'Name of the file to upload (e.g., "document.pdf")'
          },
          content_type: {
            type: 'string',
            description:
              'Content type of the file (e.g., "application/pdf"). Optional.'
          }
        },
        required: ['filename']
      },
      annotations: {
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
        readOnlyHint: false,
        title: 'Upload Run State File'
      },
      handler: async ({
        filename,
        content_type
      }: {
        filename: string;
        content_type?: string;
      }) => {
        const data: { filename: string; content_type?: string } = { filename };
        if (content_type) {
          data.content_type = content_type;
        }

        const response = await runbook.api({
          path: 'run_state_attachment_files/presigned_url',
          method: 'POST',
          data
        });

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(response, null, 2)
            }
          ]
        };
      }
    }
  };
};
