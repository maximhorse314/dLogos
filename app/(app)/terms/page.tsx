import type { Metadata } from "next";
import { buttonVariants } from "@/components/ui/button";
import { PAGE_SEO } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import {
  HOW_PLEDGING_WORKS,
  PLEDGE_AGENCY_SENTENCE,
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
  PLEDGE_REVOCATION_SENTENCE,
} from "@/lib/pledging/copy";

/**
 * /terms — App Router copy of `pages/terms.tsx`: same markup, classes and copy,
 * with the pledge sentences still IMPORTED from `lib/pledging/copy.ts` (never
 * retyped — they are the legally operative statement of the money model).
 * No reads, no client JS. See docs/routes/content-pages.md.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.terms);

export default function TermsOfService() {
  return (
    <div className="container max-w-4xl py-12">
      <h1 className="text-3xl font-bold mb-8">Terms of Service</h1>
      
      <div className="space-y-6 text-muted-foreground">
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">1. Introduction</h2>
          <p>Welcome to dLogos.xyz (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;). By accessing or using our website, services, and applications (collectively, the &ldquo;Services&rdquo;), you agree to be bound by these Terms of Service (&ldquo;Terms&rdquo;). These Terms affect your legal rights and obligations, so if you do not agree to these Terms, please do not use the Services.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">2. Using the Services</h2>
          <p>You may use our Services only if you can form a binding contract with dLogos.xyz and are not a person barred from receiving services under the laws of applicable jurisdictions. You must be at least 13 years old to use the Services. If you are accepting these Terms on behalf of a company, organization, government, or other legal entity, you represent and warrant that you are authorized to do so.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">3. User Accounts</h2>
          <p>To access certain features of the Services, you may be required to register for an account. You agree to provide accurate, current, and complete information during the registration process and to update such information to keep it accurate, current, and complete. You are responsible for safeguarding the password that you use to access the Services and for any activities or actions under your account.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">4. Content and Conduct</h2>
          <p>Our Services allow you to create, post, share, and store content such as petitions, text, links, and other materials. You retain any rights that you may have in the content you post. By submitting content to the Services, you grant us a worldwide, non-exclusive, royalty-free license to use, copy, reproduce, process, adapt, modify, publish, transmit, display, and distribute such content in any and all media or distribution methods.</p>
          <p className="mt-2">You agree not to post content that is illegal, fraudulent, misleading, defamatory, obscene, or otherwise objectionable. We reserve the right to remove any content that violates these Terms or that we determine is otherwise harmful to our Services or users.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">5. Petitions</h2>
          <p>dLogos.xyz enables users to create and support petitions. By creating a petition, you agree to be fully responsible for the content and objective of the petition. By signing a petition, you agree that your information may be displayed alongside the petition and shared with the petition creator and target.</p>
        </section>
        
        {/*
          The pledge terms are the legally operative statement of the money model,
          so every sentence that also appears in the pledge flow, in the consent
          text and (P3) in receipt emails is IMPORTED from lib/pledging/copy.ts
          rather than retyped here. A second copy of these sentences is how a
          fan ends up agreeing to something the product does not do.
        */}
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">6. Pledges</h2>
          <p>A pledge is a conditional authorization, not a purchase and not a payment. When you confirm a pledge, dLogos asks its payment processor to save your payment method. Nothing is charged at that moment, no amount is held against your balance, and no part of your pledge is captured up front.</p>

          <ul data-testid="terms-how-pledging-works" className="list-disc pl-6 mt-2 space-y-1">
            {HOW_PLEDGING_WORKS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>

          <p className="mt-4"><strong>6.1 Our role</strong></p>
          <p data-testid="terms-agency">{PLEDGE_AGENCY_SENTENCE}</p>

          <p className="mb-2 mt-4"><strong>6.2 What you authorize</strong></p>
          <p>Before you confirm, the pledge flow states three figures: your pledge total, the dLogos fee as an exact dollar amount for that total, and the earmarked amount, which is the total minus the fee. By confirming you authorize both amounts: the fee, retained by dLogos for payment processing and campaign operations, and the earmarked amount, directed by you to the organization named in your pledge.</p>
          <p className="mt-2">The fee is stated as a dollar figure rather than a rate, because the fee is the greater of a fixed minimum and a share of the total. On a small pledge the fixed minimum is what applies, so a rate would understate it.</p>
          <p className="mt-2">The organization is assigned to the nomination before pledging opens, and it is named, with its registration number where we hold one, in the terms you agree to. It cannot be changed once a confirmed pledge exists against that nomination: an abandoned draft or a failed attempt does not lock it, and a confirmed one does. Your own pledge records the organization it named, so a later change to the assignment cannot redirect it.</p>

          <p className="mb-2 mt-4"><strong>6.3 When you are charged</strong></p>
          <p>There is a single charge, if and when the episode is published, within the window stated to you before you confirm and recorded in your pledge. If the episode is not published inside that window, the pledge lapses and no charge is made. There is nothing to refund in that case, because nothing was taken.</p>
          <p className="mt-2" data-testid="terms-renewal">{PLEDGE_CONSENT_CLAUSES.renewal()}</p>

          <p className="mb-2 mt-4"><strong>6.4 Cancelling a pledge</strong></p>
          <p data-testid="terms-revocation">{PLEDGE_REVOCATION_SENTENCE}</p>

          <p className="mb-2 mt-4"><strong>6.5 Your identity</strong></p>
          <p>A pledge carries a setting that controls whether your name appears on public pledge surfaces. That setting does not control what the receiving organization is told: your identity is shared with the organization that receives the earmarked amount either way, so that it can acknowledge the contribution it received. The pledge flow states this next to the setting, before you choose.</p>

          <p className="mb-2 mt-4"><strong>6.6 Records we keep</strong></p>
          <p>A completed pledge is a financial record. We retain the pledge, the amounts, and the exact terms you agreed to, including after an account is closed, because we have to be able to show what was authorized and what was paid. See our <SiteLink href="/privacy" className="underline">Privacy Policy</SiteLink> for how that information is handled.</p>

          <p className="mb-2 mt-4"><strong>6.7 Tax treatment</strong></p>
          {/*
            The same sentence the consent preimage carries, imported rather than
            paraphrased: a fan must not be able to find one position at the point
            of consent and a differently-worded one here.
          */}
          <p data-testid="terms-deductibility">{PLEDGE_NOT_DEDUCTIBLE_SENTENCE}</p>
          <p className="mt-2">dLogos does not issue tax receipts. Speak to your own adviser about your own position.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">7. Termination</h2>
          <p>We may suspend or terminate your access to the Services at any time for any reason without notice or liability. Upon termination, your right to use the Services will immediately cease.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">8. Disclaimers and Limitations of Liability</h2>
          <p>The Services are provided &ldquo;as is&rdquo; without any warranties, expressed or implied. We do not warrant that the Services will be uninterrupted or error-free, or that any defects will be corrected.</p>
          <p className="mt-2">To the maximum extent permitted by law, dLogos.xyz will not be liable for any indirect, incidental, special, consequential, or punitive damages resulting from your use of or inability to use the Services.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">9. Changes to Terms</h2>
          <p>We may modify these Terms from time to time. If we make changes, we will provide notice of such changes by revising the date at the top of these Terms or by providing other types of notice. Your continued use of the Services after any modification constitutes your acceptance of the modified Terms.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">10. Governing Law</h2>
          <p>These Terms shall be governed by the laws of the jurisdiction in which dLogos.xyz operates, without regard to its conflict of law provisions.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">11. Contact Information</h2>
          <p>If you have any questions about these Terms, please contact us at support@dlogos.xyz.</p>
        </section>
      </div>
      
      <div className="mt-10 pt-6 border-t">
        <SiteLink href="/" className={buttonVariants({ variant: "outline" })}>
          Return to Home
        </SiteLink>
      </div>
    </div>
  );
} 
