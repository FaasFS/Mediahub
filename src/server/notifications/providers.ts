import nodemailer from "nodemailer";
import { z } from "zod";
import { fetchJson } from "../net";

export interface Message {
  title: string;
  body: string;
  link: string | null;
}

export interface NotificationProvider<C = unknown> {
  id: string;
  label: string;
  schema: z.ZodType<C>;
  /** Keys that must never be sent back to the browser. */
  secrets: string[];
  send(config: C, m: Message): Promise<void>;
}

const define = <C>(p: NotificationProvider<C>) => p as NotificationProvider;
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const telegram = define({
  id: "telegram",
  label: "Telegram",
  secrets: ["botToken"],
  schema: z.object({
    botToken: z.string().regex(/^\d+:[\w-]{30,}$/, "does not look like a bot token from @BotFather"),
    chatId: z.string().regex(/^(-?\d+|@\w+)$/, "must be a numeric chat id or @channelname"),
  }),
  async send(c, m) {
    await fetchJson(`https://api.telegram.org/bot${c.botToken}/sendMessage`, {
      service: "Telegram",
      method: "POST",
      errorMessage: (b) => (b as { description?: string })?.description,
      body: {
        chat_id: c.chatId,
        parse_mode: "HTML",
        text: `<b>${escapeHtml(m.title)}</b>\n${escapeHtml(m.body)}${m.link ? `\n<a href="${escapeHtml(m.link)}">Open</a>` : ""}`,
      },
    });
  },
});

const discord = define({
  id: "discord",
  label: "Discord",
  secrets: ["webhookUrl"],
  schema: z.object({
    // Restricting the host keeps this field from being used to reach internal services.
    webhookUrl: z.string().regex(/^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/, "must be a Discord webhook URL"),
  }),
  async send(c, m) {
    await fetchJson(c.webhookUrl, {
      service: "Discord",
      method: "POST",
      errorMessage: (b) => (b as { message?: string })?.message,
      body: {
        allowed_mentions: { parse: [] },
        embeds: [{ title: m.title.slice(0, 250), description: m.body.slice(0, 2000), color: 0xf5a524, ...(m.link && { url: m.link }) }],
      },
    });
  },
});

const email = define({
  id: "email",
  label: "Email",
  secrets: ["password"],
  schema: z.object({
    host: z.string().min(1),
    port: z.coerce.number().int().min(1).max(65535),
    username: z.string().optional().default(""),
    password: z.string().optional().default(""),
    from: z.string().min(3),
    to: z.string().min(3),
  }),
  async send(c, m) {
    const t = nodemailer.createTransport({
      host: c.host,
      port: c.port,
      secure: c.port === 465,
      // Refuse to send credentials over an unencrypted connection.
      requireTLS: c.port !== 465 && Boolean(c.username),
      auth: c.username ? { user: c.username, pass: c.password } : undefined,
      connectionTimeout: 10_000,
    });
    await t.sendMail({ from: c.from, to: c.to, subject: m.title, text: `${m.body}${m.link ? `\n\n${m.link}` : ""}` });
  },
});

export const PROVIDERS: Record<string, NotificationProvider> = { telegram, discord, email };
