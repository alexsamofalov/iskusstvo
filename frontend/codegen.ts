import type { CodegenConfig } from "@graphql-codegen/cli";

/**
 * Types for every GraphQL document in src/, from the schema the backend writes.
 * Run `pnpm codegen` after changing a query or the schema; the output in src/gql is committed,
 * because the frontend image is built without the backend folder.
 */
const config: CodegenConfig = {
  schema: "../backend/schema/schema.gql",
  documents: ["src/**/*.{ts,tsx}", "!src/gql/**"],
  ignoreNoDocuments: true,
  generates: {
    "src/gql/": {
      preset: "client",
      config: {
        documentMode: "string",
        useTypeImports: true,
        enumsAsTypes: true,
      },
      presetConfig: { fragmentMasking: false },
    },
  },
};

export default config;
