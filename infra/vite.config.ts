import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      dev: {
        cwd: "..",
        cache: false,
        command: "alchemy dev infra/alchemy.run.ts",
      },
      "destroy:dev": {
        cwd: "..",
        cache: false,
        command: "alchemy destroy infra/alchemy.run.ts --stage dev_$USER",
      },
      "deploy:staging": {
        cwd: "..",
        cache: false,
        command: "alchemy deploy infra/alchemy.run.ts --stage staging",
      },
      "deploy:prod": {
        cwd: "..",
        cache: false,
        command: "alchemy deploy infra/alchemy.run.ts --stage prod",
      },
      "destroy:staging": {
        cwd: "..",
        cache: false,
        command: "alchemy destroy infra/alchemy.run.ts --stage staging",
      },
      "destroy:prod": {
        cwd: "..",
        cache: false,
        command: "alchemy destroy infra/alchemy.run.ts --stage prod",
      },
    },
  },
});
