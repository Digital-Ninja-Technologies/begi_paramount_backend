import { EmailService } from "../../../common/services/email.service";
import { BadRequestError } from "../../../common/errors/BadRequestError";
import { NotFoundError } from "../../../common/errors/NotFoundError";
import {
  PageOptions,
  pageResult,
  PaginatedResult,
} from "../../../common/utils/pagination";
import { Types } from "mongoose";
import { notificationEmailTemplate } from "../../auth/templates/notification-email.template";
import { NotificationEvent, INotification, ADMIN_NOTIFICATION_EVENTS } from "../models/notification.model";
import {
  NotificationFilters,
  NotificationRepository,
} from "../repositories/notification.repository";

export interface NotificationContent {
  userId: string;
  event: NotificationEvent;
  dedupeKey: string;
  title?: string;
  message?: string;
  emailHtml?: string;
  actionUrl?: string;
  actionLabel?: string;
}

export interface NotificationListResult extends PaginatedResult<INotification> {
  counts: { totalNotifications: number; totalUnreadNotifications: number };
}

export type EmailNotificationResult = "sent" | "skipped" | "failed";

const eventCopy: Record<NotificationEvent, { title: string; message: string }> =
  {
    [NotificationEvent.APPROVAL_NEEDED]: { title: "Approval needed", message: "Your account requires approval before you can use referral features." },
    [NotificationEvent.APPROVED]: { title: "Account approved", message: "Your account is approved and ready to use." },
    [NotificationEvent.REJECTED]: { title: "Account not approved", message: "Your account approval request was not approved." },
    [NotificationEvent.SUSPENDED]: { title: "Account suspended", message: "Your account has been suspended. Contact support for assistance." },
    [NotificationEvent.ACTIVATED]: { title: "Account activated", message: "Your account is active again." },
    [NotificationEvent.PAYOUT_ACCOUNT_CHANGED]: {
      title: "Payout account updated",
      message: "Your payout account details were updated. Withdrawals are paused for the configured security period.",
    },
   
    [NotificationEvent.ADMIN_CONTACT_SUBMITTED]: {
      title: "New contact message",
      message: "A new contact message has been received",
    },
    [NotificationEvent.ADMIN_BILLING_CANCELLATION_ISSUE]: {
      title: "Billing cancellation needs review",
      message: "A Paystack subscription cancellation needs staff attention.",
    },
  };

export class NotificationService {
  private repository = new NotificationRepository();

  async sendEmailNotification(content: NotificationContent): Promise<boolean> {
    return (await this.sendEmailNotificationWithResult(content)) === "sent";
  }

  async sendEmailNotificationWithResult(
    content: NotificationContent,
  ): Promise<EmailNotificationResult> {
    const user = await this.repository.findUserContact(content.userId);
    if (!user?.email) return "skipped";
    const preferenceRecord = await this.repository.getUserPreferences(
      content.userId,
    );
    const prefs = preferenceRecord?.notificationPreferences;
    const paymentEvents = [
      NotificationEvent.UPCOMING_CONTRIBUTION,
      NotificationEvent.INITIAL_PAYMENT_SUCCESS,
      NotificationEvent.INITIAL_PAYMENT_FAILURE,
      NotificationEvent.RECURRING_PAYMENT_SUCCESS,
      NotificationEvent.RECURRING_PAYMENT_FAILURE,
      NotificationEvent.RECURRING_PAYMENT_ACTION_REQUIRED,
      NotificationEvent.PAYMENT_OVERDUE,
      NotificationEvent.GRACE_PERIOD_STARTED,
      NotificationEvent.PAYMENT_RECOVERY_SUCCESS,
    ];
    // Card-expiry and payment-method-recovery notices intentionally bypass reminder preferences because billing action is required.
    const serviceEvents = Object.values(NotificationEvent).filter((event) =>
      event.startsWith("Service"),
    );
    if (
      prefs &&
      ((paymentEvents.includes(content.event) && !prefs.paymentReminders) ||
        (content.event === NotificationEvent.PAYMENT_OVERDUE &&
          !prefs.deficitAlerts) ||
        (serviceEvents.includes(content.event) &&
          !prefs.serviceRequestUpdates) ||
        (content.event === NotificationEvent.PRODUCT_NEWS_OFFERS &&
          !prefs.productNewsOffers))
    )
      return "skipped";
    const { title, message } = this.resolveContent(content);
    const sent = await new EmailService().sendEmail(
      user.email,
      `Journey Home: ${title}`,
      content.emailHtml ||
        notificationEmailTemplate({
          name: user.name || "there",
          title,
          message,
          actionUrl: content.actionUrl,
          actionLabel: content.actionLabel,
        }),
    );
    return sent ? "sent" : "failed";
  }

  async createInAppNotification(
    content: NotificationContent,
  ): Promise<INotification> {
    const { title, message } = this.resolveContent(content);
    return this.repository.createInApp({
      userId: content.userId,
      event: content.event,
      dedupeKey: content.dedupeKey,
      title,
      message,
      actionUrl: content.actionUrl,
      actionLabel: content.actionLabel,
    });
  }

  /** Sends email first (without persisting an email record), then creates the durable in-app notification. */
  async notifyUser(content: NotificationContent): Promise<INotification> {
    const existing = await this.repository.findByDedupeKey(content.dedupeKey);
    if (existing) {
      return this.createInAppNotification(content);
    }
    await this.sendEmailNotification(content);
    return this.createInAppNotification(content);
  }

  async notifyAdmins(content: Omit<NotificationContent, "userId">): Promise<void> {
    const adminIds = await this.repository.findAdminIds();
    await Promise.all(adminIds.map((adminId) => this.createInAppNotification({
      ...content,
      userId: adminId,
      dedupeKey: `${content.dedupeKey}:${adminId}`,
    })));
  }

  async listForOwner(
    userId: string,
    options: PageOptions,
    filters: NotificationFilters,
  ): Promise<NotificationListResult> {
    const result = await this.repository.listForOwner(userId, options, filters);
    return {
      ...pageResult(result.items, result.filteredTotal, options),
      counts: {
        totalNotifications: result.totalNotifications,
        totalUnreadNotifications: result.totalUnreadNotifications,
      },
    };
  }

  async listAdminNotifications(
    userId: string,
    options: PageOptions,
    filters: Omit<NotificationFilters, "events">,
  ): Promise<NotificationListResult> {
    const result = await this.repository.listForOwner(userId, options, {
      ...filters,
      events: ADMIN_NOTIFICATION_EVENTS,
    });
    return {
      ...pageResult(result.items, result.filteredTotal, options),
      counts: {
        totalNotifications: result.totalNotifications,
        totalUnreadNotifications: result.totalUnreadNotifications,
      },
    };
  }

  async markRead(id: string, userId: string): Promise<INotification | null> {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestError("Invalid notification id");

    const notification = await this.repository.markReadForOwner(id, userId);

    if (!notification) throw new NotFoundError("Notification not found");

    return notification;
  }

  async delete(id: string, userId: string): Promise<INotification | null> {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestError("Invalid notification id");

    const notification = await this.repository.deleteForOwner(id, userId);

    if (!notification) throw new NotFoundError("Notification not found");

    return notification;
  }

  private resolveContent(content: NotificationContent): {
    title: string;
    message: string;
  } {
    const defaults = eventCopy[content.event];
    return {
      title: content.title?.trim() || defaults.title,
      message: content.message?.trim() || defaults.message,
    };
  }
}
