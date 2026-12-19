export const metadata = {
  title: "Privacy Policy | PietPilot",
  description: "PietPilot Privacy Policy",
};

export default function PrivacyPage() {
  return (
    <main className="max-w-3xl mx-auto px-6 py-16 text-white">
      <h1 className="text-3xl font-bold mb-2">Privacy Policy</h1>
      <p className="text-sm text-white/50 mb-10">Last updated: November 2026</p>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">1. Information We Collect</h2>
        <p className="mb-3">We collect information you provide when creating an account and using PietPilot, including:</p>
        <ul className="list-disc pl-6 space-y-1 text-white/80">
          <li>Business name, contact information, and service details</li>
          <li>Payment information (processed securely by Stripe)</li>
          <li>Google Ads account credentials (when connecting Google Ads)</li>
          <li>Lead and customer inquiry data submitted through your website</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">2. How We Use Your Information</h2>
        <ul className="list-disc pl-6 space-y-1 text-white/80">
          <li>To generate and host your business website</li>
          <li>To manage and optimize your Google Ads campaigns</li>
          <li>To send lead notifications and automated follow-ups</li>
          <li>To process subscription payments</li>
          <li>To improve our services</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">3. Data Sharing</h2>
        <p className="mb-3">We do not sell your personal data. We share data only with:</p>
        <ul className="list-disc pl-6 space-y-1 text-white/80">
          <li><strong>Stripe</strong> — for payment processing</li>
          <li><strong>Google</strong> — for advertising services you connect</li>
          <li><strong>Resend</strong> — for email notifications</li>
          <li><strong>Supabase</strong> — for secure data storage</li>
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">4. Data Retention</h2>
        <p>We retain your data for as long as your account is active. If you cancel your subscription, your website is taken offline. You may request deletion of your data by contacting us.</p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">5. Security</h2>
        <p>We use industry-standard security measures including encryption in transit (HTTPS) and at rest. Payment card data is never stored on our servers.</p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">6. Your Rights</h2>
        <p>You have the right to access, correct, or delete your personal data. Contact us at <a href="mailto:pietholdingaps@gmail.com" className="text-orange-600 underline">pietholdingaps@gmail.com</a> for any data requests.</p>
      </section>

      <section className="mb-8">
        <h2 className="text-xl font-semibold mb-3">7. Contact</h2>
        <p>If you have questions about this policy, contact us at:<br />
        <a href="mailto:pietholdingaps@gmail.com" className="text-orange-600 underline">pietholdingaps@gmail.com</a></p>
      </section>
    </main>
  );
}
