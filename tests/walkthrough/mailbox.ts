import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import mongoose from "mongoose";
import { assertTestDatabase } from "../support/db-guard";

// The members' mailboxes, as far as the walkthrough has any: nothing is
// sent there, and email_outbox of the walkthrough database is the only place
// that keeps the whole message (D48). No page and no route shows one.

interface Message {
  template: string;
  recipient: string;
  subject: string;
  text: string;
  result: string;
  createdAt: Date;
}

async function withOutbox<T>(read: (outbox: mongoose.mongo.Collection<Message>) => Promise<T>) {
  const database = process.env.MONGODB_WALKTHROUGH_DB_NAME;
  assertTestDatabase(database, "_walkthrough");
  const client = new mongoose.mongo.MongoClient(process.env.MONGODB_URI!);
  try {
    return await read(client.db(database).collection<Message>("email_outbox"));
  } finally {
    await client.close();
  }
}

// Newest first.
export const emailsTo = (address: string) =>
  withOutbox((outbox) => outbox.find({ recipient: address }).sort({ createdAt: -1, _id: -1 }).toArray());

export const codeIn = (message: { text: string }) => {
  const code = /code is (\d{6})/.exec(message.text)?.[1];
  if (!code) throw new Error("This email has no 6-digit code");
  return code;
};

// The code of the newest such email, waited for: some are sent just after
// the page has its answer. `after` leaves out the ones from before.
export async function codeSentTo(address: string, kind: "verification_code" | "password_reset_code", after = 0) {
  let code = "";
  await expect
    .poll(async () => {
      const found = (await emailsTo(address)).find((message) => message.template === kind && message.result === "kept" && message.createdAt.getTime() >= after);
      if (found) code = codeIn(found);
      return Boolean(found);
    }, { message: `${kind} emailed` })
    .toBe(true);
  return code;
}

// Not on the page, in its source, or in what this tab keeps.
export async function expectCodeNowhere(page: Page, code: string) {
  const kept = await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, document.cookie]));
  const places = { text: await page.locator("body").innerText(), source: await page.content(), storage: kept, address: page.url() };
  // Not the code itself in the message: the results file is public.
  expect(Object.entries(places).filter(([, text]) => text.includes(code)).map(([place]) => place), "places that show the code").toEqual([]);
}

// The next email fails, as if the email service were down.
export function failNextEmail() {
  execFileSync("npm", ["run", "--silent", "db:walkthrough-email-fault"], { env: process.env });
}
