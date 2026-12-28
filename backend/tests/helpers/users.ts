import request from 'supertest';
import type { Express } from 'express';
import { MembershipModel, type Role } from '../../src/models/membership.model.js';

/** Registers a user and returns a supertest agent that stays logged in as them (keeps the cookie). */
export async function signUp(app: Express, name: string) {
  const agent = request.agent(app);
  const email = `${name.toLowerCase()}@example.com`;
  const res = await agent.post('/api/v1/auth/register').send({ name, email, password: 'Secret123' });
  if (res.status !== 201) throw new Error(`Could not register ${name}: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, id: res.body.data.user.id as string, email };
}

/** Creates an organization as `agent` (who becomes its owner) and returns its id. */
export async function createOrg(agent: ReturnType<typeof request.agent>, name: string) {
  const res = await agent.post('/api/v1/organizations').send({ name });
  if (res.status !== 201) throw new Error(`Could not create ${name}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.organization as { id: string; slug: string; name: string; role: Role };
}

/**
 * Adds a user to an organization directly in the database. The real way (invitations) is
 * Week 3 work; tests use this to set up members with a given role.
 */
export async function addMember(orgId: string, userId: string, role: Role) {
  await MembershipModel.create({ organization: orgId, user: userId, role });
}
