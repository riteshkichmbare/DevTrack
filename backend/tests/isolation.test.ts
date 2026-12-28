/**
 * Data isolation: one organization must never be able to see or change another's data.
 *
 * Alice owns "Org A". Bob owns "Org B". Bob attacks Org A in every way the API allows.
 * Outsiders must get the SAME 404 as for an organization that does not exist at all,
 * so they cannot even learn whether Org A exists.
 *
 * When projects and tasks are added, repeat these checks for them here.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { OrganizationModel } from '../src/models/organization.model.js';
import { UserModel } from '../src/models/user.model.js';
import { useTestDatabase } from './helpers/db.js';
import { createOrg, signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('isolation');

let bob: { agent: ReturnType<typeof request.agent>; id: string };
let orgA: { id: string };
let orgB: { id: string };

beforeEach(async () => {
  const alice = await signUp(app, 'Alice');
  bob = await signUp(app, 'Bob');
  orgA = await createOrg(alice.agent, 'Org A');
  orgB = await createOrg(bob.agent, 'Org B');
});

describe('Bob (Org B) against Org A', () => {
  it('cannot read Org A', async () => {
    const res = await bob.agent.get(`/api/v1/organizations/${orgA.id}`);
    expect(res.status).toBe(404);
  });

  it('cannot rename Org A, and the name stays unchanged', async () => {
    const res = await bob.agent.patch(`/api/v1/organizations/${orgA.id}`).send({ name: 'Hacked' });
    expect(res.status).toBe(404);
    expect((await OrganizationModel.findById(orgA.id))?.name).toBe('Org A');
  });

  it('cannot switch into Org A, and his current organization stays the same', async () => {
    const res = await bob.agent.post(`/api/v1/organizations/${orgA.id}/switch`);
    expect(res.status).toBe(404);
    expect(String((await UserModel.findById(bob.id))?.lastOrganization)).toBe(orgB.id);
  });

  it('does not see Org A in his list', async () => {
    const res = await bob.agent.get('/api/v1/organizations');
    const ids = res.body.data.organizations.map((o: { id: string }) => o.id);
    expect(ids).toEqual([orgB.id]);
  });
});

describe('probing for organizations', () => {
  it('an invalid id gives 404, not a server error', async () => {
    const res = await bob.agent.get('/api/v1/organizations/not-a-real-id');
    expect(res.status).toBe(404);
  });

  it('"exists but not yours" looks exactly like "does not exist"', async () => {
    const notMine = await bob.agent.get(`/api/v1/organizations/${orgA.id}`);
    const missing = await bob.agent.get(`/api/v1/organizations/${new mongoose.Types.ObjectId().toString()}`);

    expect(notMine.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(notMine.body).toEqual(missing.body);
  });

  it('a logged-out visitor gets 401 for any organization', async () => {
    const res = await (await import('supertest')).default(app).get(`/api/v1/organizations/${orgA.id}`);
    expect(res.status).toBe(401);
  });
});

describe('members list isolation', () => {
  it('Bob cannot list the members of Org A', async () => {
    const res = await bob.agent.get(`/api/v1/organizations/${orgA.id}/members`);
    expect(res.status).toBe(404);
  });
});
