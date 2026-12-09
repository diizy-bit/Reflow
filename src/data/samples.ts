import type { Process } from '../model/types'

/** Sample processes.
 *
 * The first map is the demo map (v0.6.1): "AI Consulting Engagement".
 * Tailored to the friend's world — he runs AI consulting. Discovery →
 * proposal & SOW → client signs → approval → pay a subcontractor
 * $100,000 → build → review → deploy & handover → collect final
 * payment. The audit is alive from the start (93/100: one warning,
 * verify a high-value payment before release), dragging the payment
 * before its approval drops it to 39/100, and Optimize puts it back
 * to 93. The other three are clean (health 100) by design, so any
 * flag you see after editing one of those is caused by your edit. */
export const SAMPLE_PROCESSES: Process[] = [
  {
    id: 'ai-consulting-engagement',
    name: 'AI Consulting Engagement',
    description: 'From discovery call to deployed AI solution — with a $100,000 subcontractor payment gated by approval. Drag the payment before its approval and watch the audit catch it.',
    steps: [
      { id: 'ac-1', title: 'Discovery call', owner: 'Sales', system: 'Phone', type: 'task', durationMinutes: 60, inputs: ['client enquiry'], outputs: ['discovery notes'] },
      { id: 'ac-2', title: 'Send proposal & SOW — $100,000', owner: 'Sales', system: 'Email', type: 'task', durationMinutes: 120, inputs: ['discovery notes'], outputs: ['proposal sent'] },
      { id: 'ac-3', title: 'Client signs SOW', owner: 'Sales', system: 'DocuSign', type: 'approval', durationMinutes: 30, inputs: ['proposal sent'], outputs: ['signed SOW'] },
      { id: 'ac-4', title: 'Approve payment of $100,000', owner: 'Finance Director', system: 'Email', type: 'approval', durationMinutes: 15, inputs: ['signed SOW'], outputs: ['payment approved'] },
      { id: 'ac-5', title: 'Pay subcontractor $100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 15, inputs: ['payment approved'], outputs: ['payment sent'] },
      { id: 'ac-6', title: 'Build the AI solution', owner: 'Engineering', system: 'Internal tool', type: 'task', durationMinutes: 180, inputs: ['signed SOW', 'payment sent'], outputs: ['solution built'] },
      { id: 'ac-7', title: 'Review with client', owner: 'Engineering', system: 'Docs', type: 'task', durationMinutes: 60, inputs: ['solution built'], outputs: ['review notes'] },
      { id: 'ac-8', title: 'Deploy & handover', owner: 'Engineering', system: 'Internal tool', type: 'task', durationMinutes: 30, inputs: ['review notes'], outputs: ['solution live'] },
      { id: 'ac-9', title: 'Collect final payment', owner: 'Finance', system: 'Stripe', type: 'payment', durationMinutes: 15, inputs: ['solution live'], outputs: ['payment received'] },
    ],
  },
  {
    id: 'client-onboarding',
    name: 'Client Onboarding',
    description: 'From first enquiry to a checked-in, paying client.',
    steps: [
      { id: 'co-1', title: 'Discovery call', owner: 'Sales', system: 'Phone', type: 'task', durationMinutes: 60, inputs: ['client enquiry'], outputs: ['discovery notes'] },
      { id: 'co-2', title: 'Send proposal', owner: 'Sales', system: 'Email', type: 'communication', durationMinutes: 45, inputs: ['discovery notes'], outputs: ['proposal'] },
      { id: 'co-3', title: 'Agreement signed', owner: 'Sales', system: 'DocuSign', type: 'approval', durationMinutes: 30, inputs: ['proposal'], outputs: ['signed agreement'] },
      { id: 'co-4', title: 'Collect payment', owner: 'Finance', system: 'Stripe', type: 'payment', durationMinutes: 15, inputs: ['signed agreement'], outputs: ['payment receipt'] },
      { id: 'co-5', title: 'Provision account', owner: 'Ops', system: 'Internal tool', type: 'automated', durationMinutes: 30, inputs: ['payment receipt'], outputs: ['live account'] },
      { id: 'co-6', title: 'Send welcome email', owner: 'Ops', system: 'Email', type: 'communication', durationMinutes: 15, inputs: ['live account'], outputs: ['welcome sent'] },
      { id: 'co-7', title: 'Check-in call', owner: 'Ops', system: 'Phone', type: 'task', durationMinutes: 30, inputs: ['welcome sent'], outputs: ['check-in notes'] },
    ],
  },
  {
    id: 'order-fulfillment',
    name: 'Order Fulfillment',
    description: 'From order received to delivery confirmed.',
    steps: [
      { id: 'of-1', title: 'Order received', owner: 'Ops', system: 'Shopify', type: 'automated', durationMinutes: 10, inputs: ['customer order'], outputs: ['order confirmed'] },
      { id: 'of-2', title: 'Pick items', owner: 'Warehouse', system: 'Manual', type: 'task', durationMinutes: 60, inputs: ['order confirmed'], outputs: ['items picked'] },
      { id: 'of-3', title: 'Pack order', owner: 'Warehouse', system: 'Manual', type: 'task', durationMinutes: 30, inputs: ['items picked'], outputs: ['packed order'] },
      { id: 'of-4', title: 'Ship order', owner: 'Warehouse', system: 'Courier', type: 'task', durationMinutes: 20, inputs: ['packed order'], outputs: ['tracking number'] },
      { id: 'of-5', title: 'Send tracking email', owner: 'Ops', system: 'Email', type: 'communication', durationMinutes: 10, inputs: ['tracking number'], outputs: ['tracking sent'] },
      { id: 'of-6', title: 'Confirm delivery', owner: 'Ops', system: 'Courier', type: 'task', durationMinutes: 15, inputs: ['tracking sent'], outputs: ['delivery confirmed'] },
    ],
  },
  {
    id: 'content-approval',
    name: 'Content Approval',
    description: 'From brief to published, shared content.',
    steps: [
      { id: 'ca-1', title: 'Draft content', owner: 'Content', system: 'Docs', type: 'task', durationMinutes: 120, inputs: ['brief'], outputs: ['draft'] },
      { id: 'ca-2', title: 'Review draft', owner: 'Editor', system: 'Docs', type: 'task', durationMinutes: 45, inputs: ['draft'], outputs: ['review notes'] },
      { id: 'ca-3', title: 'Revise content', owner: 'Content', system: 'Docs', type: 'task', durationMinutes: 60, inputs: ['review notes'], outputs: ['revised draft'] },
      { id: 'ca-4', title: 'Approve for publish', owner: 'Editor', system: 'Docs', type: 'approval', durationMinutes: 15, inputs: ['revised draft'], outputs: ['approval'] },
      { id: 'ca-5', title: 'Publish content', owner: 'Content', system: 'CMS', type: 'task', durationMinutes: 15, inputs: ['approval'], outputs: ['published post'] },
      { id: 'ca-6', title: 'Share on social', owner: 'Content', system: 'Social', type: 'communication', durationMinutes: 15, inputs: ['published post'], outputs: ['social post live'] },
    ],
  },
]
