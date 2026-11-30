import { client, db } from "../../src/db";
import { ingest } from "../../src/services/feeds";
const fetched: string[] = [];
async function main() {
  await ingest(
    db,
    async (url) => {
      fetched.push(url);
      if (process.argv[2] === "hold") {
        process.stdin.resume();
        process.stdout.write("READY\n");
        await new Promise<void>(() => {});
      }
      return url.includes("cisa.gov")
        ? '{"vulnerabilities":[]}'
        : "<rss><channel><title>Synthetic fixture</title></channel></rss>";
    },
    () => new Date(Number(process.argv[3])),
    () => 0,
  );
  process.stdout.write(JSON.stringify(fetched));
}
void main()
  .catch(() => {
    process.exitCode = 1;
  })
  .finally(() => client.close());
