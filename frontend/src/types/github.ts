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
