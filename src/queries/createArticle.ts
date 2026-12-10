import ArticleProperty from './ArticleProperty';
export default `
  ${ArticleProperty}
  mutation createArticle(
    $bookUid: ID!
    $folderUid: ID
    $name: String!
    $bodyMarkdown: String
    $categoryUids: [ID!]
  ) {
    createArticle(
      input: {
        bookUid: $bookUid
        folderUid: $folderUid
        name: $name
        bodyMarkdown: $bodyMarkdown
        isPublished: true
        categoryUids: $categoryUids
      }
    ) {
      article {
        uid
        id
        properties {
          ...ArticleProperty
        }
        book {
          bookType
        }
      }
      success
      errors {
        attribute
        message
      }
    }
  }
`;
