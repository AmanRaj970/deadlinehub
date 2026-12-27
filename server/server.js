import { createApp } from "./app.js";
import { prisma } from "./src/db.js";

const app = createApp();
const port = Number(process.env.PORT || 5000);
const server = app.listen(port, () =>
  console.log("DeadlineHub listening on port", port),
);
let closing = false;
function close() {
  if (closing) return;
  closing = true;
  server.close(async () => {
    await prisma.$disconnect();
  });
}
process.once("SIGTERM", close);
process.once("SIGINT", close);
