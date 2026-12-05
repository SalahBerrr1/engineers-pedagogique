import { prisma } from "@/lib/prisma";

/**
 * Centralized Notification Event System helper.
 * Records an EmailOutbox entry and, when a matching User exists,
 * creates an in-app Notification record as well.
 *
 * Supports optional localized subject/body objects ({ en, fr, ar }) with
 * fallback to the existing string language when locale is unavailable.
 */
function resolveLocalizedText(value, locale = "en") {
  if (value && typeof value === "object") {
    return String(
      value[locale] || value.en || value.fr || value.ar || ""
    );
  }
  return String(value || "");
}

export async function sendNotification(
  eventType,
  recipientEmail,
  subject,
  body,
  options = {}
) {
  const normalizedEmail = String(recipientEmail || "").trim().toLowerCase();
  if (!normalizedEmail) {
    return { emailOutbox: null, notification: null };
  }

  const locale = ["en", "fr", "ar"].includes(options?.locale)
    ? options.locale
    : "en";
  const resolvedSubject =
    resolveLocalizedText(subject, locale) || String(eventType || "Notification");
  const resolvedBody = resolveLocalizedText(body, locale);

  const emailOutbox = await prisma.emailOutbox.create({
    data: {
      to: normalizedEmail,
      subject: resolvedSubject,
      body: resolvedBody,
    },
  });

  let notification = null;
  const recipientUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (recipientUser) {
    const title = eventType
      ? `[${String(eventType).toUpperCase()}] ${resolvedSubject}`
      : resolvedSubject;
    notification = await prisma.notification.create({
      data: {
        userId: recipientUser.id,
        title,
        message: resolvedBody,
      },
    });
  }

  return { emailOutbox, notification };
}
