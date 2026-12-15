import mongoose from "mongoose";
import config from "../config";
import EmailOutbox from "./entity";
import { IDemoInboxMessageDto } from "./interface";

class DemoInboxService {
  // Only the messages caused by this browser (its inbox cookie), sent within
  // the cookie's lifetime: never anyone else's, never a list of addresses.
  async listForInbox(inboxTokenHash: string): Promise<IDemoInboxMessageDto[]> {
    const since = new Date(Date.now() - config.demoInbox.cookieMaxAgeSeconds * 1000);
    const messages = await EmailOutbox.find({
      inboxTokenHash,
      createdAt: mongoose.trusted({ $gt: since }),
    })
      .sort({ createdAt: -1 })
      .limit(config.demoInbox.maxMessages)
      .lean();
    return messages.map((message) => ({
      id: String(message._id),
      to: message.to,
      subject: message.subject,
      text: message.text,
      sentAt: message.createdAt.toISOString(),
    }));
  }
}

export const demoInboxService = new DemoInboxService();
