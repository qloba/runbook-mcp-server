import getBookQuery from '../queries/getBook';
import runProcessQuery from '../queries/runProcess';
import updateRunStateQuery from '../queries/updateRunState';
import finishProcessQuery from '../queries/finishProcess';
import getAssignedRunStatesQuery from '../queries/getAssignedRunStates';
import getMyRunStatesQuery from '../queries/getMyRunStates';
import rejectRunStateQuery from '../queries/rejectRunState';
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

const TOOL = 'runbook-run-process';

const book = {
  uid: 'bk_flow',
  bookType: 'workflow',
  initialArticle: { uid: 'ar_initial' }
};

const nextArticle = {
  uid: 'ar_next',
  name: 'Step 2',
  bodyMarkdown: 'step 2',
  properties: [{ uid: 'pr_1' }],
  hasAssignees: false,
  isAssigned: false
};

const runningState = { uid: 'rs_1', status: 'running', readyToFinish: false };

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

  describe('run-process', () => {
    describe('starting a new process', () => {
      it('runs the book with converted property values', async () => {
        respondToGraphql(runbook, {
          [getBookQuery]: { node: book },
          [runProcessQuery]: {
            runProcess: { nextArticle, runState: runningState }
          }
        });

        const result = await callTool(conn.client, TOOL, {
          bookUid: 'bk_flow',
          articleUid: 'ar_initial',
          propertyValues: { 'pr:text': 'hello', 'pr:check': ['SNS', 'YouTube'] }
        });

        expect(variablesOf(runbook, runProcessQuery)).toEqual([
          {
            bookUid: 'bk_flow',
            propertyValues: [
              { propId: 'pr:text', value: 'hello' },
              { propId: 'pr:check', value: '["SNS","YouTube"]' }
            ]
          }
        ]);
        expect(parseText(result)).toEqual({
          runState: { uid: 'rs_1', status: 'running' },
          nextArticle: {
            uid: 'ar_next',
            name: 'Step 2',
            bodyMarkdown: 'step 2',
            properties: [{ uid: 'pr_1' }]
          },
          message: null
        });
      });

      it('sends empty property values when none are given', async () => {
        respondToGraphql(runbook, {
          [getBookQuery]: { node: book },
          [runProcessQuery]: {
            runProcess: { nextArticle, runState: runningState }
          }
        });

        await callTool(conn.client, TOOL, {
          bookUid: 'bk_flow',
          articleUid: 'ar_initial'
        });

        expect(variablesOf(runbook, runProcessQuery)[0].propertyValues).toEqual(
          []
        );
      });

      it('rejects an article other than the initial one', async () => {
        respondToGraphql(runbook, { [getBookQuery]: { node: book } });

        const result = await callTool(conn.client, TOOL, {
          bookUid: 'bk_flow',
          articleUid: 'ar_other'
        });

        expect(result.content[0].text).toMatch(
          /^Error: Invalid article UID\. .*bk_flow using `runbook-get-process`/
        );
        expect(variablesOf(runbook, runProcessQuery)).toEqual([]);
      });
    });

    describe('continuing a process', () => {
      it('updates the run state with the article and values', async () => {
        respondToGraphql(runbook, {
          [getBookQuery]: { node: book },
          [updateRunStateQuery]: {
            updateRunState: {
              nextArticle,
              runState: runningState,
              isAssignee: false
            }
          }
        });

        const result = await callTool(conn.client, TOOL, {
          bookUid: 'bk_flow',
          articleUid: 'ar_current',
          runStateUid: 'rs_1',
          propertyValues: { 'pr:text': 'v' }
        });

        expect(variablesOf(runbook, updateRunStateQuery)).toEqual([
          {
            uid: 'rs_1',
            articleUid: 'ar_current',
            propertyValues: [{ propId: 'pr:text', value: 'v' }]
          }
        ]);
        expect(variablesOf(runbook, runProcessQuery)).toEqual([]);
        expect(parseText(result).nextArticle.uid).toBe('ar_next');
      });

      it('reports completion of an assigned step', async () => {
        respondToGraphql(runbook, {
          [getBookQuery]: { node: book },
          [updateRunStateQuery]: {
            updateRunState: {
              nextArticle,
              runState: runningState,
              isAssignee: true
            }
          }
        });

        const result = await callTool(conn.client, TOOL, {
          bookUid: 'bk_flow',
          articleUid: 'ar_current',
          runStateUid: 'rs_1'
        });

        expect(result.content[0].text).toBe(
          'The assigned process has been completed.'
        );
      });

      it('says an assigned last step waits for the starter to finish it', async () => {
        respondToGraphql(runbook, {
          [getBookQuery]: { node: book },
          [updateRunStateQuery]: {
            updateRunState: {
              nextArticle: null,
              runState: { ...runningState, readyToFinish: true },
              isAssignee: true
            }
          }
        });

        const result = await callTool(conn.client, TOOL, {
          bookUid: 'bk_flow',
          articleUid: 'ar_last',
          runStateUid: 'rs_1'
        });

        expect(variablesOf(runbook, finishProcessQuery)).toEqual([]);
        expect(result.content[0].text).toContain('runbook-finish-process');
        expect(result.content[0].text).toContain('It is not completed yet.');
      });
    });

    it('hides the next article when it is assigned to someone else', async () => {
      respondToGraphql(runbook, {
        [getBookQuery]: { node: book },
        [runProcessQuery]: {
          runProcess: {
            nextArticle: {
              ...nextArticle,
              hasAssignees: true,
              isAssigned: false
            },
            runState: runningState
          }
        }
      });

      const result = await callTool(conn.client, TOOL, {
        bookUid: 'bk_flow',
        articleUid: 'ar_initial'
      });

      const body = parseText(result);
      expect(body.nextArticle).toBeNull();
      expect(body.message).toBe(
        'The step was submitted. The next step "Step 2" (UID ar_next) is assigned to someone else, so the process now waits for its assignee to act. You cannot continue it.'
      );
    });

    it('keeps the next article when the user is an assignee', async () => {
      respondToGraphql(runbook, {
        [getBookQuery]: { node: book },
        [runProcessQuery]: {
          runProcess: {
            nextArticle: {
              ...nextArticle,
              hasAssignees: true,
              isAssigned: true
            },
            runState: runningState
          }
        }
      });

      const result = await callTool(conn.client, TOOL, {
        bookUid: 'bk_flow',
        articleUid: 'ar_initial'
      });

      expect(parseText(result).nextArticle.uid).toBe('ar_next');
    });

    it('finishes the process when the run state is ready to finish', async () => {
      respondToGraphql(runbook, {
        [getBookQuery]: { node: book },
        [updateRunStateQuery]: {
          updateRunState: {
            nextArticle,
            runState: { ...runningState, readyToFinish: true },
            isAssignee: false
          }
        },
        [finishProcessQuery]: {
          finishProcess: {
            runState: { uid: 'rs_1', status: 'completed' },
            finishMessage: 'All done'
          }
        }
      });

      const result = await callTool(conn.client, TOOL, {
        bookUid: 'bk_flow',
        articleUid: 'ar_last',
        runStateUid: 'rs_1'
      });

      expect(variablesOf(runbook, finishProcessQuery)).toEqual([
        { uid: 'rs_1' }
      ]);
      expect(parseText(result)).toEqual({
        runState: { uid: 'rs_1', status: 'completed' },
        nextArticle: null,
        message: 'All done'
      });
    });

    it.each([
      ['a missing book', null],
      ['a non-workflow book', { ...book, bookType: 'docs' }]
    ])('rejects %s', async (_, node) => {
      respondToGraphql(runbook, { [getBookQuery]: { node } });

      const result = await callTool(conn.client, TOOL, {
        bookUid: 'bk_flow',
        articleUid: 'ar_initial'
      });

      expect(result.content[0].text).toBe(
        'Error: Book with UID bk_flow is not a workflow.'
      );
    });
  });

  describe('list-assigned-processes', () => {
    it('queries in-progress unprocessed run states and trims the fields', async () => {
      respondToGraphql(runbook, {
        [getAssignedRunStatesQuery]: {
          loginUser: {
            assignedRunStates: {
              nodes: [
                {
                  uid: 'rs_1',
                  status: 'in_progress',
                  createdAt: '2026-10-01T00:00:00Z',
                  user: { uid: 'us_1', name: 'Alice', email: 'a@example.com' },
                  book: { uid: 'bk_flow', name: 'Onboarding', extra: true },
                  extra: true
                }
              ]
            }
          }
        }
      });

      const result = await callTool(
        conn.client,
        'runbook-list-assigned-processes',
        {}
      );

      expect(variablesOf(runbook, getAssignedRunStatesQuery)).toEqual([
        { status: 'in_progress', processed: false }
      ]);
      expect(parseText(result)).toEqual([
        {
          uid: 'rs_1',
          status: 'in_progress',
          createdAt: '2026-10-01T00:00:00Z',
          user: { uid: 'us_1', name: 'Alice' },
          book: { uid: 'bk_flow', name: 'Onboarding' }
        }
      ]);
    });
  });

  describe('list-my-processes', () => {
    const TOOL = 'runbook-list-my-processes';
    const node = {
      uid: 'rs_1',
      status: 'in_progress',
      createdAt: '2026-10-01T00:00:00Z',
      completedAt: null as string | null,
      rejectedAt: '2026-10-02T00:00:00Z',
      readyToFinish: false,
      currentArticle: {
        uid: 'ar_2',
        name: 'Step 2',
        hasAssignees: false,
        extra: true
      },
      book: { uid: 'bk_flow', name: 'Onboarding', extra: true },
      extra: true
    };

    it('is listed with read-only annotations', async () => {
      const { tools } = await conn.client.listTools();
      const tool = tools.find((t) => t.name === TOOL);
      expect(tool?.inputSchema.required).toBeUndefined();
      expect(tool?.annotations?.readOnlyHint).toBe(true);
    });

    it('queries the in-progress run states of the user and trims the fields', async () => {
      respondToGraphql(runbook, {
        [getMyRunStatesQuery]: {
          loginUser: { runStates: { nodes: [node] } }
        }
      });

      const result = await callTool(conn.client, TOOL, {});

      expect(variablesOf(runbook, getMyRunStatesQuery)).toEqual([
        { status: 'in_progress', first: 20, offset: null }
      ]);
      expect(parseText(result)).toEqual([
        {
          uid: 'rs_1',
          status: 'in_progress',
          createdAt: '2026-10-01T00:00:00Z',
          completedAt: null,
          rejectedAt: '2026-10-02T00:00:00Z',
          readyToFinish: false,
          isMyTurn: true,
          currentArticle: { uid: 'ar_2', name: 'Step 2' },
          book: { uid: 'bk_flow', name: 'Onboarding' }
        }
      ]);
    });

    it('passes the status, limit and offset', async () => {
      respondToGraphql(runbook, {
        [getMyRunStatesQuery]: {
          loginUser: {
            runStates: {
              nodes: [
                {
                  ...node,
                  status: 'completed',
                  completedAt: '2026-10-03T00:00:00Z',
                  rejectedAt: null,
                  currentArticle: null
                }
              ]
            }
          }
        }
      });

      const result = await callTool(conn.client, TOOL, {
        status: 'completed',
        limit: 5,
        offset: 10
      });

      expect(variablesOf(runbook, getMyRunStatesQuery)).toEqual([
        { status: 'completed', first: 5, offset: 10 }
      ]);
      const body = parseText(result);
      expect(body[0].currentArticle).toBeNull();
      expect(body[0].isMyTurn).toBe(false);
    });

    it.each([
      ['a step without assignees', false, false, true],
      ['a step with assignees', true, false, false],
      ['a process waiting for confirmation', false, true, true]
    ])(
      'tells whether it is the turn of the user at %s',
      async (_, hasAssignees, readyToFinish, expected) => {
        respondToGraphql(runbook, {
          [getMyRunStatesQuery]: {
            loginUser: {
              runStates: {
                nodes: [
                  {
                    ...node,
                    readyToFinish,
                    currentArticle: readyToFinish
                      ? null
                      : { ...node.currentArticle, hasAssignees }
                  }
                ]
              }
            }
          }
        });

        const result = await callTool(conn.client, TOOL, {});

        expect(parseText(result)[0].isMyTurn).toBe(expected);
      }
    );

    it('rejects an unknown status', async () => {
      const result = await callTool(conn.client, TOOL, { status: 'canceled' });

      expect(result.isError).toBe(true);
      expect(runbook.graphql).not.toHaveBeenCalled();
    });
  });

  describe('reject-process', () => {
    const TOOL = 'runbook-reject-process';
    const rejected = {
      runState: {
        uid: 'rs_1',
        status: 'in_progress',
        rejectedAt: '2026-10-02T00:00:00Z',
        currentArticle: { uid: 'ar_1', name: 'Step 1' }
      },
      comment: {
        uid: 'cm_1',
        body: 'Fix the amount',
        article: { uid: 'ar_2', name: 'Step 2' },
        targetArticle: { uid: 'ar_1', name: 'Step 1' },
        createdAt: '2026-10-02T00:00:00Z'
      },
      success: true,
      errors: [] as unknown[]
    };

    it('is listed as a destructive tool', async () => {
      const { tools } = await conn.client.listTools();
      const tool = tools.find((t) => t.name === TOOL);
      expect(tool?.inputSchema.required).toEqual([
        'runStateUid',
        'articleUid',
        'comment'
      ]);
      expect(tool?.annotations?.readOnlyHint).toBe(false);
      expect(tool?.annotations?.destructiveHint).toBe(true);
    });

    it('rejects the process to the default step', async () => {
      respondToGraphql(runbook, {
        [rejectRunStateQuery]: { rejectRunState: rejected }
      });

      const result = await callTool(conn.client, TOOL, {
        runStateUid: 'rs_1',
        articleUid: 'ar_2',
        comment: 'Fix the amount'
      });

      expect(variablesOf(runbook, rejectRunStateQuery)).toEqual([
        { uid: 'rs_1', articleUid: 'ar_2', comment: 'Fix the amount' }
      ]);
      expect(result.isError).toBeFalsy();
      expect(parseText(result)).toEqual({
        runState: rejected.runState,
        comment: rejected.comment
      });
    });

    it('does not pass a target step', async () => {
      respondToGraphql(runbook, {
        [rejectRunStateQuery]: { rejectRunState: rejected }
      });

      await callTool(conn.client, TOOL, {
        runStateUid: 'rs_1',
        articleUid: 'ar_3',
        comment: 'Fix the amount',
        targetArticleUid: 'ar_1'
      });

      expect(variablesOf(runbook, rejectRunStateQuery)).toEqual([
        {
          uid: 'rs_1',
          articleUid: 'ar_3',
          comment: 'Fix the amount'
        }
      ]);
    });

    it('asks to read the process again when the rejection fails', async () => {
      respondToGraphql(runbook, {
        [rejectRunStateQuery]: {
          rejectRunState: {
            runState: null,
            comment: null,
            success: false,
            errors: [{ attribute: 'base', message: 'The process has changed' }]
          }
        }
      });

      const result = await callTool(conn.client, TOOL, {
        runStateUid: 'rs_1',
        articleUid: 'ar_2',
        comment: 'Fix the amount'
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/The process has changed/);
      expect(result.content[0].text).toMatch(/runbook-get-process/);
    });

    it('requires a comment', async () => {
      const result = await callTool(conn.client, TOOL, {
        runStateUid: 'rs_1',
        articleUid: 'ar_2'
      });

      expect(result.isError).toBe(true);
      expect(runbook.graphql).not.toHaveBeenCalled();
    });
  });

  describe('finish-process', () => {
    const TOOL = 'runbook-finish-process';

    it('is listed as a write tool that needs a run state', async () => {
      const { tools } = await conn.client.listTools();
      const tool = tools.find((t) => t.name === TOOL);
      expect(tool?.inputSchema.required).toEqual(['runStateUid']);
      expect(tool?.annotations?.readOnlyHint).toBe(false);
    });

    it('finishes the process and returns the finish message', async () => {
      respondToGraphql(runbook, {
        [finishProcessQuery]: {
          finishProcess: {
            runState: {
              uid: 'rs_1',
              status: 'completed',
              readyToFinish: false,
              createdAt: '2026-10-01T00:00:00Z',
              completedAt: '2026-10-03T00:00:00Z'
            },
            finishMessage: 'All done',
            success: true,
            errors: []
          }
        }
      });

      const result = await callTool(conn.client, TOOL, { runStateUid: 'rs_1' });

      expect(variablesOf(runbook, finishProcessQuery)).toEqual([
        { uid: 'rs_1' }
      ]);
      expect(result.isError).toBeFalsy();
      expect(parseText(result)).toEqual({
        runState: { uid: 'rs_1', status: 'completed' },
        message: 'All done'
      });
    });

    it('returns the errors when some steps are not done', async () => {
      respondToGraphql(runbook, {
        [finishProcessQuery]: {
          finishProcess: {
            runState: null,
            finishMessage: null,
            success: false,
            errors: [{ attribute: 'base', message: 'Uncompleted tasks exist' }]
          }
        }
      });

      const result = await callTool(conn.client, TOOL, { runStateUid: 'rs_1' });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/Uncompleted tasks exist/);
      expect(result.content[0].text).toMatch(/runbook-get-process/);
    });
  });

  describe('upload-run-state-file', () => {
    const presigned = { uid: 'fi_1', upload_url: 'https://s3.example/put' };

    it('requests a presigned URL with the content type', async () => {
      runbook.api.mockResolvedValue(presigned);

      const result = await callTool(
        conn.client,
        'runbook-upload-run-state-file',
        {
          filename: 'doc.pdf',
          content_type: 'application/pdf'
        }
      );

      expect(runbook.api).toHaveBeenCalledWith({
        path: 'run_state_attachment_files/presigned_url',
        method: 'POST',
        data: { filename: 'doc.pdf', content_type: 'application/pdf' }
      });
      expect(parseText(result)).toEqual(presigned);
    });

    it('omits content_type when not given', async () => {
      runbook.api.mockResolvedValue(presigned);

      await callTool(conn.client, 'runbook-upload-run-state-file', {
        filename: 'doc.pdf'
      });

      expect(runbook.api).toHaveBeenCalledWith(
        expect.objectContaining({ data: { filename: 'doc.pdf' } })
      );
    });
  });
});
