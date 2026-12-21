export default `
mutation rejectRunState(
  $uid: ID!
  $articleUid: ID!
  $comment: String!
) {
  rejectRunState(
    input: {
      uid: $uid
      articleUid: $articleUid
      comment: $comment
    }
  ) {
    runState {
      uid
      status
      rejectedAt
      currentArticle {
        uid
        name
      }
    }
    comment {
      uid
      body
      article {
        uid
        name
      }
      targetArticle {
        uid
        name
      }
      createdAt
    }
    success
    errors {
      attribute
      message
    }
  }
}
`;
