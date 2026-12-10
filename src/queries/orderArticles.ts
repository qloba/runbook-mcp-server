export default `
  mutation orderArticles($folderUid: ID!, $sourceUid: ID!, $moveBefore: ID) {
    orderArticles(
      input: {
        folderUid: $folderUid
        sourceUid: $sourceUid
        moveBefore: $moveBefore
      }
    ) {
      success
      errors {
        attribute
        message
      }
    }
  }
`;
