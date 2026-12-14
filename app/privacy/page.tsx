import Link from 'next/link';
import type { Metadata } from 'next';
import { COMPANY } from '@/lib/company';

export const metadata: Metadata = { title: 'Privacy notice · BIDMAN' };

/** Public privacy notice for client portal users, written for UK GDPR. */
export default function PrivacyPage() {
  const c = COMPANY;
  return (
    <div className="legal">
      <header className="portal-top">
        <img src="/logo-light.png" alt="BIDMAN" />
        <span className="portal-who">Privacy notice</span>
        <div className="right"><Link className="signout" href="/login" style={{ display: 'inline-flex', alignItems: 'center' }}>Sign in</Link></div>
      </header>
      <main className="legal-main">
        <h1>Privacy notice</h1>
        <p className="note">Last updated {c.updated}</p>

        <h2>Who we are</h2>
        <p>{c.legalName} (&quot;{c.tradingName}&quot;, &quot;we&quot;) is a bid and tender consultancy based in the United Kingdom. We prepare tender responses for our clients and use this workspace to manage that work. For the personal data described here we are the controller. Address: {c.address}. ICO registration number: {c.ico}.</p>

        <h2>What we hold</h2>
        <ul>
          <li><b>Your account:</b> your name, work email address and the company you belong to, so you can sign in to the client portal.</li>
          <li><b>Tender information:</b> details of the tenders we run for your company, including requirements, plans, draft answers and the documents you or we upload, such as policies, certificates, case studies and CVs. CVs and case studies can include personal data about your staff or customers.</li>
          <li><b>Technical data:</b> sign-in records and security logs kept by our hosting providers.</li>
        </ul>

        <h2>Why we use it</h2>
        <p>We use this information to deliver the bid writing services you have engaged us for, which is our lawful basis of contract, and to keep the service secure, which is our legitimate interest. We do not sell your data or use it for marketing.</p>

        <h2>Who processes it for us</h2>
        <ul>
          <li><b>Supabase</b> stores the database and uploaded documents. Region: {c.dataRegion}.</li>
          <li><b>Vercel</b> hosts the application.</li>
          <li><b>Anthropic</b> provides the AI that helps us read tender documents and draft answers. Text and documents are sent to Anthropic only when we use an AI feature, under its commercial terms, which do not allow it to train its models on that content.</li>
        </ul>
        <p>Each provider acts on our instructions under a data processing agreement. Where data is processed outside the UK, it is protected by the UK International Data Transfer Addendum or an equivalent safeguard.</p>

        <h2>Who can see it</h2>
        <p>Only {c.tradingName} can see your tenders in full. People you invite from your company can see a summary of your own tenders in the client portal. They cannot see other clients&apos; work, our internal notes or AI advice.</p>

        <h2>How long we keep it</h2>
        <p>We keep tender records for six years after a tender closes, in line with common contract record keeping, unless you ask us to delete them sooner. Portal accounts are removed when our work together ends.</p>

        <h2>Your rights</h2>
        <p>You can ask to see, correct, delete or move your personal data, and object to or restrict how we use it. Email {c.email} and we will reply within one month. If you are unhappy with how we handle your data, you can complain to the Information Commissioner&apos;s Office at ico.org.uk.</p>

        <h2>Changes</h2>
        <p>We will update this notice when our services or providers change, and show the date of the latest version at the top.</p>
      </main>
    </div>
  );
}
