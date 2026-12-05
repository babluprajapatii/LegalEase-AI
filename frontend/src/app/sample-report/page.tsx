import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import Link from 'next/link';
import ReviewQuestion from './review-question';
import styles from './report.module.css';

export const metadata = {
  title: 'Sample Lease Report | LegalEase-AI',
  description:
    'Explore a plain-language lease report and check each finding against the original text.',
};

const findings = [
  {
    section: 4,
    title: 'The deposit is due at signing',
    meaning: 'The tenant must pay a $2,500 security deposit when signing the lease.',
    followUp: 'The deposit clause does not say when the deposit will be returned.',
  },
  {
    section: 3,
    title: 'Rent is due on the first of each month',
    meaning: 'The lease sets rent at $2,500 per month, paid in advance.',
    followUp: 'Confirm how the first payment is calculated because the lease starts mid-month.',
  },
  {
    section: 9,
    title: 'The landlord must give at least 24 hours’ notice for listed visits',
    meaning: 'The clause covers visits for inspections, repairs, and showings at reasonable times.',
    followUp: 'Ask how the landlord will send notices so you know where to look for them.',
  },
];

export default async function SampleReportPage() {
  const lease = await readFile(
    join(process.cwd(), 'public', 'samples', 'sample-lease-agreement.txt'),
    'utf8',
  );
  const clauses = new Map(
    Array.from(
      lease.matchAll(/^(\d+)\. ([^\r\n]+)\r?\n([^\r\n]+)/gm),
      ([, number, title, text]) => [Number(number), { title, text }] as const,
    ),
  );

  return (
    <div className={styles.report}>
      <header className={styles.header}>
        <Link href="/">← LegalEase-AI</Link>
        <a href="/samples/sample-lease-agreement.txt">Read the full lease</a>
      </header>

      <section className={styles.intro} aria-labelledby="report-title">
        <p className={styles.label}>Sample report</p>
        <h1 id="report-title">Residential lease</h1>
        <p>
          This sample lease runs from January 15, 2024 to January 14, 2025. It sets monthly rent and
          the security deposit at $2,500 each. Start with the payment terms and the notice required
          for landlord visits.
        </p>
      </section>

      <div className={styles.columns}>
        <section aria-labelledby="findings-heading">
          <h2 id="findings-heading">Clauses to review</h2>
          {findings.map(({ section, title, meaning, followUp }) => {
            const source = clauses.get(section);
            if (!source) throw new Error(`Sample lease clause ${section} is missing`);

            return (
              <article key={section} className={styles.card}>
                <h3>{title}</h3>
                <p>{meaning}</p>
                <p>{followUp}</p>
                <details>
                  <summary>View original clause · Section {section}</summary>
                  <blockquote>
                    <strong>{source.title}</strong>
                    <p>{source.text}</p>
                  </blockquote>
                </details>
              </article>
            );
          })}
        </section>
        <aside aria-labelledby="dates-heading">
          <section className={styles.card}>
            <h2 id="dates-heading">Dates and deadlines</h2>
            <dl className={styles.dates}>
              <dt>Lease starts</dt>
              <dd>
                <time dateTime="2024-01-15">January 15, 2024</time>
              </dd>
              <dt>Lease ends</dt>
              <dd>
                <time dateTime="2025-01-14">January 14, 2025</time>
              </dd>
              <dt>Rent due</dt>
              <dd>First day of each month</dd>
              <dt>Deposit due</dt>
              <dd>At signing</dd>
            </dl>
          </section>
          <section className={styles.card} aria-labelledby="question-heading">
            <h2 id="question-heading">A question to take away</h2>
            <ReviewQuestion question="When should I expect the security deposit to be returned, and what deductions may apply?" />
          </section>
        </aside>
      </div>

      <footer className={styles.footer}>This prepared example is for educational use.</footer>
    </div>
  );
}
