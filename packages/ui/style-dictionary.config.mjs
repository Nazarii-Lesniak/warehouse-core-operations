import StyleDictionary from "style-dictionary";
import { fileHeader, formattedVariables } from "style-dictionary/utils";

const styleDictionary = new StyleDictionary({
  source: ["tokens/**/*.tokens.json"],
  hooks: {
    formats: {
      "css/tailwind-v4-light": async ({ dictionary, options, file }) => {
        const header = await fileHeader({ file, options });
        const variables = formattedVariables({
          format: "css",
          dictionary,
          outputReferences: options?.outputReferences,
          usesDtcg: options?.usesDtcg,
          formatting: {
            indentation: "  ",
          },
        });

        return [
          header.trimEnd(),
          ":root {",
          variables,
          "}",
          "",
          "@theme {",
          variables,
          "}",
          "",
        ].join("\n");
      },
    },
  },
  platforms: {
    css: {
      transformGroup: "css",
      buildPath: "src/generated/",
      files: [
        {
          destination: "tokens.css",
          format: "css/tailwind-v4-light",
        },
      ],
    },
  },
});

await styleDictionary.buildAllPlatforms();
