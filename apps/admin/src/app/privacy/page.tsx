import { AUTH_LIMITS, PRODUCT } from "@pulse/shared";
import { MonitorPlay } from "lucide-react";
import type { Metadata } from "next";
import { env } from "@/server/env";
import { RETENTION } from "@/server/retention/retention";

export const metadata: Metadata = {
  title: "Privacy notice",
  robots: { index: true, follow: false },
};

const UPDATED = "29 November 2026";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="text-muted-foreground space-y-3 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

/**
 * Public privacy notice for the CMS and the player app (Kenya Data Protection Act 2019).
 * Also the privacy-policy URL for the Google Play listing. Retention periods are read
 * from the running configuration so the notice can't drift from what the system does.
 */
export default function PrivacyPage() {
  const e = env();
  const controller = e.PRIVACY_CONTROLLER_NAME;
  const contact = e.PRIVACY_CONTACT_EMAIL;

  const retention: [string, string][] = [
    [
      "Sign-in sessions",
      `${AUTH_LIMITS.sessionIdleMinutes} minutes idle, ${AUTH_LIMITS.sessionMaxHours} hours at most`,
    ],
    [
      "Invitation and password-reset links",
      `${AUTH_LIMITS.inviteTtlHours} hours / ${AUTH_LIMITS.resetTtlHours} hours`,
    ],
    [
      "Invitations never accepted",
      `${RETENTION.unacceptedInviteDays} days, then the e-mail address is erased`,
    ],
    [
      "Disabled staff accounts",
      `${RETENTION.disabledUserDays} days, then name and e-mail are erased`,
    ],
    ["Audit log", `${e.AUDIT_RETENTION_DAYS} days`],
    ["Screen health reports (heartbeats)", "14 days"],
    ["Remote commands sent to screens", "30 days"],
    [
      "IP addresses of unpaired screens",
      `${RETENTION.revokedScreenTelemetryDays} days after unpairing`,
    ],
    [
      "Published content history",
      `newest ${RETENTION.revisionsKeep} versions per item; older versions after ${RETENTION.revisionMaxAgeDays} days`,
    ],
  ];

  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <div className="mb-8 flex items-center gap-2 text-lg font-semibold">
        <MonitorPlay className="text-primary h-6 w-6" aria-hidden />
        {PRODUCT.name}
      </div>
      <h1 className="text-2xl font-bold tracking-tight">Privacy notice</h1>
      <p className="text-muted-foreground mt-2 text-sm">Last updated {UPDATED}</p>

      <div className="mt-10 space-y-10">
        <Section title="Who we are">
          <p>
            {PRODUCT.name} runs the digital signage screens at our properties: the content
            management system (CMS) used by staff, and the {PRODUCT.playerName} app on the screens.
            The data controller is <strong className="text-foreground">{controller}</strong>.
            {contact ? (
              <>
                {" "}
                You can reach our Data Protection Officer at{" "}
                <a className="text-primary underline" href={`mailto:${contact}`}>
                  {contact}
                </a>
                .
              </>
            ) : null}
          </p>
          <p>
            This notice is published under the Kenya Data Protection Act, 2019 and its regulations.
          </p>
        </Section>

        <Section title="Guests and visitors">
          <p>
            The screens only display content. The player app has no camera, microphone or location
            access, does not collect anything about the people who look at it, shows no adverts and
            contains no analytics or tracking.
          </p>
        </Section>

        <Section title="Staff who use the CMS">
          <p>We hold the minimum needed to give you a secure account:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>your name and work e-mail address, role and the properties you work on;</li>
            <li>
              a one-way hash of your password, and your two-factor secret (encrypted) if you turn
              2FA on;
            </li>
            <li>
              your active sign-in sessions, with a shortened browser description and a pseudonymised
              (hashed) IP address;
            </li>
            <li>
              an audit log of what you change, publish or send to screens, and of sign-ins. It
              records who, what and when, with a hashed IP address.
            </li>
          </ul>
          <p>
            We use this to run your account, keep the system secure and keep the audit trail the
            organisation needs (legitimate interests and legal obligation). We do not use it for
            marketing or profiling.
          </p>
        </Section>

        <Section title="Screens">
          <p>
            Each screen reports technical information: device model, Android and app versions,
            uptime, memory and storage, screen resolution, network type, its local and public IP
            address, and errors. No user of the screen is identified.
          </p>
        </Section>

        <Section title="Service providers">
          <p>
            We use processors under contract. Some host data outside Kenya, with the safeguards
            required by sections 48–50 of the Act:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>MongoDB Atlas: database</li>
            <li>Vercel or Amazon Web Services: hosting of the CMS and app downloads</li>
            <li>Cloudinary: images and videos shown on screens</li>
            <li>Ably: instant delivery of updates to screens</li>
            <li>Expo (EAS): building and updating the player app</li>
            <li>
              Sentry, if enabled: error reports, with IP addresses, cookies and e-mail addresses
              removed before sending
            </li>
          </ul>
        </Section>

        <Section title="How long we keep data">
          <table className="w-full border-collapse text-left">
            <tbody>
              {retention.map(([what, how]) => (
                <tr key={what} className="border-b last:border-0">
                  <td className="text-foreground py-2 pr-4 align-top">{what}</td>
                  <td className="py-2">{how}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>A scheduled job applies these limits every day.</p>
        </Section>

        <Section title="Security">
          <p>
            All traffic is encrypted (HTTPS). Access is role-based and limited to each person&apos;s
            properties. Accounts lock after repeated failed sign-ins, sessions expire, two-factor
            sign-in is available, and screens use individual tokens that can be revoked at any time.
          </p>
        </Section>

        <Section title="Your rights">
          <p>
            You can ask to see, correct or delete your personal data, or object to how it is used
            (sections 26 and 40 of the Act). An administrator can erase an account. The audit trail
            is kept, but your name and e-mail are removed from it.
            {contact ? <> Write to {contact}.</> : null}
          </p>
          <p>
            You can also complain to the Office of the Data Protection Commissioner (
            <a className="text-primary underline" href="https://www.odpc.go.ke">
              odpc.go.ke
            </a>
            ).
          </p>
        </Section>
      </div>
    </main>
  );
}
