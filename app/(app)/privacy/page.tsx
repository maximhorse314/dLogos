import type { Metadata } from "next";
import { buttonVariants } from "@/components/ui/button";
import { PAGE_SEO } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { PLEDGE_AGENCY_SENTENCE, PLEDGE_REVOCATION_SENTENCE } from "@/lib/pledging/copy";

/**
 * /privacy — App Router copy of `pages/privacy.tsx`: same markup, classes and
 * copy, the pledge sentences IMPORTED from `lib/pledging/copy.ts`. No reads,
 * no client JS. See docs/routes/content-pages.md.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.privacy);

export default function PrivacyPolicy() {
  return (
    <div className="container max-w-4xl py-12">
      <h1 className="text-3xl font-bold mb-8">Privacy Policy</h1>
      
      <div className="space-y-6 text-muted-foreground">
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">1. Introduction</h2>
          <p>At dLogos.xyz (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;), we respect your privacy and are committed to protecting the personal information you share with us. This Privacy Policy explains how we collect, use, and safeguard your information when you use our website, services, and applications (collectively, the &ldquo;Services&rdquo;).</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">2. Information We Collect</h2>
          <p className="mb-2"><strong>2.1 Information You Provide to Us</strong></p>
          <p>We collect information that you voluntarily provide to us when you register for an account, create or sign petitions, fill out forms, send communications to us, or otherwise use our Services. This may include:</p>
          <ul className="list-disc pl-6 mt-2 space-y-1">
            <li>Personal identifiers (such as your name and email address)</li>
            <li>Account credentials (such as username and password)</li>
            <li>Profile information (such as your profile picture and biography)</li>
            <li>Content you create or share (such as petitions, comments, and messages)</li>
            <li>Communication preferences</li>
          </ul>
          
          <p className="mb-2 mt-4"><strong>2.2 Information We Collect Automatically</strong></p>
          <p>When you use our Services, we may automatically collect certain information about your device and usage, including:</p>
          <ul className="list-disc pl-6 mt-2 space-y-1">
            <li>Device information (such as your IP address, browser type, and operating system)</li>
            <li>Usage data (such as how you interact with our Services, pages viewed, and links clicked)</li>
            <li>Cookies and similar technologies</li>
          </ul>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">3. How We Use Your Information</h2>
          <p>We may use the information we collect for various purposes, including to:</p>
          <ul className="list-disc pl-6 mt-2 space-y-1">
            <li>Provide, maintain, and improve our Services</li>
            <li>Process and complete petitions</li>
            <li>Communicate with you about petitions, updates, and other information</li>
            <li>Respond to your requests, comments, and questions</li>
            <li>Analyze trends and user traffic</li>
            <li>Protect against, identify, and prevent fraud and other illegal activity</li>
            <li>Comply with our legal obligations</li>
          </ul>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">4. How We Share Your Information</h2>
          <p>We may share your information in the following circumstances:</p>
          <ul className="list-disc pl-6 mt-2 space-y-1">
            <li>With petition creators and targets when you sign a petition</li>
            <li>With the organization that receives a pledge you earmarked for it (see section 5)</li>
            <li>With service providers who perform services on our behalf</li>
            <li>To comply with applicable laws, regulations, or legal processes</li>
            <li>In connection with a merger, sale, or acquisition of all or a portion of our company</li>
            <li>With your consent or at your direction</li>
          </ul>
        </section>
        
        {/*
          Pledging is the one place dLogos handles money and passes a person's
          identity to a third party that is not a service provider, so it gets
          its own section rather than a line in the sharing list. The sentences
          it shares with the pledge flow and the terms page are IMPORTED from
          lib/pledging/copy.ts, never retyped.
        */}
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">5. Pledges and Donor Information</h2>
          <p data-testid="privacy-agency">{PLEDGE_AGENCY_SENTENCE}</p>

          <p className="mb-2 mt-4"><strong>5.1 What a pledge records</strong></p>
          <p>When you pledge, we record the pledge amount, the organization it is earmarked for, your account identity, and the exact terms you agreed to, together with the time you agreed to them and the IP address and browser the agreement came from. That last part exists so we can show what was authorized, by whom, and when.</p>
          <p className="mt-2">Card details are handled by our payment processor and are not stored on our systems. We hold the processor&apos;s reference to your saved payment method, not the card number.</p>

          <p className="mb-2 mt-4"><strong>5.2 Who sees your name</strong></p>
          <p>A pledge carries a setting that controls whether your name appears on public pledge surfaces. Turn it off and your name is not shown publicly.</p>
          <p className="mt-2">Your identity is shared with the organization that receives the earmarked amount whichever way that setting is set, so the organization can acknowledge what it received. This is disclosed next to the setting in the pledge flow, before you choose, and it is the one disclosure the setting does not govern.</p>

          <p className="mb-2 mt-4"><strong>5.3 Cancelling and deleting</strong></p>
          <p data-testid="privacy-revocation">{PLEDGE_REVOCATION_SENTENCE}</p>
          <p className="mt-2">A completed pledge is a financial and compliance record, so it is retained after an account is closed, along with the terms it was made under. Deleting your account removes your profile from our public surfaces; it does not erase a record of money that moved. Requests under section 6 are handled with that limit in mind.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">6. Your Rights and Choices</h2>
          <p>Depending on your location, you may have certain rights regarding your personal information, including the right to:</p>
          <ul className="list-disc pl-6 mt-2 space-y-1">
            <li>Access, correct, or delete your personal information</li>
            <li>Object to or restrict certain processing of your information</li>
            <li>Data portability</li>
            <li>Withdraw your consent at any time</li>
          </ul>
          <p className="mt-2">To exercise these rights, please contact us using the information provided at the end of this Privacy Policy.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">7. Cookies and Similar Technologies</h2>
          <p>We use cookies and similar technologies to collect information about your browsing activities and to improve your experience on our Services. You can manage your cookie preferences through your browser settings.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">8. Data Security</h2>
          <p>We implement appropriate technical and organizational measures to protect the security of your personal information. However, no method of transmission over the Internet or electronic storage is 100% secure, so we cannot guarantee absolute security.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">9. International Data Transfers</h2>
          <p>We may process your information in countries outside of your home country. When we transfer your personal information internationally, we take appropriate safeguards to ensure that your information is protected.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">10. Children&apos;s Privacy</h2>
          <p>Our Services are not directed to children under 13 years of age. We do not knowingly collect personal information from children under 13. If you believe we have collected personal information from a child under 13, please contact us.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">11. Changes to This Privacy Policy</h2>
          <p>We may update this Privacy Policy from time to time. If we make material changes, we will notify you by email or through our Services prior to the changes becoming effective.</p>
        </section>
        
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-2">12. Contact Us</h2>
          <p>If you have any questions, concerns, or requests regarding this Privacy Policy or our privacy practices, please contact us at privacy@dlogos.xyz.</p>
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
