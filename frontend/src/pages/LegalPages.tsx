import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LEGAL_UPDATED, SUPPORT_EMAIL } from '@/lib/site';

/*
 * The privacy policy and terms of service, written for what DevTrack actually does.
 * They are a plain-language starting point, not legal advice: have them reviewed before
 * charging customers. When you change them, update LEGAL_UPDATED in lib/site.ts.
 */

function LegalLayout({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${title} · DevTrack`;
    return () => {
      document.title = 'DevTrack';
    };
  }, [title]);

  return (
    <article className="mx-auto max-w-2xl px-6 pt-14 pb-24 sm:pt-20">
      <p className="text-sm text-muted-foreground">Last updated {LEGAL_UPDATED}</p>
      <h1 className="mt-2 text-[2.2rem] leading-tight font-semibold tracking-[-0.035em]">{title}</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{intro}</p>
      <div className="mt-10 flex flex-col gap-10">{children}</div>
      <p className="mt-14 border-t pt-6 text-sm text-muted-foreground">
        See also the{' '}
        {title === 'Privacy policy' ? (
          <Link to="/terms" className="text-foreground underline underline-offset-4">
            terms of service
          </Link>
        ) : (
          <Link to="/privacy" className="text-foreground underline underline-offset-4">
            privacy policy
          </Link>
        )}
        .
      </p>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 leading-relaxed text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground">
      <h2 className="text-lg font-semibold tracking-[-0.01em] text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground/60">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function ContactLine({ children }: { children: ReactNode }) {
  if (!SUPPORT_EMAIL) return null;
  return (
    <p>
      {children}{' '}
      <a href={`mailto:${SUPPORT_EMAIL}`} className="text-foreground underline underline-offset-4">
        {SUPPORT_EMAIL}
      </a>
      .
    </p>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout
      title="Privacy policy"
      intro="What DevTrack stores about you and your team, why, who else handles it, and how to remove it."
    >
      <Section title="What we store">
        <List
          items={[
            <>
              <strong>Your account:</strong> name, email address, profile picture if you add one, and a hashed version of your
              password (never the password itself). If you sign in with Google, we store your Google account ID.
            </>,
            <>
              <strong>Your work:</strong> the organizations, projects, tasks, comments, announcements and invitations you and your
              teammates create, and who did what and when.
            </>,
            <>
              <strong>GitHub activity:</strong> if your organization connects repositories, we store the pull requests and commits
              that mention task keys: their titles, messages, links, branch names and authors' GitHub names.
            </>,
            <>
              <strong>Your settings:</strong> which emails you want to receive, and the last organization you opened.
            </>,
          ]}
        />
        <p>We do not use advertising or analytics trackers, and we do not sell your data.</p>
      </Section>

      <Section title="Cookies and local storage">
        <List
          items={[
            <>
              <strong>Sign-in cookie</strong> keeps you logged in for up to 7 days. It is required for the app to work.
            </>,
            <>
              <strong>Short-lived security cookies</strong> protect the Google sign-in and GitHub connection steps, and expire
              within 15 minutes.
            </>,
            <>
              <strong>Your browser's local storage</strong> remembers your theme and a few view choices on this device only.
            </>,
          ]}
        />
      </Section>

      <Section title="Why we use it">
        <p>
          Only to run DevTrack: to sign you in, show your team's work to the people in your organization, link GitHub activity to
          tasks, and send the notifications and emails you have turned on, such as invitations, password resets and
          announcements.
        </p>
      </Section>

      <Section title="Who else handles it">
        <p>We rely on a few services to run DevTrack. They process data on our behalf and only for that purpose:</p>
        <List
          items={[
            'Railway hosts the app and its servers.',
            'MongoDB Atlas stores the database.',
            'A Redis cache keeps frequently used data close to the app for speed.',
            'An email provider delivers the emails DevTrack sends.',
            'Google, if you choose to sign in with Google.',
            'GitHub, if your organization connects repositories.',
          ]}
        />
      </Section>

      <Section title="Who can see your work">
        <p>
          Everything inside an organization is visible only to its members, according to their role. People outside your
          organization cannot see it.
        </p>
      </Section>

      <Section title="Keeping and deleting data">
        <p>
          We keep your data while your account exists. You can delete your account at any time from your profile settings.
          That removes your account, your notifications and your memberships, and deletes any organization where you are the
          only member, with everything in it. Work you created in an organization shared with others stays there, so your
          teammates keep their history. Invitations expire after 7 days.
        </p>
      </Section>

      <Section title="Your rights">
        <p>
          You can see and change your details on your profile page, choose which emails you receive, and delete your account.
          If you want a copy of your data or have a question about privacy, contact us.
        </p>
        <ContactLine>Email us at</ContactLine>
      </Section>

      <Section title="Changes">
        <p>If we change this policy, we will update the date at the top of this page.</p>
      </Section>
    </LegalLayout>
  );
}

export function TermsPage() {
  return (
    <LegalLayout
      title="Terms of service"
      intro="The rules for using DevTrack. By creating an account or using the service, you agree to them."
    >
      <Section title="Your account">
        <p>
          Give accurate details when you sign up and keep your password safe. You are responsible for what happens under your
          account. Tell us straight away if you think someone else has access to it.
        </p>
      </Section>

      <Section title="Organizations">
        <p>
          The person who creates an organization is its owner. Owners and admins decide who joins, what role they have, and
          can remove members. If you use DevTrack for your company, you confirm you are allowed to accept these terms for it.
        </p>
      </Section>

      <Section title="Your content">
        <p>
          You keep ownership of everything you and your team put into DevTrack. You give us permission to store, process and
          show it only as needed to run the service for you.
        </p>
      </Section>

      <Section title="Acceptable use">
        <p>Do not use DevTrack to:</p>
        <List
          items={[
            'break the law or infringe anyone else’s rights;',
            'upload malware, or try to get into accounts or data that are not yours;',
            'overload, probe or disrupt the service, or get around its limits;',
            'send spam through invitations or announcements.',
          ]}
        />
        <p>We may suspend accounts that do.</p>
      </Section>

      <Section title="Connected services">
        <p>
          Signing in with Google and connecting GitHub are optional. Those services have their own terms, and DevTrack only
          receives what you allow when you connect them.
        </p>
      </Section>

      <Section title="Availability and changes">
        <p>
          We work to keep DevTrack running and your data safe, but the service is provided as it is, without guarantees that
          it will always be available or free of errors. We may change or add features over time.
        </p>
      </Section>

      <Section title="Limitation of liability">
        <p>
          As far as the law allows, we are not liable for indirect losses, such as lost profits or lost data, that come from
          using or not being able to use DevTrack.
        </p>
      </Section>

      <Section title="Ending your use">
        <p>
          You can stop using DevTrack and delete your account at any time from your profile settings. We may close accounts
          that break these terms.
        </p>
      </Section>

      <Section title="Changes to these terms">
        <p>
          If we change these terms, we will update the date at the top of this page. Continuing to use DevTrack after a change
          means you accept the new terms.
        </p>
        <ContactLine>Questions about these terms? Email us at</ContactLine>
      </Section>
    </LegalLayout>
  );
}
