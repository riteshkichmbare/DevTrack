/**
 * DEVELOPMENT ONLY: connects a GitHub App installation to a DevTrack organization, until the real
 * "Connect GitHub" flow exists (Month 2, Weeks 5-6). Webhook events from an installation are
 * ignored until it is connected.
 *
 *   npm run github:connect                          # list installations and organizations
 *   npm run github:connect -- <installationId> <organization-slug>
 *   npm run github:connect -- ... --seed            # use the local seed database (npm run dev:seed)
 *
 * The installation must already be known: it is stored when GitHub sends its "installation"
 * webhook. If it is missing, redeliver that event from the app's Advanced > Recent Deliveries page.
 */
import mongoose from 'mongoose';
import { GithubInstallationModel } from '../src/models/githubInstallation.model.js';
import { OrganizationModel } from '../src/models/organization.model.js';
import { RepositoryModel } from '../src/models/repository.model.js';

const args = process.argv.slice(2);
const useSeed = args.includes('--seed');
const [installationArg, orgSlug] = args.filter((a) => a !== '--seed');
const uri = useSeed ? 'mongodb://127.0.0.1:27017/devtrack_seed' : process.env.MONGODB_URI;

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('This is a development tool.');
  if (!uri) throw new Error('MONGODB_URI is not set (or pass --seed).');
  await mongoose.connect(uri);
  console.log(`Database: ${mongoose.connection.name}`);

  if (!installationArg || !orgSlug) {
    const installations = await GithubInstallationModel.find().populate<{ organization: { slug: string } | null }>('organization', 'slug');
    console.log('\nGitHub installations:');
    if (installations.length === 0) console.log('  (none yet: redeliver the "installation" event from GitHub)');
    for (const i of installations) {
      console.log(`  ${i.installationId}  ${i.account?.login ?? '?'}  ${i.status}  -> ${i.organization?.slug ?? 'not connected'}`);
    }
    console.log('\nOrganizations:');
    for (const o of await OrganizationModel.find().select('slug name')) console.log(`  ${o.slug}  (${o.name})`);
    console.log('\nUsage: npm run github:connect -- <installationId> <organization-slug> [--seed]');
    return;
  }

  const installationId = Number(installationArg);
  const installation = await GithubInstallationModel.findOne({ installationId });
  if (!installation) throw new Error(`Installation ${installationArg} is not known yet. Redeliver its "installation" event from GitHub first.`);
  const org = await OrganizationModel.findOne({ slug: orgSlug.toLowerCase() });
  if (!org) throw new Error(`No organization with slug "${orgSlug}".`);

  installation.organization = org._id;
  await installation.save();
  const repos = await RepositoryModel.updateMany({ installationId }, { $set: { organization: org._id } });
  console.log(`Connected installation ${installationId} (${installation.account?.login}) to "${org.name}", ${repos.modifiedCount} repositories.`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    await mongoose.disconnect();
    process.exit(1);
  });
