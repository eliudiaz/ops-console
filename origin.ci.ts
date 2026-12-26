import { origin } from "@origin/ci";

origin({
  on: {
    pull_request: true,
    push: { branches: ["main"] },
  },
  jobs: {
    test: {
      image: "node:22",
      steps: [
        "npm ci",
        "npm run lint",
        "npm run typecheck",
        "npm test",
        "npm run build",
      ],
    },
    e2e: {
      image: "node:22",
      steps: [
        "npm ci",
        "npx playwright install --with-deps chromium",
        "npm run test:e2e",
      ],
    },
  },
});
