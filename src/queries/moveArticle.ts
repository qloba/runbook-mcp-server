export default `
  mutation moveArticle($uid: ID!, $bookUid: ID!, $folderUid: ID) {
    moveArticle(
      input: { uid: $uid, bookUid: $bookUid, folderUid: $folderUid }
    ) {
      success
      errors {
        attribute
        message
      }
    }
  }
`;
