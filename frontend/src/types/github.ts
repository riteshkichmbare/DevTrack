export interface GithubInstallation {
  installationId: number;
  account: { id: number; login: string; type: string | null } | null;
  status: 'active' | 'suspended' | 'deleted';
  repositorySelection: string | null;
  connectedAt: string;
}

export interface GithubRepository {
  id: string;
  installationId: number;
  name: string;
  fullName: string;
  private: boolean;
  htmlUrl: string | null;
  defaultBranch: string | null;
}

export interface GithubConnection {
  /** False when the server has no GitHub App settings: "Connect GitHub" cannot work. */
  configured: boolean;
  installations: GithubInstallation[];
  repositories: GithubRepository[];
}

/** A pull request linked to a task (GET /organizations/:orgId/tasks/:taskId/github). */
export interface TaskPullRequest {
  id: string;
  repository: string | null;
  number: number;
  title: string;
  url: string | null;
  state: 'open' | 'closed' | 'merged';
  draft: boolean;
  reviewDecision: 'none' | 'approved' | 'changes_requested';
  authorLogin: string | null;
  headRef: string | null;
  openedAt: string | null;
  updatedAt: string | null;
}

/** A commit linked to a task. */
export interface TaskCommit {
  id: string;
  repository: string | null;
  sha: string;
  shortSha: string;
  message: string;
  url: string | null;
  authorName: string | null;
  authorLogin: string | null;
  branch: string | null;
  committedAt: string | null;
}

export interface TaskGithubActivity {
  pullRequests: TaskPullRequest[];
  commits: TaskCommit[];
}
