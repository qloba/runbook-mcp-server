import BookSettings from './BookSettings';
export default `
  ${BookSettings}
  mutation createBook(
    $workspaceUid: ID!
    $name: String!
    $pathname: String!
    $bookType: String!
    $description: String
    $finishMessage: String
  ) {
    createBook(
      input: {
        workspaceUid: $workspaceUid
        name: $name
        pathname: $pathname
        bookType: $bookType
        description: $description
        finishMessage: $finishMessage
      }
    ) {
      book {
        ...BookSettings
      }
      success
      errors {
        attribute
        message
      }
    }
  }
`;
