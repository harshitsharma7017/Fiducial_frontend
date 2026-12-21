'use client';

import { useState } from 'react';
import { DemoModeGate } from '@/components/demo-mode-gate';
import { NewCaseChooser } from '@/components/eb/new-case-chooser';
import { NewLiabilityForm } from '@/components/liability/new-liability-form';
import { NewSpecialtyForm } from '@/components/specialty/new-specialty-form';
import { LineOfBusinessChoice, type LineOfBusiness } from '@/components/ghi/line-of-business';
import { PageHeader } from '@/components/page-header';
import { NewProposalForm } from '@/components/proposals/new-business/new-proposal-form';
import { AccessDeniedState } from '@/components/states';
import { useCurrentUser } from '@/hooks/use-current-user';
import { parseType } from '@/lib/proposal-params';
import { useUrlSearchParams } from '@/lib/use-url-search-params';
import {
  EB_PRODUCTS,
  casePermission,
  hasPermission,
  isEbProduct,
  liabilityProductOfSlug,
  specialtyProductOfSlug,
} from '@/shared';

/** The Engineering, Marine and Miscellaneous lines, by their ?line= value. */
const SPECIALTY_LINE_PARAMS = {
  engineering: 'ENGINEERING',
  marine: 'MARINE',
  misc: 'MISC',
} as const;
const isSpecialtyLine = (line: LineOfBusiness | null): line is 'ENGINEERING' | 'MARINE' | 'MISC' =>
  line === 'ENGINEERING' || line === 'MARINE' || line === 'MISC';

/**
 * Creates a case (D-1): new business, or a renewal that starts from last year's policy (D-2).
 * ?type=existing opens it as a renewal (Start renewal), ?type=rollover as a roll over. New business starts with the line of
 * business (Requirement 1.1): Property, Employee Benefits (GMC, GPA, GTLI), Liability,
 * Engineering, Marine or Miscellaneous, as the user may create them; a user who may create only one
 * line goes straight to its form. ?line=eb&product=GPA opens Employee Benefits with the product
 * chosen (the lists' New case), ?line=liability&product=cgl Liability with the policy chosen, and
 * ?line=marine&product=marine-stop a Marine policy.
 */
export function NewProposalView({ serverSearch }: { serverSearch: string }) {
  const { params } = useUrlSearchParams(serverSearch);
  const initialType = parseType(params.get('type'));
  const renewal = initialType !== 'NEW';
  const me = useCurrentUser();
  const permissions = me.data?.permissions;
  const canProperty = hasPermission(permissions, 'property.create');
  const canEb = EB_PRODUCTS.some((product) =>
    hasPermission(permissions, casePermission(product, 'create')),
  );
  const canLiability = hasPermission(permissions, 'liability.create');
  const canSpecialty = hasPermission(permissions, 'specialty.create');
  const lines: LineOfBusiness[] = [
    ...(canProperty ? (['PROPERTY'] as const) : []),
    ...(canEb ? (['EB'] as const) : []),
    ...(canLiability ? (['LIABILITY'] as const) : []),
    ...(canSpecialty ? (['ENGINEERING', 'MARINE', 'MISC'] as const) : []),
  ];
  const product = params.get('product');
  const [line, setLine] = useState<LineOfBusiness | null>(() => {
    const asked = params.get('line');
    if (asked && asked in SPECIALTY_LINE_PARAMS) {
      return SPECIALTY_LINE_PARAMS[asked as keyof typeof SPECIALTY_LINE_PARAMS];
    }
    return asked === 'eb' ? 'EB' : asked === 'liability' ? 'LIABILITY' : null;
  });
  const shown: LineOfBusiness | null =
    lines.length > 1 ? (line && lines.includes(line) ? line : null) : (lines[0] ?? null);
  const denied = (
    <AccessDeniedState description="A Relationship Manager or Admin starts proposals and renewals." />
  );

  return (
    <>
      <PageHeader
        title={
          initialType === 'ROLLOVER'
            ? 'Start roll over'
            : renewal
              ? 'Start renewal'
              : 'New proposal'
        }
        description={
          initialType === 'ROLLOVER'
            ? 'Roll over: a policy in force elsewhere, handled as a renewal with its Existing column. Choose the client, the policy period and who works on it.'
            : renewal
              ? 'Renewal: last year’s policy is copied from the policy software as the Existing column. Choose the client, the policy period and who works on it.'
              : 'New business: choose the line of business, the insured, the policy period and who works on it. Then fill the Data Sheet and send the RFQ.'
        }
      />
      <DemoModeGate>
        {renewal ? (
          canProperty ? (
            <NewProposalForm key={initialType} initialType={initialType} />
          ) : (
            denied
          )
        ) : lines.length === 0 ? (
          denied
        ) : (
          <>
            {lines.length > 1 ? (
              <LineOfBusinessChoice value={shown} onChange={setLine} lines={lines} />
            ) : null}
            {shown === 'PROPERTY' ? <NewProposalForm key="NEW" initialType="NEW" /> : null}
            {shown === 'EB' ? (
              <NewCaseChooser initialProduct={isEbProduct(product) ? product : null} />
            ) : null}
            {shown === 'LIABILITY' ? (
              <NewLiabilityForm initialProduct={liabilityProductOfSlug(product)} />
            ) : null}
            {isSpecialtyLine(shown) ? (
              <NewSpecialtyForm
                key={shown}
                line={shown}
                initialProduct={specialtyProductOfSlug(product)}
              />
            ) : null}
          </>
        )}
      </DemoModeGate>
    </>
  );
}
