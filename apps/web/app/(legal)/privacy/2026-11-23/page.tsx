import type { Metadata } from "next"
import Link from "next/link"
import { LegalPage, Section } from "@/components/legal/legal-page"

// The text as published from 23 November 2026 until the Kio rebrand (privacy version 2026-11-23),
// kept unchanged so anyone who agreed to it can read it. Its facts are fixed here, not
// read from components/legal/to-confirm.ts, so later changes never alter it.
const EFFECTIVE_DATE = '2026-11-14'
const LEGAL_CONTACT = 'Contact@thekivo.in'
const LEGAL_ENTITY = 'Kivo'
const MIN_AGE = 13
const PRIVACY_VERSION = "2026-11-23"

// Written from what the code stores and sends (the database schema, the auth
// and Nova services, the browser extension's own statement) and the owner's
// decisions (components/legal/to-confirm.ts). A fact still missing would be a
// <Confirm> placeholder, never a guess.

export const metadata: Metadata = {
  title: "Privacy Policy (version of 23 November 2026)",
  description: "An earlier version: What Kivo collects, why, who processes it, and the controls you have.",
  robots: { index: false, follow: true },
}

const SECTIONS = [
  { id: "who", title: "Who we are" },
  { id: "collect", title: "What we collect" },
  { id: "use", title: "How we use it" },
  { id: "ai", title: "AI features" },
  { id: "assistants", title: "AI assistants you connect" },
  { id: "sources", title: "Research papers and sources" },
  { id: "processors", title: "Who processes it" },
  { id: "browser", title: "Cookies and your browser" },
  { id: "controls", title: "Your controls" },
  { id: "keeping", title: "How long we keep it" },
  { id: "security", title: "Security" },
  { id: "children", title: "Children" },
  { id: "rights", title: "Your rights" },
  { id: "changes", title: "Changes and contact" },
]

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated={PRIVACY_VERSION}
      effective={EFFECTIVE_DATE}
      sections={SECTIONS}
      summary={<p>Kivo keeps what you give it to plan and run your studying: your account, what you study, what you write, and your conversations with Nova. Some of it is sent to an AI provider to answer you. You can edit or delete what you create, and delete your whole account from Settings.</p>}
    >
      <Section id="who" title="Who we are">
        <p>Kivo is provided by {LEGAL_ENTITY}. You can contact us at <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>. Kivo is operated from India.</p>
      </Section>

      <Section id="collect" title="What we collect">
        <p><strong>Your account.</strong> Your name and email address, and whether that address has been confirmed. If you sign up with a password, we store it only as a one-way hash, never the password itself. If you sign in with Google, we receive from Google your email address, your name, a link to your profile picture and your Google account identifier. Google’s sign-in tokens are not stored.</p>
        <p><strong>Your answers when you set up.</strong> What you are working toward, what you are learning for (school, college, work or other), how firmly you want to be nudged, when you would like a daily check-in, and your timezone. If you answer the four short statements at the end of setup, we keep your answers and a summary of them. The summary is used to match you with a companion and, where that feature is turned on, to adjust how it phrases its coaching. It is not a personality test result.</p>
        <p><strong>What you study and create.</strong></p>
        <ul>
          <li>Your subjects, topics, exams and other dates, your goals, and your usual study time.</li>
          <li>Your study sessions: when they started and ended, how long they were, your answer to “How did it go?”, and any short note you add afterwards.</li>
          <li>Your tasks, your notes (including what you write in them), and where you put cards on your Knowledge Map.</li>
          <li>Each day’s flow on Today: the items you planned, their order and times, and what the day is for.</li>
          <li>Your calendar events and the reminders you set on them.</li>
          <li>Workspaces you build with Nova: the conversation, the plan’s versions and what was created from it. Files you attach (a PDF or a photo) are kept with that conversation until the workspace is built or the conversation is cancelled, and then deleted.</li>
          <li>Research papers you import: the paper’s link, its details (title, authors, identifiers), its abstract and any text its source shares openly, saved as one of your notes.</li>
          <li>Pages you save: their address, title, site and the subject and topic you file them under. If you save a selected passage from a page, that passage too.</li>
        </ul>
        <p><strong>What Kivo works out from that.</strong> Estimates of how well you know each topic, when topics are due for review, your progress over time, and patterns in how you study. These come from your own records and answers. They are estimates, not test results.</p>
        <p><strong>Your profile.</strong> What you choose to add on your Profile page: a headline, organisation, location, a short bio, skills and links. Only you see it, and Nova does not read it.</p>
        <p><strong>Your agreement to these documents.</strong> When you create an account, which versions of the Terms of Service and this Privacy Policy you agreed to, when, and whether you signed up with email or Google. Nothing about your device or network is recorded with it.</p>
        <p><strong>Billing, if you subscribe.</strong> Your plan, its status and its renewal dates. Payments are handled by Polar; Kivo does not receive or store your card details.</p>
        <p><strong>Your conversations with Nova.</strong> The messages you send Nova on Telegram and in the chat on the web, and Nova’s replies, with Kivo’s reading of each message (for example, whether you asked for a plan). Nova also keeps facts you mention that matter for planning, such as being ill this week or working a job, so it does not push you when it should not. Two conversations are not stored by Kivo at all: planning your day with Nova on Today, and studying a note with Nova. They stay in your browser tab and are gone when you close it.</p>
        <p><strong>Telegram, if you connect it.</strong> Your Telegram chat identifier, your name as it appears on Telegram and your Telegram username.</p>
        <p><strong>The browser extension, if you use it.</strong> When you press its buttons: the page’s address and title, the subject and topic you choose, and a passage only if you choose to save one. For each connected browser, a label such as “Chrome on macOS”, when it was connected and last used, and a one-way hash of its credential.</p>
        <p><strong>Sign-in safety.</strong> To limit repeated sign-in, sign-up and reset attempts, we count attempts per email address, stored in a hashed form.</p>
        <p><strong>Usage of your plan.</strong> To apply your plan’s allowances and to understand Kivo’s costs, we record how much you use: for each AI request, which part of Kivo asked, the amount of text the AI provider processed and what it cost; your browser-agent tasks and their steps; calls from ChatGPT or Claude (which tool, whether it read or changed something, never the content); and how much space your images and attachments take. These records are kept with your account and deleted with it.</p>
      </Section>

      <Section id="use" title="How we use it">
        <ul>
          <li>To run Kivo for you: building today’s plan, timing and recording study sessions, scheduling reviews, and showing your progress, notes, tasks, saved pages and map.</li>
          <li>To send you account emails: sign-up codes, password-reset links, and notices about your account (for example, that an address is already registered).</li>
          <li>To message you on Telegram if you connected it, including the check-in at the time you chose and reminders such as a review falling due.</li>
          <li>To answer and help you with AI, as described below.</li>
          <li>To keep accounts safe, for example by limiting repeated sign-in attempts.</li>
        </ul>
        <p>We do not sell your personal data, and we do not use it for advertising. We share it only with the service providers listed below, for the purposes described here, or where the law requires us to.</p>
      </Section>

      <Section id="ai" title="AI features">
        <p>Some features send information to an AI model provider to produce a reply. Kivo decides what to send for each feature:</p>
        <ul>
          <li><strong>Talking to Nova</strong> (web or Telegram): your message, recent conversation, and the parts of your study record that the reply needs, such as today’s plan or your goals.</li>
          <li><strong>Planning today with Nova:</strong> your message, the recent conversation, today’s flow, your upcoming dates and goals, and the names of the subjects and topics on your Knowledge Map.</li>
          <li><strong>Building with Nova:</strong> your messages, the plan so far, and any file you attach.</li>
          <li><strong>Nova as your note editor:</strong> the note’s text and what you asked it to change.</li>
          <li><strong>Transcribing a PDF or photo</strong> into a note, when you ask for it: that file. Kivo does not keep the file afterwards.</li>
          <li><strong>Nova’s help on a note:</strong> that note’s text, and a few of your related notes and saved pages.</li>
          <li><strong>Filing a saved page:</strong> the page’s title, its site name, any passage you saved, and the names of your subjects and topics. Not the page’s address. Kivo never opens the page.</li>
          <li><strong>Asking Nova to update your subjects:</strong> the names of your subjects and topics, your goals and your request.</li>
          <li><strong>Asking about a page from the browser extension:</strong> your question, the page’s title and site name, and any text you selected. The question is not stored.</li>
        </ul>
        <p>The note you add after a study session is not sent to the AI model. AI replies can be wrong; nothing an AI reply says changes your records unless you confirm it.</p>
        <p>The provider used is Anthropic (its Claude models), through its API. Anthropic processes what Kivo sends under its commercial terms, which do not allow it to use that data to train its models.</p>
      </Section>

      <Section id="assistants" title="AI assistants you connect">
        <p>You can connect an AI assistant you use, such as Claude or ChatGPT, to your Kivo with <Link href="/integrations/kivo-connect">Kivo Connect</Link>. Nothing is shared until you approve the connection on Kivo&apos;s consent page, and the assistant only gets the permissions listed there.</p>
        <ul>
          <li><strong>What the assistant can see:</strong> what its permissions cover, such as your name, your subjects and topics, your notes and your Knowledge Map, when it calls a tool. What it does with that is governed by that assistant&apos;s own terms and privacy policy.</li>
          <li><strong>What Kivo stores:</strong> the assistant&apos;s registration (its name and return address), the connection you approved (permissions, expiry, last use), its tokens in hashed form only, and a log of its tool calls on your account: the tool, the outcome, the ids of the items affected and the result of each change. Kivo does not store your conversation with the assistant. What it saves for you, such as notes, becomes part of your Kivo like anything you write.</li>
          <li><strong>No AI call by Kivo:</strong> Kivo Connect does not send what the assistant gives it to an AI model.</li>
          <li><strong>Ending it:</strong> disconnect in Settings › AI assistants, and the assistant&apos;s access ends at once. Deleting your account deletes every connection and its log.</li>
        </ul>
      </Section>

      <Section id="sources" title="Research papers and sources">
        <p>When you import a paper, Kivo’s server asks the source’s own public service for it (arXiv, Crossref, DataCite, Semantic Scholar, OpenReview or Europe PMC, depending on the link). That request names the paper, not you. Kivo takes only what the source shares openly, never anything behind a sign-in or a paywall.</p>
        <p>When you open a paper’s PDF or a note’s source beside your note, Kivo’s server first reads that site’s response headers to see whether it allows being shown inside another site. Your browser then loads the PDF or page directly from that site, as it would in a new tab, so that site sees your visit under its own privacy policy. Kivo does not copy or store the PDF.</p>
      </Section>

      <Section id="processors" title="Who processes it">
        <p>Kivo relies on service providers to host and deliver it. Each receives only what its part of the service needs:</p>
        <ul>
          <li>Vercel, which hosts Kivo’s website and web app; Render, which runs Kivo’s server in the United States (Virginia); and Neon, which hosts Kivo’s database in the United States (US East). Your data is therefore stored and processed in the United States.</li>
          <li>Resend, which delivers Kivo’s emails.</li>
          <li>Polar, which takes payment if you subscribe to Pro.</li>
          <li>Google, if you choose to sign in with Google.</li>
          <li>Telegram, which carries your messages with Nova if you connect it. Telegram’s own privacy policy applies to your use of Telegram.</li>
          <li>The AI model provider described above.</li>
          <li>Vercel Web Analytics, which counts visits to Kivo’s pages (which page, the referring site, and the browser, device type and country) without cookies and without identifying you; visits are counted in aggregate.</li>
        </ul>
        <p>Like any website, our hosting providers keep request logs, which include your IP address, for a limited time under their own policies. We use them only to keep Kivo running and secure, for example to look into an error or an attack.</p>
      </Section>

      <Section id="browser" title="Cookies and your browser">
        <ul>
          <li><strong>Session cookie.</strong> Keeps you signed in, for up to 30 days.</li>
          <li><strong>Google sign-in cookie.</strong> A short-lived cookie used only while you sign in with Google, to check the reply really comes from your sign-in.</li>
          <li><strong>Stored in your browser only.</strong> Your theme choice, unsaved drafts of notes and a few display preferences stay in your browser’s storage and are not sent to Kivo until you save.</li>
          <li><strong>Music in Focus.</strong> If you play music in the Focus room, it plays in YouTube’s, Spotify’s or Apple Music’s own player, loaded from their sites, which may set their own cookies.</li>
          <li><strong>Your timezone.</strong> Your browser reports it to Kivo so that “today” and your check-in time match your day.</li>
        </ul>
      </Section>

      <Section id="controls" title="Your controls">
        <ul>
          <li>Edit or delete your notes, tasks, saved pages, exams and other dates, and goals. Topics you no longer study can be archived.</li>
          <li>Change your check-in time and other preferences in <Link href="/settings">Settings</Link>.</li>
          <li>Disconnect the browser extension from its popup or from the Browser Extension page.</li>
          <li>Reset your password from your <Link href="/profile">Profile</Link>, or with Forgot password on the sign-in page.</li>
          <li><strong>Delete your account</strong> in Settings. This deletes your account and your Nova study record with it: subjects, topics, sessions, notes, tasks, saved pages, your map, connected browsers, and your conversation with Nova. Two exceptions: if another Kivo account is connected to the same Telegram chat, that chat’s history is left for that account; and a Telegram chat first set up with Rex, Kivo’s earlier companion, keeps its own history.</li>
          <li>There is no button to disconnect Telegram yet. You can stop Nova messaging you by blocking the bot in Telegram, or by deleting your account.</li>
          <li>There is no self-service download of your data yet. To get a copy of your data, or to have your account deleted if you cannot sign in, email <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a> from the address on your account. We will confirm it is you, and reply within 30 days.</li>
        </ul>
      </Section>

      <Section id="keeping" title="How long we keep it">
        <p>A sign-up code stops working after 10 minutes, and a password-reset link after one hour. A connected browser’s credential stops working after 30 days without use. Everything else is kept while your account exists, until you delete it or delete your account.</p>
        <p>When you delete something, or your account, it is removed from Kivo’s database at once. Copies can remain in the database provider’s backups for up to 7 days, after which they are gone too.</p>
        <p>The record of which Terms and Privacy Policy you agreed to is kept with your account, and is deleted with it.</p>
      </Section>

      <Section id="security" title="Security">
        <p>Passwords, sign-up codes, password-reset tokens and browser credentials are stored only as one-way hashes. Each request is checked against your own account, so one learner’s records are not reachable from another’s. No system is perfectly secure, and we do not promise that yours will never be exposed.</p>
      </Section>

      <Section id="children" title="Children">
        <p>Kivo is not for children under {MIN_AGE}. If you are under 18, you may use Kivo only with the consent of a parent or guardian. If you are a parent or guardian and believe a child is using Kivo without your consent, contact us at <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a> and we will delete the account.</p>
      </Section>

      <Section id="rights" title="Your rights">
        <p>Depending on where you live, you may have rights over your personal data, such as to access, correct or delete it. Use the controls above, or contact us at <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>.</p>
        <p>In India, we process your personal data under the Digital Personal Data Protection Act, 2023, on the basis of the consent you give when you create your account and for the purposes described here. You can withdraw consent by deleting your account; this does not affect what was done before. If you are in the European Union or the United Kingdom, we rely on our contract with you (to run Kivo for you) and, for keeping accounts safe, on our legitimate interests; you also have the right to object, to restrict processing, to data portability and to complain to your data protection authority.</p>
        <p>If you have a concern about how we handle your data, contact us first at <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>; we will reply within 30 days.</p>
      </Section>

      <Section id="changes" title="Changes and contact">
        <p>When we change this policy, the date at the top of this page changes. If a change affects how we use your data, we will tell you by email or in Kivo before it takes effect. Questions about this policy: <a href={`mailto:${LEGAL_CONTACT}`}>{LEGAL_CONTACT}</a>. See also the <Link href="/terms">Terms of Service</Link>.</p>
      </Section>
    </LegalPage>
  )
}
