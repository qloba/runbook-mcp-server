export default `
  query getWorkspaces($manageable: Boolean) {
    organization {
      workspaces(manageable: $manageable, first: 100) {
        nodes {
          uid
          name
          description
          canManage
        }
      }
    }
  }
`;
