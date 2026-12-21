export default `
query GetMyRunStates(
    $status: RunStateStatus!
    $first: Int = 20
    $offset: Int = null
  ) {
    loginUser {
      runStates(status: $status, first: $first, offset: $offset) {
        nodes {
          uid
          status
          createdAt
          completedAt
          rejectedAt
          readyToFinish
          currentArticle {
            uid
            name
            hasAssignees
          }
          book {
            uid
            name
          }
        }
      }
    }
  }
`;
