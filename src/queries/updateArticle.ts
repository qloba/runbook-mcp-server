import ArticleProperty from './ArticleProperty';
export default `
  ${ArticleProperty}
  mutation updateArticle(
    $uid: ID!
    $name: String
    $bodyMarkdown: String
    $categoryUids: [ID!]
  ) {
    updateArticle(
      input: {
        uid: $uid
        name: $name
        bodyMarkdown: $bodyMarkdown
        isPublished: true
        categoryUids: $categoryUids
        createHistory: true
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
