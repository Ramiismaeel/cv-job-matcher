/**
 * Prints a bcrypt hash for AUTH_USERS.
 *   pnpm hash-password            (prompts, input hidden)
 *   pnpm hash-password 's3cret'   (argument; ends up in shell history)
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import bcrypt from "bcryptjs";

const COST = 12;

async function promptHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  process.stdout.write(question);
  muted = true;
  const answer = await new Promise<string>((resolve) => rl.question("", resolve));
  rl.close();
  process.stdout.write("\n");
  return answer;
}

async function main(): Promise<void> {
  let password = process.argv[2];
  if (!password) {
    password = await promptHidden("Passwort: ");
    const repeat = await promptHidden("Passwort wiederholen: ");
    if (password !== repeat) throw new Error("Passwords do not match.");
  }
  if (password.length < 12) {
    console.warn("Warning: use at least 12 characters for an internet-facing app.");
  }
  const hash = await bcrypt.hash(password, COST);
  console.log(hash);
  // `$` escaped for .env files: Next.js would otherwise expand `$…` inside the hash.
  const escaped = hash.replaceAll("$", "\\$");
  console.log(`\nAUTH_USERS=[{"username":"admin","passwordHash":"${escaped}"}]`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
