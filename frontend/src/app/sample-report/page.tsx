import React from 'react';
import SampleReportView, {
  type SampleAttorneyQuestion,
  type SampleClauseSection,
  type SampleDateItem,
  type SampleFinding,
  type SampleObligationItem,
} from '../../components/verdant/SampleReportView';
import { SAMPLE_LEASE_TEXT } from './sample-lease';

export const metadata = {
  title: 'Sample Lease Report | LegalEase-AI',
  description:
    'Explore a plain-language lease report and check each finding against the original text.',
};

const FINDING_SPECS = [
  {
    section: 4,
    category: 'SECURITY DEPOSIT',
    attention: 'review' as const,
    title: 'The deposit is due at signing',
    meaning: 'The tenant must pay a $2,500 security deposit when signing the lease.',
    followUp: 'The deposit clause does not say when the deposit will be returned.',
  },
  {
    section: 3,
    category: 'RENT',
    attention: 'review' as const,
    title: 'Rent is due on the first of each month',
    meaning: 'The lease sets rent at $2,500 per month, paid in advance.',
    followUp: 'Confirm how the first payment is calculated because the lease starts mid-month.',
  },
  {
    section: 9,
    category: 'ENTRY NOTICE',
    attention: 'low' as const,
    title: 'The landlord must give at least 24 hours’ notice for listed visits',
    meaning: 'The clause covers visits for inspections, repairs, and showings at reasonable times.',
    followUp: 'Ask how the landlord will send notices so you know where to look for them.',
  },
];

const SAMPLE_DATES: SampleDateItem[] = [
  {
    label: 'Lease starts',
    value: 'January 15, 2024',
    dateTime: '2024-01-15',
    sectionRef: 'Section 2',
    attention: 'high',
  },
  {
    label: 'Lease ends',
    value: 'January 14, 2025',
    dateTime: '2025-01-14',
    sectionRef: 'Section 2',
    attention: 'high',
  },
  {
    label: 'Rent due',
    value: 'First day of each calendar month (in advance)',
    sectionRef: 'Section 3',
    attention: 'review',
  },
  {
    label: 'Security deposit due',
    value: 'Upon execution (at signing)',
    sectionRef: 'Section 4',
    attention: 'review',
  },
  {
    label: 'Landlord entry notice',
    value: 'At least 24 hours advance notice',
    sectionRef: 'Section 9',
    attention: 'low',
  },
];

const SAMPLE_OBLIGATIONS: SampleObligationItem[] = [
  {
    party: 'Tenant',
    summary:
      'Pay $2,500/month rent and $2,500 deposit; pay electricity, gas, internet, and cable; keep premises clean; obtain written consent for alterations.',
    sectionRef: 'Sections 3, 4, 6, 7 & 8',
  },
  {
    party: 'Landlord',
    summary:
      'Provide water, sewer, and trash removal; handle structural, plumbing, heating, and roof repairs (unless caused by Tenant negligence); provide 24-hour entry notice.',
    sectionRef: 'Sections 6, 7 & 9',
  },
];

const SAMPLE_ATTORNEY_QUESTIONS: SampleAttorneyQuestion[] = [
  {
    id: 'q-deposit',
    question:
      'When should I expect the security deposit to be returned, and what deductions may apply?',
    sectionRef: 'Section 4',
  },
  {
    id: 'q-proration',
    question:
      'How is the first rent payment calculated given the January 15, 2024 lease start date?',
    sectionRef: 'Sections 2 & 3',
  },
];

export default function SampleReportPage() {
  const clauses: SampleClauseSection[] = Array.from(
    SAMPLE_LEASE_TEXT.matchAll(/^(\d+)\. ([^\r\n]+)\r?\n([^\r\n]+)/gm),
    ([, number, title, text]) => ({
      number: Number(number),
      title: title.trim(),
      text: text.trim(),
    }),
  );

  const clauseMap = new Map(clauses.map((c) => [c.number, c] as const));

  const findings: SampleFinding[] = FINDING_SPECS.map((spec) => {
    const source = clauseMap.get(spec.section);
    if (!source) {
      throw new Error(`Sample lease clause ${spec.section} is missing`);
    }
    return {
      ...spec,
      sourceTitle: source.title,
      sourceText: source.text,
    };
  });

  return (
    <SampleReportView
      findings={findings}
      clauses={clauses}
      dates={SAMPLE_DATES}
      obligations={SAMPLE_OBLIGATIONS}
      attorneyQuestions={SAMPLE_ATTORNEY_QUESTIONS}
    />
  );
}
