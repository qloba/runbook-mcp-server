export type RunState = {
  uid: string;
  readyToFinish: boolean;
  status: string;
  createdAt: string;
  completedAt: string | null;
  currentArticle: {
    uid: string;
    name: string;
  };
  processedArticles: Array<{
    article: {
      uid: string;
      name: string;
    };
    properties: Array<{
      propId: string;
      propName: string;
      propCode: string;
      propType: string;
      value: string | null;
    }>;
  }>;
};

export type ArticleWithProperties = {
  uid: string;
  name: string;
  bodyMarkdown: string;
  hasAssignees: boolean;
  isAssigned: boolean;
  createdAt: string;
  updatedAt: string;
  properties: Array<{
    propId: string;
    propName: string;
    propCode: string;
    propType: string;
    required: boolean;
    readOnly: boolean;
  }>;
};

export type GetArticleWithPropertiesQuery = {
  node: {
    __typename: 'Article';
    uid: string;
  } & ArticleWithProperties;
};

export type RunProcessMutation = {
  runProcess: {
    runState: {
      uid: string;
      readyToFinish: boolean;
      status: string;
      createdAt: string;
      completedAt: string | null;
    };
    nextArticle: ArticleWithProperties;
    success: boolean;
    errors: Array<{
      attribute: string;
      message: string;
      error: string;
    }>;
  };
};

export type RunProcessMutationVariables = {
  bookUid: string;
  propertyValues: Array<{
    propId: string;
    value: string | null;
  }>;
};

export type FinishProcessMutation = {
  finishProcess: {
    runState: {
      uid: string;
      readyToFinish: boolean;
      status: string;
      createdAt: string;
      completedAt: string | null;
    };
    finishMessage: string | null;
    success: boolean;
    errors: Array<{
      attribute: string;
      message: string;
    }>;
  };
};

export type FinishProcessMutationVariables = {
  uid: string;
};

export type UpdateRunStateMutation = {
  updateRunState: {
    runState: {
      uid: string;
      readyToFinish: boolean;
      status: string;
      createdAt: string;
      completedAt: string | null;
    };
    nextArticle: ArticleWithProperties;
    isAssignee: boolean;
    success: boolean;
    errors: Array<{
      attribute: string;
      message: string;
      error: string;
    }>;
  };
};

export type UpdateRunStateMutationVariables = {
  uid: string;
  articleUid: string;
  propertyValues: Array<{
    propId: string;
    value: string | null;
  }>;
};

export type Article = {
  uid: string;
  name: string;
  slug: string;
  id: string;
  bodyMarkdown: string;
  createdAt: string;
  updatedAt: string;
  allCategories: Array<{
    uid: string;
    name: string;
  }>;
  folder: {
    uid: string;
    name: string;
  };
  book: {
    uid: string;
    name: string;
    bookType: string;
  };
};

export type Book = {
  uid: string;
  name: string;
  pathname: string;
  description: string | null;
  bookType: string;
  rootFolder: {
    uid: string;
  };
  initialArticle: {
    uid: string;
    name: string;
  };
  workspace: {
    uid: string;
    name: string;
    description: string | null;
  };
};
export type GetArticleQuery = {
  node: {
    __typename: 'Article';
  } & Article;
};

export type GetArticleByPathQuery = {
  book: {
    article: Article;
  };
};

export type GetBookQuery = {
  node: {
    __typename: 'Book';
  } & Book;
};

export type GetBookByPathQuery = {
  book: Book;
};

export type ContentFolderNode = {
  __typename: 'ContentFolderNode';
  nodeType: string;
  uid: string;
  name: string;
};

export type ContentArticleNode = {
  __typename: 'ContentArticleNode';
  nodeType: string;
  uid: string;
  name: string;
};

export type ContentNode = ContentFolderNode | ContentArticleNode;

export type GetFolderQuery = {
  node: {
    __typename: 'Folder';
    uid: string;
    name: string;
    ancestors: Array<{
      uid: string;
      name: string;
    }>;
    children: {
      nodes: Array<ContentNode>;
    };
  };
};

export type GetRunStateQuery = {
  node: RunState & {
    __typename: 'RunState';
    assignedArticle: {
      uid: string;
      name: string;
      processed: boolean;
    } | null;
    rejectedAt: string | null;
    comments: Array<RunStateComment>;
    canReject: boolean;
    rejectableArticles: Array<ArticleRef>;
    defaultRejectArticle: ArticleRef | null;
    book: Book;
  };
};

export type ArticleRef = {
  uid: string;
  name: string;
};

export type RunStateComment = {
  uid: string;
  body: string;
  user?: { name: string } | null;
  article: ArticleRef | null;
  targetArticle: ArticleRef | null;
  createdAt: string;
};

export type RejectRunStateMutation = {
  rejectRunState: {
    runState: {
      uid: string;
      status: string;
      rejectedAt: string | null;
      currentArticle: ArticleRef | null;
    } | null;
    comment: RunStateComment | null;
    success: boolean;
    errors: MutationErrors;
  };
};

export type RejectRunStateMutationVariables = {
  uid: string;
  articleUid: string;
  comment: string;
  targetArticleUid?: string | null;
};

export type GetMyRunStatesQuery = {
  loginUser: {
    runStates: {
      nodes: Array<{
        uid: string;
        status: string;
        createdAt: string;
        completedAt: string | null;
        rejectedAt: string | null;
        currentArticle: ArticleRef | null;
        book: ArticleRef;
      }>;
    };
  };
};

export type GetAssignedRunStatesQuery = {
  loginUser: {
    assignedRunStates: {
      nodes: Array<{
        uid: string;
        readyToFinish: boolean;
        status: string;
        createdAt: string;
        completedAt: string | null;
        user: {
          uid: string;
          name: string;
        };
        book: {
          uid: string;
          name: string;
          description: string | null;
        };
      }>;
    };
  };
};

export type MutationErrors = Array<{
  attribute: string;
  message: string;
}>;

export type ArticleProperty = {
  propId: string;
  propName: string;
  propType: string;
  required: boolean;
  readOnly: boolean;
  defaultSource: string | null;
  defaultValue: string | null;
  options: string[] | null;
};

export type CreateArticleMutation = {
  createArticle: {
    article: {
      uid: string;
      id: string;
      properties: ArticleProperty[];
      book: {
        bookType: string;
      };
    } | null;
    success: boolean;
    errors: Array<{
      attribute: string;
      message: string;
    }>;
  };
};

export type CreateArticleMutationVariables = {
  bookUid: string;
  folderUid?: string | null;
  name: string;
  bodyMarkdown?: string | null;
  categoryUids?: Array<string> | null;
};

export type UpdateArticleMutation = {
  updateArticle: {
    article: {
      uid: string;
      id: string;
      properties: ArticleProperty[];
      book: {
        bookType: string;
      };
    } | null;
    success: boolean;
    errors: Array<{
      attribute: string;
      message: string;
    }>;
  };
};

export type UpdateArticleMutationVariables = {
  uid: string;
  name?: string | null;
  bodyMarkdown?: string | null;
  categoryUids?: Array<string> | null;
};

export type Workspace = {
  uid: string;
  name: string;
  description: string | null;
  canManage: boolean;
};

export type GetWorkspacesQuery = {
  organization: {
    workspaces: {
      nodes: Workspace[];
    };
  };
};

export type BookSettings = {
  uid: string;
  name: string;
  pathname: string;
  description: string | null;
  bookType: string;
  finishMessage: string | null;
  showConfirmation: boolean;
  hideFolders: boolean;
  isHidden: boolean;
  rootFolder: {
    uid: string;
  };
  initialArticle: {
    uid: string;
    name: string;
  };
  workspace: {
    uid: string;
    name: string;
  };
};

export type CreateBookMutation = {
  createBook: {
    book: BookSettings | null;
    success: boolean;
    errors: MutationErrors;
  };
};

export type CreateBookMutationVariables = {
  workspaceUid: string;
  name: string;
  pathname: string;
  bookType: string;
  description?: string;
  finishMessage?: string;
};

export type UpdateBookMutation = {
  updateBook: {
    book: BookSettings | null;
    success: boolean;
    errors: MutationErrors;
  };
};

export type UpdateBookMutationVariables = {
  uid: string;
  name?: string;
  pathname?: string;
  description?: string | null;
  finishMessage?: string | null;
  showConfirmation?: boolean;
  hideFolders?: boolean;
  isHidden?: boolean;
};

export type CreateFolderMutation = {
  createFolder: {
    folder: {
      uid: string;
      name: string;
      executionOrder: string;
    } | null;
    success: boolean;
    errors: MutationErrors;
  };
};

export type CreateFolderMutationVariables = {
  bookUid: string;
  parentUid?: string;
  name: string;
  executionOrder?: string;
};

export type OrderArticlesMutation = {
  orderArticles: {
    success: boolean;
    errors: MutationErrors;
  };
};

export type OrderArticlesMutationVariables = {
  folderUid: string;
  sourceUid: string;
  moveBefore?: string;
};

export type MoveArticleMutation = {
  moveArticle: {
    success: boolean;
    errors: MutationErrors;
  };
};

export type MoveArticleMutationVariables = {
  uid: string;
  bookUid: string;
  folderUid: string;
};

export type BookProperty = ArticleProperty & {
  article: {
    uid: string;
    name: string;
  };
};

export type GetBookPropertiesQuery = {
  node: {
    __typename: 'Book';
    uid: string;
    name: string;
    bookType: string;
    properties: BookProperty[];
  } | null;
};
