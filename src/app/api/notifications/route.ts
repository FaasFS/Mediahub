import { route } from "@/server/api";
import { db } from "@/server/db";

export const GET = route({ auth: "user" }, async ({ user }) => {
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  return { items, unread };
});

/** Marks everything as read. */
export const POST = route({ auth: "user" }, async ({ user }) => {
  await db.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
});
