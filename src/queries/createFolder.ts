export default `
  mutation createFolder(
    $bookUid: ID!
    $parentUid: ID
    $name: String!
    $executionOrder: String
  ) {
    createFolder(
      input: {
        bookUid: $bookUid
        parentUid: $parentUid
        name: $name
        executionOrder: $executionOrder
      }
    ) {
      folder {
        uid
        name
        executionOrder
      }
      success
      errors {
        attribute
        message
      }
    }
  }
`;
