import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sgMail from '@sendgrid/mail';

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface DailyDigestData {
  userName: string;
  openTasks: Array<{ title: string; deadline?: string; meetingTitle: string }>;
  overdueTasks: Array<{ title: string; deadline: string; meetingTitle: string }>;
  dashboardUrl: string;
}

export interface DueTomorrowData {
  userName: string;
  tasks: Array<{ title: string; meetingTitle: string; taskUrl?: string }>;
  dashboardUrl: string;
}

/**
 * Pluggable email service.
 * Currently uses SendGrid. Swap provider by extending this class
 * and swapping the injection in EmailModule.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly fromEmail: string;
  private readonly fromName: string;

  constructor(private readonly config: ConfigService) {
    const apiKey = this.config.get<string>('email.sendgridApiKey');
    this.fromEmail = this.config.get<string>('email.fromAddress')!;
    this.fromName = this.config.get<string>('email.fromName') || 'Commitly';

    sgMail.setApiKey(apiKey!);
  }

  async send(payload: EmailPayload): Promise<void> {
    try {
      await sgMail.send({
        to: payload.to,
        from: { email: this.fromEmail, name: this.fromName },
        subject: payload.subject,
        html: payload.html,
        text: payload.text ?? this.stripHtml(payload.html),
      });
      this.logger.debug(`Email sent to ${payload.to}: ${payload.subject}`);
    } catch (err: unknown) {
      const error = err as Error & { response?: { body: unknown } };
      this.logger.error(`Failed to send email to ${payload.to}`, error.response?.body ?? error.message);
      throw err;
    }
  }

  async sendDailyDigest(to: string, data: DailyDigestData): Promise<void> {
    const overduSection =
      data.overdueTasks.length > 0
        ? `<h3 style="color:#ef4444">Overdue (${data.overdueTasks.length})</h3>
           <ul>${data.overdueTasks.map((t) => `<li><strong>${t.title}</strong> — due ${t.deadline} (${t.meetingTitle})</li>`).join('')}</ul>`
        : '';

    const openSection =
      data.openTasks.length > 0
        ? `<h3>Open Tasks (${data.openTasks.length})</h3>
           <ul>${data.openTasks.map((t) => `<li><strong>${t.title}</strong>${t.deadline ? ` — due ${t.deadline}` : ''} (${t.meetingTitle})</li>`).join('')}</ul>`
        : '<p>No open tasks. Great job!</p>';

    await this.send({
      to,
      subject: `Commitly Daily Digest — ${new Date().toLocaleDateString()}`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:0 auto">
          <h2>Good morning, ${data.userName}!</h2>
          <p>Here's your task summary for today.</p>
          ${overduSection}
          ${openSection}
          <a href="${data.dashboardUrl}" style="display:inline-block;margin-top:24px;padding:12px 24px;background:#6366f1;color:white;text-decoration:none;border-radius:6px">
            Open Dashboard
          </a>
        </div>
      `,
    });
  }

  async sendDueTomorrowAlert(to: string, data: DueTomorrowData): Promise<void> {
    await this.send({
      to,
      subject: `${data.tasks.length} task${data.tasks.length > 1 ? 's' : ''} due tomorrow`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:0 auto">
          <h2>Hi ${data.userName},</h2>
          <p>These tasks are due tomorrow:</p>
          <ul>${data.tasks.map((t) => `<li><strong>${t.title}</strong> (from ${t.meetingTitle})</li>`).join('')}</ul>
          <a href="${data.dashboardUrl}" style="display:inline-block;margin-top:24px;padding:12px 24px;background:#6366f1;color:white;text-decoration:none;border-radius:6px">
            View Tasks
          </a>
        </div>
      `,
    });
  }

  async sendOverdueAlert(to: string, data: DueTomorrowData): Promise<void> {
    await this.send({
      to,
      subject: `Action required: ${data.tasks.length} overdue task${data.tasks.length > 1 ? 's' : ''}`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:0 auto">
          <h2 style="color:#ef4444">Hi ${data.userName},</h2>
          <p>You have overdue tasks that need attention:</p>
          <ul>${data.tasks.map((t) => `<li><strong>${t.title}</strong> (from ${t.meetingTitle})</li>`).join('')}</ul>
          <a href="${data.dashboardUrl}" style="display:inline-block;margin-top:24px;padding:12px 24px;background:#ef4444;color:white;text-decoration:none;border-radius:6px">
            Review Overdue Tasks
          </a>
        </div>
      `,
    });
  }

  private stripHtml(html: string): string {
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  }
}
