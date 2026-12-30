import type { Request, Response } from 'express';
import { z } from 'zod';
import { AnnouncementModel } from '../models/announcement.model.js';
import { MembershipModel } from '../models/membership.model.js';
import type { ProjectDocument } from '../models/project.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { announcementEmail } from '../utils/emailTemplates.js';
import { notify } from '../utils/notify.js';

export const MAX_PER_HOUR = 5;
const EXCERPT = 200;

export const announcementSchema = z
  .object({
    subject: z.string().trim().min(1, 'Write a subject').max(150, 'Keep the subject under 150 characters'),
    body: z.string().trim().min(1, 'Write a message').max(5000, 'Keep the message under 5,000 characters'),
  })
  .strict();

async function sendAnnouncement(req: Request, res: Response, project: ProjectDocument | null) {
  const { subject, body } = res.locals.validated.body as z.infer<typeof announcementSchema>;
  const organization = req.organization!;
  const author = req.user!;

  const since = new Date(Date.now() - 60 * 60 * 1000);
  if ((await AnnouncementModel.countDocuments({ author: author._id, createdAt: { $gte: since } })) >= MAX_PER_HOUR) {
    throw new ApiError(429, `You can send up to ${MAX_PER_HOUR} announcements an hour. Please try again later.`, 'TOO_MANY_ANNOUNCEMENTS');
  }

  // Everyone in the project, or in the organization, except the sender.
  const memberIds = project
    ? project.members.map((m) => String(m.user))
    : (await MembershipModel.find({ organization: organization._id }).select('user')).map((m) => String(m.user));
  const recipients = [...new Set(memberIds)].filter((id) => id !== String(author._id));

  const announcement = await AnnouncementModel.create({
    organization: organization._id,
    project: project?._id ?? null,
    author: author._id,
    subject,
    body,
    recipientCount: recipients.length,
  });

  const audience = project ? project.name : organization.name;
  await notify({
    type: 'announcement',
    recipients,
    actor: author,
    organization: organization._id,
    project: project?._id ?? null,
    data: {
      subject,
      excerpt: body.length > EXCERPT ? `${body.slice(0, EXCERPT - 3)}...` : body,
      projectName: project?.name ?? null,
      organizationName: organization.name,
    },
    link: project ? `/app/o/${String(organization._id)}/projects/${String(project._id)}` : `/app/o/${String(organization._id)}`,
    buildEmail: (recipient, { link, settingsLink }) =>
      announcementEmail(recipient.email, recipient.name, {
        authorName: author.name,
        authorEmail: author.email,
        audience,
        subject,
        body,
        link,
        settingsLink,
      }),
  });

  sendSuccess(res, { announcement: { id: String(announcement._id), subject, recipientCount: recipients.length } }, 201);
}

/** POST /organizations/:orgId/announcements (owners and admins): to everyone in the organization. */
export async function sendOrganizationAnnouncement(req: Request, res: Response) {
  await sendAnnouncement(req, res, null);
}

/** POST /organizations/:orgId/projects/:projectId/announcements (project managers, active projects). */
export async function sendProjectAnnouncement(req: Request, res: Response) {
  await sendAnnouncement(req, res, req.project!);
}
