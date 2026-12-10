import BookSettings from './BookSettings';
export default `
  ${BookSettings}
  mutation updateBook(
    $uid: ID!
    $name: String
    $pathname: String
    $description: String
    $finishMessage: String
    $showConfirmation: Boolean
    $hideFolders: Boolean
    $isHidden: Boolean
  ) {
    updateBook(
      input: {
        uid: $uid
        name: $name
        pathname: $pathname
        description: $description
        finishMessage: $finishMessage
        showConfirmation: $showConfirmation
        hideFolders: $hideFolders
        isHidden: $isHidden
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
