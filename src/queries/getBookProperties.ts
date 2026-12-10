export default `
  query getBookProperties($bookUid: ID!) {
    node(id: $bookUid) {
      ... on Book {
        __typename
        uid
        name
        bookType
        properties(includeDrafts: true) {
          article {
            uid
            name
          }
          propId
          propName
          propType
          required
          readOnly
          defaultSource
          defaultValue
          options
        }
      }
    }
  }
`;
