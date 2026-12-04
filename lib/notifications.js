import { prisma } from "@/lib/prisma";

/**
 * Centralized Notification Event System helper.
 * Records an EmailOutbox entry and, when a matching User exists,
 * creates an in-app Notification record as well.
 */
export async function sendNotification(
  eventType,
  recipientEmail,
  subject,
  body
) {
  const normalizedEmail = String(recipientEmail || "").trim().toLowerCase();
  if (!normalizedEmail) {
    return { emailOutbox: null, notification: null };
  }

  const emailOutbox = await prisma.emailOutbox.create({
    data: {
      to: normalizedEmail,
      subject: String(subject || eventType || "Notification"),
      body: String(body || ""),
    },
  });

  let notification = null;
  const recipientUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (recipientUser) {
    const title = eventType
      ? `[${String(eventType).toUpperCase()}] ${subject}`
      : String(subject || "Notification");
    notification = await prisma.notification.create({
      data: {
        userId: recipientUser.id,
        title,
        message: String(body || ""),
      },
    });
  }

  return { emailOutbox, notification };
}
