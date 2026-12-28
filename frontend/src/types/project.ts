export type ProjectStatus = 'active' | 'archived';

/** A person shown on a project (public profile fields only). */
export type ProjectPerson = {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
};

export type ProjectMember = ProjectPerson & { addedAt: string };

export type Project = {
  id: string;
  organizationId: string;
  name: string;
  /** Prefix of task keys (DT-42). Never changes after creation. */
  key: string;
  description: string;
  status: ProjectStatus;
  archivedAt: string | null;
  lead: ProjectPerson | null;
  members: ProjectMember[];
  memberCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** Whether the current user may edit, archive and manage members (the server still checks). */
  canManage: boolean;
  /** Whether the current user may create, edit and move tasks and comment (project members and managers). */
  canEditTasks: boolean;
};

export type CreateProjectInput = {
  name: string;
  key?: string;
  description?: string;
  leadId?: string | null;
  memberIds?: string[];
};

export type UpdateProjectInput = {
  name?: string;
  description?: string;
  leadId?: string | null;
};

export type ProjectListFilter = { status: ProjectStatus; mine: boolean };
