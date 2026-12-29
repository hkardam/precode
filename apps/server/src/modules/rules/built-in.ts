import { withRulePaths } from '@cadence/contracts';
import type { RuleFile } from '../../db/schema.ts';

export interface BuiltInTemplate {
  id: string;
  name: string;
  description: string;
  files: RuleFile[];
}

/** Without paths, a rule is for everything. */
const rule = (name: string, content: string, paths: string[] = []): RuleFile => ({
  kind: 'rule',
  name,
  content: withRulePaths(content.trimStart(), paths),
});
const skill = (name: string, description: string, content: string): RuleFile => ({
  kind: 'skill',
  name,
  content: `---\nname: ${name}\ndescription: ${description}\n---\n${content}`,
});

/** Sample templates that everyone has. Their ids stay the same, and are not uuids like those of saved ones. */
export const builtInTemplates: BuiltInTemplate[] = [
  {
    id: 'node-react',
    name: 'Node.js backend + React frontend',
    description: 'A starting point for a TypeScript web app: a Node.js API and a React client.',
    files: [
      rule(
        'general',
        `
# General

- Write TypeScript with \`strict\` on. Don't use \`any\`; use \`unknown\` and narrow it.
- Name things after what they are for. Avoid abbreviations.
- Prefer small functions with early returns over nested conditions.
- Delete unused code instead of commenting it out.
- Comments explain why, not what.
- Ask before adding a dependency. Check first whether the platform or an installed package already does it.
- Run the type check, linter and tests before calling work finished.
`,
      ),
      rule(
        'backend-node',
        `
# Node.js backend

## Structure

- Keep three layers apart: routes read the request and write the response, services hold the business rules, and repositories talk to the database.
- Services never see request or response objects.
- Group files by feature (\`modules/orders\`), not by kind (\`controllers\`).

## Input and errors

- Validate every body, query and path parameter with a schema at the edge.
- Throw typed errors from services, and turn them into responses in one error handler.
- Never send stack traces or database messages to the client.
- Use \`async\`/\`await\`, and never leave a promise unhandled.

## Data

- Use parameterised queries or the ORM. Never build SQL from strings.
- Wrap writes that belong together in a transaction.
- Change the schema only through migrations.
- Return pages from endpoints whose lists can grow.
`,
        ['server/**', 'backend/**'],
      ),
      rule(
        'frontend-react',
        `
# React frontend

## Components

- Write function components with typed props. One main component per file.
- Keep components small. Move logic that isn't about rendering into hooks or plain functions.
- Work out values while rendering instead of copying props into state.
- Use effects only to synchronise with something outside React, and clean up after them.
- Give list items a stable key from the data, not their index.

## Data

- Load server data through the query library, not with \`fetch\` in effects.
- Always handle loading, empty and error states.
- Keep state as close as possible to where it is used.

## Accessibility

- Use the right element: a \`button\` for actions, a link for navigation.
- Give every input a label, and make everything work with the keyboard.
`,
        ['client/**', 'frontend/**'],
      ),
      rule(
        'security',
        `
# Security

- Never commit secrets. Read them from the environment, and validate them at startup.
- Check on the server that the person may do what they ask, on every request. Hiding a button is not enough.
- Keep session tokens in \`HttpOnly\`, \`Secure\` cookies, not in \`localStorage\`.
- Don't use \`dangerouslySetInnerHTML\` with content that people can write.
- Never log passwords, tokens or personal data.
`,
      ),
      rule(
        'testing',
        `
# Testing

- Test behaviour, not implementation details.
- Every bug fix comes with a test that fails without it.
- Test the API through HTTP against a real test database.
- Find elements in React tests by role and label, the way people do.
- Tests don't depend on each other, on their order or on the network.
`,
        ['**/*.{test,spec}.{ts,tsx}'],
      ),
      skill(
        'add-api-endpoint',
        'Adds an endpoint to the Node.js API. Use when a feature needs a new route or a change to an existing one.',
        `
# Add an API endpoint

1. Look at a similar module and follow its structure.
2. Define the request and response schemas where the client can share them.
3. Write the service function, including the permission check.
4. Add the route. It only validates, calls the service and responds.
5. If the data changes, write a migration.
6. Test the normal case, invalid input, a missing record and someone without access.
7. Run the type check and tests.
`,
      ),
      skill(
        'add-react-feature',
        'Builds a screen or component in the React client. Use when adding or changing something people see.',
        `
# Add a React feature

1. Look for an existing component that already does part of it.
2. Add the API call and its query or mutation hook.
3. Build the component, with its loading, empty and error states.
4. After a mutation, refresh the queries it affects.
5. Check it with the keyboard, on a narrow screen and in both themes.
6. Test what people do with it, not how it is built.
`,
      ),
      skill(
        'review-changes',
        'Reviews a change before it is merged. Use when asked to review code or to check finished work.',
        `
# Review changes

1. Read the task, then the whole diff.
2. Look for problems in this order: correctness, security, missing tests, readability.
3. For every problem name the file and line, what goes wrong, and a suggested fix.
4. Say what must change before merging, and what is only a suggestion.
5. Don't comment on formatting that the tools take care of.
`,
      ),
    ],
  },
];
