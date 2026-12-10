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
import {
  Book,
  RunState,
  GetBookQuery,
  GetBookByPathQuery,
  GetArticleQuery,
  GetArticleByPathQuery,
  GetArticleWithPropertiesQuery,
  GetRunStateQuery,
  GetAssignedRunStatesQuery,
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
  CreateArticleMutationVariables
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
        let article: GetArticleQuery['node'] | null = null;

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
The article body is in Markdown format. The article will be created in the root folder of the book.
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
        }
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
        name,
        bodyMarkdown,
        categoryUids
      }: {
        bookUid: string;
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
            name,
            bodyMarkdown,
            categoryUids
          }
        });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  uid: data.createArticle.article.uid,
                  url: `${state.baseUrl}/articles/${data.createArticle.article.uid}`
                },
                null,
                2
              )
            }
          ]
        };
      }
    },

    [withPrefix('update-article')]: {
      description: `Update an existing Runbook article by its ID.
The article body is in Markdown format.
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
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  uid: data.updateArticle.article.uid,
                  url: `${state.baseUrl}/articles/${data.updateArticle.article.uid}`
                },
                null,
                2
              )
            }
          ]
        };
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
        let book: Book | null = null;
        let articleUid: string | null = null;
        let runState: RunState | null = null;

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
                        processedArticles: runState.processedArticles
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
            description: `Property values to pass to the process. This is an object whose keys are strings and values are string or string[]. Properties correspond to \`::::input\` elements in the article body.
Only input elements with type="checkbox" can use string[] type.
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
        let article: ArticleWithProperties | null = null;
        let runState: RunProcessMutation['runProcess']['runState'] | null =
          null;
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
            return {
              content: [
                {
                  type: 'text',
                  text: 'The assigned process has been completed.'
                }
              ]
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
          message = `The article with UID ${articleUid} has assignees, but you are not assigned to it. Please assign yourself to the article to continue.`;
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
