import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHero } from '@/components/ui';

const POLICIES: Record<string, { title: string; lead: string; updated: string; sections: { heading: string; body: string }[] }> = {
  shipping: {
    title: 'Shipping & delivery',
    lead: 'How ShishuVan packs and delivers your little one’s essentials.',
    updated: '30 December 2026',
    sections: [
      { heading: 'Shipping charges', body: 'Shipping is free on orders above ₹999. For orders of ₹999 or less, a flat ₹49 shipping charge applies. The exact charge is shown in your bag and checkout before payment.' },
      { heading: 'Dispatch & tracking', body: 'Paid orders are confirmed, packed and dispatched in sequence. Status updates appear in your account under My orders and in your Notifications inbox as your order moves through processing, packed, shipped, out for delivery and delivered.' },
      { heading: 'Address accuracy', body: 'Please double-check your delivery address and 6-digit Indian PIN code before paying. You may save addresses in your account for faster checkout.' },
      { heading: 'Need help?', body: 'Contact our support team using the chat or email link in the footer with your order number for delivery assistance.' },
    ],
  },
  returns: {
    title: 'Returns & refunds',
    lead: 'What to do if something is not quite right.',
    updated: '30 December 2026',
    sections: [
      { heading: 'Cancellation', body: 'You can cancel an order from your order page until it reaches the packed stage. Reserved stock is released immediately; any paid amount is reviewed for a refund.' },
      { heading: 'Return requests', body: 'Once an order is shipped or delivered, open the order in your account and choose “Request a return” with a short reason. Our team reviews the request and follows up with return shipping instructions.' },
      { heading: 'Refunds', body: 'Approved refunds are processed back through the original payment method where supported, or recorded as a documented offline settlement. Refund amounts and dates appear on your order page and in Notifications.' },
      { heading: 'Hygiene & safety', body: 'For babycare items that are worn, washed or used, we may be unable to accept a return unless the item is faulty or incorrect. Please contact support with photos for product-quality concerns.' },
    ],
  },
  privacy: {
    title: 'Privacy policy',
    lead: 'How we handle your account and order information.',
    updated: '30 December 2026',
    sections: [
      { heading: 'What we store', body: 'We store your name, email, optional phone number, saved delivery addresses, order history and product reviews to operate your account and fulfil orders. Passwords are stored only as salted hashes.' },
      { heading: 'Payments', body: 'Card, UPI and wallet details are handled by our payment provider. ShishuVan never stores card numbers or payment credentials.' },
      { heading: 'Newsletter', body: 'We add your email to our newsletter list only when you explicitly opt in, and you can unsubscribe at any time by contacting support.' },
      { heading: 'Data sharing', body: 'We share only the information needed to deliver orders and process payments with our logistics and payment partners. We do not sell customer data.' },
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(POLICIES).map(slug => ({ slug }));
}

export default function PolicyPage({ params }: { params: { slug: string } }) {
  const policy = POLICIES[params.slug];
  if (!policy) notFound();
  return (
    <div>
      <PageHero
        breadcrumb={[{ label: 'Home', href: '/' }, { label: policy.title }]}
        eyebrow="Customer care"
        title={policy.title}
        lead={policy.lead}
      />
      <div className="wrap" style={{ paddingTop: 36, paddingBottom: 80, maxWidth: 820 }}>
        <p className="subtle" style={{ fontSize: '.82rem', marginBottom: 24 }}>Last updated: {policy.updated}</p>
        <div className="admin-stack" style={{ gap: 20 }}>
          {policy.sections.map(s => (
            <section key={s.heading} className="card panel-pad">
              <h2 style={{ fontSize: '1.2rem', marginBottom: 8 }}>{s.heading}</h2>
              <p className="muted" style={{ fontSize: '.94rem', lineHeight: 1.7 }}>{s.body}</p>
            </section>
          ))}
        </div>
        <p style={{ marginTop: 26 }}><Link href="/shop" className="textlink">← Back to the shop</Link></p>
      </div>
    </div>
  );
}
