export default `
  fragment BookSettings on Book {
    uid
    name
    pathname
    description
    bookType
    finishMessage
    showConfirmation
    hideFolders
    isHidden
    rootFolder {
      uid
    }
    initialArticle {
      uid
      name
    }
    workspace {
      uid
      name
    }
  }
`;
