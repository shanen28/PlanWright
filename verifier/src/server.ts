import { buildApp } from "./app";

const port = Number(process.env.VERIFIER_PORT ?? 4001);
buildApp()
  .listen({ port, host: "0.0.0.0" })
  .then(() => console.log(`verifier listening on :${port}`));
